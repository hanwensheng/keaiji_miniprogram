import Taro from '@tarojs/taro';

/** 磁吸类型（默认无磁吸） */
export type MagnetType = 'none' | 'magnetic';

export interface PhoneModel {
  id: string;
  name: string;
  /** 是否有货：无货的机型列表里置灰不可选，若恰好是本机机型则不自动选中 */
  inStock: boolean;
}

export interface PhoneBrand {
  id: string;
  name: string;
  models: PhoneModel[];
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
  /** 价格占位：TODO 接口就绪后按「机型 × 磁吸」由后端下发 */
  price: number;
  /** 卡片右下角标签（如「95%用户选择」），无则不渲染 */
  tag?: string;
}

export const MAGNET_OPTIONS: MagnetOption[] = [
  { value: 'none', label: '无磁吸', desc: '效果更好看', price: 109, tag: '95%用户选择' },
  { value: 'magnetic', label: '有磁吸', desc: '充电更便捷', price: 129 },
];

/**
 * 品牌 / 机型占位数据
 * TODO: 接口就绪后改为后端下发（品牌、机型、库存、排序），并删除本文件的静态数据
 */
export const PHONE_BRANDS: PhoneBrand[] = [
  {
    id: 'apple',
    name: '苹果',
    models: [
      { id: 'apple-17-pro-max', name: 'iPhone 17 Pro Max', inStock: true },
      { id: 'apple-17-pro', name: 'iPhone 17 Pro', inStock: true },
      { id: 'apple-17-plus', name: 'iPhone 17 Plus', inStock: true },
      { id: 'apple-17', name: 'iPhone 17', inStock: true },
      { id: 'apple-18-pro', name: 'iPhone 18 Pro', inStock: true },
      { id: 'apple-18-pro-max', name: 'iPhone 18 Pro Max', inStock: true },
      { id: 'apple-16-pro-max', name: 'iPhone 16 Pro Max', inStock: true },
      { id: 'apple-16-pro', name: 'iPhone 16 Pro', inStock: true },
      { id: 'apple-16', name: 'iPhone 16', inStock: true },
      { id: 'apple-15-pro-max', name: 'iPhone 15 Pro Max', inStock: true },
      { id: 'apple-15', name: 'iPhone 15', inStock: true },
      { id: 'apple-14-pro', name: 'iPhone 14 Pro', inStock: true },
    ],
  },
  {
    id: 'huawei',
    name: '华为',
    models: [
      { id: 'huawei-mate-70-pro', name: 'Mate 70 Pro', inStock: true },
      { id: 'huawei-mate-70-pro-plus', name: 'Mate 70 Pro+', inStock: true },
      { id: 'huawei-mate-70', name: 'Mate 70', inStock: true },
      { id: 'huawei-pura-70-ultra', name: 'Pura 70 Ultra', inStock: true },
      { id: 'huawei-pura-70-pro', name: 'Pura 70 Pro', inStock: true },
      { id: 'huawei-pura-70', name: 'Pura 70', inStock: true },
      { id: 'huawei-mate-60-pro', name: 'Mate 60 Pro', inStock: true },
      { id: 'huawei-nova-13', name: 'nova 13', inStock: true },
      { id: 'huawei-nova-13-pro', name: 'nova 13 Pro', inStock: true },
      { id: 'huawei-pocket-2', name: 'Pocket 2', inStock: true },
    ],
  },
  {
    id: 'xiaomi',
    name: '小米',
    models: [
      { id: 'xiaomi-15-ultra', name: '小米 15 Ultra', inStock: true },
      { id: 'xiaomi-15-pro', name: '小米 15 Pro', inStock: true },
      { id: 'xiaomi-15', name: '小米 15', inStock: true },
      { id: 'xiaomi-14-ultra', name: '小米 14 Ultra', inStock: true },
      { id: 'xiaomi-14-pro', name: '小米 14 Pro', inStock: true },
      { id: 'xiaomi-14', name: '小米 14', inStock: true },
      { id: 'xiaomi-redmi-k80-pro', name: 'Redmi K80 Pro', inStock: true },
      { id: 'xiaomi-redmi-k80', name: 'Redmi K80', inStock: true },
      { id: 'xiaomi-redmi-turbo-4', name: 'Redmi Turbo 4', inStock: true },
      { id: 'xiaomi-mix-fold-4', name: 'MIX Fold 4', inStock: true },
    ],
  },
  {
    id: 'vivo',
    name: 'VIVO',
    models: [
      { id: 'vivo-x200-ultra', name: 'X200 Ultra', inStock: true },
      { id: 'vivo-x200-pro', name: 'X200 Pro', inStock: true },
      { id: 'vivo-x200', name: 'X200', inStock: true },
      { id: 'vivo-x100-pro', name: 'X100 Pro', inStock: true },
      { id: 'vivo-x100', name: 'X100', inStock: true },
      { id: 'vivo-s20-pro', name: 'S20 Pro', inStock: true },
      { id: 'vivo-s20', name: 'S20', inStock: true },
      { id: 'vivo-y300-pro', name: 'Y300 Pro', inStock: true },
      { id: 'vivo-iqoo-13', name: 'iQOO 13', inStock: true },
      { id: 'vivo-iqoo-neo10', name: 'iQOO Neo10', inStock: true },
    ],
  },
  {
    id: 'other',
    name: '其他',
    models: [
      { id: 'other-oneplus-13', name: '一加 13', inStock: true },
      { id: 'other-oneplus-13t', name: '一加 13T', inStock: true },
      { id: 'other-find-x8-pro', name: 'OPPO Find X8 Pro', inStock: true },
      { id: 'other-find-x8', name: 'OPPO Find X8', inStock: true },
      { id: 'other-magic-7-pro', name: '荣耀 Magic7 Pro', inStock: true },
      { id: 'other-magic-7', name: '荣耀 Magic7', inStock: true },
      { id: 'other-honor-300-pro', name: '荣耀 300 Pro', inStock: true },
      { id: 'other-s25-ultra', name: '三星 Galaxy S25 Ultra', inStock: true },
      { id: 'other-s25', name: '三星 Galaxy S25', inStock: true },
      { id: 'other-gt7-pro', name: 'realme GT7 Pro', inStock: true },
    ],
  },
];

