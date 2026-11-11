import { OrderStatus } from '@/api/modules/order';

/**
 * 状态码 → 展示文案（订单列表卡片 + 订单详情页导航标题共用一份）
 *
 * ⚠️ **逐个状态直译**（用户 2026-11-04：“不能无脑都叫交易取消了，得改成跟随接口状态来的
 * 已取消、已退款、已关闭”）—— 原来把 已取消 / 已退款 / 已关闭 统一显示成「交易取消」的
 * 口径**已废弃**。待付款（老页叫「待支付」）。
 *
 * 📌 后端以后如果新增状态值，在这里补一条；`getStatusText()` 对未知状态有兜底。
 */
export const STATUS_TEXT_MAP: Record<number, string> = {
  [OrderStatus.NOT_PAY]: '待付款',
  [OrderStatus.TO_BE_SHIPPED]: '待发货',
  [OrderStatus.TO_BE_RECEIVED]: '待收货',
  [OrderStatus.COMPLETED]: '已完成',
  [OrderStatus.APPLY_REFUND]: '退款中',
  [OrderStatus.REFUNDED]: '已退款',
  [OrderStatus.CANCELED]: '已取消',
  [OrderStatus.CLOSED]: '交易关闭',
  [OrderStatus.TO_BE_UPLOAD]: '待制作',
};

/**
 * 取状态文案（未知状态兜底 `'-'`，避免卡片上出现空白）
 *
 * ⚠️ 后端状态枚举还没定稿（用户 2026-11-04：“我后续给你接口”）→ 列表 / 详情页统一走这里，
 * 别直接 `STATUS_TEXT_MAP[status]`。
 */
export function getStatusText(status: number | string): string {
  return STATUS_TEXT_MAP[Number(status)] ?? '-';
}

/** 卡片上的状态文字要高亮成红色（待付款 / 待发货 / 待收货） */
export const HIGHLIGHT_STATUSES = new Set<number>([
  OrderStatus.NOT_PAY,
  OrderStatus.TO_BE_SHIPPED,
  OrderStatus.TO_BE_RECEIVED,
]);

/**
 * 「确认收货」按钮是否展示（**待收货**状态，列表卡片 + 详情页底栏共用这一个开关）
 *
 * 用户 2026-11-11：确认收货按钮先隐藏 → 改 `true` 恢复（按钮代码都留着，接口
 * `confirmReceiptOrdOrder` 与 `handleConfirmReceipt` 也没删）。
 * ⚠️ 标 `boolean` 避免 TS 把值窄化成字面量 `false`，导致条件分支被判成不可达。
 */
export const SHOW_CONFIRM_RECEIPT_ACTION: boolean = false;
