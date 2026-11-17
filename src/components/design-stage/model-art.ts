/**
 * 机型画布素材（线稿图 / 空态底图 / 磁环线稿 / 尺寸与圆角）
 *
 * 编辑页、预览页、确认订单缩略图、草稿缩略图**共用这一份口径**（`DesignStage` 的入参都由它派生）。
 *
 * 字段来源（用户 2026-10-30 定的）：
 * - 线稿图 = `bizModel.modelAppletDrawImg`（**小程序 2 倍图**；不是 `modelDrawImg`）
 * - 空态预览图 = `bizModel.modelImgList[0].modelImg`（手机壳底图，替换原来写死的 `icon_edit_img`）
 * - 磁环线稿 = `bizModel.modelRingImg`（**原尺寸大图**，但比例与线稿一致 → 按 `layout` 宽高铺满即可）
 * - 3D 模型 = `bizModel.modelImgList[0].modelLink3d`（画布不用，下单时作为 `showModel` 上传）
 * - 宽高 = **接口没给、也不发请求去量**：页面用一个隐藏的 `<Image>` 加载线稿图，
 *   从 `onLoad` 的 `detail.width/height` 拿（⚠️ 不要用 `Taro.getImageInfo` —— 那个走 `downloadFile`，
 *   必须在微信后台配「downloadFile 合法域名」；`<Image>` 显示网络图不需要任何配置）
 * - 壳型圆角 = **接口没有这个字段**（用户 2026-10-30 确认）：按下表的「圆角 ÷ 线稿图宽度」经验比例算，
 *   展示高度固定 430、宽度自适应，所以按宽度比例换算与按高度换算等价。
 *   （原来的 46 / 30 是开发期用 `tools/png-measure.mjs` 从 PNG 的 alpha 通道量出来写死的；
 *     现在机型是接口动态的，运行时精确量必须下载图 + canvas 读 alpha，暂时不做。）
 *
 * ⚠️ **没有本地兜底图**（用户 2026-10-30："首页不需要我本地的兜底图了…直接走接口就行"）。
 * 素材只从接口数据组装；拿不到（例如老草稿、机型不在抽屉缓存里）就是空的，页面自然不画线稿。
 */
import Taro from '@tarojs/taro';
import type { BizModel, BizModelImg } from '@/api/modules/product';

/** 工作区展示高度（设计稿 px，用户 2026-09-28 定的），宽度按线稿图比例自适应 */
export const WORKSPACE_HEIGHT = 430;

export interface ModelArt {
  /** 机型 id（= 后端 `bizModel.pkId`） */
  id: string;
  /** 线稿图：透明=可印区、四周灰色描边=壳边、**摄像头区域不透明**（天然挡住下层图层） */
  src: string;
  /** 空态预览图（一个图层都没有时铺在画布里）：手机壳底图 `modelImgList[0].modelImg` */
  previewSrc: string;
  /**
   * 3D 模型文件（glb）：`modelImgList[0].modelLink3d`
   *
   * 画布不用它，是**下单字段 `showModel`** 要传的值（2026-11-17 用户指定）。
   * 挂在素材快照里跟着 `DesignPreviewData.art` 走，草稿恢复 / 预览 / 确认订单都不用再查接口。
   */
  link3d?: string;
  /**
   * 磁环线稿（**仅"有磁吸"规格**、且**只在前景图场景**渲染）
   *
   * 接口给的是**原尺寸大图**（比例与线稿一致），渲染时按 `layout` 宽高铺满即可、不需要定位；
   * 摄像头位置也不用管 —— 线稿图永远盖在它上面。
   */
  ringSrc?: string;
  /** 线稿图原始宽高（**`<Image>` 的 `onLoad` 量的**；2 倍图就是 2 倍像素）。0 = 还没量到 */
  w: number;
  h: number;
  /**
   * 壳体圆角（**与 `w/h` 同一坐标系**的像素）
   *
   * = `w × radiusRatio`；接口没有圆角字段（用户 2026-10-30 确认），比例见 `RADIUS_RATIO_BY_NAME`。
   */
  radius: number;
  /** 圆角 ÷ 线稿图宽度（经验比例，见 `RADIUS_RATIO_BY_NAME`） */
  radiusRatio: number;
}

/** 空素材：没有机型数据时用它（宽高 0 → 画布不渲染） */
export const EMPTY_ART: ModelArt = {
  id: '',
  src: '',
  previewSrc: '',
  w: 0,
  h: 0,
  radius: 0,
  radiusRatio: 0,
};

