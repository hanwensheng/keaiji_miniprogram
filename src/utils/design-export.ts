import Taro from '@tarojs/taro';
import type { EditorLayer } from '@/components/design-stage/layer';
import {
  STROKE_DEFAULT_COLOR,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_LINE_HEIGHT,
  TEXT_PLACEHOLDER,
  getImageOutlineWidth,
  getTextOutlineWidth,
} from '@/components/design-stage/layer';
import type { DesignStageLayout } from '@/components/design-stage';
import type { ModelArt } from '@/components/design-stage/model-art';
import type { DesignPreviewData } from '@/utils/design-preview';
import { collectDesignImagePaths, isImageAvailable } from '@/utils/local-image';

/**
 * 设计图合成（离屏 canvas → 本地临时文件）
 *
 * 用户 2026-11-02 定的口径：
 * - **`printImg1` = 背景素材图**、**`printImg2` = 前景素材图**、**`showImg` = 预览图**
 * - 小程序端**不拼 2367×5000 的完整刀图**，只出「素材图」交给后台贴图
 * - 素材图尺寸 = **该机型磁环图的原始宽高**（每个机型不同）；用户设计内容按同一比例映射，
 *   100% 铺满就是整张，没铺满则其余区域留空（透明），**坐标必须一致**，后台才能直接对位
 * - 用户没做前景图 → **`printImg2` 留空**（不生成、不上传；用户 2026-11-02 实测后确认
 *   "不需要合成同尺寸全透明空白图，printImg2 可以为空的"）
 * - `showImg` = 预览页看到的效果（背景 + 磁环 + 前景 + 线稿图），尺寸与预览页一致
 *
 * ⚠️ 图层坐标口径与 `design-stage` 的 CSS 完全一致（`left:50%; top:50%` + `translate(-50%,-50%)`
 *   + translate / rotate / scale / flip），否则导出的图和画布对不上：
 *   `layout` 是编辑画布尺寸（高 430），输出图按 `k = 输出宽 / layout.width` 等比放大。
 * ⚠️ 文字描边是**两层**渲染（同 `.edit-text`）：先描边色描边 + 填字，再填字色 ——
 *   不能用 `paint-order`（微信开发者工具不认）。
 */

/** 预览图（`showImg`）高度：与预览页 15.10 的 520 保持一致 */
export const SHOW_IMG_HEIGHT = 520;

/**
 * 离屏 canvas 单边上限
 *
 * 磁环图是「原尺寸大图」（可能 2000+），超过平台上限会白屏 / 导出失败；
 * 超了就**等比缩到上限内**（比例不变 → 后台按比例贴图仍然对得上），并且控制台会有日志。
 */
const MAX_CANVAS_SIDE = 4096;

/** 文字描边的绘制系数（`-webkit-text-stroke` 跨着字形轮廓，可见宽度 = 值的一半，同 `TEXT_STROKE_WIDTH_SCALE`) */
const TEXT_STROKE_SCALE = 2;

/** 合成结果（本地临时文件路径；`printImg2` 为空串 = 用户没做前景图） */
export interface DesignExportImages {
  /** 背景素材图（必传） */
  printImg1: string;
  /** 前景素材图（**没做前景图层时是空串**，不生成空白图） */
  printImg2: string;
  /** 预览图（含磁环 + 线稿图，与预览页一致） */
  showImg: string;
  /** 素材图尺寸（= 磁环图宽高，用于排查对位问题） */
  printSize: { width: number; height: number };
}

/**
 * 用户图层的图片已失效（临时文件被回收 / 被清理），**不能下单**
 *
 * 单独一个错误类型是为了让确认订单页能把它和其它失败（网络、接口、支付）区分开：
 * 这种情况要引导用户回编辑页重新添加图片，而不是"支付失败，请重试"。
 */
export class DesignExportImageMissingError extends Error {
  /** 缺失张数（提示文案用） */
  readonly missingCount: number;

  constructor(missingCount: number) {
    super(`有 ${missingCount} 张图片已失效，请回编辑页重新添加`);
    this.name = 'DesignExportImageMissingError';
    this.missingCount = missingCount;
  }
}

