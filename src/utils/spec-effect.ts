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
 * 接口数据缓存有效期：这段时间内重复进入不再请求（用户 2026-10-29："重复加载还是不太好"）
 *
 * **效果详情 / 品牌 / 型号**三个接口共用这一个值（品牌型号在 `spec-drawer/catalog.ts` 里用）。
 * 轮播图 / 价格 / 机型这类配置改一次用很久，而首页 `onShow` / 抽屉每次打开都很频繁，
 * 每次进都打接口没意义。这段时间内看到的是同一份数据，超过就重新拉最新。
 * 要更省就调大；要"每次都最新"就改成 0。
 *
 * 📌 **2026-11-12：5 分钟 → 30 秒（测试用）** —— 用户要验证"过期之后真的会刷新"。
 * ⚠️ 只是**时间戳比较**，没有任何定时器/轮询 —— 刷新发生在下一次调用（进首页 / 开抽屉 / 进 3D 页）。
 * ⚠️ **测试完记得调回分钟级**（30 秒会让每次切回首页 / 开抽屉都可能打接口）。
 */
export const DATA_CACHE_MAX_AGE_MS = 30 * 1000;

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
/** 上次成功拉取的时间戳（配合 `DATA_CACHE_MAX_AGE_MS` 判断是否过期） */
let fetchedAt = 0;
/** 请求中（并发去重：同一瞬间多个页面要也只发一次） */
let effectPromise: Promise<BizPrintEffect | null> | null = null;

/**
 * 取这条效果详情
 *
 * ⚠️ 必须走这里、不要各自调 `productApi.getPrintEffectById`：
 * 首页（轮播）和抽屉（磁吸价格）是同时挂载的，各调一次就会出现"刷新时接口走两遍"。
 *
 * @param maxAgeMs 允许用缓存的最长时间，**默认 `DATA_CACHE_MAX_AGE_MS`**（过期才重新拉）；
 *   传 0 = 强制刷新；传 `Infinity` = 有缓存就一直用。
 *   若此刻已有请求在飞，一律复用它，不会并发打两次。失败不缓存，下次进入重试。
 *
 * ⚠️ **2026-11-12 默认值从 `Infinity` 改成 TTL**：原来只有首页传 TTL，抽屉 / 3D / 确认订单页
 * 一律"有缓存就用"，于是**停在首页不动、过很久再开抽屉读到的还是旧价格**（用户报"没刷新"）。
 * 现在所有入口都按同一份时间戳判过期，过期后第一次打开就会拉最新。
 */
export function loadSpecEffect(
  maxAgeMs: number = DATA_CACHE_MAX_AGE_MS,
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
