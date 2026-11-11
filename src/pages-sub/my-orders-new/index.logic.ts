import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import {
  orderApi,
  OrderStatus,
  isMiniProgramPayParams,
  pickOrderPage,
  readPayParams,
} from '@/api/modules/order';
import type { OrdOrder } from '@/api/modules/order';
import { openSpecDrawerOnTabBar } from '@/hooks/useSpecDrawer';
import { calcPayCountdown, calcRefundCountdown } from '@/utils/order-countdown';
import { getOrderSpecParts } from '@/utils/order-spec';
import { confirmPayResult } from '@/utils/order-pay-confirm';

// 状态文案 / 高亮口径：订单详情页也用同一份，定义在 `@/utils/order-status.ts`
export {
  HIGHLIGHT_STATUSES,
  SHOW_CONFIRM_RECEIPT_ACTION,
  STATUS_TEXT_MAP,
  getStatusText,
} from '@/utils/order-status';

/**
 * Tab 定义：**5 个**（全部 / 待付款 / 待发货 / 待收货 / 已完成）
 *
 * ⚠️ 2026-11-04 用户要求**去掉「交易取消」tab**（原来的第 6 个）→ 5 个 tab 一屏放得下，
 * 不再横向滚动（见 `index.scss` 的 `.mo-tab` 改成等分）。
 * 「已取消 / 已退款 / 已关闭」的订单仍然能在「全部」里看到，状态文案**逐个直译**
 * （见 `@/utils/order-status.ts`，用户 2026-11-04 要求不再统一成「交易取消」）。
 *
 * 每个 tab 用 `orderStatuses`（**数组**）；「全部」不筛（`undefined`）。
 */
export const TABS: { key: string; label: string; orderStatuses?: number[] }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending_payment', label: '待付款', orderStatuses: [OrderStatus.NOT_PAY] },
  { key: 'pending_shipment', label: '待发货', orderStatuses: [OrderStatus.TO_BE_SHIPPED] },
  { key: 'pending_receipt', label: '待收货', orderStatuses: [OrderStatus.TO_BE_RECEIVED] },
  { key: 'completed', label: '已完成', orderStatuses: [OrderStatus.COMPLETED] },
];

/** 每页条数（上拉加载用） */
const PAGE_SIZE = 10;

/**
 * 第一页页码
 *
 * ⚠️ 后端没明确 `pageNum` 从 0 还是 1 起（接口示例里给的是 0，项目里其它接口都是 1 起）。
 * 先按 **1** 起；真机上第一页拿不到数据就把它改成 0 —— **只有这一处**。
 */
const ORDER_PAGE_START = 1;

