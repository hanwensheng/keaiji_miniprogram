import { useAppStore } from '@/store';

/**
 * 兜底商户 id（用户 2026-11-05：\"没扫码进来的我会给你一个固定的 id 写死在页面\"）
 *
 * ⚠️ 现在先用 **`370006145334046722`**（原来 `order-confirm-new` 里那个测试商户），
 * 等用户给正式固定值后**只改这一处** —— 效果查询、下单、图片上传都用 `resolveMerchantId()`，
 * 保证三处商户 id 一致（否则会出现\"效果按 A 商户查、订单按 B 商户建\"）。
 */
export const DEFAULT_MERCHANT_ID = '370006145334046722';

/**
 * 当前生效的商户 id
 *
 * 优先级：**store（扫码存下来的）→ 兜底常量**。
 * store 的值来自 `merchantContext` storage，只有**退出登录**或**清缓存**才会失效
 * （见 `store/index.ts` 的 `setMerchantContext` / `logout`）。
 */
export function resolveMerchantId(): string {
  return useAppStore.getState().merchantId || DEFAULT_MERCHANT_ID;
}

/**
 * 扫码 `scene` → 商户 id
 *
 * 小程序码的 `scene` 是 `encodeURIComponent` 过的（`pages/index/index?scene=xxx`），
 * 用户 2026-11-05：\"scene 后面就是商户 id\" → 解码后整串就是 id。
 * 解码失败（异常字符）时退回原串，不让首页白屏。
 */
export function parseSceneMerchantId(scene?: string): string {
  if (!scene) return '';

  let decoded = scene;
  try {
    decoded = decodeURIComponent(scene);
  } catch {
    // 解码失败就用原串
  }

  return decoded.trim();
}

/**
 * 首页 `onLoad` 调：**有 scene 就替换保存**，没有就什么都不做（用兜底）
 *
 * 存进 store 的同时会写 `merchantContext` storage（见 `setMerchantContext`），
 * 后续下单 / 上传图片 / 效果查询都用同一个商户 id。
 */
export function applySceneMerchant(scene?: string): void {
  const merchantId = parseSceneMerchantId(scene);
  if (!merchantId) return;

  useAppStore.getState().setMerchantContext({ merchantId });
}