/**
 * 壳型圆角比例（圆角 ÷ 线稿图宽度）—— 按机型名匹配
 *
 * 数值是开发期用 `tools/png-measure.mjs` 从线稿图 **alpha 通道** 量的等效圆角：
 * 逐行取边缘、找 **x≈y 的对角交点 d**，`R = d / 0.2929`（切线点只对标准圆弧准，
 * iPhone 的角是连续曲率，按切线量会小 3~4px、照片从角上露出来）。
 * iPhone 17 Pro：46 / 243；Mate 70 Pro+：30 / 244。
 */
const RADIUS_RATIO_BY_NAME: { test: RegExp; ratio: number }[] = [
  { test: /iphone|苹果/i, ratio: 46 / 243 },
  { test: /huawei|mate|华为/i, ratio: 30 / 244 },
];
/** 认不出机型时用 iPhone 的比例（偏大 = 多裁一点，贴边照片不会从壳角露出来） */
const DEFAULT_RADIUS_RATIO = 46 / 243;

/** 圆角只采样左上角这么多像素（对角交点 d 一定在壳角半径内：2 倍图 R≈92 → d≈27） */
const CORNER_SAMPLE_SIZE = 160;
/** alpha 判定阈值（与 `tools/png-measure.mjs` 的默认值一致） */
const ALPHA_THRESHOLD = 16;
/** 对角线 → 等效圆角：R = d / (1 − √2/2) */
const DIAGONAL_RADIUS_FACTOR = 1 - Math.SQRT1_2;
/** 量出来的等效圆角再 +3 安全余量（盖住超椭圆 / 抗锯齿，同当初实测的口径） */
const RADIUS_SAFETY_PX = 3;

/** 空态底图：`modelImgList` 第一个元素的 `modelImg` */
function readPreviewImg(model: BizModel): string | undefined {
  const list = model?.modelImgList;
  if (!Array.isArray(list) || !list.length) return undefined;

  const first = list[0] as BizModelImg | string | undefined;
  const src = typeof first === 'string' ? first : first?.modelImg;
  return typeof src === 'string' && src ? src : undefined;
}

/** 磁环线稿（原尺寸大图、与线稿同比例） */
function readRingImg(model: BizModel): string | undefined {
  const raw = model?.modelRingImg;
  return typeof raw === 'string' && raw ? raw : undefined;
}

/**
 * 3D 模型文件：**`modelImgList` 第一个元素的 `modelLink3d`**（用户 2026-11-17 指定）
 *
 * ⚠️ 不是型号上那个同名 `modelLink3d`，两者不一定一致 —— 口径就在第一个元素上。
 */
function readLink3d(model: BizModel): string | undefined {
  const list = model?.modelImgList;
  if (!Array.isArray(list) || !list.length) return undefined;

  const first = list[0] as BizModelImg | string | undefined;
  const src = typeof first === 'string' ? undefined : first?.modelLink3d;
  return typeof src === 'string' && src ? src : undefined;
}

/**
 * 接口型号 → 画布素材（**同步**；宽高留 0，由 `measureModelArt` 异步补）
 *
 * 数据由抽屉的型号接口带回来（`spec-drawer/phone-models.ts` 映射时就会调它），
 * 编辑页直接读缓存，**不再单独请求机型详情**（用户 2026-10-30）。
 */
export function buildModelArt(model: BizModel): ModelArt {
  const id = model?.pkId != null ? String(model.pkId) : '';
  const name = model?.modelName || '';
  const radiusRatio =
    RADIUS_RATIO_BY_NAME.find((hint) => hint.test.test(name))?.ratio ?? DEFAULT_RADIUS_RATIO;

  return {
    id,
    src: model?.modelAppletDrawImg || '',
    previewSrc: readPreviewImg(model) || '',
    ringSrc: readRingImg(model),
    link3d: readLink3d(model),
    // 宽高与圆角要等图片下载下来才知道（`measureModelArt` 用 `getImageInfo` 量）
    w: 0,
    h: 0,
    radius: 0,
    radiusRatio,
  };
}

/**
 * 补上图片像素尺寸（`measureModelArt` 内部用；按名称比例先算一个圆角，alpha 量到后覆盖）
 *
 * `width/height` 是**图片原始像素**（2 倍图就是 2 倍）→ 圆角按同一坐标系乘出来，
 * 之后 `getArtLayout` 统一缩放到 430 高，倍率自动抵消。
 */