export function useMyOrdersNewLogic() {
  /**
   * 是不是从「下单成功 / 支付取消」跳过来的（`?from=cancel-pay`）。
   * 那两处是 `reLaunch` 过来 → 页面栈里只剩本页，左上返回没有上一页可退（`navigateBack` 会静默失败），
   * 所以导航栏左键要改成**切回首页**。口径同老页 `my-orders`。
   */
  const isFromCancelPay = useMemo(() => {
    try {
      return Taro.getCurrentInstance()?.router?.params?.from === 'cancel-pay';
    } catch {
      return false;
    }
  }, []);

  /**
   * 当前 tab。支持从别的页面直接进某个 tab（`?tab=pending_shipment` —— 「我的」页那些
   * 订单状态入口用），认不出来的 key 一律回到「全部」。
   */
  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      const tab = Taro.getCurrentInstance()?.router?.params?.tab;
      return tab && TABS.some((t) => t.key === tab) ? tab : 'all';
    } catch {
      return 'all';
    }
  });
  const [orders, setOrders] = useState<OrdOrder[]>([]);
  /** 首屏 / 切 tab（整页 loading，会盖住列表） */
  const [loading, setLoading] = useState(false);
  /**
   * 下拉刷新中（**列表保留旧数据，不闪空态**）
   *
   * 现在由 `ScrollView` 的 `refresherTriggered` 用它做受控：true 时保持下拉展开、false 收起；
   * 指示器本身是原生的（三个点），位置在滚动容器顶部（tab 栏下方）。
   */
  const [refreshing, setRefreshing] = useState(false);
  /** 上拉加载下一页 */
  const [loadingMore, setLoadingMore] = useState(false);
  /** 还有下一页（有 total 按累计判断，没有就按"本页满页"） */
  const [hasMore, setHasMore] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  /** 已加载到第几页 */
  const pageRef = useRef(ORDER_PAGE_START);
  /** 已加载条数（判断 hasMore 用，避免把 orders 塞进 useCallback 依赖导致循环刷新） */
  const loadedCountRef = useRef(0);

  /** 当前 tab 要筛的状态集合（「全部」= `undefined` = 不筛） */
  const currentOrderStatuses = useMemo(
    () => TABS.find((t) => t.key === activeTab)?.orderStatuses,
    [activeTab],
  );

  /** 当前 tab 对应的单状态（「全部」= `undefined` = 不传 `orderStatus`） */
  const currentStatus = currentOrderStatuses?.[0];

  /**
   * 拉一页（`POST /v1/ordOrder/findPageBySearch`）
   *
   * @param pageNum 页码
   * @param append true = 追加（上拉加载更多），false = 覆盖（首屏 / 切 tab / 下拉刷新）
   */
  const fetchPage = useCallback(
    async (pageNum: number, append: boolean) => {
      const result = await orderApi.findPageBySearchOnline({
        // 「全部」不传 orderStatus（每个 tab 都是单状态，不需要前端二次过滤）
        ...(currentStatus !== undefined ? { orderStatus: currentStatus } : {}),
        pageNum,
        pageSize: PAGE_SIZE,
      });
      const { list, total } = pickOrderPage(result);

      setOrders((prev) => (append ? [...prev, ...list] : list));
      pageRef.current = pageNum;

      const totalLoaded = (append ? loadedCountRef.current : 0) + list.length;
      loadedCountRef.current = totalLoaded;
      // 有 total 用累计比较；没有就"本页拿满 = 可能还有"
      setHasMore(total !== null ? totalLoaded < total : list.length >= PAGE_SIZE);
    },
    [currentStatus],
  );

  /**
   * 重载第一页
   *
   * @param mode `'init'` = 首屏 / 切 tab / 操作后（整页 loading）；
   *             `'pull'` = 下拉刷新（**不清列表**，只在顶部飘「正在刷新...」）
   */
  const refresh = useCallback(
    async (mode: 'init' | 'pull' = 'init') => {
      if (mode === 'pull') setRefreshing(true);
      else setLoading(true);

      loadedCountRef.current = 0;
      // 重新从第一页开始 → 允许再次上拉加载（否则"到底了"再下拉刷新，hasMore 还是 false）
      setHasMore(true);
      try {
        await fetchPage(ORDER_PAGE_START, false);
      } catch {
        // 下拉刷新失败时不清空已有列表（用户还能看到上次的数据）
        if (mode === 'pull') {
          Taro.showToast({ title: '刷新失败，请重试', icon: 'none' });
        } else {
          setOrders([]);
          setHasMore(false);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchPage],
  );

  /** 上拉加载下一页（`onReachBottom` 调） */
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;

    setLoadingMore(true);
    try {
      await fetchPage(pageRef.current + 1, true);
    } catch {
      // 加载失败就别再自动重试（拉到最底会反复请求）
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [fetchPage, hasMore, loading, loadingMore]);

  /** 首屏 / 切 tab（`refresh` 依赖当前 tab 状态，切 tab 会自动重建 → 自动重载） */
  useEffect(() => {
    setHasMore(true);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handler = () => {
      void refresh();
    };
    Taro.eventCenter.on('orders:refresh', handler);
    return () => {
      Taro.eventCenter.off('orders:refresh', handler);
    };
  }, [refresh]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleTabChange = (key: string) => {
    if (key === activeTab) return;
    setActiveTab(key);
  };

  /** 「去制作」/「再次下单」：切回首页，由首页显示时打开它的规格抽屉（见 `openSpecDrawerOnTabBar`） */
  const handleGoMake = () => {
    openSpecDrawerOnTabBar(0);
  };

  const handleCancel = async (pkId: string | number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定取消该订单吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.cancelOrdOrder(pkId);
      Taro.showToast({ title: '已取消', icon: 'success', duration: 2000 });
      void refresh();
    } catch {
      // 接口内部已展示错误
    }
  };

  const handleRefund = async (pkId: string | number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定申请退款吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.refundOrdOrder(pkId);
      Taro.showToast({ title: '退款申请已提交', icon: 'success', duration: 2000 });
      void refresh();
    } catch {
      // 接口内部已展示错误
    }
  };

  const handleDelete = async (pkId: string | number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定删除该订单吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.deleteOrdOrder(pkId);
      Taro.showToast({ title: '已删除', icon: 'success', duration: 2000 });
      void refresh();
    } catch {
      // 接口内部已展示错误
    }
  };

  /** 确认收货（设计图待收货卡片的按钮） */
  const handleConfirmReceipt = async (pkId: string | number) => {
    const res = await Taro.showModal({ title: '提示', content: '确认已收到货吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.confirmReceiptOrdOrder(pkId);
      Taro.showToast({ title: '已确认收货', icon: 'success', duration: 2000 });
      void refresh();
    } catch {
      // 接口内部已展示错误
    }
  };

  /** 卡片缩略图：新接口用 `showImg`（预览图），兜底背景素材图 */
  const getOrderImage = (order: OrdOrder) => order.showImg || order.printImg1 || '';

  /**
   * 实付：默认用 payPrice，为空时回退 orderPrice。
   * ⚠️ 订单接口/字段口径**先待定**（用户 2026-10-10："接口先待定，以后会换接口还不一定是啥呢"）——换接口时以新字段为准。
   */
  const getDisplayPrice = (order: OrdOrder) => {
    const pp = Number(order.payPrice);
    if (pp) return pp;
    return Number(order.orderPrice) || 0;
  };

  /** 卡片左下角的价格（设计图里实付左侧那个灰字价格） */
  const getOriginPrice = (order: OrdOrder) => Number(order.orderPrice) || 0;

  /** 支付倒计时（口径见 `utils/order-countdown.ts`，与订单详情页共用同一份实现） */
  const getOrderCountdown = useCallback((order: OrdOrder) => calcPayCountdown(order, now), [now]);

  const [refundTick, setRefundTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setRefundTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  /** 申请退款倒计时（靠每秒 tick 重算） */
  const getRefundCountdown = useCallback(
    (order: OrdOrder) => calcRefundCountdown(order, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refundTick],
  );

  // 倒计时到期时刷新列表（仅触发一次）
  const hasTriggeredExpiredRefresh = useRef(false);

  useEffect(() => {
    if (hasTriggeredExpiredRefresh.current) return;

    const anyExpired = orders.some(
      (o) => Number(o.orderStatus) === OrderStatus.NOT_PAY && getOrderCountdown(o).isExpired,
    );

    if (anyExpired) {
      hasTriggeredExpiredRefresh.current = true;
      void refresh();
    }
  }, [now, orders, getOrderCountdown, refresh]);

  const handlePayOrder = useCallback(
    async (order: OrdOrder) => {
      Taro.showLoading({ title: '发起支付...', mask: true });
      try {
        // 与确认订单页同一套：`/v1/ordOrder/pay/{id}` → `readPayParams` → 校验 → requestPayment
        const payParams = readPayParams(await orderApi.payOnline(order.pkId));
        if (!payParams) throw new Error('支付信息获取失败');
        if (!isMiniProgramPayParams(payParams)) {
          throw new Error('支付参数不匹配，请联系客服');
        }

        // ⚠️ 拉起微信支付前必须关掉 loading，否则遮罩会压在原生支付页上
        Taro.hideLoading();
        await Taro.requestPayment({
          timeStamp: payParams.timeStamp,
          nonceStr: payParams.nonceStr,
          package: payParams.package,
          signType: payParams.signType as 'MD5' | 'HMAC-SHA256' | 'RSA',
          paySign: payParams.paySign,
        });

        // 回调成功 ≠ 已到账：跟后端确认一次（工具里的模拟支付直接放行，见 util 注释）
        Taro.showLoading({ title: '确认支付结果…', mask: true });
        const paid = await confirmPayResult(order.pkId);
        Taro.hideLoading();
        if (!paid) {
          Taro.showToast({ title: '支付结果确认中，请稍后查看订单', icon: 'none', duration: 2000 });
          void refresh();
          return;
        }

        Taro.showToast({ title: '支付成功', icon: 'success', duration: 2000 });
        void refresh();
      } catch (err: any) {
        Taro.hideLoading();
        if (err?.errMsg?.includes('cancel')) {
          Taro.showToast({ title: '支付已取消', icon: 'none', duration: 1000 });
        } else {
          // 微信 fail 只给 errMsg（例：`requestPayment:fail 小程序对应支付能力已被限制`），
          // 剥掉前缀直接显示原因，别只给笼统的「支付失败」
          const reason = String(err?.errMsg || '')
            .replace(/^requestPayment:fail\s*/i, '')
            .trim();
          Taro.showToast({
            title: (reason || err?.message || '支付失败').slice(0, 20),
            icon: 'none',
            duration: 1000,
          });
        }
      }
    },
    [refresh],
  );

  return {
    isFromCancelPay,
    activeTab,
    orders,
    loading,
    /** 下拉刷新中（顶部「正在刷新...」条用） */
    refreshing,
    /** 上拉加载中 */
    loadingMore,
    /** 还有下一页 */
    hasMore,
    /** 重载第一页（下拉刷新 / 操作后） */
    refresh,
    /** 上拉加载下一页 */
    loadMore,
    handleTabChange,
    handleGoMake,
    handleCancel,
    handleRefund,
    handleDelete,
    handleConfirmReceipt,
    handlePayOrder,
    getOrderImage,
    getSpecParts: getOrderSpecParts,
    getDisplayPrice,
    getOriginPrice,
    getOrderCountdown,
    getRefundCountdown,
  };
}
