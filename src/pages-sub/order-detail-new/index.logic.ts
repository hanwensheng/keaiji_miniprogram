import { useCallback, useEffect, useMemo, useState } from 'react';
import Taro from '@tarojs/taro';
import { orderApi, OrderStatus } from '@/api/modules/order';
import type { OrdOrder, TraceItem } from '@/api/modules/order';
import { calcPayCountdown, calcRefundCountdown } from '@/utils/order-countdown';
import { getOrderSpecParts } from '@/utils/order-spec';
import { STATUS_TEXT_MAP } from '@/utils/order-status';

/**
 * 订单详情（新版 `pages-sub/order-detail-new`，用户 2026-10-10 的设计图）
 *
 * - 结构：物流 + 地址卡 → 商品 + 价格明细 + 订单信息卡 → 底部按钮（按状态变）
 * - **物流信息并入本页**：老的独立页 `pages-sub/logistics-detail` 不再需要（用户 2026-10-10：
 *   "物流信息页面没有了，提到订单详情页面了"）
 * - 数据：`GET /v1/ordOrder/findById/{pkId}`（2026-11-04 接，mock 已下线）
 */

/** 只有这两种状态才展示物流卡（都已发货） */
const LOGISTICS_STATUSES: number[] = [OrderStatus.TO_BE_RECEIVED, OrderStatus.COMPLETED];

/** 手机号脱敏：`13111111111` → `131****1111`（设计图就是脱敏展示） */
export function maskPhone(phone: string): string {
  if (!phone) return '';
  return phone.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2');
}

/** 轨迹时间：`2026-03-18 16:39:29` → `07-08 20:34` */
export function formatTraceTime(operationTime: string): string {
  const [date, time] = operationTime.split(' ');
  return `${date ? date.slice(5) : ''} ${time ? time.slice(0, 5) : ''}`.trim();
}

