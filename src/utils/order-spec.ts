/**
 * 订单规格行 = 「工艺 + 磁吸」两段（设计图是一行两段、中间 10px 间距）。
 * 订单列表卡片与订单详情页共用（如 `云悬浮` + `有磁吸 / 无磁吸`）。
 *
 * 📌 2026-11-04 接 `/v1/ordOrder/*` 后改了字段来源：
 * - 工艺名 = `printEffectName`
 * - 磁吸 = `isRing`（1 有 / 0 无）
 * ⚠️ 老的 `craftText` / `magnetText` 只有 mock 数据里有，作为兜底保留（mock 关掉后就用不到）。
 */
export interface OrderSpecSource {
  printEffectName?: string;
  isRing?: number | string;
  /** @deprecated 只有 mock 数据提供 */
  craftText?: string;
  /** @deprecated 只有 mock 数据提供 */
  magnetText?: string;
}

export function getOrderSpecParts(order: OrderSpecSource): string[] {
  const craft = order.printEffectName || order.craftText;

  // `isRing` 后端示例里既可能是 1/0 也可能是字符串（"是否有磁环"），转不出来就不显示第二段
  const ringFlag = Number(order.isRing);
  const magnet = Number.isFinite(ringFlag)
    ? ringFlag === 1
      ? '有磁吸'
      : '无磁吸'
    : order.magnetText;

  return [craft, magnet].filter((text): text is string => !!text);
}
