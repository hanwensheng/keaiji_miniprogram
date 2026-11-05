import Taro from '@tarojs/taro';
import { productApi } from '@/api/modules/product';
import type { BizPrintEffect } from '@/api/modules/product';
import { resolveMerchantId } from '@/utils/merchant';

/*
 * 模块说明：首页轮播 / 360° 3D 预览 / 规格抽屉（磁吸价格）/ 确认订单页**共用的「当前效果」**
 *
 * 📌 **2026-11-05 改口径**：效果改成**按商户查列表、取第一条**
 * （`POST /v1/bizPrintEffect/findAllBySearch` + `merchantId`）——
 * 每个商户配一个效果，不再是全局写死的那一条。
 * `merchantId` 来自扫码 scene（存 store/storage）或 `utils/merchant.ts` 的兜底常量。
 *
 * 各页面一律用 `loadSpecEffect()` 拿结果（内部带缓存 + 并发去重），**别再各自调接口**。
 */

/**
 * 缓存有效期：这段时间内重复进首页不再请求（用户 2026-10-29："重复加载还是不太好"）
 *
 * 轮播图 / 价格这类配置改一次用很久，而首页 `onShow` 很频繁（切 tab、从编辑页返回都会触发），
 * 每次进都打接口没意义。5 分钟内看到的是同一份数据，超过 5 分钟进入会重新拉最新。
 * 要更省就调大；要"每次都最新"就改成 0。
 *
 * ⚠️ 这里只是**时间戳比较**，没有任何定时器/轮询。
 */
export const SPEC_EFFECT_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * 这个效果是否**上架**（`isShow`：1 上架 / 0 下架）
 *
 * 用户 2026-10-30：下架就**不展示后续字段**（首页轮播图不显示、抽屉价格不显示、3D 不预览）。
 * 后端 `isShow` 实测是字符串 `"1"`，这里用 `String()` 兼容数字 1 / 字符串 "1"。
 */
export function isSpecEffectOnShelf(effect?: BizPrintEffect | null): boolean {
  return !!effect && String(effect.isShow) === '1';
}

/**
 * 各入口的下架拦截（统一收口）：返回 `false` = 已下架、**提示已经弹过**，调用方直接 return
 *
 * ⚠️ 接口失败（拿不到详情）时**放行** —— 不能因为商品接口挂了就不让用户用。
 * 用在草稿箱点卡片、编辑页 `useReady`、确认订单页「微信支付」这些"绕过规格抽屉"的入口。
 */
export async function confirmSpecOnShelf(): Promise<boolean> {
  const detail = await loadSpecEffect();
  if (!detail || isSpecEffectOnShelf(detail)) return true;

  Taro.showToast({ title: '商品已下架', icon: 'none' });
  return false;
}

/** 最近一次拿到的效果详情 */
let cachedEffect: BizPrintEffect | null = null;
/** 缓存对应的商户 id（换商户扫码后必须重新拉，不能复用别人的效果） */
let cachedMerchantId = '';
/** 上次成功拉取的时间戳（配合 `SPEC_EFFECT_MAX_AGE_MS` 判断是否过期） */
let fetchedAt = 0;
/** 请求中（并发去重：同一瞬间多个页面要也只发一次） */
let effectPromise: Promise<BizPrintEffect | null> | null = null;

/**
 * 取这条效果详情
 *
 * ⚠️ 必须走这里、不要各自调 `productApi.getPrintEffectById`：
 * 首页（轮播）和抽屉（磁吸价格）是同时挂载的，各调一次就会出现"刷新时接口走两遍"。
 *
 * @param maxAgeMs 允许用缓存的最长时间：不传 = 有缓存就用（抽屉 / 3D / 确认订单页走这条，0 请求）；
 *   首页传 `SPEC_EFFECT_MAX_AGE_MS`（过期才重新拉）；传 0 = 强制刷新。
 *   若此刻已有请求在飞，一律复用它，不会并发打两次。失败不缓存，下次进入重试。
 */
export function loadSpecEffect(
  maxAgeMs: number = Number.POSITIVE_INFINITY,
): Promise<BizPrintEffect | null> {
  // 商户变了（换扫码 / 首次拿到兜底 id）→ 旧缓存作废
  const merchantId = resolveMerchantId();
  const fresh =
    !!cachedEffect && cachedMerchantId === merchantId && Date.now() - fetchedAt <= maxAgeMs;
  if (fresh && cachedEffect) return Promise.resolve(cachedEffect);
  if (effectPromise) return effectPromise;

  const task = productApi
    .getPrintEffectList(merchantId)
    .then((list) => {
      // 每个商户配一个效果 → 取第一条
      const detail = Array.isArray(list) ? list[0] : null;
      cachedEffect = detail ?? null;
      cachedMerchantId = merchantId;
      fetchedAt = Date.now();
      return cachedEffect;
    })
    .catch(() => null)
    .then((result) => {
      effectPromise = null;
      return result;
    });

  effectPromise = task;
  return task;
}
