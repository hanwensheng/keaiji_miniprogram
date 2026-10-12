import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { orderApi, OrderStatus } from '@/api/modules/order';
import type { MerchantOrder, OrderStatusValue } from '@/api/modules/order';
import { setLogisticsOrder } from '@/pages-sub/logistics-detail/index.logic';
import { openSpecDrawerOnTabBar } from '@/hooks/useSpecDrawer';
import { calcPayCountdown, calcRefundCountdown } from '@/utils/order-countdown';
import { getOrderSpecParts } from '@/utils/order-spec';
import { getMockOrders, USE_MOCK_ORDERS } from '@/mocks/orders';

// 状态文案 / 高亮口径：订单详情页也用同一份，定义在 `@/utils/order-status.ts`
export { HIGHLIGHT_STATUSES, STATUS_TEXT_MAP } from '@/utils/order-status';

/**
 * Tab 定义：**6 个**（用户 2026-10-10 定的 5 个 + 2026-10-12 追加「交易取消」）。
 *
 * 每个 tab 用 `orderStatuses`（**数组**，不是单值）：只有「交易取消」是多状态
 * （已取消 / 已退款 / 已关闭 —— 它们的卡片文案在 `@/utils/order-status.ts` 里本来就统一成「交易取消」），
 * 其余都是单状态；「全部」不筛（`undefined`）。
 *
 * ⚠️ 6 个放不下一屏，tab 栏是**横向滚动**的（第 5 个默认只露一半提示可滚，见 `index.scss` 的 `.mo-tab`）。
 */