export function withArtSize(art: ModelArt, width: number, height: number): ModelArt {
  const w = Math.round(Number(width) || 0);
  const h = Math.round(Number(height) || 0);
  if (!w || !h) return art;

  return { ...art, w, h, radius: Math.round(w * (art.radiusRatio || DEFAULT_RADIUS_RATIO)) };
}

/**
 * 从线稿图的 **alpha 通道**量壳型圆角（只采样左上角）
 *
 * 原理同 `tools/png-measure.mjs`：沿 **x = y 对角线** 从 (0,0) 往右下走，第一个不透明像素的
 * 坐标就是对角交点 d，等效圆角 `R = d / (1 − √2/2)`（+3 安全余量）。
 *
 * ⚠️ 开销：只把左上角 160×160 画进离屏 canvas，`getImageData` 约 100KB，一次十几毫秒；
 * **全项目只在进编辑页量一次**（结果随 `art` 快照持久化，草稿 / 预览都不再量）。
 * 图源用 `getImageInfo` 返回的**本地临时路径**，不再走网络。
 *
 * 返回「圆角 ÷ 线稿图宽度」（跨倍率通用）；量不出来（没有透明背景 / canvas 失败）返回 null。
 */
async function measureRadiusRatio(
  localPath: string,
  imageWidth: number,
  imageHeight: number,
): Promise<number | null> {
  try {
    const size = Math.min(CORNER_SAMPLE_SIZE, imageWidth, imageHeight) || 0;
    if (!size) return null;

    const canvas: any = (Taro as any).createOffscreenCanvas({
      type: '2d',
      width: size,
      height: size,
    });
    const ctx: any = canvas?.getContext?.('2d');
    const image: any = canvas?.createImage?.();
    if (!ctx || !image) return null;

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('image load failed'));
      image.src = localPath;
    });

    ctx.drawImage(image, 0, 0, size, size, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size) as {
      data: Uint8ClampedArray;
    };

    // 沿对角线找第一个不透明像素（i 就是要的 d）
    let diagonal = 0;
    for (let i = 1; i < size; i += 1) {
      if (data[(i * size + i) * 4 + 3] > ALPHA_THRESHOLD) {
        diagonal = i;
        break;
      }
    }

    // 贴边就不透明 → 这张图没有透明背景，对角线法失效（退回比例估算）
    if (diagonal < 3) return null;

    const radius = diagonal / DIAGONAL_RADIUS_FACTOR + RADIUS_SAFETY_PX;
    return radius / imageWidth;
  } catch {
    return null;
  }
}

/**
 * 量线稿图：原始宽高 + 壳型圆角
 *
 * 用户 2026-10-30 选定这条（"上线肯定会在后台配置合法域名"）：`Taro.getImageInfo` 一次拿到
 * `width/height` 与**本地临时 `path`**，再拿这个 path 去 canvas 读 alpha 算圆角 —— 网络图只下一次。
 *
 * ⚠️ 宽高必须量到才能排版（`layout.width` 为 0 时插入的图片会被 contain 缩成 40px，
 * 2026-10-30 用户报的"图片特别小"就是这个）；所以编辑页进页面先 await 它，再开相册。
 */
export async function measureModelArt(art: ModelArt): Promise<ModelArt> {
  if (!art?.src) return art;

  try {
    const info = await Taro.getImageInfo({ src: art.src });
    const next = withArtSize(art, info.width, info.height);
    if (!next.w) return art;

    const ratio = await measureRadiusRatio(info.path || art.src, info.width, info.height);
    return ratio ? { ...next, radiusRatio: ratio, radius: Math.round(next.w * ratio) } : next;
  } catch {
    return art;
  }
}

/**
 * 线稿图在工作区里的展示尺寸与圆角（高固定 430，宽/圆角按比例）
 *
 * 宽高还没量到（`w/h` 为 0）时返回 0 宽 —— 调用方据此不渲染画布（编辑页视图判 `art.w > 0`）。
 */
export function getArtLayout(art: ModelArt) {
  if (!art?.w || !art?.h) {
    return { width: 0, height: WORKSPACE_HEIGHT, radius: 0, scale: 1 };
  }

  const scale = WORKSPACE_HEIGHT / art.h;
  return {
    width: Math.round(art.w * scale),
    height: WORKSPACE_HEIGHT,
    radius: Math.round(art.radius * scale),
    scale,
  };
}
