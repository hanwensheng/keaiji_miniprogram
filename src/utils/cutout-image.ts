import Taro from '@tarojs/taro';

/**
 * 抠图上传前的图片处理（对齐 App 的 cutout-service）
 *
 * 服务端约束：文件 ≤ 1 MiB，宽高严格 < 2000。
 * 原图合规就直接用；否则用离屏 canvas 等比缩到 1999 以内，再逐档降质量，
 * 仍超限就继续按 85% 等比缩尺寸（最多 6 轮）。
 */

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_DIMENSION = 1999;
const MIN_DIMENSION = 200;
const QUALITY_STEPS = [0.86, 0.74, 0.62, 0.5, 0.38, 0.28];

type CanvasLike = any;

export interface PreparedCutoutImage {
  filePath: string;
  /** 上传结束后删除临时文件；原图合规时为空 */
  dispose?: () => void;
}

function callFs<T>(fn: (options: any) => void, options: Record<string, unknown>) {
  return new Promise<T>((resolve, reject) => {
    fn({
      ...options,
      success: (res: T) => resolve(res),
      fail: (err: any) => reject(err),
    });
  });
}

async function getFileSize(filePath: string) {
  try {
    const res = await callFs<{ stats?: { size?: number } }>(
      (options) => Taro.getFileSystemManager().stat(options),
      { path: filePath },
    );
    return res?.stats?.size ?? 0;
  } catch {
    return 0;
  }
}

async function loadCanvasImage(canvas: CanvasLike, src: string) {
  const info = await Taro.getImageInfo({ src });
  const image = canvas.createImage();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('图片加载失败'));
    image.src = info.path || src;
  });
  return image;
}

async function writeJpeg(canvas: CanvasLike, quality: number, seq: number) {
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
  const filePath = `${Taro.env.USER_DATA_PATH}/cutout-upload-${Date.now()}-${seq}.jpg`;
  await callFs<void>((options) => Taro.getFileSystemManager().writeFile(options), {
    filePath,
    data: base64,
    encoding: 'base64',
  });
  return filePath;
}

function removeFile(filePath: string) {
  try {
    Taro.getFileSystemManager().unlink({ filePath } as any);
  } catch {
    // 临时文件清理失败不影响主流程
  }
}

export async function prepareCutoutUploadImage(src: string): Promise<PreparedCutoutImage> {
  if (!src) throw new Error('未找到原始图片，请重新添加后再试。');

  const info = await Taro.getImageInfo({ src });
  const width = Math.max(1, info.width || 1);
  const height = Math.max(1, info.height || 1);
  const size = await getFileSize(info.path || src);

  if (size > 0 && size <= MAX_FILE_BYTES && width < 2000 && height < 2000) {
    return { filePath: info.path || src };
  }

  // 按长边等比缩放至 1999 以内，保持原始宽高比不变形
  let scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const minScale = Math.min(scale, MIN_DIMENSION / Math.min(width, height));
  let currentWidth = Math.max(1, Math.round(width * scale));
  let currentHeight = Math.max(1, Math.round(height * scale));

  const canvas: CanvasLike = (Taro as any).createOffscreenCanvas({
    type: '2d',
    width: currentWidth,
    height: currentHeight,
  });
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) throw new Error('图片处理失败，请稍后重试。');

  const image = await loadCanvasImage(canvas, info.path || src);
  let seq = 0;

  for (let round = 0; round < 6; round += 1) {
    canvas.width = currentWidth;
    canvas.height = currentHeight;
    ctx.clearRect(0, 0, currentWidth, currentHeight);
    ctx.drawImage(image, 0, 0, currentWidth, currentHeight);

    for (const quality of QUALITY_STEPS) {
      seq += 1;
      const filePath = await writeJpeg(canvas, quality, seq);
      const nextSize = await getFileSize(filePath);
      if (nextSize > 0 && nextSize <= MAX_FILE_BYTES) {
        return { filePath, dispose: () => removeFile(filePath) };
      }
      removeFile(filePath);
    }

    scale = Math.max(minScale, scale * 0.85);
    currentWidth = Math.min(MAX_DIMENSION, Math.max(1, Math.round(width * scale)));
    currentHeight = Math.min(MAX_DIMENSION, Math.max(1, Math.round(height * scale)));
  }

  throw new Error('抠图素材处理失败，请稍后重试。');
}
