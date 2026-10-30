import { MAGNET_LABELS } from '@/components/spec-drawer/phone-models';

/**
 * 规格行的**工艺文案**（占位）
 *
 * ⚠️ TODO(接口)：等「机型 × 磁吸 → 商品」的映射接上，这行从商品的工艺字段取
 * （老流程是 `SpecItem.intro`），到时删掉这个常量。
 */
export const CRAFT_TEXT_PLACEHOLDER = '双层精透';

/** 规格行文案：「双层精透　有磁吸」（中间是全角空格 —— 设计图里就是分开的两段） */
export function buildSpecText(magnet: 'magnetic' | 'none'): string {
  const label = MAGNET_LABELS[magnet] ?? '';
  return `${CRAFT_TEXT_PLACEHOLDER}　${label}`;
}
