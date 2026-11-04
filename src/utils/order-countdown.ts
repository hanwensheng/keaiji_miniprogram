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
 * 时间字符串 → 毫秒时间戳
 *
 * ⚠️ **iOS 的 JSCore 不认 `2026-11-04 11:52:58`（空格 + 短横线）**，会得到 `Invalid Date`；
 * 安卓认得 —— 所以这个坑**只在 iOS 上表现**：待付款的倒计时永远算成"已过期"，
 * 列表 / 详情里**「去支付」按钮直接不显示**（2026-11-04 排查 iOS 兼容时发现）。
 *
 * 处理：ISO（带 `T`）两端都认，原样交给 `new Date`；否则把 `-` 换成 `/`（`2026/11/04 11:52:58` 两端都认）。
 */
function toTimestamp(value?: string): number {
  const raw = (value || '').trim();
  if (!raw) return NaN;

  const normalized = raw.includes('T') ? raw : raw.replace(/-/g, '/');
  const time = new Date(normalized).getTime();
  return Number.isFinite(time) ? time : NaN;
}

/**
 * 每个「起算时间字符串」对应的 deadline（**第一次算完就固定**）
 *
 * ⚠️ 为什么要缓存：`deadline = min(起算时间 + N 分钟, now + N 分钟)` 这个夹取如果**每秒重算**，
 * 一旦后端给的 `gmtCreate` / `payTime` 比手机时间还晚（服务端时钟 / 时区偏差），
 * 每秒都会被夹到 `now + N 分钟` → **倒计时永远停在 15:00 / 30:00 不往下走**。
 * 老项目的列表页就是用一个 `refundDeadlineRef` 缓存 deadline（注释写的"避免 payTime 偏差和跨平台差异"），
 * 这里做同样的事，key 用「分钟数 + 起算时间字符串」，列表页和详情页共享同一份。
 */
const deadlineCache = new Map<string, number>();
const DEADLINE_CACHE_LIMIT = 200;

/** 起算时间 + N 分钟 → deadline（毫秒）；解析不出来返回 NaN */
function resolveDeadline(baseTime: string, minutes: number, now: number): number {
  const key = `${minutes}|${baseTime}`;
  const cached = deadlineCache.get(key);
  if (cached !== undefined) return cached;

  const base = toTimestamp(baseTime);
  if (!Number.isFinite(base)) return NaN;

  const maxMs = minutes * 60 * 1000;
  // 夹取上限：起算时间异常（在未来）时不至于显示一个巨大的剩余值
  const deadline = Math.min(base + maxMs, now + maxMs);

  // 简单防泄漏：超过上限整表清（订单量不大，够用）
  if (deadlineCache.size >= DEADLINE_CACHE_LIMIT) deadlineCache.clear();
  deadlineCache.set(key, deadline);
  return deadline;
}

/**
 * 起算时间 + N 分钟 → 剩余秒数
 *
 * 时间解析不出来（接口没给 / 格式异常）时按已过期处理，避免渲染出 `NaN:NaN`。
 */
function countdownFrom(baseTime: string, minutes: number, now: number): CountdownResult {
  const deadline = resolveDeadline(baseTime, minutes, now);
  if (!Number.isFinite(deadline)) return EXPIRED;

  const remaining = Math.max(0, Math.floor((deadline - now) / 1000));
  return { remaining, isExpired: remaining <= 0, text: formatCountdown(remaining) };
}

/** 待付款：`gmtCreate + 15 分钟` */
export function calcPayCountdown(order: { gmtCreate?: string }, now: number): CountdownResult {
  return countdownFrom(order.gmtCreate || '', PAY_DEADLINE_MINUTES, now);
}

/** 待发货：`payTime + 30 分钟`（申请退款的时限） */
export function calcRefundCountdown(order: { payTime?: string }, now: number): CountdownResult {
  return countdownFrom(order.payTime || '', REFUND_DEADLINE_MINUTES, now);
}
