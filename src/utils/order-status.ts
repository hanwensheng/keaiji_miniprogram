import { OrderStatus } from '@/api/modules/order';

/**
 * 状态码 → 展示文案（订单列表卡片 + 订单详情页导航标题共用一份）
 *
 * ⚠️ 已取消 / 已退款 / 已关闭 统一显示「交易取消」（用户 2026-10-10 的设计图口径：
 * 交易取消不单独开 tab，归在「全部」里）；待付款（老页叫「待支付」）。
 */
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

/** 卡片上的状态文字要高亮成红色（待付款 / 待发货 / 待收货） */
export const HIGHLIGHT_STATUSES = new Set<number>([
  OrderStatus.NOT_PAY,
  OrderStatus.TO_BE_SHIPPED,
  OrderStatus.TO_BE_RECEIVED,
]);
