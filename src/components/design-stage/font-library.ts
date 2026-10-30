/**
 * DIY 编辑器字体库（接口字体 + 运行时注册）
 *
 * 口径对齐 App（`keaiji_app/features/diy-editor/font-repository.ts` + `font-variation.ts`）：
 *
 * - 列表来自 `POST /v1/bizFont/findAllBySearch`（见 `api/modules/font.ts`）
 * - **思源黑体的每个字重是一条独立记录**（`fontFullName` = `思源黑体-常规-400` 这种），
 *   接口把它们聚合成**一个字体**（`source-han-sans`），字重刻度用来切换**变体**
 *   —— 每个变体是**独立字体文件**（不同 family），不是 CSS 的 `font-weight`
 * - **其它字体没有变体**（只有一条、只有一个静态文件）→ 弹层里不显示字重刻度
 * - ⚠️ 接口里的 `isSupportModify` **不参与判断**（同 app：那个字段历史上是脏的），
 *   有没有字重只看「这个字体聚合出了几个变体」
 * - 一条字体两个键：`key` = 写进图层的稳定键（`remote-font-<pkId>`），
 *   `family` = 运行时 `loadFontFace` 的族名（`DiyRemoteFont-<pkId>`，**每个变体各一个**）
 * - 列表里**不下载字体**，字体名用接口 `fontImg` 图片；选中才加载
 *
 * ⚠️ 小程序没有 `Font.loadAsync`，等价能力是 `wx.loadFontFace`：
 *   `source` 必须是 **https**，字体文件域名要在 `downloadFile` 合法域名里。
 *   字体文件动辄几 MB，首次选中会有明显等待 → 弹层要 loading 态。
 * ⚠️ 渲染时自定义字体**一律 font-weight: 400**（字重已经由选中的文件决定），
 *   否则会在这个静态文件上再叠一次伪加粗（同 app 的 `getDiyRenderedFontWeight`）。
 */
import Taro from '@tarojs/taro';
import { useEffect, useState } from 'react';
import { fontApi } from '@/api/modules/font';
import type { BizFont } from '@/api/modules/font';

/** 思源黑体在图层里的稳定键（app 同款；草稿换端也能对上） */
export const SOURCE_HAN_SANS_ID = 'source-han-sans';
/** 思源黑体的默认字重（有 400 就 400，否则取最细一档） */
export const DEFAULT_FONT_WEIGHT = 400;

function remoteFontKey(id: string) {
  return `remote-font-${id}`;
}

function remoteFontFamily(id: string) {
  return `DiyRemoteFont-${id}`;
}

/** 一个字重变体（每个都是一份独立的字体文件） */
export interface DiyFontVariant {
  /** 字重值：250 / 300 / 350 / 400 / 500 / 600 / 700 / 900 */
  weight: number;
  /** 刻度下面的标签：超细 / 细 / 常规 / 中等 / 粗 / 加粗（从 `fontFullName` 拆出来） */
  label: string;
  /** 该变体的字体文件（`loadFontFace` 用它） */
  link: string;
  /** 该变体的字体名图 */
  img: string;
  /** 该变体的 family（渲染用） */
  family: string;
}

/** 列表里的一个字体（已聚合：思源黑体 6 条 → 1 个字体 + 6 个变体） */
export interface DiyFont {
  /** `pkId` 或 `source-han-sans` */
  id: string;
  /** 写进图层 `fontPresetKey` 的稳定键 */
  key: string;
  /** 列表文案（`fontName` → `fontFullName` → `字体 N`） */
  label: string;
  /** 字体名缩略图（聚合字体取默认变体的图；可能为空 → 用 label 文本） */
  img: string;
  /** 变体（升序）。普通字体只有 1 个（weight = 400） */
  variants: DiyFontVariant[];
  /** 是否显示字重刻度 = 有多个变体 */
  supportsWeight: boolean;
  /** 排序值（越小越前） */
  sortNum: number;
}

/* ---------------- 加载完成通知（渲染层要重渲染才能用上新字体） ---------------- */

/** 已成功注册到运行时的 family */
const loadedFamilies = new Set<string>();
/** 正在加载的 family → Promise（并发去重） */
const loadingTasks = new Map<string, Promise<boolean>>();
/** 记住"加载失败过"的 family，避免每次渲染都重试（用户再点一次会重新试） */
const failedFamilies = new Set<string>();

const fontLoadedListeners = new Set<() => void>();
let fontRevision = 0;

function notifyFontLoaded() {
  fontRevision += 1;
  fontLoadedListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // 订阅方自己的异常不能影响其它订阅方
    }
  });
}

/**
 * 订阅"字体加载完成"，返回当前 revision（值变化 = 有字体新注册好了，需要重渲染）
 *
 * 用法：渲染字体的组件里调一次 `useFontRevision()`，加载完成后它会让组件重渲染。
 */
