import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { orderApi, OrderStatus } from '@/api/modules/order';
import type { MerchantOrder, OrderStatusValue } from '@/api/modules/order';
import { setLogisticsOrder } from '@/pages-sub/logistics-detail/index.logic';
import { openSpecDrawerOnTabBar } from '@/hooks/useSpecDrawer';
import { getMockOrders, USE_MOCK_ORDERS } from './mock-orders';
import type { OrderSpecFields } from './mock-orders';

/** 支付倒计时（分钟） */
export const PAY_DEADLINE_MINUTES = 15;

/** 申请退款倒计时（分钟） */
export const REFUND_DEADLINE_MINUTES = 30;

/** MM:SS 格式化 */
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** 状态码 → 展示文案（设计图口径：已取消 / 已退款 / 已关闭 统一显示「交易取消」） */
export const STATUS_TEXT_MAP: Record<number, string> = {
  [OrderStatus.NOT_PAY]: '待付款',
  [OrderStatus.TO_BE_SHIPPED]: '待发货',
  [OrderStatus.TO_BE_RECEIVED]: '待收货',
  [OrderStatus.COMPLETED]: '已完成',
  [OrderStatus.APPLY_REFUND]: '退款中',
  [OrderStatus.REFUNDED]: '交易取消',
  [OrderStatus.CANCELED]: '交易取消',
  [OrderStatus.CLOSED]: '交易取消',
  [OrderStatus.TO_BE_UPLOAD]: '待制作',
};

/** 高亮状态（红色文字） */
export const HIGHLIGHT_STATUSES = new Set<number>([
  OrderStatus.NOT_PAY,
  OrderStatus.TO_BE_SHIPPED,
  OrderStatus.TO_BE_RECEIVED,
]);

/**
 * Tab 定义：**只有 5 个**（设计图口径）。
 * 「交易取消」不单独开 tab（用户 2026-10-10：交易取消的订单归在「全部」里），
 * 所以老页面那三个 refunded / cancelled / closed tab 已去掉。
 */
export const TABS = [
  { key: 'all', label: '全部', orderStatus: undefined as number | undefined },
  { key: 'pending_payment', label: '待付款', orderStatus: OrderStatus.NOT_PAY },
  { key: 'pending_shipment', label: '待发货', orderStatus: OrderStatus.TO_BE_SHIPPED },
  { key: 'pending_receipt', label: '待收货', orderStatus: OrderStatus.TO_BE_RECEIVED },
  { key: 'completed', label: '已完成', orderStatus: OrderStatus.COMPLETED },
];

export function useMyOrdersNewLogic() {
  const [activeTab, setActiveTab] = useState<string>('all');
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // ⚠️ mock 期间记录本地改过的状态 / 删除的订单（接口通了这两行和 refreshMockOrders / applyMockChange 可一起删）
  const mockStatusRef = useRef<Record<number, OrderStatusValue>>({});
  const mockDeletedRef = useRef<Set<number>>(new Set());

  const currentOrderStatus = useMemo(
    () => TABS.find((t) => t.key === activeTab)?.orderStatus,
    [activeTab],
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
    setOrders(
      currentOrderStatus === undefined
        ? patched
        : patched.filter((order) => Number(order.orderStatus) === currentOrderStatus),
    );
  }, [currentOrderStatus]);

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
    // ⚠️ 接口不通期间走本地假数据（见 mock-orders.ts 的 USE_MOCK_ORDERS，改 false 即恢复真实请求）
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
      if (currentOrderStatus !== undefined) {
        params.orderStatus = currentOrderStatus;
      }
      const data = await orderApi.findAllBySearchOnline(params);
      setOrders(Array.isArray(data) ? data : []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [currentOrderStatus, refreshMockOrders]);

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
   * 规格行 = 「工艺 + 磁吸」两个字段（用户 2026-10-10：设计图是一行两段、中间 10px 间距）。
   * ⚠️ **接口待定**：这两个字段现在由 mock 提供（`mock-orders.ts` 的 `OrderSpecFields`）——
   * 真实接口给的是别的字段名时，只改这一处。
   */
  const getSpecParts = (order: MerchantOrder): string[] => {
    const extra = order as MerchantOrder & OrderSpecFields;
    return [extra.craftText, extra.magnetText].filter((text): text is string => !!text);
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

  const getOrderCountdown = useCallback(
    (order: MerchantOrder) => {
      if (!order.gmtCreate) return { remaining: 0, isExpired: true, text: '' };
      const maxSeconds = PAY_DEADLINE_MINUTES * 60;
      let deadline = new Date(order.gmtCreate).getTime() + maxSeconds * 1000;
      if (deadline > now + maxSeconds * 1000) {
        deadline = now + maxSeconds * 1000;
      }
      const remaining = Math.max(0, Math.floor((deadline - now) / 1000));
      return {
        remaining,
        isExpired: remaining <= 0,
        text: formatCountdown(remaining),
      };
    },
    [now],
  );

  /** 退款倒计时：用 deadlineRef 自减，避免 payTime 偏差和跨平台差异 */
  const refundDeadlineRef = useRef<Record<number, number>>({});

  const [refundTick, setRefundTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setRefundTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const getRefundCountdown = useCallback(
    (order: MerchantOrder) => {
      if (!order.payTime) return { remaining: 0, isExpired: true, text: '' };
      const maxSeconds = REFUND_DEADLINE_MINUTES * 60;
      if (!refundDeadlineRef.current[order.pkId]) {
        let deadline = new Date(order.payTime).getTime() + maxSeconds * 1000;
        if (deadline > Date.now() + maxSeconds * 1000) {
          deadline = Date.now() + maxSeconds * 1000;
        }
        refundDeadlineRef.current[order.pkId] = deadline;
      }
      const remaining = Math.max(
        0,
        Math.floor((refundDeadlineRef.current[order.pkId] - Date.now()) / 1000),
      );
      return {
        remaining,
        isExpired: remaining <= 0,
        text: formatCountdown(remaining),
      };
    },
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
    getSpecParts,
    getDisplayPrice,
    getOriginPrice,
    getOrderCountdown,
    getRefundCountdown,
  };
}
