import { create } from 'zustand';
import { productApi } from '@/api/modules/product';
import type { BizPrintEffect } from '@/api/modules/product';
import { DATA_CACHE_MAX_AGE_MS, loadSpecEffect } from '@/utils/spec-effect';
import {
  findDeviceBrandId,
  getDeviceIdentity,
  mapBrands,
  mapModels,
  type PhoneBrand,
  type PhoneModel,
} from './phone-models';

/**
 * 规格抽屉的数据层（品牌 / 型号 / 磁吸价格）
 *
 * - 首页与「我的」各渲染一份 `SpecDrawer`，它们共用这里（模块单例）；
 * - **进页面就预取**：品牌列表 + **本机品牌**的型号（识别不到本机品牌才用第一个）+ 效果详情（磁吸价格），
 *   其余品牌点到时再拉 —— 品牌多了也不会一进首页打一堆接口（用户 2026-10-29）；
 * - 型号按品牌缓存 `modelsByBrand`，切回来 / 重开抽屉都用缓存。
 *
 * ⚠️ **缓存带有效期**（`DATA_CACHE_MAX_AGE_MS`，与效果接口同一个值）：品牌 / 型号都记了拉取时间戳，
 * 超过就重新拉。判过期发生在**抽屉每次打开**（见 `spec-drawer/index.tsx`）+ `prefetch`，
 * 所以运营改了品牌/机型后不用重进小程序，开关一次抽屉就能拿到最新（用户 2026-11-12 要求）。
 *
 * ⚠️ 如果以后后端能在品牌接口里直接带型号（品牌 → 型号的二维结构），这里就可以退化成**一个请求**：
 * `loadBrands()` 拿到即齐，`ensureModels` 不再需要。
 */

interface PhoneCatalogState {
  brands: PhoneBrand[];
  /** 品牌列表是否已经请求过（成功即 true，哪怕返回空；失败保持 false 好让抽屉重试） */
  brandsLoaded: boolean;
  /** 品牌 id → 型号列表（有 key 就代表已请求过） */
  modelsByBrand: Record<string, PhoneModel[]>;
  /** 正在请求型号的品牌 id */
  pendingBrandIds: string[];
  /** 效果详情（磁吸价格来源；null = 还没拿到） */
  effect: BizPrintEffect | null;
  /** 拉品牌列表（失败允许下次重试） */
  loadBrands: () => Promise<void>;
  /** 保证某品牌的型号已在缓存里（已在请求中 / 已缓存时直接返回） */
  ensureModels: (brandId: string) => void;
  /** 拉效果详情（磁吸价格；已拿到就不再请求，失败下次重试） */
  loadEffect: () => Promise<void>;
  /** 进入页面时统一预取（幂等，只跑一次） */
  prefetch: () => void;
}

/** 品牌列表请求（同时只允许一个） */
let brandsPromise: Promise<void> | null = null;
/** 型号请求（按品牌去重） */
const modelPromises = new Map<string, Promise<void>>();
/** 预取是否已经启动过 */
let prefetchStarted = false;
/** 品牌列表最后一次成功拉取的时间戳（0 = 还没拉过） */
let brandsFetchedAt = 0;
/** 每个品牌的型号最后一次成功拉取的时间戳 */
const modelsFetchedAt: Record<string, number> = {};

/** 这个时间戳是否还在缓存有效期内（`DATA_CACHE_MAX_AGE_MS`，与效果接口同一个值） */
const isFresh = (at: number) => at > 0 && Date.now() - at <= DATA_CACHE_MAX_AGE_MS;

/**
 * 两次效果详情"是否等价"（只比抽屉真正用到的字段）
 *
 * 不做这一步的话，每次请求回来都是新对象 → 引用必然不同 → 每次都 setState 重渲染，
 * 即使价格一个数都没变（用户 2026-10-29 问"只有数据有变化才会换数据吗"）。
 */
function isSameEffect(prev: BizPrintEffect | null, next: BizPrintEffect): boolean {
  if (!prev) return false;

  return (
    String(prev.pkId) === String(next.pkId) &&
    // 上下架也会影响展示（下架后价格要撤掉），必须比进去
    String(prev.isShow) === String(next.isShow) &&
    String(prev.isRing) === String(next.isRing) &&
    Number(prev.goodsGuidePrice) === Number(next.goodsGuidePrice) &&
    Number(prev.ringGuidePrice) === Number(next.ringGuidePrice) &&
    // 磁环成本价（2026-11-16 起参与磁吸价计算）单独改也要换数据，否则价格不刷新
    // ⚠️ 后端可能不返回这个字段：缺省按 0 比，否则 `Number(undefined)` 是 NaN，永远不相等
    Number(prev.ringCostPrice ?? 0) === Number(next.ringCostPrice ?? 0) &&
    Number(prev.effectPrice) === Number(next.effectPrice)
  );
}