export function useFontRevision(): number {
  const [revision, setRevision] = useState(fontRevision);

  useEffect(() => {
    const listener = () => setRevision(fontRevision);
    fontLoadedListeners.add(listener);
    // 挂载时同步一次：可能在挂载前就有字体加载完了
    listener();
    return () => {
      fontLoadedListeners.delete(listener);
    };
  }, []);

  return revision;
}

/* ---------------- 接口数据 → 字体列表 ---------------- */

/** 合法的字重值（同 app 的 `DiyFontWeight`） */
const FONT_WEIGHT_SET = new Set([250, 300, 350, 400, 500, 600, 700, 900]);

/** 字体文件扩展名（有扩展名但不是字体的一律丢弃，避免把图片/样式表当字体加载） */
const FONT_EXT_RE = /\.(ttf|otf|woff2?)(\?|#|$)/i;
const NON_FONT_EXT_RE = /\.(png|jpe?g|gif|webp|svg|css|js|json)(\?|#|$)/i;

function pickFontLink(raw: unknown): string {
  const link = typeof raw === 'string' ? raw.trim() : '';
  if (!link) return '';
  if (FONT_EXT_RE.test(link)) return link;
  if (NON_FONT_EXT_RE.test(link)) return '';
  // 没扩展名（OSS 预处理 / 签名 URL 常见）也先放行，交给 loadFontFace 判断
  return link;
}

function toSortNum(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : Number.MAX_SAFE_INTEGER;
}

/** 清洗后的单条接口记录 */
interface RawFont {
  id: string;
  label: string;
  fullName: string;
  img: string;
  link: string;
  family: string;
  sortNum: number;
}

function mapRawFont(item: BizFont, index: number): RawFont | null {
  const id = item?.pkId != null ? String(item.pkId) : '';
  const link = pickFontLink(item?.fontLink);
  if (!id || !link) return null;

  const fullName = (item.fontFullName || '').trim();
  const label = (item.fontName || fullName || `字体 ${index + 1}`).trim();
  const img = typeof item.fontImg === 'string' ? item.fontImg.trim() : '';

  return {
    id,
    label,
    fullName,
    img,
    link,
    family: remoteFontFamily(id),
    sortNum: toSortNum(item.sortNum),
  };
}

/** 思源黑体的每条记录都长这样：`思源黑体-常规-400` */
function isSourceHanSans(item: RawFont) {
  return item.label === '思源黑体' || /^思源黑体[-\s]/.test(item.fullName);
}

/** `思源黑体-超细-250` → { weight: 250, label: '超细' } */
function parseVariant(item: RawFont): DiyFontVariant | null {
  const parts = item.fullName
    .split('-')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 3) return null;

  const weight = Number(parts[parts.length - 1]);
  const label = parts.slice(1, -1).join('-');
  if (!label || !FONT_WEIGHT_SET.has(weight)) return null;

  return { weight, label, link: item.link, img: item.img, family: item.family };
}

/** 把思源黑体的多条记录聚合成 1 个字体（同 app：按字重去重、升序、默认 400 变体） */
function createSourceHanSans(items: RawFont[]): DiyFont | null {
  const byWeight = new Map<number, DiyFontVariant>();

  items.forEach((item) => {
    const variant = parseVariant(item);
    if (variant && !byWeight.has(variant.weight)) byWeight.set(variant.weight, variant);
  });

  const variants = Array.from(byWeight.values()).sort((a, b) => a.weight - b.weight);
  if (!variants.length) return null;

  const primary = variants.find((variant) => variant.weight === DEFAULT_FONT_WEIGHT) || variants[0];

  return {
    id: SOURCE_HAN_SANS_ID,
    key: remoteFontKey(SOURCE_HAN_SANS_ID),
    label: '思源黑体',
    img: primary.img,
    variants,
    supportsWeight: variants.length > 1,
    sortNum: Math.min(...items.map((item) => item.sortNum)),
  };
}

/** 普通字体：只有一个变体（静态单文件，没有粗细之分） */
function createSingleFont(item: RawFont): DiyFont {
  return {
    id: item.id,
    key: remoteFontKey(item.id),
    label: item.label,
    img: item.img,
    variants: [
      {
        weight: DEFAULT_FONT_WEIGHT,
        label: '',
        link: item.link,
        img: item.img,
        family: item.family,
      },
    ],
    supportsWeight: false,
    sortNum: item.sortNum,
  };
}

/** 接口数据 → 字体列表（聚合思源黑体 + 排序） */
export function buildDiyFonts(list: BizFont[]): DiyFont[] {
  const raw = (Array.isArray(list) ? list : [])
    .map(mapRawFont)
    .filter((item): item is RawFont => !!item);

  const sourceHanItems = raw.filter(isSourceHanSans);
  const others = raw.filter((item) => !isSourceHanSans(item));

  const fonts = others.map(createSingleFont);
  const sourceHan = createSourceHanSans(sourceHanItems);
  if (sourceHan) fonts.push(sourceHan);

  return fonts.sort((a, b) => a.sortNum - b.sortNum || a.label.localeCompare(b.label, 'zh-CN'));
}

/* ---------------- 列表缓存 ---------------- */

let fontsCache: DiyFont[] = [];
let fontsLoaded = false;
let fontsTask: Promise<DiyFont[]> | null = null;

/** 拉字体列表（第一次真请求，之后走缓存；失败不缓存，下次调用会重试） */
export function loadDiyFonts(): Promise<DiyFont[]> {
  if (fontsLoaded) return Promise.resolve(fontsCache);
  if (fontsTask) return fontsTask;

  fontsTask = fontApi
    .getList()
    .then((list) => {
      fontsCache = buildDiyFonts(list);
      fontsLoaded = true;
      return fontsCache;
    })
    .catch(() => {
      // 失败不置 loaded，弹层给"点击重试"
      return [] as DiyFont[];
    })
    .then((list) => {
      fontsTask = null;
      return list;
    });

  return fontsTask;
}

/** 同步读已缓存的列表（没加载过就是空数组） */
export function getDiyFonts() {
  return fontsCache;
}

/** 列表是否已经加载过（含"加载成功但为空"） */
export function isDiyFontsLoaded() {
  return fontsLoaded;
}

/** 按图层里的 `fontPresetKey` 找字体 */
export function findDiyFontByKey(key?: string | null): DiyFont | null {
  if (!key) return null;
  return fontsCache.find((font) => font.key === key) || null;
}

/** 按运行时 family 找变体（渲染前自动加载用） */
export function findFontVariantByFamily(family?: string | null): DiyFontVariant | null {
  if (!family) return null;

  for (const font of fontsCache) {
    const hit = font.variants.find((variant) => variant.family === family);
    if (hit) return hit;
  }
  return null;
}

/**
 * 取某字体在目标字重下的变体
 *
 * 没有该字重就用默认 400 变体（再没有就第一个）；普通字体永远只有一个 400 变体。
 */
export function resolveFontVariant(font: DiyFont, weight?: number): DiyFontVariant | null {
  if (!font?.variants.length) return null;

  return (
    font.variants.find((variant) => variant.weight === weight) ||
    font.variants.find((variant) => variant.weight === DEFAULT_FONT_WEIGHT) ||
    font.variants[0]
  );
}

/* ---------------- 运行时注册 ---------------- */

/** 该 family 是否已注册（渲染前可用它判断要不要先等） */
export function isDiyFontLoaded(family?: string | null): boolean {
  return !!family && loadedFamilies.has(family);
}

function loadFontFace(variant: DiyFontVariant): Promise<boolean> {
  return new Promise((resolve) => {
    (Taro as any).loadFontFace({
      family: variant.family,
      // ⚠️ 必须是 url("...") 包一层；直接给裸地址部分基础库会失败
      source: `url("${variant.link}")`,
      // 全局生效 + canvas 也能用（导出/合成时要用）
      global: true,
      scopes: ['webview', 'native'],
      success: () => resolve(true),
      fail: () => resolve(false),
    });
  });
}

/** 真正加载一个变体（已加载直接成功；进行中复用同一个 Promise） */
function loadVariantOnce(variant: DiyFontVariant): Promise<boolean> {
  if (loadedFamilies.has(variant.family)) return Promise.resolve(true);

  const pending = loadingTasks.get(variant.family);
  if (pending) return pending;

  const task = loadFontFace(variant)
    .then((ok) => {
      if (ok) {
        loadedFamilies.add(variant.family);
        failedFamilies.delete(variant.family);
        notifyFontLoaded();
      } else {
        failedFamilies.add(variant.family);
      }
      return ok;
    })
    .finally(() => {
      loadingTasks.delete(variant.family);
    });

  loadingTasks.set(variant.family, task);
  return task;
}

/**
 * 确保某个 **family** 已注册到运行时（`DesignStage` 自动加载走这条）
 *
 * 图层里只存 family（渲染用），所以这里按 family 去变体表里找文件地址；
 * 找不到（列表还没加载）就先拉一次列表。失败过的不自动重试。
 */
export async function ensureDiyFontLoaded(family: string): Promise<boolean> {
  if (!family) return false;
  if (loadedFamilies.has(family)) return true;
  if (failedFamilies.has(family)) return false;

  let variant = findFontVariantByFamily(family);
  if (!variant) {
    // 列表还没到（冷启动直接进预览页这种极端情况）：拉一次再找
    await loadDiyFonts();
    variant = findFontVariantByFamily(family);
  }
  if (!variant) return false;

  return loadVariantOnce(variant);
}

/** 手动重试（弹层里点字体 / 切字重用）：清掉失败标记后再加载一次 */
export function retryDiyFontLoad(family: string): Promise<boolean> {
  failedFamilies.delete(family);
  return ensureDiyFontLoaded(family);
}
