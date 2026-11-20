import Taro from '@tarojs/taro';

/**
 * 设计稿 px → 当前设备 CSS px 的比例（**与构建层 `config/rpx-cap.ts` 同口径**）
 *
 * 为什么要这个：scss 里的 px 会被构造成
 * `min(N rpx, N×430/750 px, 100vh×N/812)`，即实际尺寸 = `N × min(宽/375, 430/375, 屏高/812)`。
 * 但**内联样式不过 pxtransform、也不参与那套 min()**，所以在 JS 里要给"按设计稿算的高度/字号"时，
 * 必须自己乘这个系数 —— 否则和 scss 里同一块区域的实际高度对不上（典型症状：底栏按 161 预留，
 * 实际内容却是 161×1.15 = 185，底栏往上盖住内容区，用户 2026-11-20 报的"刻度尺覆盖工作区"）。
 *
 * ⚠️ 下面三个常量必须与 `config/rpx-cap.ts` 的 `DESIGN_WIDTH` / `MAX_DESIGN_WIDTH` / `DESIGN_HEIGHT` 一致。
 * ⚠️ 高度用 `screenHeight`（≈ wxss 里的 `100vh`，微信页面在自定义导航下铺满整屏）。
 * 它比 `windowHeight`（不含状态栏）大，所以宁可多预留一点、也不会出现"覆盖内容"。
 */
const DESIGN_WIDTH = 375;
const MAX_DESIGN_WIDTH = 430;
const DESIGN_HEIGHT = 812;

/** 当前设备的设计稿缩放比（1 = 375 宽的基准机；宽屏封顶 430/375；矮屏按屏高缩） */
export function getUiScale(): number {
  const { windowWidth = DESIGN_WIDTH, screenHeight = DESIGN_HEIGHT } = Taro.getWindowInfo() || {};
  return Math.min(
    windowWidth / DESIGN_WIDTH,
    MAX_DESIGN_WIDTH / DESIGN_WIDTH,
    screenHeight / DESIGN_HEIGHT,
  );
}

/** 设备尺寸在整个会话里不变 → 模块级算一次即可 */
export const UI_SCALE = getUiScale();

/**
 * 把设计稿 px 换算成当前设备的 CSS px（内联样式、`bottomBarHeight` 这种"number"参数用）
 *
 * @example `bottomBarHeight={toDevicePx(rulerVisible ? 161 : 107)}`
 */
export function toDevicePx(designPx: number): number {
  return Math.round(designPx * UI_SCALE);
}
