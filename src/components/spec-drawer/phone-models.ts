import Taro from '@tarojs/taro';
import type { BizBrand, BizModel, BizPrintEffect } from '@/api/modules/product';
import { buildModelArt } from '@/components/design-stage/model-art';
import type { ModelArt } from '@/components/design-stage/model-art';

/** 磁吸类型（默认无磁吸） */
export type MagnetType = 'none' | 'magnetic';

/** 抽屉左侧的品牌分类（由品牌接口映射，`id` = 后端 `pkId` 字符串化） */
export interface PhoneBrand {
  id: string;
  name: string;
}

/** 抽屉右侧的机型（由型号接口映射，`id` = 后端 `pkId` 字符串化） */
export interface PhoneModel {
  id: string;
  name: string;
  /** 机型识别别名 / 内部代号（后台配置，如 `ALN-AL00`），只用于本机识别，不展示 */
  aliases: string[];
  /**
   * 所属品牌 id / 名称（下单必填 `brandId` / `brandName`）
   *
   * 型号接口里本来就有 `brandId` / `brandName`，映射时一起带过来 —— 设计快照里缺品牌时
   * （老快照、草稿恢复）可以用它兜底，见 `order-confirm-new` 的 `resolveOrderBrand`。
   */
  brandId?: string;
  brandName?: string;
  /**
   * 画布素材（线稿图 / 空态底图 / 磁环图）—— 用户 2026-10-30：**型号列表接口已经返回了，
   * 抽屉选完直接带进编辑页**，不要再单独请求机型详情。
   *
   * 宽高此时还是 0，编辑页先用 `measureModelArt` 量（`getImageInfo` + alpha 圆角）再渲染画布。
   */
  art: ModelArt;
}

/** 抽屉「去制作」时交给调用方的选择结果 */
export interface SpecSelection {
  brandId: string;
  brandName: string;
  modelId: string;
  modelName: string;
  magnet: MagnetType;
}

export interface MagnetOption {
  value: MagnetType;
  label: string;
  desc: string;
  /** 价格（来自效果接口；未加载时为 undefined = 显示 `--`） */
  price?: number;
  /** 卡片右下角标签（如「95%用户选择」），无则不渲染 */
  tag?: string;
}

/** 磁吸文案（确认订单页的规格行、抽屉卡片共用这一份） */
export const MAGNET_LABELS: Record<MagnetType, string> = {
  none: '无磁吸',
  magnetic: '有磁吸',
};

/** 磁吸卡片的文案（价格由 `buildMagnetOptions()` 从效果接口算，别在这里写死） */
const MAGNET_BASE_OPTIONS: MagnetOption[] = [
  { value: 'none', label: MAGNET_LABELS.none, desc: '效果更好看', tag: '95%用户选择' },
  { value: 'magnetic', label: MAGNET_LABELS.magnetic, desc: '充电更便捷' },
];

/** 价格字段转数字（`0.00` / `"15"` / null 都能吃；非法返回 undefined） */
function toPrice(value: unknown): number | undefined {
  const price = Number(value);
  return Number.isFinite(price) ? price : undefined;
}

/**
 * 这个工艺是否带磁环（`isRing=1` 才有磁吸）
 *
 * ⚠️ 没有磁环时**整块「磁吸」都要隐藏**（只留型号），价格也不能加磁环价（用户 2026-10-29）。
 * 效果还没拿到 → 先按「有磁吸」展示（数据回来若是不支持再整块隐藏）。
 */
export function supportsMagnet(effect?: BizPrintEffect | null): boolean {
  if (!effect) return true;
  return String(effect.isRing) === '1';
}

/**
 * 用效果详情算磁吸卡片
 *
 * - 无磁吸价 = `goodsGuidePrice`（小程序价，兜底 `effectPrice`）
 * - 有磁吸价 = 小程序价 + `ringGuidePrice`（磁环价）
 * - `isRing` 不是 1 → 只留「无磁吸」（区块本身由 `supportsMagnet` 决定隐藏）
 * - 效果还没拿到 → 两张卡都先展示、价格显示 `--`
 */
