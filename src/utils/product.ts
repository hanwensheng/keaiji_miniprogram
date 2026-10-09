import { MAGNET_OPTIONS, PHONE_BRANDS } from '@/components/spec-drawer/phone-models';

/**
 * 规格行的**工艺文案**（占位）
 *
 * ⚠️ TODO(接口)：等「机型 × 磁吸 → 商品」的映射接上，这行从商品的工艺字段取
 * （老流程是 `SpecItem.intro`），到时删掉这个常量。
 */
export const CRAFT_TEXT_PLACEHOLDER = '双层精透';

/**
 * 按机型 id 找机型展示名（确认订单页、草稿箱卡片的标题用）
 *
 * 正常都从路由 / 设计快照里带着 `modelName`，这里只是兜底：查不到就原样返回 id
 * （宁可显示 id，也别显示空白）。
 */
export function findModelName(modelId: string): string {
  for (const brand of PHONE_BRANDS) {
    const hit = brand.models.find((model) => model.id === modelId);
    if (hit) return hit.name;
  }
  return modelId;
}

/** 规格行文案：「双层精透　有磁吸」（中间是全角空格 —— 设计图里就是分开的两段） */
export function buildSpecText(magnet: 'magnetic' | 'none'): string {
  const label = MAGNET_OPTIONS.find((option) => option.value === magnet)?.label ?? '';
  return `${CRAFT_TEXT_PLACEHOLDER}　${label}`;
}
