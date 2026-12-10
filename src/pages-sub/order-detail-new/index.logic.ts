import { useCallback, useEffect, useMemo, useState } from 'react';
import Taro from '@tarojs/taro';
import {
  orderApi,
  OrderStatus,
  isMiniProgramPayParams,
  pickExpressTraces,
  readPayParams,
} from '@/api/modules/order';
import type { OrdOrder, TraceItem } from '@/api/modules/order';
import { calcPayCountdown, calcRefundCountdown } from '@/utils/order-countdown';
import { goBackOrTab } from '@/utils/navigation';
import { getOrderSpecParts } from '@/utils/order-spec';
import { STATUS_TEXT_MAP, isVoucherOrder, parseOrderAmount } from '@/utils/order-status';
import { confirmPayResult } from '@/utils/order-pay-confirm';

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

/** 订单列表页（删除订单后栈底时的去处） */
const MY_ORDERS_PAGE_URL = '/pages-sub/my-orders-new/index';

/** 手机号脱敏：`13111111111` → `131****1111`（设计图就是脱敏展示） */
export function maskPhone(phone: string): string {
  if (!phone) return '';
  return phone.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2');
}

/**
 * 轨迹时间 → `MM-DD HH:mm`
 *
 * 物流接口现在给的是**时间戳**（10 位秒 / 13 位毫秒），也可能给 `2026-03-18 16:39:29`
 * 这种字符串 —— 原来只按空格切字符串，时间戳会被切成 `17730` 这类乱码（2026-11-11 用户报）。
 *
 * ⚠️ 字符串分支仍然手工切片，**不要用 `new Date('2026-03-18 16:39:29')`**：iOS(JSCore)
 * 不认这种带空格的格式，会拿到 Invalid Date。
 */
export function formatTraceTime(operationTime: string | number): string {
  const raw = String(operationTime ?? '').trim();
  if (!raw) return '';

  // 纯数字 = 时间戳（13 位毫秒；10 位按秒）
  if (/^\d{10,13}$/.test(raw)) {
    const timestamp = Number(raw);
    const date = new Date(raw.length > 10 ? timestamp : timestamp * 1000);

    if (!Number.isNaN(date.getTime())) {
      const pad = (value: number) => String(value).padStart(2, '0');
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
        date.getMinutes(),
      )}`;
    }
  }

  const [date, time] = raw.split(/[ T]/);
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

  /**
   * 拉订单详情（`GET /v1/ordOrder/findById/{pkId}`）
   *
   * @param withLoading 首屏才传 true；操作后的静默刷新**一定传 false** ——
   *   否则全局 loading 会把刚弹出的 toast 顶掉（小程序 showLoading / showToast 共用一个浮层）。
   */
  const fetchOrder = useCallback(
    async (withLoading = false) => {
      if (withLoading) Taro.showLoading({ title: '加载中...', mask: true });
      try {
        const data = await orderApi.findByIdOnline(pkId);
        setOrder(data);
      } catch {
        // 接口错误已由 request 统一提示
      } finally {
        if (withLoading) Taro.hideLoading();
      }
    },
    [pkId],
  );

  useEffect(() => {
    void fetchOrder(true);
  }, [fetchOrder]);

  /**
   * 从地址页改完收货信息回来 → 重新拉一次详情
   *
   * 地址页在 `from=order-detail` 模式下会调 `POST /v1/ordOrder/updateDeliveryInfo` 并
   * `trigger('order-detail:refresh')`（老详情页也是这么接的），这里跟着刷新地址卡。
   */
  useEffect(() => {
    const handler = () => void fetchOrder();
    Taro.eventCenter.on('order-detail:refresh', handler);
    return () => {
      Taro.eventCenter.off('order-detail:refresh', handler);
    };
  }, [fetchOrder]);

  const status = order ? Number(order.orderStatus) : -1;
  const hasLogistics = LOGISTICS_STATUSES.includes(status);

  /**
   * 物流轨迹（只有已发货的两种状态需要）
   *
   * 📌 2026-11-04 换成 `GET /v1/ordOrder/expressInfo/{pkId}`（按**订单主键**查，与 app 同一个接口）；
   * 老的 `/v1/bizOrder/getOrderTrace/{运单号}` 是查第三方物流，新订单用不了。
   */
  useEffect(() => {
    if (!order || !hasLogistics) return;
    orderApi
      .expressInfoOnline(order.pkId)
      .then((res) => setTraceList(pickExpressTraces(res)))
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
    const totalPrice = parseOrderAmount(order.orderPrice, 0);
    const freight = 0;
    const couponPrice = Math.abs(parseOrderAmount(order.couponPrice, 0));
    const payPrice = parseOrderAmount(order.payPrice, totalPrice);
    const discount = Math.max(0, Number((totalPrice + freight - payPrice).toFixed(2)));
    return { totalPrice, freight, couponPrice, payPrice, discount };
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
      Taro.showToast({ title: '已取消', icon: 'success', duration: 2000 });
      // 通知列表刷新（否则返回列表还是旧状态）
      Taro.eventCenter.trigger('orders:refresh');
      void fetchOrder();
    } catch {
      // 接口内部已展示错误
    }
  }, [order, fetchOrder]);

  /** 去支付（`POST /v1/ordOrder/pay/{id}` → `requestPayment`），成功后重拉详情 */
  const handlePay = useCallback(async () => {
    if (!order) return;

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
        void fetchOrder();
        return;
      }

      Taro.showToast({ title: '支付成功', icon: 'success', duration: 2000 });
      Taro.eventCenter.trigger('orders:refresh');
      void fetchOrder();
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
  }, [order, fetchOrder]);

  /** 申请退款 → 退款中（兑换码订单不可申请退款） */
  const handleRefund = useCallback(async () => {
    if (!order || isVoucherOrder(order)) return;
    const res = await Taro.showModal({ title: '提示', content: '确定申请退款吗？' });
    if (!res.confirm) return;

    try {
      await orderApi.refundOrdOrder(order.pkId);
      Taro.showToast({ title: '退款申请已提交', icon: 'success', duration: 2000 });
      Taro.eventCenter.trigger('orders:refresh');
      void fetchOrder();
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
      Taro.showToast({ title: '已确认收货', icon: 'success', duration: 2000 });
      Taro.eventCenter.trigger('orders:refresh');
      void fetchOrder();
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
    Taro.showToast({ title: '已删除', icon: 'success', duration: 2000 });
    Taro.eventCenter.trigger('orders:refresh');
    /**
     * 回列表：有上一页就是 `navigateBack`（行为不变）；
     * 外链 / path 直达详情（栈里只有本页）时 `navigateBack` 会静默失败、停在已删除的详情页，
     * 这里兜底落到订单列表页。
     */
    setTimeout(() => goBackOrTab(MY_ORDERS_PAGE_URL), 1000);
  }, [order]);

  /**
   * 修改收货地址（跳地址页，选中后由地址页调 `updateDeliveryInfo`，回来靠事件刷新）
   *
   * ⚠️ 后端限制：**收货地址仅可修改一次**（`addressUpdateNum` 记已改次数，`>= 1` 就不能再改）。
   * 与 app 一致：入口保持可见（待付款 / 待发货），点了再告诉用户为什么不行。
   */
  const handleEditAddress = useCallback(() => {
    if (!order) return;

    if ((Number(order.addressUpdateNum) || 0) >= 1) {
      Taro.showToast({ title: '收货地址仅可修改一次', icon: 'none' });
      return;
    }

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
