import Taro, { useDidHide, useDidShow, useReady, useUnload } from '@tarojs/taro';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import IconCopy from '@/assets/edit/icon_edit_copy.svg';
import IconColor from '@/assets/edit/icon_edit_color.svg';
import IconFont from '@/assets/edit/icon_edit_font.svg';
import IconHorizontal from '@/assets/edit/icon_edit_horizontal.svg';
import IconTop from '@/assets/edit/icon_edit_top.svg';
import IconVertical from '@/assets/edit/icon_edit_vertical.svg';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import {
  getDiyFonts,
  loadDiyFonts,
  resolveFontVariant,
  useFontRevision,
} from '@/components/design-stage/font-library';
import {
  type EditorLayer,
  type Transform,
  IMAGE_STROKE_EXTRA_PX,
  OUTLINE_WIDTH_SCALE,
  STROKE_DEFAULT_COLOR,
  STROKE_DEFAULT_WIDTH,
  STROKE_WIDTH_OPTIONS,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_LINE_HEIGHT,
  TEXT_PLACEHOLDER,
  TEXT_STROKE_EXTRA_PX,
  TEXT_STROKE_WIDTH_SCALE,
  getImageOutlineWidth,
} from '@/components/design-stage/layer';
import { EMPTY_ART, getArtLayout, measureModelArt } from '@/components/design-stage/model-art';
import type { ModelArt } from '@/components/design-stage/model-art';
import { findCachedPhoneModel } from '@/components/spec-drawer/catalog';
import { uploadCutoutImage } from '@/api/modules/cutout';
import { prepareCutoutUploadImage } from '@/utils/cutout-image';
import { consumeCutoutCount, syncCutoutCount, useCutoutCount } from '@/utils/cutout-session';
import {
  clearWorkingDesign,
  hasDesignContent,
  readWorkingDesign,
  rescuePendingWorkingDesign,
  saveWorkingDesign,
} from '@/utils/design-working';
import { readDesignDraft, saveDesignDraft } from '@/utils/design-draft';
import { persistImage, validateDesignImages } from '@/utils/local-image';
import { PREVIEW_PAGE_URL, saveDesignPreview } from '@/utils/design-preview';
import type { DesignPreviewData } from '@/utils/design-preview';
import { confirmSpecOnShelf } from '@/utils/spec-effect';
import { UI_SCALE } from '@/utils/ui-scale';

// 图层模型（`EditorLayer` / `Transform`）与渲染口径（描边/文字的常量 + `getImageOutlineWidth`）
// 2026-10-09 搬到共享组件 `components/design-stage/layer.ts` —— 预览页也要渲染同一套图层，
// 口径只能留一份。这里**原样再导出**，引用方（index.tsx / stroke-sheet / text-sheet /
// layer-drawer）不用改 import 路径。
export type { EditorLayer, Transform };
export {
  IMAGE_STROKE_EXTRA_PX,
  OUTLINE_WIDTH_SCALE,
  STROKE_DEFAULT_COLOR,
  STROKE_DEFAULT_WIDTH,
  STROKE_WIDTH_OPTIONS,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_LINE_HEIGHT,
  TEXT_PLACEHOLDER,
  TEXT_STROKE_EXTRA_PX,
  TEXT_STROKE_WIDTH_SCALE,
  getImageOutlineWidth,
};

export type EditorTab = 'bg' | 'fg';
export type EditTool = 'zoom' | 'rotate' | 'cutout' | 'text' | 'stroke';

/** 底部工具（没选中图层时禁用；**文字工具例外** —— 它随时可点，点了就新建文字图层） */
export const EDIT_TOOLS: { id: EditTool; label: string }[] = [
  { id: 'zoom', label: '缩放' },
  { id: 'rotate', label: '旋转' },
  { id: 'cutout', label: '抠图' },
  { id: 'stroke', label: '描边' },
  { id: 'text', label: '文字' },
];

type CutoutResultState = {
  status: 'processing' | 'success' | 'failure';
  sourceSrc: string;
  resultSrc?: string;
  message?: string;
  elementId: string;
};

function readCutoutErrorText(error: unknown, fallback: string) {
  if (!error || typeof error !== 'object') return fallback;
  const record = error as Record<string, unknown>;
  const text = record.msg ?? record.message ?? record.errMsg;
  return typeof text === 'string' && text.trim() ? text.trim() : fallback;
}

/** 抠图结果下载到本项目持久目录，避免远程图在草稿/导出阶段失效 */
async function persistCutoutResult(remoteUri: string) {
  const res = await Taro.downloadFile({ url: remoteUri });
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error('抠图结果加载失败，请稍后重试。');
  }
  return persistImage(res.tempFilePath);
}

export interface PanelItem {
  id: string;
  label: string;
  icon: string;
}

/** 右侧操作区：按当前工具联动（用户 2026-09-28 给的对应关系） */
const PANEL_BY_TOOL: Record<EditTool, PanelItem[]> = {
  zoom: [
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
  ],
  rotate: [
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
    { id: 'horizontal', label: '水平', icon: IconHorizontal },
    { id: 'vertical', label: '垂直', icon: IconVertical },
  ],
  // 抠图弹层打开时遮罩盖住右侧操作区，这里不需要面板项
  cutout: [],
  text: [
    { id: 'font', label: '字体', icon: IconFont },
    { id: 'style', label: '样式', icon: IconColor },
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
  ],
  stroke: [
    { id: 'style', label: '样式', icon: IconColor },
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
  ],
};

/**
 * 刻度尺参数（**本页自己这一套**：根数/间距/换算系数都按设计图来，别照搬 editor-crop 的）
 *
 * 刻度带总宽 = 400 × 5px = 2000px，半宽 1000px；实际用到的最大偏移是缩放的 ±450px（10×），
 * 所以任何取值都铺得满、两端不会露白。
 */
export const MARK_COUNT = 401;
export const MARK_GAP = 4;
/** 刻线自身宽度（px）—— 与 scss 的 `width: 1PX` 对齐 */
const RULER_TICK_WIDTH = 1;
/**
 * 刻度尺的**一格有多宽**（px）：`MARK_GAP` 4 + 刻线自身 1
 *
 * ⚠️ 下面的「一格 = 多少数值」必须和它成对看 —— 一格 5px，所以「0.1× / 格」= 拖动 5px 变 0.1。
 */
const RULER_TICK_PITCH = MARK_GAP + RULER_TICK_WIDTH;
/**
 * 刻度带半宽（px，= 400 × 5 / 2 = **1000**）：缩放偏移的上限兜底（正常范围用不到，见上面总宽），
 * 同时给刻度带的居中位移用（`index.tsx` 里 `translateX(-1000px + 偏移)`）
 *
 * ⚠️ 居中**不要写 `-50%`**：刻度带实际宽 2001px（401 根 × 1 + 400 × 4 间隙），`-50%` = −1000.5px，
 * 半像素位移会让 401 根 1px 刻线全部落在半像素上（iOS 上就是一层"淡淡的糊")。用整数 1000px 居中。
 */
export const RULER_STRIP_HALF_WIDTH = ((MARK_COUNT - 1) * RULER_TICK_PITCH) / 2;
/**
 * 缩放：**一小格 = 0.1×**（同 app 的 `SCALE_VALUE_PER_TICK`；每 5 格一根长刻线 = 0.5×）
 *
 * ⚠️ 用户 2026-11-10：刻度和数值必须**线性绑定** —— 滑一格数值就变 0.1。
 * 之前用的是 log2（100px 一档倍率），刻度线和数值对不上、手感也别扭，已废弃。
 */
const RULER_SCALE_PER_TICK = 0.1;
/** 旋转：**一小格 = 3°**（同 app 的 `ROTATION_DEGREES_PER_TICK`；每 5 格 = 15°） */
const RULER_DEGREES_PER_TICK = 3;
/** 换算：倍数每 1× 走多少 px（= 5 / 0.1 = 50） */
const RULER_PX_PER_SCALE_UNIT = RULER_TICK_PITCH / RULER_SCALE_PER_TICK;
/** 换算：每 1° 走多少 px（= 5 / 3 ≈ 1.67） */
const RULER_PX_PER_DEGREE = RULER_TICK_PITCH / RULER_DEGREES_PER_TICK;
/**
 * 旋转时刻度带的**循环长度**（px）：5 格 = 25px = 15°
 *
 * 刻度图案每 5 格完全重复（长刻线 + 4 根短刻线），所以按它取模后观感连续，
 * 但刻度带永远不会跑到端点、任何角度都不会整条跳（同 app 的 `stripOffset % (tickGap * 5)`）。
 */
const RULER_STRIP_CYCLE = RULER_TICK_PITCH * 5;
/** 缩放范围与裁剪页一致（默认 1 = 图片原始基准大小，不强制铺满壳面） */
const MIN_SCALE = 0.1;
const MAX_SCALE = 10;
/** 拖动吸附回中的阈值（px） */
const SNAP = 6;
/**
 * 图层至少留在壳面内的宽度（px，壳面坐标）—— 同 app 的 `DIY_MIN_VISIBLE_EDGE = 24`
 *
 * 不夹位移的话图层能被拖到壳面**完全外面**，一失焦壳外那层 30% 半透明也跟着消失 →
 * 再也点不回来（用户 2026-11-10 报的）。24 是 app 里的值：既允许把照片大半挪出去做构图，
 * 又永远留一条能被点到的边。
 */
const MIN_VISIBLE_EDGE = 24;

/**
 * 底栏高度（设计稿 px，**带刻度尺**那一档）
 *
 * 用户 2026-11-20：画布尺寸不能随刻度尺显隐来回跳（选中图层 → 刻度尺出现 → 底栏 107→161）
 * → 页面**始终按 161 预留**，画布缩放全程不变。刻度尺收起时底栏上方会多一条空白，用户已确认接受。
 */
export const RULER_BAR_HEIGHT = 161;

/**
 * 夹住位移：保证图层**至少还有 `MIN_VISIBLE_EDGE` 留在壳面内**
 *
 * 位移是相对壳面中心算的（`translate(-50%,-50%) translate(x,y)`）：某条边到壳面中心的距离
 * = 半宽 + x，所以限制「左边缘 ≤ W − 24 / 右边缘 ≥ 24」等价于把 x 夹在
 * `[24 − 半宽 − W/2, W − 24 + 半宽 − W/2]`。
 *
 * ⚠️ 半宽/半高要用**旋转后的外接框**（`|cos|·hw + |sin|·hh`）：长条图转 90° 后真实占位
 * 变成窄高，若按未旋转的宽算，能被推到「外接框有 24px 在壳内、实际一个像素都不在」的位置。
 */
function clampLayerTranslate(
  x: number,
  y: number,
  size: { w: number; h: number; rotate: number },
  layout: { width: number; height: number },
) {
  const rad = ((size.rotate % 360) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const halfW = (size.w * cos + size.h * sin) / 2;
  const halfH = (size.w * sin + size.h * cos) / 2;
  // 比 24 还小的图层按它自己的尺寸算，避免下界反超上界
  const edgeX = Math.min(MIN_VISIBLE_EDGE, halfW * 2);
  const edgeY = Math.min(MIN_VISIBLE_EDGE, halfH * 2);
  return {
    x: clamp(x, edgeX - halfW - layout.width / 2, layout.width - edgeX + halfW - layout.width / 2),
    y: clamp(
      y,
      edgeY - halfH - layout.height / 2,
      layout.height - edgeY + halfH - layout.height / 2,
    ),
  };
}
/**
 * 手势松手后多久以内的 click 算「手势的尾巴」（毫秒）
 *
 * 拖动 / 双指结束后浏览器**有时**会补一次 click，那一下不能当点空白；用时间窗而不是布尔标记，
 * 是因为多数情况下压根不补 click —— 布尔会一直挂着，把下一次真正的点空白吞掉（2026-11-10 修的 bug）。
 */
const GESTURE_CLICK_WINDOW = 350;
/**
 * 默认摆放时工作区两侧各留的余量（px，合计 24 → 每侧 12）
 * 手柄压在虚线框角上、向外探出 12px，留这么多正好让框和手柄都落在工作区内
 */
const FIT_INSET = 24;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const normalizeRotate = (r: number) => ((r % 360) + 360) % 360;
const angleOf = (cx: number, cy: number, c: { x: number; y: number }) =>
  (Math.atan2(cy - c.y, cx - c.x) * 180) / Math.PI;

/**
 * 容错解码一个路由参数（发送端 `encodeURIComponent`）
 *
 * ⚠️ **不要在渲染期直接读 `Taro.getCurrentInstance().router`**：它是**全局**的（指向栈顶页），
 * 编辑页被压到预览页 / 确认订单页下面后会读到别人的参数 —— 见 `useEditorNewLogic` 里
 * `routeParamsRef` 的注释（2026-11-10 iOS 真机「下单后草稿变两条 + 磁吸丢失」的根因）。
 */
function decodeRouterParam(raw?: string): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    // 值不是编码态（或含裸 %，如「50%」）：按原值用，别丢成空串
    return raw;
  }
}