/**
 * 一份设计里有多少张**用户图层**的图片现在取不到（0 = 都正常）
 *
 * 确认订单页在"存草稿 / 合成"之前先调它做前置拦截（避免把脏数据写进草稿再报错）；
 * `exportDesignImages` 内部也用它兜底（防预检之后、导出之前的那一小段窗口）。
 */
export async function countMissingLayerImages(design: DesignPreviewData): Promise<number> {
  const srcs = collectDesignImagePaths(design);
  if (!srcs.length) return 0;

  const flags = await Promise.all(srcs.map((src) => isImageAvailable(src)));
  return flags.filter((ok) => !ok).length;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type CanvasCtx = any;
type CanvasImage = any;

/** 建一张离屏 canvas（2d），返回 canvas 与 ctx */
function createCanvas(width: number, height: number) {
  const canvas: any = (Taro as any).createOffscreenCanvas({ type: '2d', width, height });
  const ctx: CanvasCtx = canvas?.getContext?.('2d');
  if (!ctx) throw new Error('createOffscreenCanvas 不可用');
  return { canvas, ctx };
}

/**
 * 把图片（网络地址 / 本地临时路径）加载成 canvas 能画的对象
 *
 * 先 `getImageInfo` 落到本地再给 canvas —— 网络图直接丢给 `createImage` 在部分基础库上会失败，
 * 而且本地路径不受域名/CORS 影响。加载失败返回 null（该图层跳过，不影响其它内容）。
 */
async function loadImage(canvas: any, src: string): Promise<CanvasImage | null> {
  if (!src) return null;

  try {
    const info = await Taro.getImageInfo({ src });
    const image = canvas.createImage();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('image load failed'));
      image.src = info.path || src;
    });
    return image;
  } catch {
    return null;
  }
}

/** 读图片原始宽高（拿不到返回 null） */
async function readImageSize(
  src?: string | null,
): Promise<{ width: number; height: number } | null> {
  if (!src) return null;

  try {
    const info = await Taro.getImageInfo({ src });
    return info.width && info.height ? { width: info.width, height: info.height } : null;
  } catch {
    return null;
  }
}

/** 图层变换 → 输出图坐标（与 CSS 的 transform 顺序一致：先居中、再平移、再旋转、再缩放/镜像） */
function applyLayerTransform(
  ctx: CanvasCtx,
  layer: EditorLayer,
  layout: DesignStageLayout,
  k: number,
) {
  const t = layer.transform;
  ctx.save();
  ctx.translate((layout.width / 2) * k + t.x * k, (layout.height / 2) * k + t.y * k);
  ctx.rotate((t.rotate * Math.PI) / 180);
  ctx.scale(t.scale * (t.flipX ? -1 : 1) * k, t.scale * (t.flipY ? -1 : 1) * k);
}

