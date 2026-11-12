import Taro, { useReady } from '@tarojs/taro';
import { useEffect, useState } from 'react';
import { isSpecEffectOnShelf, loadSpecEffect } from '@/utils/spec-effect';
import { readGlbBounds } from './glb-bounds';

/**
 * 模型取 `modelLinks` 的**第 2 个**（下标 1）
 *
 * 用户 2026-10-28：「3d 模型接口是图片同级的 `modelLinks` 数组，但是不需要循环，所以图片都是一个模型，
 * 取这个字段里面的第二个数据，下标从 0 开始就是 1」。
 *
 * ⚠️ **模型文件必须没有 `normalized` accessor**（xr-frame 不支持，会整份解析失败）：
 * 原来那个 `..._ippro-double.glb` 的顶点色就是 normalized 整数 → 后端 2026-10-28 重新导出过。
 * 以后换模型要重新核对。
 */
const MODEL_LINK_INDEX = 1;

/** 归一化后模型最长边的世界尺寸（配合组件里固定的相机距离 11.5，任何模型构图都一致） */
const TARGET_SIZE = 8;

/**
 * 渲染分辨率的设备像素比上限（用户 2026-10-29："边缘糊糊的马赛克感觉严重"）
 *
 * ⚠️ 一开始封顶 2 —— 但很多 Android 机 `pixelRatio` 是 2.75~3，封在 2 等于「渲染 2x、屏幕 3x」，
 * 还是被放大一次 → 真机依旧发虚（2026-10-29 用户反馈"电脑上改善、手机还是不行，安兔兔中端机"）。
 * 现在放到 3（= 不压缩设备的真实像素比）；若中低端机掉帧/发热，再往 2 / 1.5 降。
 */
const RENDER_DPR_LIMIT = 3;

/** 读不到包围盒时的兜底参数（老项目那套，只对某个特定模型凑巧对） */
const FALLBACK_SCALE = '55 55 55';
const FALLBACK_POSITION = '0 0 1.68';

export interface ModelTransform {
  /** xr-frame 的 `scale` */
  scale: string;
  /** xr-frame 的 `position`：把包围盒中心平移到世界原点 */
  position: string;
}

const round = (value: number) => Number(value.toFixed(4));

/**
 * 360° 预览页逻辑
 *
 * 关键：**按模型文件自己算包围盒**（`glb-bounds.ts`，Range 只取头部 JSON chunk），得到
 * 视觉中心与尺寸 → 自动居中 + 自动缩放。等价于 web 端 `<model-viewer>` 的默认行为，
 * 换任何模型都不用再手调常量（之前写死 scale/position 就是一路歪的根源）。
 */
export function useModel3dLogic() {
  const [modelSrc, setModelSrc] = useState('');
  /** 空字符串 = 不显示提示 */
  const [tip, setTip] = useState('');
  /** 模型变换（居中 + 缩放）；拿到之前不渲染 3D 组件，避免先按错参数闪一下 */
  const [transform, setTransform] = useState<ModelTransform | null>(null);
  /** 3D 舞台的实际像素尺寸（xr-frame 原生组件必须给具体 px，百分比尺寸在小程序里不可靠） */
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  /** 3D 场景的**物理渲染分辨率**（CSS px × 设备像素比）—— 只给 CSS 尺寸会按 1x 渲染，真机上边缘发虚 */
  const [renderSize, setRenderSize] = useState({ width: 0, height: 0 });

  useReady(() => {
    Taro.createSelectorQuery()
      .select('#model-3d-stage')
      .boundingClientRect((rect: any) => {
        if (!rect || rect.width <= 0 || rect.height <= 0) return;
        const width = Math.round(rect.width);
        const height = Math.round(rect.height);
        setStageSize({ width, height });

        // 按设备像素比放大渲染缓冲区（上限见 RENDER_DPR_LIMIT）
        let rawDpr = 2;
        try {
          rawDpr = Taro.getWindowInfo().pixelRatio || 2;
        } catch {
          rawDpr = RENDER_DPR_LIMIT;
        }
        const dpr = Math.min(rawDpr, RENDER_DPR_LIMIT);
        setRenderSize({ width: Math.round(width * dpr), height: Math.round(height * dpr) });
      })
      .exec();
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      // 与首页轮播 / 规格抽屉同一个效果：走共享 loader（缓存 + `DATA_CACHE_MAX_AGE_MS` 过期重拉）
      const detail = await loadSpecEffect();
      if (!detail) {
        if (!cancelled) setTip('模型加载失败，请稍后重试');
        return;
      }
      // `isShow=0`（下架）→ 不展示后续字段（模型地址也不给）
      if (!isSpecEffectOnShelf(detail)) {
        if (!cancelled) setTip('该效果已下架，暂不可预览');
        return;
      }

      const src = detail.modelLinks?.[MODEL_LINK_INDEX] || '';
      if (!src) {
        if (!cancelled) setTip('暂无可预览的 3D 模型');
        return;
      }

      const bounds = await readGlbBounds(src);
      if (cancelled) return;

      if (bounds) {
        const maxDim = Math.max(bounds.size[0], bounds.size[1], bounds.size[2]) || 1;
        const scale = TARGET_SIZE / maxDim;
        setTransform({
          scale: `${round(scale)} ${round(scale)} ${round(scale)}`,
          position: `${round(-bounds.center[0] * scale)} ${round(-bounds.center[1] * scale)} ${round(
            -bounds.center[2] * scale,
          )}`,
        });
      } else {
        setTransform({ scale: FALLBACK_SCALE, position: FALLBACK_POSITION });
      }
      setModelSrc(src);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { modelSrc, tip, stageSize, renderSize, transform };
}
