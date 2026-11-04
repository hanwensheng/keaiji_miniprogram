/**
 * 将接口返回的毫米尺寸转为 cm 显示文本
 * 如 "85.0"x"40.0" -> "8.5*4cm"
 */
export function formatSizeLabel(width: string, height: string): string {
  return `${mmToCm(width)}*${mmToCm(height)}cm`;
}

/**
 * 毫米 -> 厘米文本。
 * 直接除以 10 会出现浮点误差（116.2 / 10 = 11.620000000000001），
 * 这里按 3 位小数收敛后再转数字，顺带去掉末尾多余的 0（8.500 -> 8.5、4.000 -> 4）。
 */
function mmToCm(value: string): string {
  return String(Number((parseFloat(value) / 10).toFixed(3)));
}

/**
 * 预计送达时间文案：后端给 `2026-10-16 12:00:00` → 「预计送达时间10月16日12:00前」
 *
 * 手工正则解析，**不要用 `new Date('2026-10-16 12:00:00')`**：iOS(JSCore) 不认这种带空格的格式，
 * 会得到 Invalid Date。月/日去掉前导零（7月21日），时分保持两位（09:00）；
 * 只给到日期（`2026-10-16`）时拼成「预计送达时间10月16日前」；
 * 已经是成品文案（如 mock 里的「预计 10月12日 24:00 前送达」）或解析不了时，原样返回。
 *
 * ⚠️ 新的订单接口（`ordOrder`）已经没有“预计送达”字段了，新页改用 `formatShipTime`；
 * 这个函数只留给不维护的老订单页（`pages-sub/my-orders`）。
 */
export function formatDeliveryPromise(value?: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';

  const matched = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2}))?/);
  if (!matched) return raw;

  const [, , month, day, hour, minute] = matched;
  const timeText = hour === undefined ? '' : `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  return `预计送达时间${Number(month)}月${Number(day)}日${timeText}前`;
}

/**
 * 发货时间文案：`2026-11-04 15:30:22` → `2026-11-04 15:30`
 *
 * 用户 2026-11-04：订单卡片的「发货信息」要显示 `deliveryTime`，
 * **精确到分钟、不要秒**。后端格式是 `yyyy-MM-dd HH:mm:ss`（也可能是 ISO 的 `T` 分隔）。
 * 解析不出来（空 / 异常）返回空串，由调用方决定兜底文案。
 */
export function formatShipTime(value?: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';

  const [date, time] = raw.split(/[ T]/);
  if (!time) return date;

  return `${date} ${time.slice(0, 5)}`;
}