export function useOrderDetailNewLogic() {
  const pkId = useMemo(() => {
    try {
      return Taro.getCurrentInstance()?.router?.params?.pkId ?? '';
    } catch {
      return '';
    }
  }, []);

  const [order, setOrder] = useState<OrdOrder | null>(null);
  const [traceList, setTraceList] = useState<TraceItem[]>([]);
  /** 物流卡的「展开更多物流明细」（默认只显示前 2 条） */
  const [traceExpanded, setTraceExpanded] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  /** 拉订单详情（`GET /v1/ordOrder/findById/{pkId}`） */
  const fetchOrder = useCallback(() => {
    orderApi
      .findByIdOnline(pkId)
      .then(setOrder)
      .catch(() => {});
  }, [pkId]);

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  const status = order ? Number(order.orderStatus) : -1;
  const hasLogistics = LOGISTICS_STATUSES.includes(status);

  /** 物流轨迹（只有已发货的两种状态需要） */
  useEffect(() => {
    if (!order || !hasLogistics) return;
    if (!order.trackingNumber) return;
    orderApi
      .getOrderTrace(order.trackingNumber)
      .then((res) => setTraceList(Array.isArray(res) ? res : []))
      .catch(() => {});
  }, [order, hasLogistics]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  /** 导航标题 = 状态文案（设计图：待付款 / 待发货 / …） */
  const navTitle = useMemo(
    () => (order ? STATUS_TEXT_MAP[status] || '订单详情' : '订单详情'),
    [order, status],
  );

  const payCountdown = useMemo(() => (order ? calcPayCountdown(order, now) : null), [order, now]);
  const refundCountdown = useMemo(
    () => (order ? calcRefundCountdown(order, now) : null),
    [order, now],
  );

  /**
   * 价格口径：总价 = orderPrice、实付 = payPrice（为空回退 orderPrice）、优惠 = 总价 + 运费 − 实付
   *
   * ⚠️ 运费：新接口（`ordOrder`）**没有运费字段**（目前全站包邮）→ 固定 0。
   */
  const priceInfo = useMemo(() => {
    if (!order) return null;
    const totalPrice = Number(order.orderPrice) || 0;
    const freight = 0;
    const payPrice = Number(order.payPrice) || totalPrice;
    const discount = Math.max(0, Number((totalPrice + freight - payPrice).toFixed(2)));
    return { totalPrice, freight, payPrice, discount };
  }, [order]);

  const specParts = useMemo(() => (order ? getOrderSpecParts(order) : []), [order]);

  /**
   * 收货地址是否"默认"（设计图里姓名后面那个「默认」标签）
   *
   * ⚠️ 新接口（`ordOrder`）**没有这个字段**，订单里只是地址快照 → 只有后端明确给了 `true` 才显示。
   * （老写法是 `!== false`，字段不存在时会被判成"是默认"，导致每条订单都顶着「默认」标签。）
   */
  const isDefaultAddress = useMemo(
    () => (order as (OrdOrder & { addressIsDefault?: boolean }) | null)?.addressIsDefault === true,
    [order],
  );

  const handleCopy = useCallback((text: string, tip: string) => {
    if (!text) return;
    Taro.setClipboardData({
      data: text,
      success: () => Taro.showToast({ title: tip, icon: 'none' }),
    });
  }, []);

  /** 取消订单 → 已取消 */
  const handleCancel = useCallback(async () => {
    if (!order) return;
    const res = await Taro.showModal({ title: '提示', content: '确定取消该订单吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.cancelOrdOrder(order.pkId);
      Taro.showToast({ title: '已取消', icon: 'success' });
      // 通知列表刷新（否则返回列表还是旧状态）
      Taro.eventCenter.trigger('orders:refresh');
      fetchOrder();
    } catch {
      // 接口内部已展示错误
    }
  }, [order, fetchOrder]);

  /** 去支付（`POST /v1/ordOrder/pay/{id}` → `requestPayment`），成功后重拉详情 */
  const handlePay = useCallback(async () => {
    if (!order) return;

    Taro.showLoading({ title: '发起支付...', mask: true });
    try {
      // 新订单统一走 `/v1/ordOrder/pay/{id}`
      const payResult = await orderApi.payOrderOnline(order.pkId);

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
      Taro.eventCenter.trigger('orders:refresh');
      fetchOrder();
    } catch (err: any) {
      Taro.hideLoading();
      if (err?.errMsg?.includes('cancel')) {
        Taro.showToast({ title: '支付已取消', icon: 'none', duration: 1000 });
      } else {
        Taro.showToast({ title: err?.message || '支付失败', icon: 'none', duration: 1000 });
      }
    }
  }, [order, fetchOrder]);

  /** 申请退款 → 退款中 */
  const handleRefund = useCallback(async () => {
    if (!order) return;
    const res = await Taro.showModal({ title: '提示', content: '确定申请退款吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.refundOrdOrder(order.pkId);
      Taro.showToast({ title: '退款申请已提交', icon: 'success' });
      Taro.eventCenter.trigger('orders:refresh');
      fetchOrder();
    } catch {
      // 接口内部已展示错误
    }
  }, [order, fetchOrder]);

  /** 确认收货 → 已完成 */
  const handleConfirmReceipt = useCallback(async () => {
    if (!order) return;
    const res = await Taro.showModal({ title: '提示', content: '确认已收到货吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.confirmReceiptOrdOrder(order.pkId);
      Taro.showToast({ title: '已确认收货', icon: 'success' });
      Taro.eventCenter.trigger('orders:refresh');
      fetchOrder();
    } catch {
      // 接口内部已展示错误
    }
  }, [order, fetchOrder]);

  /** 删除订单 → 返回列表 */
  const handleDelete = useCallback(async () => {
    if (!order) return;
    const res = await Taro.showModal({ title: '提示', content: '确定删除该订单吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.deleteOrdOrder(order.pkId);
    } catch {
      return; // 接口内部已展示错误
    }
    Taro.showToast({ title: '已删除', icon: 'success' });
    Taro.eventCenter.trigger('orders:refresh');
    setTimeout(() => Taro.navigateBack().catch(() => {}), 600);
  }, [order]);

  /** 修改收货地址（沿用老流程：跳地址页选完回来刷新） */
  const handleEditAddress = useCallback(() => {
    if (!order) return;
    Taro.navigateTo({
      url: `/pages-sub/address/index?from=order-detail&orderId=${order.pkId}&selectable=1`,
    });
  }, [order]);

  const toggleTrace = useCallback(() => setTraceExpanded((prev) => !prev), []);

  return {
    order,
    navTitle,
    status,
    hasLogistics,
    traceList,
    traceExpanded,
    toggleTrace,
    payCountdown,
    refundCountdown,
    priceInfo,
    specParts,
    isDefaultAddress,
    handleCopy,
    handleCancel,
    handlePay,
    handleRefund,
    handleConfirmReceipt,
    handleDelete,
    handleEditAddress,
  };
}