/** 请求某品牌的型号（缓存未过期 / 请求中则复用，不重复打接口） */
function requestModels(brandId: string): Promise<void> {
  const existing = modelPromises.get(brandId);
  if (existing) return existing;
  // 缓存还在有效期内就不请求：抽屉每次打开都会调 `ensureModels`，靠这里做过期刷新
  if (usePhoneCatalog.getState().modelsByBrand[brandId] && isFresh(modelsFetchedAt[brandId] ?? 0)) {
    return Promise.resolve();
  }

  usePhoneCatalog.setState((state) => ({
    pendingBrandIds: [...state.pendingBrandIds, brandId],
  }));

  const task = productApi
    .getModelListByBrand(brandId)
    .then((list) => {
      modelsFetchedAt[brandId] = Date.now();
      usePhoneCatalog.setState((state) => ({
        modelsByBrand: { ...state.modelsByBrand, [brandId]: mapModels(list) },
      }));
    })
    .catch(() => {})
    .then(() => {
      modelPromises.delete(brandId);
      usePhoneCatalog.setState((state) => ({
        pendingBrandIds: state.pendingBrandIds.filter((id) => id !== brandId),
      }));
    });

  modelPromises.set(brandId, task);
  return task;
}

export const usePhoneCatalog = create<PhoneCatalogState>((set, get) => ({
  brands: [],
  brandsLoaded: false,
  modelsByBrand: {},
  pendingBrandIds: [],
  effect: null,

  loadBrands: () => {
    if (brandsPromise) return brandsPromise;
    // 已拉到且还在有效期内 → 不请求（抽屉每次打开都会调，靠这里做过期刷新）
    if (get().brandsLoaded && isFresh(brandsFetchedAt)) return Promise.resolve();

    brandsPromise = productApi
      .getBrandList()
      .then((list) => {
        brandsFetchedAt = Date.now();
        set({ brands: mapBrands(list), brandsLoaded: true });
      })
      .catch(() => {
        // 失败不缓存，抽屉下次打开会再试一次（brandsLoaded 保持 false）
        brandsPromise = null;
      });
    return brandsPromise;
  },

  ensureModels: (brandId) => {
    if (!brandId) return;
    void requestModels(brandId);
  },

  loadEffect: () => {
    // 始终问 `utils/spec-effect` 的共享 loader 要"最近一次"：
    // 缓存没过期时同步返回（0 请求），过期了会自动重新拉（TTL 见 DATA_CACHE_MAX_AGE_MS），
    // 首页刷新拿到新值后也能同步进来
    return loadSpecEffect().then((detail) => {
      if (!detail) return;
      // 字段没变就不 set（避免无意义的重渲染 / 抽屉里价格闪一下）
      if (isSameEffect(get().effect, detail)) return;
      set({ effect: detail });
    });
  },

  prefetch: () => {
    if (prefetchStarted) return;
    prefetchStarted = true;

    void (async () => {
      await get().loadBrands();
      const list = get().brands;

      // 效果详情（磁吸价格）与品牌无关，跟型号一起发出去，互不阻塞
      const effectTask = get().loadEffect();

      if (!list.length) {
        // 品牌没拿到：允许下次进页面再预取（否则一直空着）
        prefetchStarted = false;
        await effectTask;
        return;
      }

      // 优先预取「本机品牌」（识别不出型号也能直接展开自己的品牌），否则第一个品牌；
      // 其余品牌点到再拉（见文件头说明）
      const deviceBrandId = findDeviceBrandId(list, getDeviceIdentity());
      await Promise.all([requestModels(deviceBrandId ?? list[0].id), effectTask]);
    })();
  },
}));

/**
 * 按机型 `pkId` 找**抽屉已缓存**的型号（编辑页取画布素材用）
 *
 * 用户 2026-10-30："首页抽屉型号所有数据都返回了，其实直接带过来就行" —— 型号列表接口
 * 已经把 `modelAppletDrawImg` / `modelImgList` / `modelRingImg` 一起返回，映射时存在
 * `PhoneModel.art` 里；编辑页从抽屉进来时这个缓存必定有（选机型必先展开该品牌）。
 *
 * ⚠️ 从草稿箱 / 「重新打开」进来时缓存里不一定有这个机型 → 返回 null，调用方改用
 * 设计快照里的 `art`（`DesignPreviewData.art`）。
 */
export function findCachedPhoneModel(modelId?: string | null): PhoneModel | null {
  if (!modelId) return null;

  const { modelsByBrand } = usePhoneCatalog.getState();
  for (const list of Object.values(modelsByBrand)) {
    const hit = list.find((model) => model.id === modelId);
    if (hit) return hit;
  }
  return null;
}