/** 默认变换（scale=1 = 默认适配尺寸，整图放进壳内且手柄点得到） */
const DEFAULT_TRANSFORM: Transform = { scale: 1, x: 0, y: 0, rotate: 0 };
const EMPTY_SIZE = { w: 0, h: 0 };
/** 复制图层时的偏移（px，和 app 一致） */
const COPY_OFFSET = 12;
/** 连续新建文字图层时逐个错开的步长（px）：免得几个空文字图层完全叠在一起 */
const LAYER_OFFSET_STEP = 12;
/**
 * 文字图层虚线框的内边距（设计稿 px）
 *
 * 文字不像图片有明确边界，框贴着字看起来局促，所以往外扩一圈留白。
 * 框是居中定位的（translate(-50%,-50%)），扩出去是对称的，不会让文字位置跑偏；
 * 内边距**跟着缩放一起放大**（乘以 transform.scale），这样不同缩放下观感一致。
 * TODO: 字号做成可调之后，这里可以改成按字号的比例（比如 fontSize * 0.3）
 */
export const TEXT_FRAME_PADDING = 8;
/** 文字字数上限（和 app 一致：100） */
export const TEXT_MAX_LENGTH = 100;

/** 文字弹层要打开哪个一级视图（色板是「样式」里的二级视图，不在这里） */
export type TextSheetMode = 'font' | 'style';

/**
 * 文字颜色预设（和 app 的 `DIY_TEXT_COLOR_PRESETS` 一致）
 *
 * 字体列表 2026-10-30 起走接口（`POST /v1/bizFont/findAllBySearch`），口径在
 * `components/design-stage/font-library.ts`；本地那 5 张字体名图片已不再引用。
 */
export const TEXT_COLOR_PRESETS = [
  '#FFFFFF',
  '#FFE863',
  '#5C85FF',
  '#69FF78',
  '#F14800',
  '#000000',
];

/**
 * 新建文字图层的默认颜色（黑）
 *
 * 也是预设里的最后一个色块 → 样式弹层打开时对号落在最后那个黑色块上。
 * （2026-09-30 用户确认过默认就是黑；设计图那张对号在白色上的，是"当时选中了白"的状态，不是默认。）
 */
export const TEXT_DEFAULT_COLOR = '#000000';

/**
 * 描边：颜色预设 + 离散粗细档（**图片和文字图层共用**同一套档位、同一个弹层；渲染方式按类型分）
 *
 * 数值全部同 app 的图片描边（`DIY_IMAGE_OUTLINE_COLOR_PRESETS` / `DIY_IMAGE_OUTLINE_WIDTH_PRESETS`）——
 * 文字描边是 2026-09-30 加的需求，app 里没有，只是沿用同一套颜色/档位：
 * 预设 10 个色、粗细 `[0,2,4,6,8,10]`（0 = 关闭描边）、默认白 + 4。
 */
export const STROKE_COLOR_PRESETS = [
  '#FFFFFF',
  '#000000',
  '#FFFF9E',
  '#FFEFA9',
  '#FFC3A9',
  '#FFA9A9',
  '#F14800',
  '#D8FFA9',
  '#7DCF72',
  '#DDE1FF',
];

/**
 * 字重默认值
 *
 * 现在字重**不是固定 5 档**了（用户 2026-10-30）：思源黑体的每个字重是接口里一条独立记录，
 * 聚合后成为该字体的「变体」（超细 250 / 细 300 / 常规 400 / 中等 500 / 粗 700 / 加粗 900），
 * 刻度由 `font-library.ts` 的 `DiyFont.variants` 动态生成；其它字体只有一个变体、不显示刻度。
 */
export const TEXT_WEIGHT_DEFAULT = 400;
/**
 * 单个场景的图层数上限（用户 2026-09-29 定的 20，超出给提示）
 * 注意是**按场景**算：背景图 / 前景图各自最多 20 个（它们是两份独立的设计）
 */
export const MAX_LAYERS = 20;
/**
 * 前景图场景里**背景参照层**不透明度的**默认值**（同 app 的 `DIY_DEFAULT_DUAL_BACKGROUND_OPACITY`）
 *
 * 用户 2026-10-08：切到前景图时背景图要**同屏显示在下面**当参照（否则在空白壳上摆前景完全没法对位），
 * 淡化到 50% 让前景更醒目；参照层只读、不可点选。
 * 现在它只是**初值** —— 前景图左侧那个「背景透明」滑块（`backdropOpacity`）可以改，
 * 范围是 `BACKDROP_OPACITY_MIN`(0.1) ~ 1。
 */
export const BACKDROP_OPACITY = 0.5;
/**
 * 「背景透明」滑块的**最低值 10%**（用户 2026-10-08：不能把背景压到看不见）
 *
 * 值就是背景参照层的 `opacity`，所以 0.1 = 背景最淡也保留一成的可见度；滑块的把手、已选段、
 * 显示的百分比全都由这个值算，拉到最低会停在 10% 这一档（不会贴到轨道底端）。
 */
export const BACKDROP_OPACITY_MIN = 0.1;
/** 「背景透明」滑块的**轨道** id（拖动时用它量屏幕位置，见 `backdropRectRef`） */
export const BACKDROP_TRACK_ID = 'edit-backdrop-track';
/** 量文字尺寸用的节点 id（虚线框要贴合文字，必须量真实宽高） */
export const TEXT_MEASURE_ID = 'edit-text-measure';
// 注：这里原来有 `FRAME_RADIUS = 8`（虚线框圆角），2026-09-30 用户要求
// 「虚线框 / 图片 / 描边（壳内壳外）全部取消圆角 → 直角」后已删除；
// 若以后要恢复圆角：屏幕上的 8px 得写成 `FRAME_RADIUS / transform.scale`（那几层都带 scale）。

let layerSeq = 0;
const createLayerId = () => `layer-${Date.now()}-${(layerSeq += 1)}`;

/**
 * 新建文字图层的**初始尺寸估算**
 *
 * 图片图层是拿到 `getImageInfo` 尺寸后才插入的，所以虚线框和图片天生同一帧出现；
 * 文字图层的宽高只能渲染后量出来（异步），如果等量完再画框就会出现"文字先出、框后到"。
 * 所以先按占位文案估一个：中文一个字正好 1em → 宽 = 字数 × 字号，高 = 字号 × 行高。
 * 新图层一定是空文案（显示「点击编辑文字」6 个字），估值和量出来的真实值基本一致（≤1px，看不出来）。
 */
const estimateTextSize = (text: string, fontSize: number) => {
  const chars = (text || TEXT_PLACEHOLDER).length;
  return { w: Math.round(chars * fontSize), h: Math.round(fontSize * TEXT_LINE_HEIGHT) };
};

/**
 * 编辑区（设计区）逻辑
 *
 * 图层（从下到上）：壳底色 → 当前场景的图层数组（靠后的盖在上面）→ **线稿图**（透明=可印区、
 * 摄像头不透明，天然挡住下面所有图层）。手势绑在**内层画布容器 `.edit-workspace-canvas`** 上，
 * 线稿图是它的**兄弟节点**（`pointer-events: none`、排在它之后），所以隔着线稿图也能拖拽/缩放
 * 当前选中的图层；每个图层被选中时各自显示虚线框 + 三个操作图标。
 *
 * TODO: **画布上绘制描边**（弹层与 `outlineColor/outlineWidth` 字段已落，见 CLAUDE.md 15.4）、
 * 导出下单（Canvas 合成 + 摄像头区镂空）待做
 */