/** 画图片图层（`aspectFill` 口径：居中裁切填满图层宽高） */
function drawImageLayer(
  ctx: CanvasCtx,
  layer: EditorLayer,
  image: CanvasImage,
  layout: DesignStageLayout,
  k: number,
) {
  const w = layer.base.w;
  const h = layer.base.h;
  if (!image || !w || !h) return;

  applyLayerTransform(ctx, layer, layout, k);

  // aspectFill：按较大的比例铺满，多出来的部分居中裁掉（同 `<Image mode='aspectFill'>`）
  const iw = image.width || 1;
  const ih = image.height || 1;
  const cover = Math.max(w / iw, h / ih);
  const sw = w / cover;
  const sh = h / cover;
  const sx = Math.max((iw - sw) / 2, 0);
  const sy = Math.max((ih - sh) / 2, 0);

  ctx.drawImage(image, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
  ctx.restore();

  // 图片描边（**外描边**，同 `.edit-photo-outline` 的 content-box + border）：
  // 路径外扩 ow/2、线宽 ow → 外沿正好落在 w/2 + ow，内沿贴住图片边缘
  const outlineWidth = getImageOutlineWidth(layer);
  if (outlineWidth > 0) {
    applyLayerTransform(ctx, layer, layout, k);
    ctx.strokeStyle = layer.outlineColor ?? STROKE_DEFAULT_COLOR;
    ctx.lineWidth = outlineWidth;
    ctx.strokeRect(
      -w / 2 - outlineWidth / 2,
      -h / 2 - outlineWidth / 2,
      w + outlineWidth,
      h + outlineWidth,
    );
    ctx.restore();
  }
}

/**
 * 按外壳宽度折行（对齐 `.edit-text` 的 `white-space: pre-wrap` + `word-break: break-all`）
 *
 * 手动回车优先换行，其余逐字符累加测宽、超了就断 —— 与 CSS 的逐字断行基本一致。
 */
function wrapText(ctx: CanvasCtx, content: string, maxWidth: number): string[] {
  const result: string[] = [];

  content.split('\n').forEach((paragraph) => {
    if (!paragraph) {
      result.push('');
      return;
    }

    let line = '';
    for (const char of Array.from(paragraph)) {
      const next = line + char;
      if (line && ctx.measureText(next).width > maxWidth) {
        result.push(line);
        line = char;
      } else {
        line = next;
      }
    }
    result.push(line);
  });

  return result;
}

/** 画文字图层（两层：描边层 = 描边色描边 + 填描边色；填充层 = 填字色） */
function drawTextLayer(ctx: CanvasCtx, layer: EditorLayer, layout: DesignStageLayout, k: number) {
  const content = layer.text || TEXT_PLACEHOLDER;
  const fontSize = layer.fontSize ?? TEXT_DEFAULT_FONT_SIZE;
  const strokeWidth = getTextOutlineWidth(layer) * TEXT_STROKE_SCALE;
  const strokeColor = layer.outlineColor ?? STROKE_DEFAULT_COLOR;
  const lineHeight = fontSize * TEXT_LINE_HEIGHT;
  const fontFamily = layer.fontFamily ? `"${layer.fontFamily}"` : 'sans-serif';
  // 接口字体：字重由选中的字体文件决定，固定 400（同 design-stage）；系统字体才用图层字重
  const fontWeight = layer.fontFamily ? 400 : (layer.fontWeight ?? 400);

  applyLayerTransform(ctx, layer, layout, k);

  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapText(ctx, content, layout.width);
  const totalHeight = lines.length * lineHeight;

  lines.forEach((line, index) => {
    const y = -totalHeight / 2 + lineHeight * (index + 0.5);

    if (strokeWidth > 0) {
      ctx.lineWidth = strokeWidth;
      ctx.strokeStyle = strokeColor;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(line, 0, y);
      ctx.fillStyle = strokeColor;
      ctx.fillText(line, 0, y);
    }

    ctx.fillStyle = layer.color;
    ctx.fillText(line, 0, y);
  });

  ctx.restore();
}

/** 画一整组图层（图片先预加载，避免绘制时出现空帧/顺序问题） */
async function drawLayers(
  canvas: any,
  ctx: CanvasCtx,
  layers: EditorLayer[],
  layout: DesignStageLayout,
  k: number,
) {
  if (!layers?.length) return;

  // 预加载这一组用到的图片（同一地址只加载一次）
  const sources = Array.from(
    new Set(
      layers
        .filter((layer) => layer.type === 'image' && !!layer.src)
        .map((layer) => layer.src as string),
    ),
  );
  const images = new Map<string, CanvasImage>();
  await Promise.all(
    sources.map(async (src) => {
      images.set(src, await loadImage(canvas, src));
    }),
  );

  layers.forEach((layer) => {
    if (layer.type === 'image') {
      const image = layer.src ? images.get(layer.src) : null;
      if (image) drawImageLayer(ctx, layer, image, layout, k);
      return;
    }
    drawTextLayer(ctx, layer, layout, k);
  });
}

/** canvas → 本地临时 png（`uploadImage` 吃文件路径，不吃 base64） */
async function saveCanvas(canvas: any, name: string): Promise<string> {
  const dataUrl: string = canvas.toDataURL('image/png');
  const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
  const filePath = `${Taro.env.USER_DATA_PATH}/${name}-${Date.now()}.png`;

  await new Promise<void>((resolve, reject) => {
    Taro.getFileSystemManager().writeFile({
      filePath,
      data: base64,
      encoding: 'base64',
      success: () => resolve(),
      fail: (err: any) => reject(new Error(err?.errMsg || 'writeFile failed')),
    } as any);
  });

  return filePath;
}

/**
 * 把画布裁成圆角矩形（预览图用，等价 CSS `border-radius` + `overflow: hidden`）
 *
 * ⚠️ 不用 `ctx.roundRect`（小程序基础库支持不全），手写四段 `arcTo` 最稳。
 */
function clipRoundRect(ctx: CanvasCtx, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  if (r <= 0) return;

  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(width, 0, width, height, r);
  ctx.arcTo(width, height, 0, height, r);
  ctx.arcTo(0, height, 0, 0, r);
  ctx.arcTo(0, 0, width, 0, r);
  ctx.closePath();
  ctx.clip();
}

/** 把目标尺寸按平台上限等比缩小（比例不变，后台贴图仍然对得上） */
function clampCanvasSize(width: number, height: number) {
  const factor = Math.min(1, MAX_CANVAS_SIDE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

/**
 * 合成三张图（本地临时文件）
 *
 * @param design 设计快照（`bg` / `fg` 两组图层 + `magnet`）
 * @param art 机型素材（磁环图宽高决定素材图尺寸、线稿图用于预览图）
 * @param layout 编辑画布尺寸（高 430）
 */
export async function exportDesignImages(
  design: DesignPreviewData,
  art: ModelArt,
  layout: DesignStageLayout,
): Promise<DesignExportImages> {
  if (!layout.width || !layout.height) {
    throw new Error('画布尺寸未就绪');
  }

  /**
   * 用户图层的图片是否都还在（用户 2026-11-17）
   *
   * 原来 `loadImage` 失败返回 null、`drawLayers` 里 `if (image)` 直接跳过 —— 用户图片被回收后，
   * 合成出来的是一张**少了图层的图**，下单成功但成品是残的（前端完全没感知）。
   * 这里在画任何东西之前先校验：缺图就抛可识别的错误，让页面拦住支付。
   *
   * ⚠️ 只校验**用户图层**：磁环 / 线稿图属于素材，缺了继续走原来的"跳过"逻辑，
   * 不要把"素材偶发失败"升级成"下不了单"。
   */
  const missing = await countMissingLayerImages(design);
  if (missing > 0) throw new DesignExportImageMissingError(missing);

  // 背景图是必传项（用户 2026-11-02：背景必传、前景可空）—— 空的话宁可在这里报错，
  // 也不要提交一张透明图给后台
  if (!design.bg?.length) {
    throw new Error('缺少背景图');
  }

  /**
   * 已经写出来的本地文件：中途失败要删掉
   *
   * 用户目录有容量上限（满盘时连"保存草稿"都会降级），这些 PNG 一张几 MB，
   * 失败路径上留着只会白占空间（2026-11-17 补）。
   */
  const createdFiles: string[] = [];

  try {
    /* ---------- 1. 素材图尺寸 = 磁环图原始宽高（拿不到就按画布 2 倍兜底） ---------- */
    const ringSize = await readImageSize(art.ringSrc);
    const printSource = ringSize ?? { width: layout.width * 2, height: layout.height * 2 };
    const print = clampCanvasSize(printSource.width, printSource.height);
    const printK = print.width / layout.width;

    /* ---------- 2. printImg1：背景素材（必传） ---------- */
    const bgCanvas = createCanvas(print.width, print.height);
    await drawLayers(bgCanvas.canvas, bgCanvas.ctx, design.bg, layout, printK);
    const printImg1 = await saveCanvas(bgCanvas.canvas, 'design-bg');
    createdFiles.push(printImg1);

    /* ---------- 3. printImg2：前景素材（**没有前景图层就留空**，不生成空白图） ---------- */
    let printImg2 = '';
    if (design.fg?.length) {
      const fgCanvas = createCanvas(print.width, print.height);
      await drawLayers(fgCanvas.canvas, fgCanvas.ctx, design.fg, layout, printK);
      printImg2 = await saveCanvas(fgCanvas.canvas, 'design-fg');
      createdFiles.push(printImg2);
    }

    /* ---------- 4. showImg：预览图（背景 + 磁环 + 前景 + 线稿图，与预览页一致） ---------- */
    const showK = SHOW_IMG_HEIGHT / layout.height;
    const show = clampCanvasSize(layout.width * showK, SHOW_IMG_HEIGHT);
    const showCanvas = createCanvas(show.width, show.height);
    const { ctx: showCtx } = showCanvas;

    /**
     * 预览图要**按壳型圆角裁出来**（用户 2026-11-04：之前是直角）
     *
     * 预览页的画布 `.edit-workspace-canvas` 是 `border-radius: layout.radius` + `overflow: hidden`，
     * 导出的图不裁就会把壳外的内容（图层伸出画布的部分）也带出来，跟页面上看到的不一样。
     * 圆角与画布同一个口径（`getArtLayout` 已按线稿图缩放过），这里按 `showK` 再缩一次即可。
     *
     * ⚠️ `clip()` 必须在画内容**之前**，且不能被内层 `save/restore` 清掉（`drawLayers` 里的
     * save/restore 是配对的，不影响外层 clip）。
     * ⚠️ **只裁 `showImg`**：`printImg1/2` 是给后台贴图的素材，必须保留完整内容（不裁壳）。
     */
    // `layout.radius` 是 `art.radius × 缩放`；万一圆角没量到（alpha 失败）就用 `radiusRatio` 兜一下
    const radiusInLayout = layout.radius || Math.round(layout.width * (art.radiusRatio || 0));
    const showRadius = radiusInLayout * (show.width / layout.width);
    if (showRadius > 0) {
      clipRoundRect(showCtx, show.width, show.height, showRadius);
    }

    await drawLayers(showCanvas.canvas, showCtx, design.bg, layout, show.width / layout.width);

    // 磁环夹在背景与前景之间（同 `DesignStage` 的层序），按画布铺满
    if (design.magnet === 'magnetic' && art.ringSrc) {
      const ring = await loadImage(showCanvas.canvas, art.ringSrc);
      if (ring) showCtx.drawImage(ring, 0, 0, show.width, show.height);
    }

    await drawLayers(showCanvas.canvas, showCtx, design.fg, layout, show.width / layout.width);

    // 线稿图盖在最上层（透明=可印区，摄像头区域不透明 → 天然挡住图层）
    if (art.src) {
      const artImage = await loadImage(showCanvas.canvas, art.src);
      if (artImage) showCtx.drawImage(artImage, 0, 0, show.width, show.height);
    }

    const showImg = await saveCanvas(showCanvas.canvas, 'design-show');
    createdFiles.push(showImg);

    return { printImg1, printImg2, showImg, printSize: print };
  } catch (err) {
    // 合成中途失败（含满盘 writeFile 失败）：把已经写出来的半成品删掉，别占着用户目录
    await removeLocalFiles(createdFiles);
    throw err;
  }
}

/**
 * 删掉本地临时文件（失败忽略）
 *
 * 只用在"导出产物"这种**用完即弃**的文件上：上传成功后没人再读它们，
 * 而它们一张几 MB、又不在 `design-images/` 目录里（`pruneUnreferencedImages` 管不到），
 * 不删就会随下单次数一直堆到用户目录上限。
 */
async function removeLocalFiles(paths: string[]): Promise<void> {
  const list = paths.filter(Boolean);
  if (!list.length) return;

  const fs = Taro.getFileSystemManager();
  await Promise.all(
    list.map(
      (filePath) =>
        new Promise<void>((resolve) => {
          try {
            fs.unlink({ filePath, success: () => resolve(), fail: () => resolve() } as any);
          } catch {
            resolve();
          }
        }),
    ),
  );
}

/**
 * 合成 + 上传，返回可直接给下单接口的三个 URL
 *
 * ⚠️ 字段一一对应（`printImg1` / `printImg2` / `showImg`）；**没有前景时 `printImg2` 返回空串**，
 * 不发起上传（后台按"没传 = 没前景"处理）。
 */
export async function exportAndUploadDesignImages(
  design: DesignPreviewData,
  art: ModelArt,
  layout: DesignStageLayout,
  upload: (filePath: string) => Promise<string>,
): Promise<{ printImg1: string; printImg2: string; showImg: string }> {
  const images = await exportDesignImages(design, art, layout);
  try {
    const [printImg1, printImg2, showImg] = await Promise.all([
      upload(images.printImg1),
      images.printImg2 ? upload(images.printImg2) : Promise.resolve(''),
      upload(images.showImg),
    ]);

    return { printImg1, printImg2, showImg };
  } finally {
    // 上传成功与否都把本地临时图删掉：失败重试会重新合成，留着只会白占用户目录
    await removeLocalFiles([images.printImg1, images.printImg2, images.showImg]);
  }
}
