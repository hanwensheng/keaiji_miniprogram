import type { MerchantOrder } from '@/api/modules/order';

/**
 * 订单的支付 / 退款倒计时（订单列表页与订单详情页共用一份口径）
 *
 * ⚠️ 倒计时数字上的两个坑（2026-10-10 都踩过，见 `CLAUDE.md` 第 18 节）：
 * 渲染时必须**逐字符定宽**（比例字体下每个数字宽度不同，整段居中会左右微动），
 * 且承载它的 inline-block **不能加 `overflow: hidden`**（基线会变成盒子底边、文字被抬高）。
 */

/** 支付倒计时（分钟） */
export const PAY_DEADLINE_MINUTES = 15;

/** 申请退款倒计时（分钟） */
export const REFUND_DEADLINE_MINUTES = 30;

export interface CountdownResult {
  /** 剩余秒数 */
  remaining: number;
  isExpired: boolean;
  /** `MM:SS`（位数固定，配合逐字符定宽渲染） */
  text: string;
}

/** 过期 / 时间字段不可用时的统一返回值 */
const EXPIRED: CountdownResult = { remaining: 0, isExpired: true, text: '' };

/** MM:SS 格式化 */
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 起算时间 + N 分钟 → 剩余秒数。
 * 不允许超过「现在 + N 分钟」（时间字段异常时不至于显示一个巨大的剩余值）；
 * 时间字符串解析不出来（iOS 不认 `YYYY-MM-DD HH:mm:ss`）时按已过期处理，避免渲染出 `NaN:NaN`。
 */
function countdownFrom(baseTime: string, minutes: number, now: number): CountdownResult {
  const base = new Date(baseTime).getTime();
  if (!baseTime || !Number.isFinite(base)) return EXPIRED;

  const maxSeconds = minutes * 60;
  let deadline = base + maxSeconds * 1000;
  if (deadline > now + maxSeconds * 1000) {
    deadline = now + maxSeconds * 1000;
  }
  const remaining = Math.max(0, Math.floor((deadline - now) / 1000));
  return { remaining, isExpired: remaining <= 0, text: formatCountdown(remaining) };
}

/** 待付款：`gmtCreate + 15 分钟` */
export function calcPayCountdown(order: MerchantOrder, now: number): CountdownResult {
  return countdownFrom(order.gmtCreate, PAY_DEADLINE_MINUTES, now);
}

/** 待发货：`payTime + 30 分钟`（申请退款的时限） */
export function calcRefundCountdown(order: MerchantOrder, now: number): CountdownResult {
  return countdownFrom(order.payTime, REFUND_DEADLINE_MINUTES, now);
}
