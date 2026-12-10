import { OrderStatus } from '@/api/modules/order';
import type { OrdOrder } from '@/api/modules/order';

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

/**
 * 是否**小程序订单**（订单上的 `merchantId` 有值）
 *
 * 用户 2026-11-16：`merchantId` **有值 = 小程序下的单**（正常展示，什么都不用处理）；
 * **没有值 = App 下的单** —— 订单列表卡片 / 详情页的**操作按钮全部隐藏**
 * （取消 / 支付 / 退款 / 确认收货 / 删除都回 App 操作），列表卡片顶部另加「App订单」标识。
 *
 * ⚠️ 详情页的「修改」收货地址**不受影响**（用户 2026-11-16："改地址不需要隐藏禁用"）。
 *
 * 兜底：`undefined` / `null` / 空串 / `'0'`（后端没关联商户时可能给 0）都算"没有值"。
 */
export function isMiniProgramOrder(order?: Pick<OrdOrder, 'merchantId'> | null): boolean {
  const merchantId = order?.merchantId;
  if (merchantId === null || merchantId === undefined) return false;

  const value = String(merchantId).trim();
  return !!value && value !== '0';
}

/**
 * 是否**兑换码订单**（`voucherId` 与 `voucherNo` 两个字段均有值、非 null、非空）
 *
 * 兑换码支付的订单不允许申请退款：订单列表卡片与订单详情页的「申请退款」按钮都隐藏；
 * 详情页无其它底部按钮时，`bottomActions` 返回 `null`，底栏及上方 1PX 分割线一并隐藏。
 */
export function isVoucherOrder(order?: Pick<OrdOrder, 'voucherId' | 'voucherNo'> | null): boolean {
  const voucherId = order?.voucherId;
  const voucherNo = order?.voucherNo;
  if (voucherId === null || voucherId === undefined) return false;
  if (voucherNo === null || voucherNo === undefined) return false;

  const idText = String(voucherId).trim();
  const noText = String(voucherNo).trim();
  return !!idText && idText !== '0' && !!noText;
}

/**
 * 解析订单金额字段：仅当字段为 `null` / `undefined` / 空串 / 非法数字时回退 `fallback`，
 * 明确保留 `0`（如 0 元兑换码订单的 `payPrice: 0` 不能误回退为 `orderPrice`）。
 */
export function parseOrderAmount(value: number | string | null | undefined, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string' && !value.trim()) return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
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
