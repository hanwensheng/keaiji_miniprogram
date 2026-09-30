import ArtApple17Pro from '@/assets/edit/models/apple-17-pro.png';
import ArtHuaweiMate70ProPlus from '@/assets/edit/models/huawei-mate-70-pro-plus.png';

/** 工作区展示高度（设计稿 px，用户 2026-09-28 定的），宽度按线稿图比例自适应 */
export const WORKSPACE_HEIGHT = 430;

export interface ModelArt {
  /** 机型 id，与规格抽屉 `phone-models.ts` 的 `PhoneModel.id` 对齐 */
  id: string;
  /** 线稿图：透明=可印区、四周灰色描边=壳边、**摄像头区域不透明**（天然挡住下层图层） */
  src: string;
  /** 线稿图原始宽高（壳体贴合画布） */
  w: number;
  h: number;
  /**
   * 壳体圆角（原图像素）——**按 45° 对角线量出来的等效圆角**，不是切线点的值
   *
   * 切线（`alpha-edge-x` 在 x=0 处的 y）只对标准圆弧准；iPhone 的角是"连续曲率"（超椭圆），
   * 切线量出 39、对角线量出 42.7，按 39 裁照片就会从角上露出来。
   */
  radius: number;
}

/**
 * 机型线稿图配置
 *
 * 尺寸与圆角是用 `tools/png-measure.mjs` 从线稿图的 **alpha 通道** 量出来的：
 *   `alpha-bbox` 量壳体范围；圆角用 `alpha-edge-x` 逐行取边缘，**找 x≈y 的对角交点 d**，
 *   等效圆角 R = d / (1 - √2/2) ≈ d / 0.2929（这样得到的圆角裁切能完全盖住壳角）
 *
 * TODO: 后续这两个值跟图片一起由接口下发（首页预览图 + 工作区线稿图都按机型取）
 */
export const MODEL_ARTS: ModelArt[] = [
  // 对角线交点 d≈12.5 → R≈42.7，再 +3 安全余量（盖住超椭圆/圆形的差值 + 抗锯齿）
  { id: 'apple-17-pro', src: ArtApple17Pro, w: 243, h: 500, radius: 46 },
  // 对角线交点 d≈8 → R≈27.3，同样 +3
  { id: 'huawei-mate-70-pro-plus', src: ArtHuaweiMate70ProPlus, w: 244, h: 500, radius: 30 },
];

/** 取机型线稿图；命中不了时退化成第一张（接口就绪前本地只有 iPhone 17 Pro / Mate 70 Pro+） */
export function getModelArt(modelId?: string | null): ModelArt {
  return MODEL_ARTS.find((item) => item.id === modelId) || MODEL_ARTS[0];
}

/** 线稿图在工作区里的展示尺寸与圆角（高固定 430，宽/圆角按比例） */
export function getArtLayout(art: ModelArt) {
  const scale = WORKSPACE_HEIGHT / art.h;
  return {
    width: Math.round(art.w * scale),
    height: WORKSPACE_HEIGHT,
    radius: Math.round(art.radius * scale),
    scale,
  };
}
