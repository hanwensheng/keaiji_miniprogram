import type { MerchantOrder } from '@/api/modules/order';

/**
 * ⚠️ **接口待定**：订单规格行的「工艺 + 磁吸」两个字段（用户 2026-10-10 定的展示口径）。
 * 现在只有 mock 数据提供（`@/mocks/orders.ts`）；真实接口给的是别的字段名时，
 * 只改这里 + mock 的构造即可，页面不用动。
 */
export interface OrderSpecFields {
  craftText?: string;
  magnetText?: string;
}

/**
 * 规格行 = 「工艺 + 磁吸」两段（设计图是一行两段、中间 10px 间距）。
 * 订单列表卡片与订单详情页共用（`双层精透` + `有磁吸 / 无磁吸`）。
 */
export function getOrderSpecParts(order: MerchantOrder): string[] {
  const extra = order as MerchantOrder & OrderSpecFields;
  return [extra.craftText, extra.magnetText].filter((text): text is string => !!text);
}