/** 机型名归一化，用于与本机机型（getSystemInfo.model）比对 */
function normalizeModelName(name: string) {
  return name.toLowerCase().replace(/[\s-]/g, '');
}

/**
 * 调试开关：临时把「本机机型」伪装成某个机型名（如 'iPhone 17 Pro Max'），
 * 方便调「识别到机型」时的样式（置顶 + 发光点 + 当前机型）；留空即读真实机型
 */
const MOCK_DEVICE_MODEL = 'iPhone 17 Pro';

/**
 * 读取本机机型名
 * iOS 多为营销名（如 "iPhone 17 Pro Max"）；Android 多为机型代号（如 "PGT-AN00"）
 * TODO: Android 代号 -> 营销名映射待后端提供，当前命中不了就走「暂未识别」
 */
export function getDeviceModelName(): string {
  if (MOCK_DEVICE_MODEL) return MOCK_DEVICE_MODEL;
  try {
    return Taro.getSystemInfoSync().model || '';
  } catch {
    return '';
  }
}

/** 在本机机型名里找对应的品牌 + 机型，找不到返回 null */
export function findDeviceModel(
  deviceModelName: string,
): { brand: PhoneBrand; model: PhoneModel } | null {
  const target = normalizeModelName(deviceModelName);
  if (!target) return null;

  const all: { brand: PhoneBrand; model: PhoneModel }[] = [];
  PHONE_BRANDS.forEach((brand) => {
    brand.models.forEach((model) => all.push({ brand, model }));
  });
  // 先精确匹配，再退化为「前缀互相包含且长度最接近」的模糊匹配
  const exact = all.find((item) => normalizeModelName(item.model.name) === target);
  if (exact) return exact;

  const fuzzy = all
    .filter(({ model }) => {
      const name = normalizeModelName(model.name);
      return name.startsWith(target) || target.startsWith(name);
    })
    .sort(
      (a, b) =>
        Math.abs(normalizeModelName(a.model.name).length - target.length) -
        Math.abs(normalizeModelName(b.model.name).length - target.length),
    );
  return fuzzy[0] || null;
}

/** 把当前机型挪到所属品牌列表第一位（当前机型置顶），机型无货时不置顶 */
export function withPinnedModel(brands: PhoneBrand[], pinnedId: string | null): PhoneBrand[] {
  if (!pinnedId) return brands;
  return brands.map((brand) => {
    const index = brand.models.findIndex((model) => model.id === pinnedId);
    if (index <= 0) return brand;
    const models = [...brand.models];
    const [pinned] = models.splice(index, 1);
    return { ...brand, models: [pinned, ...models] };
  });
}