export function useEditorNewLogic() {
  /**
   * 本页的路由参数：**挂载时定死**（同一个页面实例的参数一辈子不变）
   *
   * ⚠️ 2026-11-10 iOS 真机 100% 复现的 bug（安卓 / 开发者工具不复现），根因就在这里：
   * `Taro.getCurrentInstance().router` 是**全局** Current（指向栈顶页）。编辑页去预览页 / 确认订单页后
   * 会被压到栈下，此时全局 router 变成栈顶页的参数（没有 `draftId`、机型、`magnet`）；
   * 而编辑页隐藏期间**仍会重渲染**（接口字体加载完、文字量尺回来、BasePage 底栏测量重试…）。
   * 只要重渲染一次：
   *   `draftId` 变空 → `draft`/`restoreDesign` 变 null → `selection` 塌成 null
   *   → `currentDesign` 退化成 `{ modelId: art.id, modelName: '', magnet: 'none' }`
   *   → 1s 防抖把这份「无名机型 + 无磁吸」写进工作快照
   *   → 下单后 `reLaunch` 销毁页面栈时，`useUnload` 看到快照还在 → `saveDesignDraft(latest, '')`
   *     **新增一条草稿**（标题退化成机型 id = 用户说的"标题变成编号"，磁吸也没了）。
   * 定死之后：隐藏期间的重渲染读到的永远是本页真实参数，整条塌陷链路直接断掉。
   */
  const routeParamsRef = useRef<Record<string, string>>(
    (Taro.getCurrentInstance().router?.params ?? {}) as Record<string, string>,
  );
  const readRouterParam = useCallback(
    (key: string) => decodeRouterParam(routeParamsRef.current[key]),
    [],
  );

  /** 从草稿箱进来的草稿 id（`?draftId=xxx`）；从首页 / 抽屉进来时没有 */
  const draftId = readRouterParam('draftId');
  /** 首页「意外退出」弹窗点「重新打开」进来的（`?resume=1`） */
  const resuming = readRouterParam('resume') === '1';

  /** 草稿箱那条草稿：两组图层当 `layersByScene` 的**初值**恢复；存草稿时用它顶掉旧记录 */
  const draft = useMemo(() => (draftId ? readDesignDraft(draftId) : null), [draftId]);
  /** 「重新打开」时读的工作快照（`utils/design-working.ts`，意外退出前边做边存的那份） */
  const working = useMemo(() => (resuming ? readWorkingDesign() : null), [resuming]);

  /** 要恢复进画布的那份设计：草稿箱那条（`?draftId`）或工作快照（`?resume=1`），两者只会有一个 */
  const restoreDesign = draft?.design ?? working?.design ?? null;

  /**
   * 抽屉「去制作」带过来的机型 + 磁吸
   *
   * 恢复场景（草稿箱 / 意外退出）路由不一定带机型参数，缺了就用要恢复的那份设计里的机型兜底。
   */
  const selection = useMemo<SpecSelection | null>(() => {
    const modelId = readRouterParam('modelId') || restoreDesign?.modelId || '';
    if (!modelId) return null;

    return {
      // ⚠️ 品牌也要能用草稿/快照里的兜底：从草稿箱进编辑页时路由只带 `draftId`，
      // 没有 brandId 的话下单会被后端挡（`参数错误:brandId_不能为null`，2026-11-02 踩到）
      brandId: readRouterParam('brandId') || restoreDesign?.brandId || '',
      brandName: readRouterParam('brandName') || restoreDesign?.brandName || '',
      modelId,
      modelName: readRouterParam('modelName') || restoreDesign?.modelName || '',
      magnet:
        (readRouterParam('magnet') || restoreDesign?.magnet) === 'magnetic' ? 'magnetic' : 'none',
    };
  }, [restoreDesign, readRouterParam]);

  /**
   * 当前机型素材（线稿图 / 空态底图 / 磁环图 / 宽高 / 圆角）
   *
   * 来源只有两条（用户 2026-10-30：**不再单独请求机型详情**，抽屉的型号接口已经把素材一起返回了）：
   * 1. 草稿 / 「重新打开」→ 设计快照里的 `art`（宽高已量好，直接用，已有图层不会错位）；
   * 2. 抽屉「去制作」→ `spec-drawer` 缓存里那条型号的 `art`（宽高先为 0，进页面量）。
   */
  const [art, setArt] = useState<ModelArt>(
    () => restoreDesign?.art ?? findCachedPhoneModel(selection?.modelId)?.art ?? EMPTY_ART,
  );

  /** 量素材的进行中 Promise（进页面只跑一次，`useReady` 与上传入口共用） */
  const artMeasureRef = useRef<Promise<ModelArt> | null>(null);

  /**
   * 保证画布素材已就绪（线稿图宽高 + 壳型圆角）
   *
   * ⚠️ 这是插入图片的**前提**：`layout.width` 为 0 时 contain 只能算出 40px（`FIT_INSET` 的兜底），
   * 2026-10-30 用户报的"选完图片回到编辑器，图特别小"就是这个原因。
   */
  const ensureArtMeasured = useCallback(() => {
    if (art.w || !art.src) return Promise.resolve(art);

    if (!artMeasureRef.current) {
      artMeasureRef.current = measureModelArt(art).then((next) => {
        if (next.w) {
          setArt(next);
        } else {
          // 量取失败（网络 / 图挂了）→ 清掉，下次点上传时还会再试一次
          artMeasureRef.current = null;
        }
        return next;
      });
    }
    return artMeasureRef.current;
  }, [art]);

  /** 进页面就把素材量出来（不等相册，能早则早；量取失败保持空素材、画布不渲染） */
  useEffect(() => {
    void ensureArtMeasured();
  }, [ensureArtMeasured]);

  /**
   * 字体列表：进页面就预取（用户建文字图层时默认字体要用第一项）
   *
   * 失败不弹提示，字体弹层里自己给「加载失败，点击重试」。
   */
  useEffect(() => {
    void loadDiyFonts();
  }, []);

  /** 工作区展示尺寸（高固定 430，宽/圆角按线稿图比例；宽高没量到前是 0 宽） */
  const layout = useMemo(() => getArtLayout(art), [art]);

  /**
   * 图层数据：**每个场景（背景图 / 前景图）各自一组图层**，数组顺序 = 层级（靠后的盖在上面）
   * 一次「上传图片」= 往当前场景 push 一个图片图层；点「文字」= push 一个文字图层；
   * 两者都受 `MAX_LAYERS` 约束
   */
  const [layersByScene, setLayersByScene] = useState<Record<EditorTab, EditorLayer[]>>(() => ({
    // 恢复场景（草稿箱 / 意外退出「重新打开」）：把那份设计的两组图层当**初值**恢复
    bg: restoreDesign?.bg ?? [],
    fg: restoreDesign?.fg ?? [],
  }));
  /** 当前选中的图层 id（null = 没选中 → 虚线框/操作图标隐藏、操作禁用） */
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);

  /**
   * 已失效的图片路径（用户 2026-11-17）
   *
   * 来源两路：① 恢复草稿 / 意外退出快照后 `validateDesignImages` 的 `access` 预检；
   * ② 画布 `<Image onError>`（有些环境对不存在的路径不触发，所以只当补充）。
   *
   * ⚠️ **按路径记、不写进图层数据**：草稿结构不用改，复制图层共用同一个 src 也能一起标出来；
   * 用户重新选图后新路径不在集合里，占位自然消失（不用手动清）。
   */
  const [invalidSrcs, setInvalidSrcs] = useState<string[]>([]);
  const markImageInvalid = useCallback((_layerId: string, src: string) => {
    if (!src) return;
    setInvalidSrcs((prev) => (prev.includes(src) ? prev : [...prev, src]));
  }, []);

  /**
   * 恢复草稿 / 「重新打开」进来 → 校验图片还在不在（用户 2026-11-17）
   *
   * ⚠️ 只**校验**、不迁移老路径（用户 2026-11-17 明确：老草稿直接清空，不做兼容）。
   * ⚠️ 异步回来时**只更新失效集合、不碰图层数据**：用户这会儿可能已经删了图层 / 换了图，
   * 整体覆盖图层会把他刚做的操作冲掉。
   * ⚠️ 首帧不等它：画布先用原路径渲染（加载失败 `onError` 也会兜住），不让进页面白等。
   */
  useEffect(() => {
    if (!restoreDesign) return;

    let cancelled = false;
    void validateDesignImages(restoreDesign).then((res) => {
      if (cancelled || !res.invalidSrcs.length) return;

      setInvalidSrcs((prev) => Array.from(new Set([...prev, ...res.invalidSrcs])));
      Taro.showToast({
        title: `有 ${res.invalidSrcs.length} 张图片已失效，请点图层重新添加`,
        icon: 'none',
        duration: 2500,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [restoreDesign]);

  // 背景图 / 前景图（背景图场景为空时前景图不可用；背景图点确认后自动切前景图）
  const [tab, setTab] = useState<EditorTab>('bg');
  const cutoutCount = useCutoutCount();

  /** 当前场景的图层（数组顺序 = 从下到上） */
  const layers = layersByScene[tab];
  /** 当前场景有没有图层：工作区、图层抽屉、✓、禁用态、手势等按它算（**语义不变**） */
  const hasLayers = layers.length > 0;
  /**
   * 前景图场景下、同屏显示在下面的**背景参照层**（背景图场景时为空）
   *
   * 用户 2026-10-08：切到前景图时背景图仍要在画布上看得见（淡化 `BACKDROP_OPACITY`）当参照。
   * 只读：渲染时不带 `data-role`，外层 `pointer-events: none` → 点不到、选不中、不参与手势。
   */
  const backdropLayers = tab === 'fg' ? layersByScene.bg : [];
  /**
   * 画布上有没有东西可显示（当前场景图层 **或** 背景参照层）——
   * 预览图 / 线稿图 / 壳型圆角按它算。
   * ⚠️ 和 `hasLayers` 不是一个语义：`hasLayers` 管的是**禁用态**，这个只管**视觉**。
   */
  const hasCanvasContent = hasLayers || backdropLayers.length > 0;
  /**
   * 底部「✓」能不能点（用户 2026-10-08）：**背景图**要求先有图层（没东西可下一步）；
   * **前景图常驻可点** —— 没图层也能点，点了弹「前景图缺失」确认弹窗
   * （app 的 `DiyMissingForegroundDialog` 同款，比"纯透明前景"的弱提示更明确）。
   */
  const canConfirm = hasLayers || tab === 'fg';
  /**
   * 磁环线稿（首页选了「有磁吸」**且**该机型有素材时才有值）
   *
   * 用户 2026-10-08：**只在前景图场景**渲染，位置夹在**背景参照层与前景图层之间**
   * （app 的语义原文："磁环线稿显示在背景图和前景图之间"）；素材与机型线稿**同坐标系**，
   * 所以渲染时按 `layout` 的宽高铺满即可、不需要定位。⚠️ 背景图场景**不显示**（用户确认）。
   * 素材 = 机型字段 `modelRingImg`（原尺寸大图、与线稿同比例 → 按 `layout` 宽高铺满，见 `model-art.ts`）。
   */
  const ringSrc = tab === 'fg' && selection?.magnet === 'magnetic' ? art.ringSrc : undefined;
  /** 前景图能不能用：必须先有背景图（app 的流程也是先做背景图再做前景图） */
  const canUseForeground = layersByScene.bg.length > 0;
  /**
   * 弹层的**实时预览**（不写进图层，用户 2026-10-30）
   *
   * 字体 / 样式 / 描边弹层里点选就立刻调这里 → 画布跟着变；
   * X / 点遮罩 = 清空 → 画布还原图层原值；✓ = 把草稿写进图层（同一次更新里清空预览，不会闪回）。
   * 只作用于**当前选中图层**（弹层是模态的，正常路径下选中项不会变）。
   */
  const [stylePreview, setStylePreview] = useState<Partial<EditorLayer> | null>(null);

  const handleStylePreview = useCallback((patch: Partial<EditorLayer>) => {
    setStylePreview(patch);
  }, []);

  /** 画布渲染用的图层：当前选中图层套上预览值，其余原样 */
  const renderLayers = useMemo(
    () =>
      stylePreview && activeLayerId
        ? layers.map((layer) =>
            layer.id === activeLayerId ? { ...layer, ...stylePreview } : layer,
          )
        : layers,
    [layers, stylePreview, activeLayerId],
  );

  /** 选中项变了（切场景 / 删图层 / 点了别的图层）→ 丢掉预览，别作用到新选中图层上 */
  useEffect(() => {
    setStylePreview(null);
  }, [activeLayerId]);

  /**
   * 当前选中的图层
   *
   * ⚠️ 取的是**渲染版**（`renderLayers`）：预览换了字体后，量尺节点也要用新字体量，
   * 否则虚线框宽度跟画布上的文字对不上。
   */
  const activeLayer = useMemo(
    () => renderLayers.find((layer) => layer.id === activeLayerId) || null,
    [renderLayers, activeLayerId],
  );
  /**
   * 焦点：**有选中图层就是聚焦**（显示虚线框 + 三个操作图标 + 壳外半透明部分，操作可用）；
   * 点空白 → 取消选中（这些都隐藏）。多图层就是靠它：选哪个图层，框和图标就跟到哪个。
   */
  const focused = !!activeLayer;
  /** 选中图层的变换 / 基准尺寸：手势、刻度尺、虚线框、铺满换算全部作用于它 */
  const transform = activeLayer?.transform ?? DEFAULT_TRANSFORM;
  const baseSize = activeLayer?.base ?? EMPTY_SIZE;
  /**
   * 虚线框能不能画：尺寸还没量出来时先别画。
   *
   * 新建文字图层是"先插进数组（base 还是 0×0）、下一帧才量出真实宽高"，
   * 中间这一两帧如果照常渲染，0×0 的框会让三个手柄**挤在中心点上**，
   * 量好尺寸后再"啪"地撑开 —— 就是用户看到的"闪一下 / 撑开"。
   */
  const frameReady = baseSize.w > 0 && baseSize.h > 0;

  /** 图层的增删改（都在当前场景上操作） */
  const updateLayers = useCallback(
    (updater: (prev: EditorLayer[]) => EditorLayer[]) => {
      setLayersByScene((prev) => ({ ...prev, [tab]: updater(prev[tab]) }));
    },
    [tab],
  );

  /** 更新**当前选中图层**的变换（手势 / 刻度尺都走它，用法和以前的 setTransform 一致） */
  const setTransform = useCallback(
    (updater: (prev: Transform) => Transform) => {
      if (!activeLayerId) return;
      updateLayers((prev) =>
        prev.map((layer) =>
          layer.id === activeLayerId ? { ...layer, transform: updater(layer.transform) } : layer,
        ),
      );
    },
    [activeLayerId, updateLayers],
  );

  /** 图层抽屉（底部弹出）的显隐 */
  const [layerDrawerVisible, setLayerDrawerVisible] = useState(false);

  /** 图层数到上限时的提示（三个「添加」入口共用：文字工具 / 上传图片 / 复制图层） */
  const showLayerLimitHint = useCallback(() => {
    // 用弹窗而不是 toast：文案 27 个字，toast（icon:'none'）最多两行容易被截断
    Taro.showModal({
      title: '提示',
      content: `当前设计最多支持 ${MAX_LAYERS} 个图层，请先删除部分图层后再添加`,
      showCancel: false,
      confirmText: '知道了',
    }).catch(() => {});
  }, []);

  /**
   * 切场景：背景图/前景图各自独立。
   * 前景图场景自身可以为空（能进去先选图），但背景图场景为空时不允许进前景图。
   * 切过去后自动选中该场景最上面那个图层（和 app 的行为一致）。
   */
  const handleTabClick = useCallback(
    (next: EditorTab) => {
      if (next === 'fg' && layersByScene.bg.length === 0) return;
      setTab(next);
      const nextLayers = layersByScene[next];
      setActiveLayerId(nextLayers.length ? nextLayers[nextLayers.length - 1].id : null);
    },
    [layersByScene],
  );

  // 底部工具（没选中图层时禁用；**文字例外**，见下）
  const [tool, setTool] = useState<EditTool>('zoom');
  /**
   * 点底部工具。
   *
   * 「文字」和 app 一样**不受"必须先选中图层"限制**：点了就切到文字工具，
   * 并且**每点一次都新建一个文字图层**（哪怕当前选中的就是文字图层）——
   * 用户要的是"一直点一直出现"，位置按已有文字图层个数错开一点，免得叠在一起看不出来。
   * 想改已有文字的文案：直接点画布上那段文字即可（进编辑，不会新建）。
   * 其余工具仍要求先选中图层。
   */
  const handleToolClick = useCallback(
    (next: EditTool) => {
      if (!focused && next !== 'text') return;

      // 「抠图」只有**未抠图过的图片图层**可点：点开底部弹层，先拉一次真实剩余次数（App 同款 /v1/appUser/find）
      if (next === 'cutout') {
        if (activeLayer?.type !== 'image' || activeLayer.isCutout) return;
        setTool(next);
        setCutoutSheetVisible(true);
        void syncCutoutCount({ force: true });
        return;
      }

      // 「描边」= 描边样式弹层：点这个 tab **直接弹层**（和右侧操作区的「样式」是同一个功能，见 CLAUDE.md 15.4）
      // 图片 / 文字图层都支持 —— 图片是矩形外描边，文字跟着**字形**描边（异形）
      if (next === 'stroke') {
        setTool(next);
        setStrokeSheetVisible(true);
        return;
      }

      if (next === 'text') {
        // 到上限就别建了（也不切工具，免得切到文字却没有新图层出来）
        if (layers.length >= MAX_LAYERS) {
          showLayerLimitHint();
          return;
        }
        setTool(next);
        // 0 / 12 / 24 / 36 循环错开（每 4 个回到中心，避免跑太偏）
        const step =
          (layers.filter((layer) => layer.type === 'text').length % 4) * LAYER_OFFSET_STEP;
        // 默认字体 = 接口列表第一项 + 它的默认变体（同 app）；列表还没回来（极快点击）就先不设
        const defaultFont = getDiyFonts()[0];
        const defaultVariant = defaultFont ? resolveFontVariant(defaultFont) : null;
        const layer: EditorLayer = {
          id: createLayerId(),
          type: 'text',
          text: '', // 空串 → 画布上显示「点击编辑文字」占位
          fontSize: TEXT_DEFAULT_FONT_SIZE,
          color: TEXT_DEFAULT_COLOR,
          fontPresetKey: defaultFont?.key,
          fontFamily: defaultVariant?.family,
          fontWeight: defaultVariant?.weight ?? TEXT_WEIGHT_DEFAULT,
          // 先估一个（让虚线框和文字同一帧出现），下一帧量尺节点会回写真实宽高覆盖它
          base: estimateTextSize('', TEXT_DEFAULT_FONT_SIZE),
          transform: { ...DEFAULT_TRANSFORM, x: step, y: step },
        };
        // 兜底：万一同一帧内被触发两次（理论上极难），到上限就不再追加
        updateLayers((prev) => (prev.length >= MAX_LAYERS ? prev : [...prev, layer]));
        setActiveLayerId(layer.id);
        return;
      }

      setTool(next);
    },
    [focused, layers, updateLayers, showLayerLimitHint, activeLayer],
  );
  /**
   * 焦点换到**另一种类型**的图层时，底部工具跟着类型走（双向）
   *
   * - 选中**文字**图层 → 切到「文字」：「字体 / 样式」这两个右侧操作项只在文字工具下才有
   * - 选中项**不是文字图层**（图片图层 **或没选中**）而工具停在「文字」→ 退回「缩放」
   *   ⚠️「没选中」这一档不能少（用户 2026-10-08 报的 bug）：删掉最后一个文字图层后选中变 `null`，
   *   工具若不退回，「文字」tab 会**一直高亮** —— 它是唯一**失焦也保持可用**的 tab
   *   （`enabled = item.id === 'text' || focused`），其余三个 tab 失焦时 `enabled=false`、
   *   高亮自然消失，所以只有「文字」会露出"没有任何选中却还亮着"的状态。
   *
   * ⚠️ 判断的是**类型变化**（`activeLayerType`），不是 `activeLayer` 对象：
   * 拖动、缩放、改文案都会让图层对象换新，用对象做依赖会导致用户拖一半工具自己跳掉。
   */
  const activeLayerType = activeLayer?.type ?? null;
  const lastLayerTypeRef = useRef<EditorLayer['type'] | null>(null);
  useEffect(() => {
    if (activeLayerType === lastLayerTypeRef.current) return;
    lastLayerTypeRef.current = activeLayerType;
    if (activeLayerType === 'text') setTool('text');
    else if (tool === 'text' || (tool === 'cutout' && activeLayerType !== 'image')) setTool('zoom');
  }, [activeLayerType, tool]);

  const panelItems = PANEL_BY_TOOL[tool];

  /**
   * 右侧操作区的真实现（「字体 / 样式」按当前工具打开对应弹层，见 CLAUDE.md 15.3 / 15.4）
   * - 复制：新 id + 偏移 +12/+12（与 app 一致），放到最上层并选中它
   * - 置顶：移到数组末尾（= 视觉最上层，数组顺序从下到上）
   * - 水平/垂直：flipX / flipY **镜像**（app 里也是镜像，不是转 180°）
   */
  const handleDuplicateLayer = useCallback(() => {
    if (!activeLayer) return;
    // 复制也算「添加图层」，一样受上限约束
    if (layers.length >= MAX_LAYERS) {
      showLayerLimitHint();
      return;
    }
    const clone: EditorLayer = {
      ...activeLayer,
      id: createLayerId(),
      base: { ...activeLayer.base },
      transform: {
        ...activeLayer.transform,
        x: activeLayer.transform.x + COPY_OFFSET,
        y: activeLayer.transform.y + COPY_OFFSET,
      },
    };
    // 兜底同「文字」：到上限就不再追加
    updateLayers((prev) => (prev.length >= MAX_LAYERS ? prev : [...prev, clone]));
    setActiveLayerId(clone.id);
  }, [activeLayer, layers.length, updateLayers, showLayerLimitHint]);

  const handleBringToFront = useCallback(() => {
    if (!activeLayer) return;
    updateLayers((prev) => {
      const rest = prev.filter((layer) => layer.id !== activeLayer.id);
      if (rest.length === prev.length) return prev; // 已经是最上层
      return [...rest, activeLayer];
    });
  }, [activeLayer, updateLayers]);

  const handleFlip = useCallback(
    (axis: 'x' | 'y') => {
      if (!activeLayerId) return;
      const key = axis === 'x' ? 'flipX' : 'flipY';
      updateLayers((prev) =>
        prev.map((layer) =>
          layer.id === activeLayerId
            ? { ...layer, transform: { ...layer.transform, [key]: !layer.transform[key] } }
            : layer,
        ),
      );
    },
    [activeLayerId, updateLayers],
  );

  // ========== 文字图层：量尺寸 + 编辑 ==========

  /** 当前选中的文字图层（不是文字图层时为 null） */
  const activeTextLayer = activeLayer?.type === 'text' ? activeLayer : null;

  /** 文字编辑：底部输入条，跟着键盘高度上移 */
  const [textEditing, setTextEditing] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const handler = (res: { height: number }) => setKeyboardHeight(res.height || 0);
    Taro.onKeyboardHeightChange?.(handler);
    return () => {
      Taro.offKeyboardHeightChange?.(handler);
    };
  }, []);

  /** 选中项一变（点了别的图层 / 删了）就退出文字编辑 */
  useEffect(() => {
    setTextEditing(false);
  }, [activeLayerId]);

  /**
   * 量文字图层的真实宽高并回写到 `base`
   *
   * 量的是**不带任何变换**的同款文字节点（`TEXT_MEASURE_ID`）——直接量画布上那个会被
   * 缩放/旋转污染（boundingClientRect 给的是变换后的包围盒，转过的文字量出来是斜框）。
   * 文字宽度变了要**保持中心**：渲染是 left/top 50% + translate(-50%,-50%)，天然居中。
   */
  const measureTextId = activeTextLayer?.id ?? '';
  const measureTextContent = activeTextLayer?.text ?? '';
  const measureTextFontSize = activeTextLayer?.fontSize ?? 0;
  const measureTextFontFamily = activeTextLayer?.fontFamily ?? '';
  const measureTextFontWeight = activeTextLayer?.fontWeight ?? TEXT_WEIGHT_DEFAULT;
  /**
   * 字体文件加载完成 → 字形变了 → **必须重新量尺寸**（否则虚线框 / 手柄停留在默认字体的宽度上）
   *
   * 量尺节点用的就是图层自己的 `fontFamily`（见视图），这里只是加一个"重跑触发器"。
   */
  const fontRevision = useFontRevision();

  useEffect(() => {
    if (!measureTextId) return;
    const timer = setTimeout(() => {
      const query = Taro.createSelectorQuery();
      query.select(`#${TEXT_MEASURE_ID}`).boundingClientRect();
      // 同时量一下壳面：它的**设计高度**是 layout.height，用它反推"渲染 px → 设计 px"的比例
      query.select('.edit-workspace-canvas').boundingClientRect();
      query.exec((res: any) => {
        const rect = res?.[0];
        const canvas = res?.[1];
        if (!rect?.width) return;

        // 不写死 375/窗口宽：直接用「已知设计尺寸的壳面」当标尺，
        // 这样不管 Taro 有没有把内联样式的 px 换算成 rpx，量出来的都是设计稿 px
        const ratio = canvas?.height ? layout.height / canvas.height : 1;
        const w = Math.round(rect.width * ratio);
        const h = Math.round(rect.height * ratio);

        updateLayers((prev) =>
          prev.map((layer) =>
            layer.id === measureTextId && (layer.base.w !== w || layer.base.h !== h)
              ? { ...layer, base: { w, h } }
              : layer,
          ),
        );
      });
    }, 30);
    return () => clearTimeout(timer);
  }, [
    measureTextId,
    measureTextContent,
    measureTextFontSize,
    measureTextFontFamily,
    measureTextFontWeight,
    fontRevision,
    layout.height,
    updateLayers,
  ]);

  const handleTextChange = useCallback(
    (value: string) => {
      if (!activeLayerId) return;
      updateLayers((prev) =>
        prev.map((layer) => (layer.id === activeLayerId ? { ...layer, text: value } : layer)),
      );
    },
    [activeLayerId, updateLayers],
  );

  const handleTextEditDone = useCallback(() => setTextEditing(false), []);

  /** 文字输入条里的值（空串时输入框显示「点击编辑文字」占位） */
  const textValue = activeTextLayer?.text ?? '';

  // ========== 文字弹层（字体 / 样式；色板是「样式」里的二级视图） ==========

  /** null = 关闭；打开哪个一级视图由右侧面板点的是「字体」还是「样式」决定 */
  const [textSheet, setTextSheet] = useState<TextSheetMode | null>(null);

  /**
   * 弹层用的当前值（= 弹层里草稿的初值）；没选中文字图层时给默认值
   *
   * 字体为空 = 还没选过（系统默认字体）→ 弹层打开时会自动落到列表第一项，见 `text-sheet`。
   */
  const textSheetValue = useMemo(
    () => ({
      color: activeTextLayer?.color ?? TEXT_DEFAULT_COLOR,
      fontPresetKey: activeTextLayer?.fontPresetKey ?? '',
      fontFamily: activeTextLayer?.fontFamily ?? '',
      fontWeight: activeTextLayer?.fontWeight ?? TEXT_WEIGHT_DEFAULT,
    }),
    [activeTextLayer],
  );

  /** X / 点遮罩：**丢弃预览**（画布还原成图层原值）+ 关弹层 */
  const handleTextSheetClose = useCallback(() => {
    setStylePreview(null);
    setTextSheet(null);
  }, []);

  /** 弹层点 ✓：把草稿（颜色 / 字体 / 字重）写回当前文字图层 */
  const handleTextSheetConfirm = useCallback(
    (value: { color: string; fontPresetKey: string; fontFamily: string; fontWeight: number }) => {
      // 兜底：只往文字图层写（弹层是模态的，正常路径下选中项不会变）
      if (activeLayer?.type === 'text') {
        updateLayers((prev) =>
          prev.map((layer) => (layer.id === activeLayer.id ? { ...layer, ...value } : layer)),
        );
      }
      // 写回与清预览在同一次更新里 → 不会闪回旧值
      setStylePreview(null);
      setTextSheet(null);
    },
    [activeLayer, updateLayers],
  );

  /** 打开弹层前先收起键盘输入条，别让两层叠在一起 */
  const openTextSheet = useCallback((mode: TextSheetMode) => {
    setTextEditing(false);
    setTextSheet(mode);
  }, []);

  // ========== 描边弹层（只有「样式」视图：颜色 + 粗细） ==========

  const [strokeSheetVisible, setStrokeSheetVisible] = useState(false);

  /** 弹层初值 = 当前图层（图片 / 文字）的描边；没设置过就用默认（白 + 4），和 app 一致 */
  const strokeSheetValue = useMemo(
    () => ({
      color: activeLayer?.outlineColor ?? STROKE_DEFAULT_COLOR,
      width: activeLayer?.outlineWidth ?? STROKE_DEFAULT_WIDTH,
    }),
    [activeLayer],
  );

  /** X / 点遮罩：**丢弃预览**（画布还原成图层原来的描边）+ 关弹层 */
  const handleStrokeSheetClose = useCallback(() => {
    setStylePreview(null);
    setStrokeSheetVisible(false);
  }, []);

  /** 弹层点 ✓：把草稿写回**当前图层**（图片 / 文字都支持；只写 outlineColor / outlineWidth，别直接展开） */
  const handleStrokeSheetConfirm = useCallback(
    (value: { color: string; width: number }) => {
      if (activeLayer) {
        updateLayers((prev) =>
          prev.map((layer) =>
            layer.id === activeLayer.id
              ? { ...layer, outlineColor: value.color, outlineWidth: value.width }
              : layer,
          ),
        );
      }
      // 写回与清预览在同一次更新里 → 不会闪回旧值
      setStylePreview(null);
      setStrokeSheetVisible(false);
    },
    [activeLayer, updateLayers],
  );

  // ========== 抠图（真实接口流程） ==========

  const [cutoutSheetVisible, setCutoutSheetVisible] = useState(false);
  const [cutoutResult, setCutoutResult] = useState<CutoutResultState | null>(null);
  const cutoutBusyRef = useRef(false);
  const awaitingCutoutPurchaseReturnRef = useRef(false);

  /** 预览区用的图 = 当前选中图片图层；文字 / 没选中时为空 */
  const cutoutImageSrc = activeLayer?.type === 'image' ? activeLayer.src : undefined;
  /** 抠图按钮是否可用：仅未抠图过的图片图层可点（已抠图带入后不可再次抠图，同 App） */
  const canCutout = activeLayer?.type === 'image' && !activeLayer.isCutout;

  // 仅从抠图购买页返回时刷新次数（避免进页 / 相册选图返回触发多余的 /v1/appUser/find）
  useDidShow(() => {
    if (!awaitingCutoutPurchaseReturnRef.current) return;
    awaitingCutoutPurchaseReturnRef.current = false;
    void syncCutoutCount({ force: true });
  });

  /** X / 点遮罩：关弹层；工具退回「缩放」（和 app 的抠图结束行为一致） */
  const handleCutoutSheetClose = useCallback(() => {
    setCutoutSheetVisible(false);
    if (tool === 'cutout') setTool('zoom');
  }, [tool]);

  const handleCutoutResultClose = useCallback(() => {
    if (cutoutResult?.status === 'processing') return;
    setCutoutResult(null);
    setTool('zoom');
  }, [cutoutResult]);

  /** 开始抠图：压缩上传 → 拉回透明图 → 展示结果，用户确认后才写图层 */
  const handleCutoutStart = useCallback(async () => {
    if (cutoutBusyRef.current) return;
    const target = activeLayer;
    if (!target || target.type !== 'image' || target.isCutout || !target.src) return;
    if (cutoutCount <= 0) {
      Taro.showToast({ title: '抠图次数不足，请先充值', icon: 'none' });
      return;
    }

    cutoutBusyRef.current = true;
    setCutoutSheetVisible(false);
    setCutoutResult({
      status: 'processing',
      sourceSrc: target.src,
      elementId: target.id,
    });

    try {
      const prepared = await prepareCutoutUploadImage(target.src);
      let uploaded;
      try {
        uploaded = await uploadCutoutImage(prepared.filePath);
      } finally {
        prepared.dispose?.();
      }
      const resultSrc = await persistCutoutResult(uploaded.remoteUri);
      setCutoutResult({
        status: 'success',
        sourceSrc: target.src,
        resultSrc,
        elementId: target.id,
      });
      // 服务端在出图时已扣次数；本地同步扣 1 次并拉一次真实值（同 App）
      consumeCutoutCount();
      void syncCutoutCount({ force: true });
    } catch (error) {
      setCutoutResult({
        status: 'failure',
        sourceSrc: target.src,
        elementId: target.id,
        message: readCutoutErrorText(error, '抠图失败，请稍后重试。'),
      });
    } finally {
      cutoutBusyRef.current = false;
    }
  }, [activeLayer, cutoutCount]);

  /** 确认使用抠图结果：原位替换图片 src 并标记已抠图，保持变换 / 图层位置，焦点落到该图层并切回缩放 */
  const handleCutoutResultConfirm = useCallback(() => {
    const result = cutoutResult;
    if (!result || result.status !== 'success' || !result.resultSrc) return;

    setCutoutResult(null);
    if (!layers.some((layer) => layer.id === result.elementId)) {
      Taro.showToast({ title: '原图片已变更，请重新抠图', icon: 'none' });
      setTool('zoom');
      return;
    }

    updateLayers((prev) =>
      prev.map((layer) =>
        layer.id === result.elementId ? { ...layer, src: result.resultSrc, isCutout: true } : layer,
      ),
    );
    setActiveLayerId(result.elementId);
    setTool('zoom');
    Taro.showToast({ title: '抠图完成', icon: 'success' });
  }, [cutoutResult, layers, updateLayers]);

  const handleCutoutRecharge = useCallback(() => {
    awaitingCutoutPurchaseReturnRef.current = true;
    Taro.navigateTo({ url: '/pages-sub/cutout-purchase/index' }).catch(() => {
      awaitingCutoutPurchaseReturnRef.current = false;
    });
  }, []);

  /** 选中项不再可抠图（切到已抠图图层 / 文字 / 取消选中 / 删除图层）时，关闭弹层并把工具退回缩放 */
  useEffect(() => {
    if (!canCutout) {
      if (cutoutSheetVisible) setCutoutSheetVisible(false);
      if (tool === 'cutout') setTool('zoom');
    }
  }, [cutoutSheetVisible, canCutout, tool]);

  /** 右侧操作项：都走真实现（「字体 / 样式」按当前工具打开对应弹层，见 CLAUDE.md 15.3 / 15.4） */
  const handlePanelItem = useCallback(
    (id: string, label: string) => {
      switch (id) {
        case 'copy':
          handleDuplicateLayer();
          return;
        case 'top':
          handleBringToFront();
          return;
        case 'horizontal':
          handleFlip('x');
          return;
        case 'vertical':
          handleFlip('y');
          return;
        case 'font':
          // 字体弹层只对文字图层有意义（这条本来就只出现在文字工具的右侧面板里）
          if (activeLayer?.type === 'text') openTextSheet('font');
          else Taro.showToast({ title: '请先选中文字图层', icon: 'none' });
          return;
        case 'style':
          // 文字工具 → 文字样式弹层（颜色）；描边工具 → 描边样式弹层（颜色 + 粗细）
          // 描边对图片 / 文字都生效，所以这里只看「有没有选中图层」
          if (tool === 'text' && activeLayer?.type === 'text') openTextSheet('style');
          else if (tool === 'stroke' && activeLayer) setStrokeSheetVisible(true);
          else Taro.showToast({ title: `${label}开发中`, icon: 'none' });
          return;
        default:
          Taro.showToast({ title: `${label}开发中`, icon: 'none' });
      }
    },
    [handleDuplicateLayer, handleBringToFront, handleFlip, activeLayer, tool, openTextSheet],
  );

  /**
   * 上传图片 → **追加一个图片图层**（不是替换原来那张），并自动选中新图层
   *
   * 默认摆放：按比例缩放到工作区**可视范围内**并居中（`scale = 1` 就是这个尺寸）。
   * contain + 两侧留出 12px，保证「虚线框 + 手柄」始终落在工作区内；小图不放大。
   */
  /** 等画布尺寸的图片（线稿图还没量到就点了上传 → 先排队，量到再插） */
  const pendingUploadRef = useRef<string | null>(null);

  /**
   * 最新画布尺寸 / 最新测量函数的 ref
   *
   * ⚠️ `useReady` 的回调**只注册一次**，捕获的是首次渲染的 `handleChooseImage` → `applyImage`，
   * 那时 `layout.width` 还是 0（线稿图尺寸是异步量的）。如果直接在闭包里判断"尺寸没就绪"，
   * 第一张图会被判成排队，而 `layout` 早在 `await` 之前就变过了 → 再没有任何东西触发补插
   * → 用户看到"选完图没反应，得再点一次上传才出现"（2026-10-30 报的就是这个）。
   * 所以这里一律**读 ref**，不读闭包里的值。
   */
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const ensureArtMeasuredRef = useRef(ensureArtMeasured);
  ensureArtMeasuredRef.current = ensureArtMeasured;

  const applyImage = useCallback(
    (filePath: string) => {
      const addLayer = (w: number, h: number) => {
        const layer: EditorLayer = {
          id: createLayerId(),
          type: 'image',
          src: filePath,
          base: { w, h },
          transform: DEFAULT_TRANSFORM,
        };
        // 追加到最上层（同样带上限兜底；正常路径已经在 handleChooseImage 里拦过了）
        updateLayers((prev) => (prev.length >= MAX_LAYERS ? prev : [...prev, layer]));
        setActiveLayerId(layer.id);
      };

      Taro.getImageInfo({ src: filePath })
        .then((info) => {
          // ⚠️ 这里必须**重新读** ref：`getImageInfo` 也是异步的，等它回来时画布尺寸可能
          // 已经从 0 变成真实值（进页面就选图正是这种时序）
          const { width: canvasW, height: canvasH } = layoutRef.current;

          // 画布尺寸还没就绪 → 排队（会被下面的 effect 补插），
          // 否则 contain 只能算出 `FIT_INSET` 的 40px 兜底 → 图片特别小
          if (canvasW <= 0) {
            pendingUploadRef.current = filePath;
            void ensureArtMeasuredRef.current();
            return;
          }

          const maxW = Math.max(canvasW - FIT_INSET, 40);
          const maxH = Math.max(canvasH - FIT_INSET, 40);
          const fit = Math.min(1, maxW / info.width, maxH / info.height);
          addLayer(Math.round(info.width * fit), Math.round(info.height * fit));
        })
        .catch(() => {
          // 量不出图片尺寸：按画布大小兜底；画布尺寸也没就绪同样排队，别插 0×0 的图层
          const { width: canvasW, height: canvasH } = layoutRef.current;
          if (canvasW <= 0) {
            pendingUploadRef.current = filePath;
            void ensureArtMeasuredRef.current();
            return;
          }
          addLayer(canvasW, canvasH);
        });
    },
    [updateLayers],
  );

  /** 画布尺寸就绪 → 把排队的那张图补插进去 */
  const flushPendingUpload = useCallback(() => {
    const pending = pendingUploadRef.current;
    if (!pending || layoutRef.current.width <= 0) return;

    pendingUploadRef.current = null;
    applyImage(pending);
  }, [applyImage]);

  useEffect(() => {
    flushPendingUpload();
  }, [flushPendingUpload, layout.width]);

  /**
   * 选图：微信原生 `chooseMedia`（原生面板 = 设计图的「拍摄 / 从手机相册选择 / 取消」，不自己画弹层）
   * 与旧编辑器一致：用 chooseMedia 而不是 chooseImage，避免 Android 相机拍照后二次确认
   */
  const handleChooseImage = useCallback(() => {
    // 到上限就别开相册了（让用户先删，别白选一张图）
    if (layers.length >= MAX_LAYERS) {
      showLayerLimitHint();
      return;
    }

    Taro.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['original'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const filePath = res.tempFiles?.[0]?.tempFilePath;
        if (!filePath) return;
        /**
         * **选图即转存**（用户 2026-11-17）：把临时文件复制到本地持久目录，图层 `src` 从此是持久路径
         *
         * 不能在"保存草稿时"才转存：小程序拿不到被杀回调，中途被杀那一刻还没转存就等于图丢了。
         * 转存失败 `persistImage` 会原样返回临时路径（降级，不挡编辑）。
         */
        void persistImage(filePath).then((persisted) => applyImage(persisted));
      },
      fail: (err) => {
        const errMsg = String(err?.errMsg || '');
        // 用户取消是正常路径（进页面自动唤起 → 取消 → 停在图一），不要弹提示；
        // 只有权限/其它失败才提示，否则「上传图片」点了会像没反应
        if (/cancel/i.test(errMsg)) return;

        // 权限类（`chooseMedia:fail auth deny` 等）才引导去设置
        if (/auth|deny|permission|privacy/i.test(errMsg)) {
          Taro.showToast({ title: '请在设置中开启相册权限后重试', icon: 'none' });
          return;
        }

        /**
         * iOS 特有：只声明 `sizeType: ['original']` 时，第一层列表的原图是锁定的，
         * 但点开图片进入的二级预览页可以取消「原图」→ 微信客户端发现结果与声明不符，
         * **直接回 fail（不带 cancel）且不返回任何图片**。
         * 这不是权限问题，别再说"检查相册权限"（2026-11-11 用户真机报的）。
         */
        Taro.showToast({
          title: '为保障高清画质，请勾选原图，非原图无法获取图片',
          icon: 'none',
        });
      },
    });
  }, [applyImage, layers.length, showLayerLimitHint]);

  /**
   * 用新图替换某个图层的图片（用户 2026-11-17：失效图层的修复入口）
   *
   * 只换 `src` / `base`：`transform`（位置 / 缩放 / 旋转 / 镜像）、描边、层级**全部保留** ——
   * 用户辛苦排的版不能因为一张图丢了就白费。新图按画布 contain 重算 `base`（口径同 `applyImage`）。
   *
   * ⚠️ 更新要**按图层所在场景**写回（失效图层可能不在当前 tab 上，不能用 `updateLayers`）。
   */
  const replaceLayerImage = useCallback((layerId: string, filePath: string) => {
    const { width: canvasW, height: canvasH } = layoutRef.current;
    const applyBase = (w: number, h: number) => {
      const nextBase = { w, h };
      setLayersByScene((prev) => {
        const scene: 'bg' | 'fg' | null = prev.bg.some((layer) => layer.id === layerId)
          ? 'bg'
          : prev.fg.some((layer) => layer.id === layerId)
            ? 'fg'
            : null;
        if (!scene) return prev;

        return {
          ...prev,
          [scene]: prev[scene].map((layer) =>
            layer.id === layerId
              ? { ...layer, src: filePath, base: nextBase, isCutout: false }
              : layer,
          ),
        };
      });
    };

    Taro.getImageInfo({ src: filePath })
      .then((info) => {
        if (canvasW <= 0 || canvasH <= 0) {
          applyBase(info.width, info.height);
          return;
        }
        const maxW = Math.max(canvasW - FIT_INSET, 40);
        const maxH = Math.max(canvasH - FIT_INSET, 40);
        const fit = Math.min(1, maxW / info.width, maxH / info.height);
        applyBase(Math.round(info.width * fit), Math.round(info.height * fit));
      })
      .catch(() => {
        Taro.showToast({ title: '图片读取失败，请重试', icon: 'none' });
      });
  }, []);

  /**
   * 点画布上「图片已失效」占位 → 重新选图替换该图层
   *
   * 取消选图是正常路径（不提示）；和「上传图片」走同一套相机/相册参数（`sizeType: ['original']`，
   * iOS 的坑见 `handleChooseImage` 里那段注释）。
   */
  const handleReplaceImage = useCallback(
    (layerId: string) => {
      setActiveLayerId(layerId);
      Taro.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sizeType: ['original'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          const filePath = res.tempFiles?.[0]?.tempFilePath;
          if (!filePath) return;
          void persistImage(filePath).then((persisted) => replaceLayerImage(layerId, persisted));
        },
        fail: () => {
          // 用户取消 / 权限失败：静默（想重选还会再点一次）
        },
      });
    },
    [replaceLayerImage],
  );

  /**
   * 进页面（从抽屉「去制作」过来）直接调起相册并把图片带入
   *
   * ⚠️ **从草稿箱 / 「重新打开」进来不调起**（用户 2026-10-09）：那两种场景画布本来就有图层，
   * 再弹一次相册莫名其妙 —— 判据就是路由里有没有 `draftId` / `resume`。
   */
  useReady(() => {
    // 商品下架 → 整条设计链路都不该进来（草稿箱 / 「重新打开」绕过了规格抽屉，这里兜底）
    void confirmSpecOnShelf().then(async (ok) => {
      if (!ok) {
        setTimeout(() => {
          Taro.navigateBack().catch(() => {});
        }, 800);
        return;
      }

      // 从草稿箱 / 「重新打开」进来不调起相册（画布本来就有图层）
      if (draftId || resuming) return;

      // ⚠️ 先量好线稿图（= 画布尺寸）再开相册：相册回来后 `applyImage` 要按工作区算 contain，
      // 尺寸没到会把图片缩成 40px（用户 2026-10-30 报的"图特别小"）
      await ensureArtMeasured();
      handleChooseImage();
    });
  });

  // ========== 手势：单指拖拽 / 双指缩放（手势绑在工作区容器上） ==========

  /**
   * 手势（拖动 / 双指）**最近一次动作**的时间戳：松手后浏览器可能还会补一个 click，
   * 那一下不能当「点空白」把选中清掉。
   *
   * ⚠️ 这里**不能用一个布尔标记 + 等 click 来清**（用户 2026-11-10 报的 bug：拖完视图再点空白
   * **要点两次才失焦**）—— 手势末尾**多数情况下根本不再触发 click**（拖动过就不算点击），
   * 标记会一直挂着 `true`，把下一次真正的点空白吞掉。改成时间窗后标记会自动过期。
   */
  const gestureEndAtRef = useRef(0);

  const g = useRef({
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
    startDist: 0,
    baseScale: 1,
    baseRotate: 0,
    startAngle: 0,
    center: null as { x: number; y: number } | null,
    pinching: false,
    /** 画布的显示缩放（见 `stageScale`）：手指位移要除以它才能换算成画布坐标 */
    stageScale: UI_SCALE,
  });

  /** 工作区在屏幕上的位置（旋转轴心用），进页面量一次 */
  const measureWorkspace = useCallback(() => {
    Taro.createSelectorQuery()
      .select('.edit-workspace-canvas')
      .boundingClientRect((rect: any) => {
        if (!rect) return;
        g.current.center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })
      .exec();
  }, []);

  /**
   * 画布显示缩放 = **整页缩放比**（`UI_SCALE`，设备常量）
   *
   * 第一性原理：画布的内部坐标是固定的 430 设计 px，而页面其它元素（导航、底栏、间距）都按 rpx 缩放
   * = `UI_SCALE`。以前画布不跟着缩，就只能靠**运行时测量**去凑剩余空间 → 必然"先按设计尺寸渲染、
   * 量完再跳一下"（用户 2026-11-20 连报多次）。让画布用同一个系数后：
   * - 首帧就是最终尺寸，**零测量、零跳变**；
   * - 画布与页面严格同比例，整页布局 = `(430 + 其它设计 px) × UI_SCALE`，而 `UI_SCALE` 已经含
   *   `屏高/812` 的封顶 → **任何机型都装得下**，不需要再算可用高度；
   * - 刻度尺显隐只是底栏变高（预留固定按 161，见 `RULER_BAR_HEIGHT`），画布纹丝不动。
   *
   * 画布本身仍按 430 的设计坐标排版（图层变换 / 字号 / 描边），只 `transform: scale()` 缩视觉，
   * 所以**手势位移要除以它**（见 `onTouchMove` / `onScaleHandleMove`）。
   */
  const stageScale = UI_SCALE;

  useReady(() => {
    measureWorkspace();
  });

  const onTouchStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      const touches = e.touches;
      if (touches.length === 1) {
        // 起点无论如何都要记：未聚焦时也要靠它判断「这是点击（不是拖动）」
        g.current.startX = touches[0].clientX || touches[0].x;
        g.current.startY = touches[0].clientY || touches[0].y;
        g.current.baseX = transform.x;
        g.current.baseY = transform.y;
        g.current.pinching = false;
      } else if (touches.length === 2) {
        const dx = (touches[0].clientX || touches[0].x) - (touches[1].clientX || touches[1].x);
        const dy = (touches[0].clientY || touches[0].y) - (touches[1].clientY || touches[1].y);
        g.current.startDist = Math.sqrt(dx * dx + dy * dy);
        g.current.baseScale = transform.scale;
        g.current.pinching = true;
      }
    },
    [hasLayers, transform.x, transform.y, transform.scale],
  );

  const onTouchMove = useCallback(
    (e: any) => {
      // 失焦时不能操作（要先点图层获取焦点），拖动/缩放一律不生效
      if (!hasLayers || !focused) return;
      // 有任何移动就算「操作手势」：松手后紧跟的那次 click 不能当点空白（见 gestureEndAtRef）
      gestureEndAtRef.current = Date.now();
      const touches = e.touches;
      if (touches.length === 1 && !g.current.pinching) {
        // ⚠️ 手指位移是**屏幕 px**，画布可能被整体缩小显示（`stageScale`）→ 除以它才是画布坐标
        const k = g.current.stageScale || 1;
        let nx = g.current.baseX + ((touches[0].clientX || touches[0].x) - g.current.startX) / k;
        let ny = g.current.baseY + ((touches[0].clientY || touches[0].y) - g.current.startY) / k;
        // 吸附回中（图层居中）
        if (Math.abs(nx) < SNAP) nx = 0;
        if (Math.abs(ny) < SNAP) ny = 0;
        // 夹住：图层至少留 24px 在壳面内（拖出去就再也点不回来，见 MIN_VISIBLE_EDGE）
        setTransform((prev) => {
          const next = clampLayerTranslate(
            nx,
            ny,
            { w: baseSize.w * prev.scale, h: baseSize.h * prev.scale, rotate: prev.rotate },
            layout,
          );
          return { ...prev, x: next.x, y: next.y };
        });
      } else if (touches.length === 2) {
        const dx = (touches[0].clientX || touches[0].x) - (touches[1].clientX || touches[1].x);
        const dy = (touches[0].clientY || touches[0].y) - (touches[1].clientY || touches[1].y);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const scale = clamp(
          g.current.baseScale * (dist / (g.current.startDist || 1)),
          MIN_SCALE,
          MAX_SCALE,
        );
        setTransform((prev) => ({ ...prev, scale }));
      }
    },
    [hasLayers, focused, setTransform, baseSize, layout],
  );

  /** 铺满壳面所需的缩放（双击切全铺用） */
  const coverScale = useMemo(() => {
    if (!baseSize.w || !baseSize.h) return 1;
    return Math.min(Math.max(layout.width / baseSize.w, layout.height / baseSize.h), MAX_SCALE);
  }, [baseSize, layout]);

  /** 双击：在「默认大小居中」和「100% 铺满壳面」之间来回切（位移归零、保留旋转） */
  const toggleFit = useCallback(() => {
    setTransform((prev) => {
      const isCover = Math.abs(prev.scale - coverScale) < 0.01;
      // 位移归零、保留旋转与镜像
      return { ...prev, scale: isCover ? 1 : coverScale, x: 0, y: 0 };
    });
  }, [coverScale, setTransform]);

  const tapRef = useRef({ lastTime: 0, lastX: 0, lastY: 0 });

  const onTouchEnd = useCallback(
    (e: any) => {
      const wasPinching = g.current.pinching;
      g.current.pinching = false;
      if (!hasLayers) return;

      const t = e.changedTouches?.[0] || e.touches?.[0];
      if (!t) return;
      const x = t.clientX ?? t.x;
      const y = t.clientY ?? t.y;
      const moved = Math.abs(x - g.current.startX) + Math.abs(y - g.current.startY);

      // 拖动过 / 双指过就不算点击，并**记下松手时间**：紧随其后的那次 click 也不算点空白
      if (wasPinching || moved >= 10) {
        gestureEndAtRef.current = Date.now();
        tapRef.current.lastTime = 0;
        return;
      }

      // 点在某个图层上 → 选中它；点在壳面空白处 → 取消选中（隐藏虚线框/操作图标/壳外半透明部分）
      const layerId = e.target?.dataset?.layerId as string | undefined;
      if (!layerId || layerId !== activeLayerId) {
        tapRef.current.lastTime = 0;
        // 这次点击只负责「换选中」（不顺手做双击全铺）
        setActiveLayerId(layerId || null);
        return;
      }

      // 已选中的**文字**图层：点一下就是「编辑文字」（用户："点击编辑文字"）
      if (activeLayer?.type === 'text') {
        tapRef.current.lastTime = 0;
        setTextEditing(true);
        return;
      }

      // 已选中的图片图层再点一下：双击 → 在「默认大小」和「100% 铺满」之间切
      const now = Date.now();
      const isDouble =
        now - tapRef.current.lastTime < 300 &&
        Math.abs(x - tapRef.current.lastX) < 40 &&
        Math.abs(y - tapRef.current.lastY) < 40;

      tapRef.current = { lastTime: isDouble ? 0 : now, lastX: x, lastY: y };
      if (isDouble && activeLayer?.type === 'image') toggleFit();
    },
    [hasLayers, activeLayerId, activeLayer, toggleFit],
  );

  /**
   * 点空白取消选中：作用范围是**整个页面**（不只是线稿图里）
   * - 图层（`layer`）、操作手柄（`handle`）、可点控件（`ui`）不算空白
   * - 刚做过拖动/双指手势时那一下 click 不算（否则缩放着就取消选中了）—— 判据是
   *   `gestureEndAtRef` 的时间窗，**不是**一次性布尔（否则拖完那一下没补 click 就把下一次吞掉）
   */
  const handleStageTap = useCallback((e: any) => {
    if (Date.now() - gestureEndAtRef.current < GESTURE_CLICK_WINDOW) return;
    const role = e.target?.dataset?.role;
    if (role === 'layer' || role === 'handle' || role === 'ui') return;
    setActiveLayerId(null);
  }, []);

  /**
   * 角上的缩放手柄（拖动即等比缩放，与 editor-crop 的拉伸按钮同一套算法）
   * 反向联动：一上手就把底部工具切回「缩放」（只有缩放/旋转两个手柄有这条联动，
   * 这样右侧操作面板和刻度尺会跟着切到对应工具）
   */
  const onScaleHandleStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      setTool('zoom');
      g.current.startX = e.touches[0].clientX || e.touches[0].x;
      g.current.startY = e.touches[0].clientY || e.touches[0].y;
      g.current.baseScale = transform.scale;
    },
    [hasLayers, transform.scale],
  );

  const onScaleHandleMove = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      const dx = cx - g.current.startX;
      const dy = cy - g.current.startY;
      /**
       * 先把手指位移**反向旋转回图层自身坐标系**，再算 `dx - dy`（用户 2026-11-12 报的）
       *
       * 手柄在虚线框右上角，"朝外拖"在图层自己是「往右 + 往上」= `dx - dy`；
       * 但图层转了 θ 之后，屏幕上"朝外"的方向也跟着转了 —— 直接拿屏幕 dx/dy，
       * 转到 90°/180° 时方向正好反掉（往外拖变小、往里拖变大）。
       * `rotate(θ)` 是小程序 CSS 的口径（顺时针为正、y 轴朝下），所以逆变换用 R(-θ)。
       */
      const rad = (transform.rotate * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const localDx = dx * cos + dy * sin;
      const localDy = -dx * sin + dy * cos;
      // ⚠️ 同样是屏幕 px → 画布坐标：除以画布显示缩放（见 `stageScale`）
      const delta = (localDx - localDy) / (g.current.stageScale || 1);
      const scale = clamp(g.current.baseScale * (1 + delta * 0.005), MIN_SCALE, MAX_SCALE);
      setTransform((prev) => ({ ...prev, scale }));
    },
    [hasLayers, transform.rotate, setTransform],
  );

  /** 右下角旋转手柄：以工作区中心为轴心，绕圈连续旋转；一上手把底部工具切回「旋转」（反向联动） */
  const onRotateHandleStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      setTool('rotate');
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      g.current.baseRotate = transform.rotate;
      g.current.startAngle = g.current.center ? angleOf(cx, cy, g.current.center) : 0;
      measureWorkspace();
    },
    [hasLayers, transform.rotate, measureWorkspace],
  );

  const onRotateHandleMove = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      if (g.current.center) {
        // 环形手势：累加角度增量，跨 ±180° 折算，方向始终跟手
        const angle = angleOf(cx, cy, g.current.center);
        let delta = angle - g.current.startAngle;
        if (delta > 180) delta -= 360;
        else if (delta < -180) delta += 360;
        g.current.startAngle = angle;
        g.current.baseRotate += delta;
        setTransform((prev) => ({ ...prev, rotate: g.current.baseRotate }));
      } else {
        // 兜底：拿不到轴心时用水平位移驱动
        setTransform((prev) => ({
          ...prev,
          rotate: g.current.baseRotate - (cx - g.current.startX) * 0.5,
        }));
      }
    },
    [hasLayers, setTransform],
  );

  // ========== 刻度尺：拖动控制当前工具的数值（缩放倍数 / 旋转角度） ==========

  const rulerDrag = useRef({ startX: 0, startVal: 1, dragging: false });

  /**
   * 刻度尺内容的偏移（px，**取整**）
   *
   * ⚠️ 必须取整：小数位置会让 1px 的刻线 / 4px 的圆点落在半像素上，iOS WebView 会把它
   * 抗锯齿成两三条**特别淡、特别小**的残影（用户 2026-11-11 报的"偶发多个小圆点"）。
   * 取整后最多差 0.5px（≈0.01× / 0.3°），肉眼无感，但渲染是干净的整数栅格。
   */
  const rulerOffset = useMemo(() => {
    // 线性换算，一格 = 0.1×（缩放）/ 3°（旋转）：滑一格数值正好差一格
    if (tool === 'rotate') {
      /**
       * 旋转取 **±180° 内的有符号角**再换算（圆点位置用）
       *
       * ⚠️ 直接把 0~360 乘进去会有两个毛病（2026-11-10 修）：
       * 1. 从 0° 往右拖数值变 359.9° → 偏移从 0 跳到 −600px；
       * 2. 反向转过 480° 后偏移顶到 `RULER_STRIP_HALF_WIDTH` 上限，不再滚动（数值还在变）。
       * 换成有符号角后：0/360 处连续（359.9° ≈ −0.1°），偏移永远落在 ±300px 内。
       * 刻度带更彻底：见 `rulerStripOffset`（按 15° 取模，任何角度都不跳）。
       * 这里的 ±180° 翻转只剩**圆点**会有（圆点按有符号角定位，同 app）。
       */
      const angle = ((transform.rotate % 360) + 360) % 360;
      const signed = angle > 180 ? angle - 360 : angle;
      return Math.round(-signed * RULER_PX_PER_DEGREE);
    }
    return Math.round(
      clamp(
        -(transform.scale - 1) * RULER_PX_PER_SCALE_UNIT,
        -RULER_STRIP_HALF_WIDTH,
        RULER_STRIP_HALF_WIDTH,
      ),
    );
  }, [tool, transform.rotate, transform.scale]);

  /**
   * 刻度带自身的偏移（px）—— 圆点用 `rulerOffset`，刻度用这个
   *
   * 旋转：按 `RULER_STRIP_CYCLE`（15°）**取模**，图案精确重复 → 转多少圈都不跳、也不触边界
   * （同 app 的 `stripOffset`）。缩放：就是 `rulerOffset`（线性，1.0× 对齐中点）。
   */
  const rulerStripOffset = useMemo(
    () => (tool === 'rotate' ? rulerOffset % RULER_STRIP_CYCLE : rulerOffset),
    [tool, rulerOffset],
  );

  const rulerValue =
    tool === 'rotate'
      ? `${normalizeRotate(transform.rotate).toFixed(1)}°`
      : transform.scale.toFixed(1);

  const handleRulerTouchStart = useCallback(
    (e: any) => {
      // 阻止冒泡：否则拖刻度尺时当前图层会同时被单指平移
      e.stopPropagation();
      rulerDrag.current = {
        startX: e.touches[0].clientX || e.touches[0].x,
        startVal: tool === 'rotate' ? transform.rotate : transform.scale,
        dragging: true,
      };
    },
    [tool, transform.rotate, transform.scale],
  );

  const handleRulerTouchMove = useCallback(
    (e: any) => {
      e.stopPropagation();
      if (!rulerDrag.current.dragging || !hasLayers || !focused) return;
      const drag = rulerDrag.current;
      const dx = (e.touches[0].clientX || e.touches[0].x) - drag.startX;
      if (tool === 'rotate') {
        // 一格 3°：拖动 dx px ≈ dx / (5/3) 度
        setTransform((prev) => ({
          ...prev,
          rotate: normalizeRotate(drag.startVal - dx / RULER_PX_PER_DEGREE),
        }));
      } else {
        // 一格 0.1×：拖动 dx px ≈ dx / 5 * 0.1（线性，不再用 log2）
        const raw = drag.startVal - (dx / RULER_TICK_PITCH) * RULER_SCALE_PER_TICK;
        const scale = clamp(raw, MIN_SCALE, MAX_SCALE);
        // 撞到上下限时把锚点挪到边界，避免「手往回走数值不动」的空拖
        if (scale !== raw) {
          drag.startVal = scale;
          drag.startX = e.touches[0].clientX || e.touches[0].x;
        }
        setTransform((prev) => ({ ...prev, scale }));
      }
    },
    [tool, hasLayers, focused, setTransform],
  );

  const handleRulerTouchEnd = useCallback((e: any) => {
    e.stopPropagation();
    rulerDrag.current.dragging = false;
  }, []);

  // ========== 背景透明度滑块（只在**前景图**场景出现） ==========

  /**
   * 背景参照层的不透明度（`BACKDROP_OPACITY_MIN` ~ 1；1 = 背景原样）
   *
   * 用户 2026-10-08：前景图左侧放一个竖向滑块控制它（设计图规格见 `CLAUDE.md` 15.8）。
   * 滑块上显示的百分比就是这个值 ——「50%」= 背景淡化到 50%，与 app 的 `backgroundOpacity` 同口径。
   * 下限是 10%（`BACKDROP_OPACITY_MIN`）：用户要求不能把背景压到完全看不见。
   */
  const [backdropOpacity, setBackdropOpacity] = useState(BACKDROP_OPACITY);

  /** 轨道的屏幕位置尺寸（触摸点换算成比例要用；量不到就这一下不动） */
  const backdropRectRef = useRef<any>(null);

  // 切到前景图后量一次（真机/模拟器上布局落定要时间，早、晚各量一次 —— 同 stroke-sheet 的取尺做法）
  useEffect(() => {
    if (tab !== 'fg') return;
    const measure = () => {
      Taro.createSelectorQuery()
        .select(`#${BACKDROP_TRACK_ID}`)
        .boundingClientRect()
        .exec((res: any[]) => {
          backdropRectRef.current = res?.[0] || null;
        });
    };
    const early = setTimeout(measure, 30);
    const settled = setTimeout(measure, 400);
    return () => {
      clearTimeout(early);
      clearTimeout(settled);
    };
  }, [tab]);

  /**
   * 点 / 拖滑块：把触摸点换成**距轨道底部的高度比例**直接写进 `backdropOpacity`
   * （是绝对值定位、不需要拖动基准点，所以 start / move 共用这一个 handler）
   */
  const handleBackdropTouch = useCallback((e: any) => {
    // 阻止冒泡：否则这一下会被当成"点空白"取消选中，也可能带着画布里的图层一起动
    e.stopPropagation();
    const rect = backdropRectRef.current;
    const touch = e.touches?.[0];
    if (!rect?.height || !touch) return;
    const y = touch.clientY ?? touch.y;
    setBackdropOpacity(clamp((rect.bottom - y) / rect.height, BACKDROP_OPACITY_MIN, 1));
  }, []);

  /**
   * 「背景图透明度」提示弹窗（用户 2026-11-12）
   *
   * 点左侧那个 hint 图标弹出，纯告知：背景淡化只是**制作时的视觉参照**，提交时一律 100%。
   */
  const [backdropTipVisible, setBackdropTipVisible] = useState(false);
  const handleBackdropTipOpen = useCallback(() => setBackdropTipVisible(true), []);
  /** 唯一出口（确认按钮 / 右上角 ✕ 都走它）：只关弹窗，没有后续动作 */
  const closeBackdropTip = useCallback(() => setBackdropTipVisible(false), []);

  // ========== 底部按钮 ==========

  /** 「前景图缺失」确认弹窗的显隐（前景图没图层时点 ✓ 弹出；组件见 components/confirm-dialog） */
  const [missingDialogVisible, setMissingDialogVisible] = useState(false);

  const handleMissingDialogClose = useCallback(() => setMissingDialogVisible(false), []);

  /**
   * 当前设计快照 —— **预览页与草稿共用这一份**（少一个字段两处就不一致了）
   */
  const currentDesign = useMemo<DesignPreviewData>(
    () => ({
      // 存**接口的真实机型 id**（pkId），不要把解析后的 `art.id` 写回去 —— 那只是本次素材的标识
      modelId: selection?.modelId || art.id,
      modelName: selection?.modelName ?? '',
      // 品牌：下单必填（`/v1/ordOrder/save` 的 brandId / brandName），从抽屉带过来的一并存进快照
      brandId: selection?.brandId ?? '',
      brandName: selection?.brandName ?? '',
      magnet: selection?.magnet === 'magnetic' ? 'magnetic' : 'none',
      /**
       * 这份设计对应的草稿 id（**lineage**）：路由带来的（草稿箱 `?draftId`），
       * 或从恢复的那份设计里继承（「重新打开」`?resume=1` 时快照自带 `fromDraftId`）。
       *
       * 用户 2026-11-10：**从草稿改出来的设计，任何保存路径都只更新原来那条**，不许新建。
       * 有了这个字段，工作快照 / 预览快照 / 草稿本身都"记得自己是谁改的"，
       * `saveDesignDraft(design, design.fromDraftId)` 就能一直原地更新。
       */
      fromDraftId: draftId || restoreDesign?.fromDraftId || undefined,
      // 素材快照一起带上：预览页 / 确认订单缩略图 / 草稿恢复都不用再请求接口
      art,
      bg: layersByScene.bg,
      fg: layersByScene.fg,
    }),
    [art, selection, layersByScene, draftId, restoreDesign],
  );

  /**
   * 工作快照：**设计一变就防抖写一份**（1s），切后台再补写一次
   *
   * ⚠️ 小程序**拿不到"被杀掉"的回调**（上滑杀进程 / 侧滑 / 系统回收都不执行代码），所以只能
   * "边做边存"—— 详见 `utils/design-working.ts`。正常出口（保存草稿并退出 / 直接退出 / 下单成功）
   * 会把它清掉；只有没走出口才留下"意外退出"的痕迹，首页据此弹一次弹窗。
   *
   * 用 ref 读最新设计：`useDidHide` 的回调只注册一次，直接闭包会拿到旧值。
   */
  const designRef = useRef(currentDesign);
  designRef.current = currentDesign;

  /** 画布"本来有东西"过没有 —— 用来区分**用户把图层删光了**和**页面刚挂载本来就是空的** */
  const hadLayersRef = useRef(false);

  useEffect(() => {
    const empty = !hasDesignContent(currentDesign);

    if (!empty) {
      hadLayersRef.current = true;
      const timer = setTimeout(() => saveWorkingDesign(designRef.current), 1000);
      return () => clearTimeout(timer);
    }

    /**
     * 本来是有的、现在被**删空**了 → 这份设计确实没内容了，把残留清掉
     * （用户 2026-10-09："没有图层还保留意外不太理解"）。
     *
     * ⚠️ **只在"从有到无"时清**：页面刚挂载时本来就可能是空的（比如冷启动直接落进编辑页），
     * 那时清会把一份**还没弹过窗**的残留误删掉（首页再没机会弹，就真丢了）。
     */
    if (hadLayersRef.current) clearWorkingDesign();
  }, [currentDesign]);

  /**
   * 进**全新**设计（不是草稿箱、也不是「重新打开」）时兜底一次：还躺着一份"没问过"的残留就先
   * 落成草稿 —— 极端路径（冷启动直接落在编辑页、首页那次弹窗没机会出现）下不会丢东西。
   */
  useEffect(() => {
    if (draftId || resuming) return;
    rescuePendingWorkingDesign();
  }, [draftId, resuming]);

  useDidHide(() => {
    saveWorkingDesign(designRef.current);
  });

  /**
   * 页面卸载 = **系统返回**（iOS 侧滑 / Android 物理返回键，这两种我们拦不住）→ **静默存成草稿**
   *
   * 用户 2026-10-09 选的方案：**侧滑不算"意外"、默认保存草稿** —— 数据不丢，也不再用首页那个
   * 「意外退出」弹窗打扰（所以这里顺手把工作快照清掉）。
   *
   * ⚠️ 判据是"**工作快照还在不在**"，这样就不会和别的出口打架：
   * - 保存草稿并退出 / 直接退出 / 下单成功 → 都已经清过快照了 → 这里直接 return（**不会多存一条**，
   *   「直接退出」也不会被这里偷偷存回来）；
   * - 下单后弹窗引起的 `switchTab` / `reLaunch` 会连带卸载编辑页 → 那时快照也已被清 → 同样不存。
   */
  useUnload(() => {
    if (!readWorkingDesign()) return;
    clearWorkingDesign();

    // 存**最新**状态（防抖可能还没落盘）；**没有任何图层就不存草稿**（用户 2026-10-09：
    // "如果是没有任何图层的侧滑返回也不需要保存草稿"）
    const latest = designRef.current;
    if (!hasDesignContent(latest)) return;
    // 用快照自己记的 lineage（草稿箱 `?draftId` / 「重新打开」继承来的）：只更新原来那条
    saveDesignDraft(latest, latest.fromDraftId);
  });

  /**
   * 进**预览页**（用户 2026-10-09）：先把设计写成跨页快照，再 `navigateTo`。
   *
   * 快照走 storage（见 `utils/design-preview.ts`）；预览页只读它 ——
   * 回编辑页改完再点一次 ✓ 会重新写一遍。
   */
  const goPreview = useCallback(() => {
    // `currentDesign` 里已经带了来源草稿 id（`fromDraftId`）：确认订单页存草稿时按它原地更新
    saveDesignPreview(currentDesign);
    Taro.navigateTo({ url: PREVIEW_PAGE_URL });
  }, [currentDesign]);

  /**
   * 弹窗点「确认」= 允许前景图留空继续制作（用户 2026-10-08 选的就是"允许留空"）→ 直接进预览页
   */
  const handleMissingDialogConfirm = useCallback(() => {
    setMissingDialogVisible(false);
    goPreview();
  }, [goPreview]);

  // ========== 返回拦截 + 草稿（用户 2026-10-09）==========

  /** 退出弹层的显隐（导航栏返回且有内容时弹出；组件见 `components/exit-popup`） */
  const [exitPopupVisible, setExitPopupVisible] = useState(false);

  /** **任意**场景有图层才算「画了东西」—— 拦不拦返回按它算（不是当前场景那一个） */
  const hasAnyLayers = layersByScene.bg.length > 0 || layersByScene.fg.length > 0;

  /**
   * 导航栏返回（`BasePage` 的 `onNavLeftClick`；传了它就不再走默认的 `navigateBack`）：
   * 有内容 → 弹「保存草稿并退出 / 直接退出 / 取消」；空画布 → 直接返回
   */
  const handleNavLeftClick = useCallback(() => {
    if (hasAnyLayers) {
      setExitPopupVisible(true);
      return;
    }
    Taro.navigateBack().catch(() => {});
  }, [hasAnyLayers]);

  const closeExitPopup = useCallback(() => setExitPopupVisible(false), []);

  /**
   * 「保存草稿并退出」：写一条草稿（**从草稿箱 / 「重新打开」带 lineage 时原地更新那条**）再返回
   *
   * 这是个**正常出口** → 顺手清掉工作快照（否则首页会以为"意外退出"过，弹一次提示）。
   */
  const handleSaveDraftAndExit = useCallback(() => {
    saveDesignDraft(currentDesign, currentDesign.fromDraftId);
    clearWorkingDesign();
    setExitPopupVisible(false);
    Taro.navigateBack().catch(() => {});
  }, [currentDesign]);

  /** 「直接退出」：不存草稿（从草稿箱进来的那条**原样留着**，不会被清掉）；也是正常出口 → 清工作快照 */
  const handleDirectExit = useCallback(() => {
    clearWorkingDesign();
    setExitPopupVisible(false);
    Taro.navigateBack().catch(() => {});
  }, []);

  /**
   * ✓（失焦也能点，见 `canConfirm`）：
   * - 背景图：有图层 → 切到前景图；没图层不响应（按钮本来就是禁用态）
   * - 前景图：没图层 → 弹「前景图缺失」确认弹窗；有图层 → **进预览页**（`goPreview`）
   */
  const handleConfirm = useCallback(() => {
    if (tab === 'bg') {
      if (!hasLayers) return;
      handleTabClick('fg');
      return;
    }
    if (!hasLayers) {
      setMissingDialogVisible(true);
      return;
    }
    goPreview();
  }, [hasLayers, tab, handleTabClick, goPreview]);

  /**
   * 删除图层（画布上的 X 手柄 / 底部 X 按钮 / 抽屉里的 ⊖ 共用）
   *
   * 用户 2026-09-29 要求**不要二次确认**，点了直接删；删完把选中落到相邻图层（优先下面那个），
   * 保持「选中 ⇒ 有虚线框」的直觉；如果当前场景被删空，顺手把图层抽屉关掉（里面没内容了）。
   */
  const handleDeleteLayer = useCallback(
    (targetId?: string) => {
      const id = targetId || activeLayerId;
      if (!id) return;

      const index = layers.findIndex((layer) => layer.id === id);
      const rest = layers.filter((layer) => layer.id !== id);
      updateLayers((prev) => prev.filter((layer) => layer.id !== id));

      if (id === activeLayerId) {
        const next = rest[index - 1] || rest[index] || null;
        setActiveLayerId(next ? next.id : null);
      }
      if (rest.length === 0) setLayerDrawerVisible(false);
    },
    [activeLayerId, layers, updateLayers],
  );

  /**
   * 底部 ✕ 的**可点条件**（用户 2026-10-09）
   *
   * - 有选中图层 → 删掉它（原来的行为）
   * - **前景图场景且一个图层都没有** → 这个 ✕ 变成"退回背景图"（空场景里"删除"没意义，退回去才是想干的）
   * - 其余情况（**有图层但没焦点**）→ 仍然禁用
   */
  const canRoundX = focused || (tab === 'fg' && !hasLayers);

  /**
   * 底部 ✕ 的动作：删选中图层 / 前景图空场景下**退回背景图场景**
   *
   * 用 `handleTabClick('bg')` 而不是只 `setTab` —— 它顺手把选中落到背景图场景最上面那个图层，
   * 和点上方 tab 切回去的行为**完全一致**（上面的 tab 也就跟着回到「背景图」）。
   */
  const handleRoundX = useCallback(() => {
    if (focused) {
      handleDeleteLayer();
      return;
    }
    if (tab === 'fg' && !hasLayers) handleTabClick('bg');
  }, [focused, tab, hasLayers, handleDeleteLayer, handleTabClick]);

  /** 图层：打开底部图层抽屉；失焦也能点，当前场景没图层才拦 */
  const handleLayerClick = useCallback(() => {
    if (!hasLayers) return;
    setLayerDrawerVisible(true);
  }, [hasLayers]);

  const handleLayerDrawerClose = useCallback(() => {
    setLayerDrawerVisible(false);
  }, []);

  /** 抽屉的列表数据：**视觉从上到下**（最上层在最前），所以把数组反过来 */
  const layerItems = useMemo(
    () =>
      [...layers].reverse().map((layer) => ({
        id: layer.id,
        thumb: layer.type === 'image' ? layer.src : undefined,
        // 图片文件已失效（用户 2026-11-17）：抽屉里给缩略图加个"失效"标记，和画布上的占位对应
        invalid: layer.type === 'image' && !!layer.src && invalidSrcs.includes(layer.src),
        // 文字图层的名字就是它的文案：把换行/连续空格折成一个空格（列表是单行 + 省略号），
        // 没输入内容时用默认占位文案
        label:
          layer.type === 'text'
            ? (layer.text ?? '').replace(/\s+/g, ' ').trim() || TEXT_PLACEHOLDER
            : undefined,
      })),
    [layers, invalidSrcs],
  );

  /** 抽屉拖动排序：传进来的是**从上到下**的 id，转回数组顺序（从下到上）写回 */
  const handleReorder = useCallback(
    (ids: string[]) => {
      updateLayers((prev) => {
        const map = new Map(prev.map((layer) => [layer.id, layer]));
        const next: EditorLayer[] = [];
        ids.forEach((id) => {
          const layer = map.get(id);
          if (layer) next.push(layer);
        });
        return next.length === prev.length ? next.reverse() : prev;
      });
    },
    [updateLayers],
  );

  /** 虚线框尺寸：跟随选中图层（基准 × 当前缩放），圆角固定 8px 不随缩放变；
      文字图层额外往外扩一圈内边距（文字紧贴框太局促，`TEXT_FRAME_PADDING` 左右上下各一份） */
  const frameSize = useMemo(() => {
    const pad = activeLayer?.type === 'text' ? TEXT_FRAME_PADDING * 2 : 0;
    return {
      w: (baseSize.w + pad) * transform.scale,
      h: (baseSize.h + pad) * transform.scale,
    };
  }, [activeLayer, baseSize, transform.scale]);

  return {
    // 路由带过来的机型/磁吸：页面目前不渲染它，留给后续合成/下单
    selection,
    art,
    layout,
    /** 画布显示缩放（= 整页缩放比 `UI_SCALE`；见上面那段说明） */
    stageScale,
    /** 原始图层（禁用态 / 图层面板等用） */
    layers,
    /** 画布渲染用（当前选中图层套了弹层预览值） */
    renderLayers,
    /** 弹层实时预览（字体 / 颜色 / 描边） */
    handleStylePreview,
    activeLayer,
    transform,
    frameSize,
    frameReady,
    hasLayers,
    backdropLayers,
    backdropOpacity,
    hasCanvasContent,
    canConfirm,
    ringSrc,
    canUseForeground,
    focused,
    handleStageTap,
    tab,
    handleTabClick,
    tool,
    handleToolClick,
    panelItems,
    handlePanelItem,
    handleChooseImage,
    // 图片失效（2026-11-17）：画布占位 + 点占位重新选图替换
    invalidSrcs,
    markImageInvalid,
    handleReplaceImage,
    /** 圆点位置（旋转取 ±180° 有符号角；缩放线性） */
    rulerOffset,
    /** 刻度带偏移（旋转按 15° 取模，永远不跳/不触边） */
    rulerStripOffset,
    rulerValue,
    handleRulerTouchStart,
    handleRulerTouchMove,
    handleRulerTouchEnd,
    handleBackdropTouch,
    backdropTipVisible,
    handleBackdropTipOpen,
    closeBackdropTip,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onScaleHandleStart,
    onScaleHandleMove,
    onRotateHandleStart,
    onRotateHandleMove,
    handleConfirm,
    missingDialogVisible,
    handleMissingDialogClose,
    handleMissingDialogConfirm,
    // 底部 ✕（前景图空场景 = 退回背景图）
    canRoundX,
    handleRoundX,
    // 返回拦截 + 草稿
    exitPopupVisible,
    handleNavLeftClick,
    handleSaveDraftAndExit,
    handleDirectExit,
    closeExitPopup,
    handleDeleteLayer,
    handleLayerClick,
    layerDrawerVisible,
    layerItems,
    handleLayerDrawerClose,
    handleReorder,
    // 文字
    activeTextLayer,
    textValue,
    textEditing,
    keyboardHeight,
    handleTextChange,
    handleTextEditDone,
    // 文字弹层（字体 / 样式 / 色板）
    textSheet,
    textSheetValue,
    handleTextSheetClose,
    handleTextSheetConfirm,
    // 描边弹层（样式：颜色 + 粗细）
    strokeSheetVisible,
    strokeSheetValue,
    handleStrokeSheetClose,
    handleStrokeSheetConfirm,
    // 抠图弹层（真实接口；只有未抠图过的图片图层可打开）
    canCutout,
    cutoutSheetVisible,
    cutoutImageSrc,
    cutoutCount,
    handleCutoutSheetClose,
    handleCutoutStart,
    handleCutoutRecharge,
    cutoutResult,
    handleCutoutResultClose,
    handleCutoutResultConfirm,
  };
}
