import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Taro from '@tarojs/taro';
import { orderApi, OrderStatus } from '@/api/modules/order';
import type { MerchantOrder } from '@/api/modules/order';
import { setLogisticsOrder } from '@/pages-sub/logistics-detail/index.logic';
import { SPEC_DRAWER_OPEN_EVENT } from '@/hooks/useSpecDrawer';

/** 支付倒计时（分钟） */
export const PAY_DEADLINE_MINUTES = 15;

/** 退款倒计时（分钟） */
export const REFUND_DEADLINE_MINUTES = 30;

/** MM:SS 格式化 */
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** 状态码 → 展示文案 */
export const STATUS_TEXT_MAP: Record<number, string> = {
  [OrderStatus.NOT_PAY]: '待支付',
  [OrderStatus.COMPLETED]: '已完成',
  [OrderStatus.REFUNDED]: '已退款',
  [OrderStatus.TO_BE_SHIPPED]: '待发货',
  [OrderStatus.TO_BE_RECEIVED]: '待收货',
  [OrderStatus.CANCELED]: '已取消',
  [OrderStatus.APPLY_REFUND]: '退款中',
  [OrderStatus.CLOSED]: '已关闭',
  [OrderStatus.TO_BE_UPLOAD]: '待制作',
};

/** 高亮状态（红色文字） */
export const HIGHLIGHT_STATUSES = new Set<number>([
  OrderStatus.NOT_PAY,
  OrderStatus.TO_BE_SHIPPED,
  OrderStatus.TO_BE_RECEIVED,
]);

/** Tab 定义：key 用于前端标识，orderStatus 传给后端 */
export const TABS = [
  { key: 'all', label: '全部', orderStatus: undefined as number | undefined },
  { key: 'pending_payment', label: '待支付', orderStatus: OrderStatus.NOT_PAY },
  { key: 'pending_shipment', label: '待发货', orderStatus: OrderStatus.TO_BE_SHIPPED },
  { key: 'pending_receipt', label: '待收货', orderStatus: OrderStatus.TO_BE_RECEIVED },
  { key: 'completed', label: '已完成', orderStatus: OrderStatus.COMPLETED },
  { key: 'refunded', label: '已退款', orderStatus: OrderStatus.REFUNDED },
  { key: 'cancelled', label: '已取消', orderStatus: OrderStatus.CANCELED },
  { key: 'closed', label: '已关闭', orderStatus: OrderStatus.CLOSED },
];

export function useMyOrdersLogic() {
  const isFromCancelPay = useMemo(() => {
    try {
      return Taro.getCurrentInstance()?.router?.params?.from === 'cancel-pay';
    } catch {
      return false;
    }
  }, []);

  const [activeTab, setActiveTab] = useState<string>('all');
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const currentOrderStatus = useMemo(
    () => TABS.find((t) => t.key === activeTab)?.orderStatus,
    [activeTab],
  );

  const fetchOrders = useCallback(async () => {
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
  }, [currentOrderStatus]);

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

  const handleGoMake = () => {
    // 切回首页（TabBar 下标 0），由首页打开它的规格抽屉
    Taro.eventCenter.trigger(SPEC_DRAWER_OPEN_EVENT, 0);
    Taro.switchTab({ url: '/pages/index/index' });
  };

  const handleCancel = async (pkId: number) => {
    const res = await Taro.showModal({ title: '提示', content: '确定取消该订单吗？' });
    if (!res.confirm) return;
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
    try {
      await orderApi.deleteByIdOnline(pkId);
      Taro.showToast({ title: '已删除', icon: 'success' });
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

  const isGroupOrder = (order: MerchantOrder) => order.goodsNum > 1;

  /** 默认用 payPrice，为空时回退 orderPrice（实付已含运费，不再单独加 deliveryPrice） */
  const getDisplayPrice = (order: MerchantOrder) => {
    const pp = Number(order.payPrice);
    if (pp) return pp;
    return Number(order.orderPrice) || 0;
  };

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
    [fetchOrders],
  );

  return {
    isFromCancelPay,
    activeTab,
    orders,
    loading,
    now,
    handleTabChange,
    handleGoMake,
    handleCancel,
    handleRefund,
    handleDelete,
    handleViewLogistics,
    handlePayOrder,
    getOrderImage,
    isGroupOrder,
    getDisplayPrice,
    getOrderCountdown,
    getRefundCountdown,
  };
}