export function buildMagnetOptions(effect?: BizPrintEffect | null): MagnetOption[] {
  if (!effect) return MAGNET_BASE_OPTIONS;

  const guidePrice = toPrice(effect.goodsGuidePrice) ?? toPrice(effect.effectPrice) ?? 0;
  const ringPrice = toPrice(effect.ringGuidePrice) ?? 0;
  const canRing = supportsMagnet(effect);

  return MAGNET_BASE_OPTIONS.filter((item) => canRing || item.value === 'none').map((item) => ({
    ...item,
    price: item.value === 'magnetic' && canRing ? guidePrice + ringPrice : guidePrice,
  }));
}

/** 接口品牌 → 抽屉品牌；缺 `pkId` / `brandName` 的脏数据返回 null */
function toPhoneBrand(brand: BizBrand): PhoneBrand | null {
  const id = brand?.pkId != null ? String(brand.pkId) : '';
  const name = (brand?.brandName || '').trim();
  return id && name ? { id, name } : null;
}

/**
 * 解析型号的「识别别名」：后端可能给 `modelAlias`（逗号分隔字符串 / 数组），
 * 也可能用 `modelCode` / `alias` / `aliases` 这类名字 —— 都兼容，读不到就是空数组。
 */
function readModelAliases(model: BizModel): string[] {
  const raw: unknown =
    (model as any)?.modelAlias ??
    (model as any)?.modelCode ??
    (model as any)?.alias ??
    (model as any)?.aliases;

  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    // 后台约定：多个别名用逗号分隔（**中英文逗号都兼容**），实测还有中文顿号的情况；
    // ⚠️ 不要按空格拆 —— 别名可能本身带空格（如 `Mate 60 Pro`），拆碎就匹配不上了
    return raw
      .split(/[,，;；|、\n\r]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

/** 接口型号 → 抽屉型号；缺 `pkId` / `modelName` 的脏数据返回 null */
function toPhoneModel(model: BizModel): PhoneModel | null {
  const id = model?.pkId != null ? String(model.pkId) : '';
  const name = (model?.modelName || '').trim();
  return id && name
    ? {
        id,
        name,
        aliases: readModelAliases(model),
        art: buildModelArt(model),
        brandId: model.brandId != null ? String(model.brandId) : '',
        brandName: model.brandName ?? '',
      }
    : null;
}

/** 品牌接口返回 → 抽屉左侧列表（展示顺序即接口返回顺序，不做二次排序 / 过滤） */
export function mapBrands(list?: BizBrand[] | null): PhoneBrand[] {
  return (list || []).map(toPhoneBrand).filter((item): item is PhoneBrand => !!item);
}

/** 型号接口返回 → 抽屉右侧列表（同上，接口给什么展示什么） */
export function mapModels(list?: BizModel[] | null): PhoneModel[] {
  return (list || []).map(toPhoneModel).filter((item): item is PhoneModel => !!item);
}

/* ------------------------------ 本机机型识别 ------------------------------ */

/**
 * 本机设备身份（小程序能拿到的就这两样）
 *
 * - iOS：`brand` = `iPhone`，`model` = 营销名（`iPhone 17 Pro`）
 * - Android：`brand` = `HUAWEI` / `Xiaomi`…，`model` = **多半是内部代号**（`ALN-AL00`）
 *   （app 那边额外能拿到 `ro.product.device` / `getProduct()`，小程序只有 `model`）
 */
export interface DeviceIdentity {
  brand: string;
  model: string;
}

/** 品牌 key：本项目目前只做苹果、华为，其余一律 other（不参与识别） */
type DeviceBrandKey = 'apple' | 'huawei' | 'other';

/**
 * 品牌关键词（系统 `brand` 与目录品牌名都按**包含**匹配，兼容「华为手机」「HUAWEI(华为)」这类写法）
 * ⚠️ 本项目只做苹果、华为；荣耀 / 小米 / vivo… 一律归 other，不参与识别。
 */
const BRAND_KEYWORDS: { key: DeviceBrandKey; keywords: string[] }[] = [
  { key: 'apple', keywords: ['apple', 'iphone', 'ipad', '苹果'] },
  { key: 'huawei', keywords: ['huawei', '华为'] },
];

/**
 * 型号名前面可能带的品牌前缀（匹配前一律去掉，`HUAWEI Mate 80` → `mate80`）
 *
 * ⚠️ 不按品牌过滤：开发者工具的 `brand` 是 `devtools`、部分 ROM 也给不准，
 * 而型号名本身经常自带品牌（`HUAWEI Mate 80` / `iPhone 17 Pro`），统一去前缀最稳。
 */
const MODEL_BRAND_PREFIXES = ['apple', 'iphone', 'ipad', '苹果', 'huawei', '华为'];

/** 型号名后面可能带的网络制式后缀（匹配前去掉，`Mate 60 Pro 5G` → `mate60pro`） */
const MODEL_CONNECTIVITY_SUFFIXES = ['5g', '4g', '全网通'];

/**
 * 型号「匹配键」：把手上的名字（型号名 / 后台别名 / 设备 model）展开成一组可比较的 key
 *
 * 规则（对应 app `getDeviceModelMatchKeys` 的精简版）：
 * 原名 → 拆 `/ | 、` 组合名 → 去品牌前缀（`HUAWEI Mate 80` → `mate80`）→ 去 `5G/4G/全网通` 后缀
 *
 * ⚠️ Android 代号（`ALN-AL00`）与营销名的对应关系**完全由后端 `modelAlias` 提供**，
 * 前端不再维护本地代号表（2026-10-30 删除，后端已配好，见 `bizModel.modelAlias`）。
 */

/** 机型名归一化（去空格 / `-` / `_`、转小写），用于比对 */
function normalizeModelName(name: string) {
  return (name || '').replace(/[\s_-]/g, '').toLowerCase();
}

/** 系统品牌 / 目录品牌名 → 品牌 key（包含匹配，认不出归 other） */
export function normalizeBrandKey(value?: string | null): DeviceBrandKey {
  const key = normalizeModelName(value || '');
  if (!key) return 'other';

  return (
    BRAND_KEYWORDS.find(({ keywords }) =>
      keywords.some((keyword) => key.includes(normalizeModelName(keyword))),
    )?.key ?? 'other'
  );
}

/**
 * 本机品牌 key：先看系统 `brand`，认不出再从 `model` 里推断
 *
 * 实测（2026-10-29）微信开发者工具的 `brand` 恒为 `devtools`，真机上个别 ROM 也可能给不准，
 * 但 `model` 常常自带品牌名（`HUAWEI Mate 80`）→ 靠它兜底才能定位到自己的 tab。
 */
export function resolveDeviceBrandKey(identity: DeviceIdentity): DeviceBrandKey {
  const fromBrand = normalizeBrandKey(identity.brand);
  if (fromBrand !== 'other') return fromBrand;

  return normalizeBrandKey(identity.model);
}

/**
 * 一个型号展开成一组匹配键（对应 app `getDeviceModelMatchKeys` 的精简版）：
 * 型号名 + 后台配置的别名（代号）→ 拆 `/ | 、` 组合名 → 去品牌前缀 → 去 5G/4G 后缀
 *
 * ⚠️ 代号 ↔ 营销名的对应关系**只认后端 `modelAlias`**（本地代号表已删，2026-10-30）。
 */
export function getModelMatchKeys(name: string, aliases: string[] = []): Set<string> {
  const keys = new Set<string>();

  // 型号名 + 别名都当种子（别名如 `ALN-AL00`、`Mate 60 Pro`）
  [name, ...aliases].forEach((seed) => {
    const normalized = normalizeModelName(seed);
    if (!normalized) return;

    keys.add(normalized);
    normalized
      .split(/[/|、,，]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .forEach((item) => keys.add(item));
  });

  if (!keys.size) return keys;

  // Set 的迭代会包含新加入的项，所以可以边遍历边扩展（去重靠 Set 本身）
  keys.forEach((key) => {
    MODEL_BRAND_PREFIXES.forEach((prefix) => {
      const normalizedPrefix = normalizeModelName(prefix);
      if (key.startsWith(normalizedPrefix) && key.length > normalizedPrefix.length) {
        keys.add(key.slice(normalizedPrefix.length));
      }
    });

    MODEL_CONNECTIVITY_SUFFIXES.forEach((suffix) => {
      if (key.endsWith(suffix) && key.length > suffix.length) {
        keys.add(key.slice(0, -suffix.length));
      }
    });
  });

  return keys;
}

/**
 * 调试开关：临时把「本机机型」伪装成某个机型名（如 'iPhone 17 Pro Max'），
 * 方便调「识别到机型」时的样式（置顶 + 发光点 + 当前机型）。
 *
 * ⚠️ **平时必须留空**（2026-10-29 用户反馈"怎么定位到 17 Pro"就是这里写死了）；
 * 开发者工具里的设备信息是模拟的，真实识别要用真机（预览 / 真机调试）看。
 */
const MOCK_DEVICE_MODEL = '';

/** 读本机设备身份（`getDeviceInfoSync` 优先，老基础库退回 `getSystemInfoSync`） */
export function getDeviceIdentity(): DeviceIdentity {
  if (MOCK_DEVICE_MODEL) return { brand: 'iPhone', model: MOCK_DEVICE_MODEL };

  try {
    const info: any = (Taro as any).getDeviceInfoSync?.() ?? Taro.getSystemInfoSync();
    const identity: DeviceIdentity = { brand: info?.brand || '', model: info?.model || '' };

    // 开发期排查用：真机 Console 里确认读到的品牌 / 型号（华为一般 model 是代号，如 ALN-AL00）
    if (process.env.NODE_ENV !== 'production') {
      console.log('[机型识别] 本机', identity);
    }
    return identity;
  } catch {
    return { brand: '', model: '' };
  }
}

/** 本机品牌对应的目录品牌 id（识别不出返回 null） */
export function findDeviceBrandId(brands: PhoneBrand[], identity: DeviceIdentity): string | null {
  const deviceBrandKey = resolveDeviceBrandKey(identity);
  if (deviceBrandKey === 'other') return null;

  return brands.find((brand) => normalizeBrandKey(brand.name) === deviceBrandKey)?.id ?? null;
}

/**
 * 在**已加载的**型号里找本机机型：先找本机品牌，再试其它已加载的品牌
 * （苹果的 `model` 就是营销名，一般直接命中；华为要靠后台配的 `modelAlias` 代号）
 */
export function findDeviceSelection(
  brands: PhoneBrand[],
  modelsByBrand: Record<string, PhoneModel[]>,
  identity: DeviceIdentity,
): { brandId: string; modelId: string } | null {
  const deviceBrandKey = resolveDeviceBrandKey(identity);
  const targetKeys = getModelMatchKeys(identity.model);
  if (!targetKeys.size) return null;

  const ordered = [
    ...brands.filter((brand) => normalizeBrandKey(brand.name) === deviceBrandKey),
    ...brands.filter((brand) => normalizeBrandKey(brand.name) !== deviceBrandKey),
  ];

  for (const brand of ordered) {
    const models = modelsByBrand[brand.id];
    if (!models?.length) continue;

    const matched = models.find((model) =>
      Array.from(getModelMatchKeys(model.name, model.aliases)).some((key) => targetKeys.has(key)),
    );
    if (matched) return { brandId: brand.id, modelId: matched.id };
  }
  return null;
}

/** 把当前机型挪到列表第一位（当前机型置顶） */
export function pinModel(models: PhoneModel[], pinnedId: string | null): PhoneModel[] {
  if (!pinnedId) return models;
  const index = models.findIndex((model) => model.id === pinnedId);
  if (index <= 0) return models;

  const pinned = models.slice();
  const [item] = pinned.splice(index, 1);
  return [item, ...pinned];
}