export const TABS: { key: string; label: string; orderStatuses?: number[] }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending_payment', label: '待付款', orderStatuses: [OrderStatus.NOT_PAY] },
  { key: 'pending_shipment', label: '待发货', orderStatuses: [OrderStatus.TO_BE_SHIPPED] },
  { key: 'pending_receipt', label: '待收货', orderStatuses: [OrderStatus.TO_BE_RECEIVED] },
  { key: 'completed', label: '已完成', orderStatuses: [OrderStatus.COMPLETED] },
  {
    key: 'canceled',
    label: '交易取消',
    // 已取消 / 已退款 / 已关闭（用户 2026-10-12："包含已取消已退款的内容"；已关闭同属交易取消文案，一并收进来）
    orderStatuses: [OrderStatus.CANCELED, OrderStatus.REFUNDED, OrderStatus.CLOSED],
  },
];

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
   * 当前 tab。支持从别的页面直接进某个 tab（`?tab=canceled` —— 「我的」页那 5 个订单状态入口用），
   * 认不出来的 key 一律回到「全部」。
   */
  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      const tab = Taro.getCurrentInstance()?.router?.params?.tab;
      return tab && TABS.some((t) => t.key === tab) ? tab : 'all';
    } catch {
      return 'all';
    }
  });
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // ⚠️ mock 期间记录本地改过的状态 / 删除的订单（接口通了这两行和 refreshMockOrders / applyMockChange 可一起删）
  const mockStatusRef = useRef<Record<number, OrderStatusValue>>({});
  const mockDeletedRef = useRef<Set<number>>(new Set());

  /** 当前 tab 要筛的状态集合（「全部」= `undefined` = 不筛） */
  const currentOrderStatuses = useMemo(
    () => TABS.find((t) => t.key === activeTab)?.orderStatuses,
    [activeTab],
  );

  /** 一条订单是否属于当前 tab（「全部」一律通过） */
  const matchCurrentTab = useCallback(
    (order: MerchantOrder) =>
      currentOrderStatuses === undefined ||
      currentOrderStatuses.includes(Number(order.orderStatus)),
    [currentOrderStatuses],
  );

  /**
   * mock 模式下重算列表：全量假数据 → 去掉"已删除" → 套上本地改过的状态 → 按当前 tab 过滤。
   * ⚠️ 只服务 `USE_MOCK_ORDERS` 期间，接口通了整段可删。
   */
  const refreshMockOrders = useCallback(() => {
    const patched = getMockOrders()
      .filter((order) => !mockDeletedRef.current.has(order.pkId))
      .map((order) => {
        const next = mockStatusRef.current[order.pkId];
        return next === undefined ? order : { ...order, orderStatus: next };
      });
    setOrders(currentOrderStatuses === undefined ? patched : patched.filter(matchCurrentTab));
  }, [currentOrderStatuses, matchCurrentTab]);

  /** mock 模式下操作按钮的"本地假成功"（改状态 / 删除），不碰接口 */
  const applyMockChange = useCallback(
    (pkId: number, next: OrderStatusValue | 'delete') => {
      if (next === 'delete') {
        mockDeletedRef.current.add(pkId);
      } else {
        mockStatusRef.current[pkId] = next;
      }
      refreshMockOrders();
    },
    [refreshMockOrders],
  );

  const fetchOrders = useCallback(async () => {
    // ⚠️ 接口不通期间走本地假数据（见 `@/mocks/orders.ts` 的 USE_MOCK_ORDERS，改 false 即恢复真实请求）
    if (USE_MOCK_ORDERS) {
      refreshMockOrders();
      return;
    }

    setLoading(true);
    try {
      const params: { pageNum?: number; pageSize?: number; orderStatus?: number } = {
        pageNum: 1,
        pageSize: 50,
      };
      /**
       * ⚠️ 接口只支持**单状态** `orderStatus`（`/v1/bizOrder/findAllBySearch`，且订单接口口径还待定）：
       * 单状态 tab 照旧下发；多状态的「交易取消」下发不了 → 不带状态查回来、前端再补一刀过滤。
       * 接口以后支持状态列表（`orderStatusList` 之类）时，把这里换成一次请求即可。
       */
      const singleStatus = currentOrderStatuses?.length === 1 ? currentOrderStatuses[0] : undefined;
      if (singleStatus !== undefined) {
        params.orderStatus = singleStatus;
      }
      const data = await orderApi.findAllBySearchOnline(params);
      const list = Array.isArray(data) ? data : [];
      setOrders(singleStatus === undefined ? list.filter(matchCurrentTab) : list);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [currentOrderStatuses, matchCurrentTab, refreshMockOrders]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    const handler = () => fetchOrders();
    Taro.eventCenter.on('orders:refresh', handler);
    return () => {
      Taro.eventCenter.off('orders:refresh', handler);
    };
  }, [fetchOrders]);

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

  const handleCancel = async (pkId: number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定取消该订单吗？' });
    if (!res.confirm) return;

    // mock 期间：本地假成功（待付款 → 交易取消）
    if (USE_MOCK_ORDERS) {
      applyMockChange(pkId, OrderStatus.CANCELED);
      Taro.showToast({ title: '已取消', icon: 'success' });
      return;
    }

    try {
      await orderApi.cancelOnline({ cancelReason: '用户取消', orderId: String(pkId) });
      Taro.showToast({ title: '已取消', icon: 'success' });
      fetchOrders();
    } catch {
      // 接口内部已展示错误
    }
  };

  const handleRefund = async (pkId: number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定申请退款吗？' });
    if (!res.confirm) return;

    // mock 期间：本地假成功（待发货 → 退款中）
    if (USE_MOCK_ORDERS) {
      applyMockChange(pkId, OrderStatus.APPLY_REFUND);
      Taro.showToast({ title: '退款申请已提交', icon: 'success' });
      return;
    }

    try {
      await orderApi.refundOnline(pkId);
      Taro.showToast({ title: '退款申请已提交', icon: 'success' });
      fetchOrders();
    } catch {
      // 接口内部已展示错误
    }
  };

  const handleDelete = async (pkId: number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定删除该订单吗？' });
    if (!res.confirm) return;

    // mock 期间：本地假成功（直接从列表移除）
    if (USE_MOCK_ORDERS) {
      applyMockChange(pkId, 'delete');
      Taro.showToast({ title: '已删除', icon: 'success' });
      return;
    }

    try {
      await orderApi.deleteByIdOnline(pkId);
      Taro.showToast({ title: '已删除', icon: 'success' });
      fetchOrders();
    } catch {
      // 接口内部已展示错误
    }
  };

  /** 确认收货（设计图待收货卡片的按钮） */
  const handleConfirmReceipt = async (pkId: number) => {
    const res = await Taro.showModal({ title: '提示', content: '确认已收到货吗？' });
    if (!res.confirm) return;

    // mock 期间：本地假成功（待收货 → 已完成）
    if (USE_MOCK_ORDERS) {
      applyMockChange(pkId, OrderStatus.COMPLETED);
      Taro.showToast({ title: '已确认收货', icon: 'success' });
      return;
    }

    try {
      await orderApi.confirmReceiptOnline(pkId);
      Taro.showToast({ title: '已确认收货', icon: 'success' });
      fetchOrders();
    } catch {
      // 接口内部已展示错误
    }
  };

  const handleViewLogistics = (order: MerchantOrder) => {
    setLogisticsOrder(order);
    Taro.navigateTo({ url: '/pages-sub/logistics-detail/index' });
  };

  const getOrderImage = (order: MerchantOrder) => {
    if (order.orderImg) return order.orderImg;
    if (order.imgList && order.imgList.length > 0) return order.imgList[0].imgLink;
    return '';
  };

  /**
   * 实付：默认用 payPrice，为空时回退 orderPrice。
   * ⚠️ 订单接口/字段口径**先待定**（用户 2026-10-10："接口先待定，以后会换接口还不一定是啥呢"）——换接口时以新字段为准。
   */
  const getDisplayPrice = (order: MerchantOrder) => {
    const pp = Number(order.payPrice);
    if (pp) return pp;
    return Number(order.orderPrice) || 0;
  };

  /** 卡片左下角的价格（设计图里实付左侧那个灰字价格）；字段口径同上，待接口定 */
  const getOriginPrice = (order: MerchantOrder) => Number(order.orderPrice) || 0;

  /** 支付倒计时（口径见 `utils/order-countdown.ts`，与订单详情页共用同一份实现） */
  const getOrderCountdown = useCallback(
    (order: MerchantOrder) => calcPayCountdown(order, now),
    [now],
  );

  const [refundTick, setRefundTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setRefundTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  /** 申请退款倒计时（靠每秒 tick 重算） */
  const getRefundCountdown = useCallback(
    (order: MerchantOrder) => calcRefundCountdown(order, Date.now()),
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
      fetchOrders();
    }
  }, [now, orders, getOrderCountdown, fetchOrders]);

  const handlePayOrder = useCallback(
    async (order: MerchantOrder) => {
      // mock 期间：直接算支付成功（待付款 → 待发货），不走微信支付
      if (USE_MOCK_ORDERS) {
        Taro.showToast({ title: '支付成功', icon: 'success' });
        applyMockChange(order.pkId, OrderStatus.TO_BE_SHIPPED);
        return;
      }

      Taro.showLoading({ title: '发起支付...', mask: true });
      try {
        const payResult = order.merchantId
          ? await orderApi.payOrder(order.pkId)
          : await orderApi.payOrderOnline(order.pkId);

        if (!payResult?.payParams) {
          throw new Error('支付信息获取失败');
        }

        await Taro.requestPayment({
          timeStamp: payResult.payParams.timeStamp,
          nonceStr: payResult.payParams.nonceStr,
          package: payResult.payParams.package,
          signType: payResult.payParams.signType as 'MD5' | 'HMAC-SHA256' | 'RSA',
          paySign: payResult.payParams.paySign,
        });

        Taro.hideLoading();
        Taro.showToast({ title: '支付成功', icon: 'success' });
        fetchOrders();
      } catch (err: any) {
        Taro.hideLoading();
        if (err?.errMsg?.includes('cancel')) {
          Taro.showToast({ title: '支付已取消', icon: 'none', duration: 1000 });
        } else {
          Taro.showToast({ title: err?.message || '支付失败', icon: 'none', duration: 1000 });
        }
      }
    },
    [applyMockChange, fetchOrders],
  );

  return {
    isFromCancelPay,
    activeTab,
    orders,
    loading,
    handleTabChange,
    handleGoMake,
    handleCancel,
    handleRefund,
    handleDelete,
    handleConfirmReceipt,
    handleViewLogistics,
    handlePayOrder,
    getOrderImage,
    getSpecParts: getOrderSpecParts,
    getDisplayPrice,
    getOriginPrice,
    getOrderCountdown,
    getRefundCountdown,
  };
}
