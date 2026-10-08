import Taro, { useReady } from '@tarojs/taro';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import IconCopy from '@/assets/edit/icon_edit_copy.svg';
import IconColor from '@/assets/edit/icon_edit_color.svg';
import IconFont from '@/assets/edit/icon_edit_font.svg';
import IconHorizontal from '@/assets/edit/icon_edit_horizontal.svg';
import IconTop from '@/assets/edit/icon_edit_top.svg';
import IconVertical from '@/assets/edit/icon_edit_vertical.svg';
import Font1 from '@/assets/edit/icon_edit_ttf1.svg';
import Font2 from '@/assets/edit/icon_edit_ttf2.svg';
import Font3 from '@/assets/edit/icon_edit_ttf3.svg';
import Font4 from '@/assets/edit/icon_edit_ttf4.svg';
import Font5 from '@/assets/edit/icon_edit_ttf5.svg';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { getArtLayout, getModelArt } from './model-art';

export type EditorTab = 'bg' | 'fg';
export type EditTool = 'zoom' | 'rotate' | 'text' | 'stroke';

/** 底部工具（没选中图层时禁用；**文字工具例外** —— 它随时可点，点了就新建文字图层） */
export const EDIT_TOOLS: { id: EditTool; label: string }[] = [
  { id: 'zoom', label: '缩放' },
  { id: 'rotate', label: '旋转' },
  { id: 'text', label: '文字' },
  { id: 'stroke', label: '描边' },
];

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
 * 刻度总量要比「最大偏移 + 尺宽一半」更长，否则拖到两端会露白：
 * 401 根 × (1px + 4px) ≈ 2001px，偏移上限 400px，任何位置都铺得满
 */
export const MARK_COUNT = 401;
export const MARK_GAP = 4;
const HALF_WIDTH = ((MARK_COUNT - 1) * MARK_GAP) / 2;
const ZOOM_PX_PER_OCTAVE = 100;
const ROTATE_PX_PER_DEG = 1.25;
/** 缩放范围与裁剪页一致（默认 1 = 图片原始基准大小，不强制铺满壳面） */
const MIN_SCALE = 0.1;
const MAX_SCALE = 10;
/** 拖动吸附回中的阈值（px） */
const SNAP = 6;
/**
 * 默认摆放时工作区两侧各留的余量（px，合计 24 → 每侧 12）
 * 手柄压在虚线框角上、向外探出 12px，留这么多正好让框和手柄都落在工作区内
 */
const FIT_INSET = 24;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const normalizeRotate = (r: number) => ((r % 360) + 360) % 360;
const angleOf = (cx: number, cy: number, c: { x: number; y: number }) =>
  (Math.atan2(cy - c.y, cx - c.x) * 180) / Math.PI;

interface Transform {
  scale: number;
  x: number;
  y: number;
  rotate: number;
  /** 水平镜像（右侧面板的「水平」）；app 里也是 flip，不是转 180° */
  flipX?: boolean;
  /** 垂直镜像（右侧面板的「垂直」） */
  flipY?: boolean;
}

/** 读取路由参数（发送端 encodeURIComponent，这里容错解码） */
function readRouterParam(key: string): string {
  const raw = Taro.getCurrentInstance().router?.params?.[key];
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    // 值不是编码态（或含裸 %，如「50%」）：按原值用，别丢成空串
    return raw;
  }
}

/**
 * 编辑区里的一个图层
 *
 * 用户 2026-09-29 明确了最终形态：**每一次上传图片 / 加文字都追加一个图层**，
 * 每个图层被选中时各自带虚线工作区 + 操作图标（不是只有唯一那张照片才有）。
 */
export interface EditorLayer {
  id: string;
  type: 'image' | 'text';
  /** 图片图层的图片地址 */
  src?: string;
  /** 文字图层的文案（空串 = 还没输入，界面上显示「点击编辑文字」占位） */
  text?: string;
  /** 文字图层的字号（px，app 默认 24、范围 12~72） */
  fontSize?: number;
  /** 文字图层的颜色 */
  color?: string;
  /** 文字图层的字体预设 key（见 `TEXT_FONT_PRESETS`；字体接口接上后按它拉真字体） */
  fontPresetKey?: string;
  /** 文字图层的字重（见 `TEXT_WEIGHT_OPTIONS`：超细 200 / 细 300 / 正常 400 / 中 500 / 加粗 700） */
  fontWeight?: number;
  /**
   * 描边颜色（**图片 / 文字**图层都支持；`STROKE_COLOR_PRESETS`，没设置过时用 `STROKE_DEFAULT_COLOR`）
   *
   * 渲染方式按图层类型分：图片 = 矩形外描边（`.edit-photo-outline`）；
   * 文字 = 跟着**字形**描边（`-webkit-text-stroke`，异形）—— 两者共用同一个描边弹层与字段
   */
  outlineColor?: string;
  /**
   * 描边粗细（`STROKE_WIDTH_OPTIONS`，0 = 关闭；没设置过时用 `STROKE_DEFAULT_WIDTH`）
   *
   * ⚠️ 是"逻辑单位"：渲染时**不乘图层自身的 `transform.scale`**（同 app 口径，放大图层描边不会变粗），
   * 换算系数见 `OUTLINE_WIDTH_SCALE`
   */
  outlineWidth?: number;
  /** 基准尺寸：`transform.scale = 1` 时占的宽高（虚线框、缩略图、铺满换算都用它）
      图片图层由 getImageInfo 得出；文字图层渲染后由量尺节点量出来回写 */
  base: { w: number; h: number };
  transform: Transform;
}

/** 默认变换（scale=1 = 默认适配尺寸，整图放进壳内且手柄点得到） */
const DEFAULT_TRANSFORM: Transform = { scale: 1, x: 0, y: 0, rotate: 0 };
const EMPTY_SIZE = { w: 0, h: 0 };
/** 复制图层时的偏移（px，和 app 一致） */
const COPY_OFFSET = 12;
/** 连续新建文字图层时逐个错开的步长（px）：免得几个空文字图层完全叠在一起 */
const LAYER_OFFSET_STEP = 12;
/** 新文字图层的默认字号（app：12~72，默认 24） */
export const TEXT_DEFAULT_FONT_SIZE = 24;
/** 文字行高倍数（必须和 `index.scss` 里 `.edit-text { line-height }` 一致） */
export const TEXT_LINE_HEIGHT = 1.2;
/**
 * 文字图层虚线框的内边距（设计稿 px）
 *
 * 文字不像图片有明确边界，框贴着字看起来局促，所以往外扩一圈留白。
 * 框是居中定位的（translate(-50%,-50%)），扩出去是对称的，不会让文字位置跑偏；
 * 内边距**跟着缩放一起放大**（乘以 transform.scale），这样不同缩放下观感一致。
 * TODO: 字号做成可调之后，这里可以改成按字号的比例（比如 fontSize * 0.3）
 */
export const TEXT_FRAME_PADDING = 8;
/** 文字图层还没输入内容时显示的占位文案（也是点「文字」后看到的那个"可点的工作区"） */
export const TEXT_PLACEHOLDER = '点击编辑文字';
/** 文字字数上限（和 app 一致：100） */
export const TEXT_MAX_LENGTH = 100;

/** 文字弹层要打开哪个一级视图（色板是「样式」里的二级视图，不在这里） */
export type TextSheetMode = 'font' | 'style';

/**
 * 字体预设
 *
 * 字体接口还没接，先用设计给的**字体名图片**（`icon_edit_ttf1~5.svg`，68×16 上下）
 * 当预览；`key` 写进图层，接口接上后按 key 去拉真字体（`wx.loadFontFace` 只吃 https 地址）。
 * ⚠️ 没用 `icon_edit_ttf6.svg`：那个文件 1.5MB（内嵌高清图），会把 pages-sub 分包顶过 2M 上限。
 */
export const TEXT_FONT_PRESETS: { key: string; src: string }[] = [
  { key: 'font-1', src: Font1 },
  { key: 'font-2', src: Font2 },
  { key: 'font-3', src: Font3 },
  { key: 'font-4', src: Font4 },
  { key: 'font-5', src: Font5 },
];

/** 文字颜色预设（和 app 的 `DIY_TEXT_COLOR_PRESETS` 一致） */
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

/** 描边粗细档位（0 = 关闭描边） */
export const STROKE_WIDTH_OPTIONS = [0, 2, 4, 6, 8, 10];

export const STROKE_DEFAULT_COLOR = '#FFFFFF';
export const STROKE_DEFAULT_WIDTH = 4;
/**
 * 描边宽度的 px 换算系数（⚠️ 写进样式的值**不要乘图层自身的 `transform.scale`**）
 *
 * app 里描边宽度是"逻辑画布单位"，渲染时只乘画布的 `renderScale` —— 所以这边就取 `outlineWidth` px
 * （本页 `base` 与 `layout` 是同一坐标空间，即壳面 px）。真机若观感和 app 差一档（偏粗/偏细）只改这个数。
 *
 * ⚠️ 注意"不乘 scale"说的只是**写进样式的数值**：描边元素本身就套在图层那层 `transform: scale()` 里，
 * 所以**视觉上描边仍会随图层一起等比放大**（描边与图层内容的比例保持不变）。
 * app 那边缩放是靠改元素 width/height、描边是绝对逻辑值 → 放大后描边相对更细，这边和它不一样。
 */
export const OUTLINE_WIDTH_SCALE = 1;
/**
 * 文字描边的"可见宽度补偿系数"：**×2**
 *
 * `-webkit-text-stroke` 是**跨着字形轮廓**画的（内侧一半 + 外侧一半），而 `.edit-text` 的
 * `paint-order: stroke fill` 会让填充盖住内侧那一半 —— 所以屏幕上看得到的只有 `w / 2`。
 * 乘 2 之后"看得见的宽度"才等于 `outlineWidth`，和图片的外描边同口径。
 *
 * 同 app 抠图描边的做法（`strokeWidth = (outlineWidth * 2) / scale`，
 * 注释原文："原图盖住内侧一半，故画两倍"）。
 */
export const TEXT_STROKE_WIDTH_SCALE = 2;
/**
 * 文字描边的"可见宽度基准"（px）：**当前为 0 —— 可见宽度严格等于 `outlineWidth`**
 *
 * 2026-10-08 用户要求「屏幕上量的就是档位值 0/2/4/6/8/10、不要额外垫基准」，故归零
 * （历史：2026-09-30 曾取 1，让最细档更明显。要整体加减文字描边仍只调这个数。）
 */
export const TEXT_STROKE_EXTRA_PX = 0;
/**
 * 图片描边的"可见宽度基准"（px）：**当前为 0 —— 可见宽度严格等于 `outlineWidth`**
 *
 * 2026-10-08 用户要求「屏幕上量的就是档位值 0/2/4/6/8/10、不要额外垫基准」，故归零
 * （历史：2026-09-30 曾取 2，让最细档更明显）。
 * ⚠️ 只在 `outlineWidth > 0` 时垫，0 = 关闭描边必须真的是 0。
 */
export const IMAGE_STROKE_EXTRA_PX = 0;
/**
 * 图片图层的**可见描边宽度**（px）= `outlineWidth`（逻辑单位，不乘图层 scale）+ 基准（当前 0）
 *
 * 抽成函数是为了让「壳内那条描边」和「壳外 30% 那层的描边」永远取同一个值 ——
 * 用户 2026-09-30 明确要求两边一致（含圆角）。
 * ⚠️ `0` = 关闭描边，必须真的是 0：基准只在 `outlineWidth > 0` 时垫。
 */
export function getImageOutlineWidth(layer: EditorLayer) {
  const ow = layer.outlineWidth ?? 0;
  return ow > 0 ? ow * OUTLINE_WIDTH_SCALE + IMAGE_STROKE_EXTRA_PX : 0;
}

/** 字重档位（label 给刻度下面显示；weight 写进图层，等真字体接上后作用到渲染） */
export const TEXT_WEIGHT_OPTIONS: { label: string; weight: number }[] = [
  { label: '超细', weight: 200 },
  { label: '细', weight: 300 },
  { label: '正常', weight: 400 },
  { label: '中', weight: 500 },
  { label: '加粗', weight: 700 },
];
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
  /** 抽屉「去制作」带过来的机型 + 磁吸 */
  const selection = useMemo<SpecSelection | null>(() => {
    const modelId = readRouterParam('modelId');
    if (!modelId) return null;

    return {
      brandId: readRouterParam('brandId'),
      brandName: readRouterParam('brandName'),
      modelId,
      modelName: readRouterParam('modelName'),
      magnet: readRouterParam('magnet') === 'magnetic' ? 'magnetic' : 'none',
    };
  }, []);

  /** 当前机型线稿图 + 工作区展示尺寸（高固定 430，宽/圆角按线稿图比例） */
  const art = useMemo(() => getModelArt(selection?.modelId), [selection]);
  const layout = useMemo(() => getArtLayout(art), [art]);

  /**
   * 图层数据：**每个场景（背景图 / 前景图）各自一组图层**，数组顺序 = 层级（靠后的盖在上面）
   * 一次「上传图片」= 往当前场景 push 一个图片图层；点「文字」= push 一个文字图层；
   * 两者都受 `MAX_LAYERS` 约束
   */
  const [layersByScene, setLayersByScene] = useState<Record<EditorTab, EditorLayer[]>>({
    bg: [],
    fg: [],
  });
  /** 当前选中的图层 id（null = 没选中 → 虚线框/操作图标隐藏、操作禁用） */
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);

  // 背景图 / 前景图（背景图场景为空时前景图不可用；背景图点确认后自动切前景图）
  const [tab, setTab] = useState<EditorTab>('bg');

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
   * TODO(接口)：素材以后走机型字段 `modelRingImg`（见 `model-art.ts`）。
   */
  const ringSrc = tab === 'fg' && selection?.magnet === 'magnetic' ? art.ringSrc : undefined;
  /** 前景图能不能用：必须先有背景图（app 的流程也是先做背景图再做前景图） */
  const canUseForeground = layersByScene.bg.length > 0;
  /** 当前选中的图层 */
  const activeLayer = useMemo(
    () => layers.find((layer) => layer.id === activeLayerId) || null,
    [layers, activeLayerId],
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
   * 其余三个工具仍要求先选中图层。
   */
  const handleToolClick = useCallback(
    (next: EditTool) => {
      if (!focused && next !== 'text') return;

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
        const layer: EditorLayer = {
          id: createLayerId(),
          type: 'text',
          text: '', // 空串 → 画布上显示「点击编辑文字」占位
          fontSize: TEXT_DEFAULT_FONT_SIZE,
          color: TEXT_DEFAULT_COLOR,
          fontPresetKey: TEXT_FONT_PRESETS[0].key,
          fontWeight: TEXT_WEIGHT_DEFAULT,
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
    [focused, layers, updateLayers, showLayerLimitHint],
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
    else if (tool === 'text') setTool('zoom');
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
  }, [measureTextId, measureTextContent, measureTextFontSize, layout.height, updateLayers]);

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

  /** 弹层用的当前值（= 弹层里草稿的初值）；没选中文字图层时给默认值 */
  const textSheetValue = useMemo(
    () => ({
      color: activeTextLayer?.color ?? TEXT_DEFAULT_COLOR,
      fontPresetKey: activeTextLayer?.fontPresetKey ?? TEXT_FONT_PRESETS[0].key,
      fontWeight: activeTextLayer?.fontWeight ?? TEXT_WEIGHT_DEFAULT,
    }),
    [activeTextLayer],
  );

  const handleTextSheetClose = useCallback(() => setTextSheet(null), []);

  /** 弹层点 ✓：把草稿（颜色 / 字体 key / 字重）写回当前文字图层 */
  const handleTextSheetConfirm = useCallback(
    (value: { color: string; fontPresetKey: string; fontWeight: number }) => {
      // 兜底：只往文字图层写（弹层是模态的，正常路径下选中项不会变）
      if (activeLayer?.type === 'text') {
        updateLayers((prev) =>
          prev.map((layer) => (layer.id === activeLayer.id ? { ...layer, ...value } : layer)),
        );
      }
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

  const handleStrokeSheetClose = useCallback(() => setStrokeSheetVisible(false), []);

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
      setStrokeSheetVisible(false);
    },
    [activeLayer, updateLayers],
  );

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
          const maxW = Math.max(layout.width - FIT_INSET, 40);
          const maxH = Math.max(layout.height - FIT_INSET, 40);
          const fit = Math.min(1, maxW / info.width, maxH / info.height);
          addLayer(Math.round(info.width * fit), Math.round(info.height * fit));
        })
        .catch(() => addLayer(layout.width, layout.height));
    },
    [layout, updateLayers],
  );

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
        if (filePath) applyImage(filePath);
      },
      fail: (err) => {
        // 用户取消是正常路径（进页面自动唤起 → 取消 → 停在图一），不要弹提示；
        // 只有权限/其它失败才提示，否则「上传图片」点了会像没反应
        if (/cancel/i.test(String(err?.errMsg || ''))) return;
        Taro.showToast({ title: '打开相册失败，请检查相册权限', icon: 'none' });
      },
    });
  }, [applyImage, layers.length, showLayerLimitHint]);

  /** 进页面（从抽屉「去制作」过来）直接调起相册并把图片带入 */
  useReady(() => {
    handleChooseImage();
  });

  // ========== 手势：单指拖拽 / 双指缩放（手势绑在工作区容器上） ==========

  /** 本次触摸是否是「操作手势」（拖动 / 双指）：是的话松手后那次 click 不算点空白 */
  const gestureRef = useRef(false);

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

  useReady(() => {
    measureWorkspace();
  });

  const onTouchStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      gestureRef.current = false;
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
        gestureRef.current = true; // 双指算操作手势，结束后那次 click 不算「点空白」
      }
    },
    [hasLayers, transform.x, transform.y, transform.scale],
  );

  const onTouchMove = useCallback(
    (e: any) => {
      // 失焦时不能操作（要先点图层获取焦点），拖动/缩放一律不生效
      if (!hasLayers || !focused) return;
      gestureRef.current = true;
      const touches = e.touches;
      if (touches.length === 1 && !g.current.pinching) {
        let nx = g.current.baseX + ((touches[0].clientX || touches[0].x) - g.current.startX);
        let ny = g.current.baseY + ((touches[0].clientY || touches[0].y) - g.current.startY);
        // 吸附回中（图层居中）
        if (Math.abs(nx) < SNAP) nx = 0;
        if (Math.abs(ny) < SNAP) ny = 0;
        setTransform((prev) => ({ ...prev, x: nx, y: ny }));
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
    [hasLayers, focused, setTransform],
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
      if (!hasLayers || wasPinching) return;

      const t = e.changedTouches?.[0] || e.touches?.[0];
      if (!t) return;
      const x = t.clientX ?? t.x;
      const y = t.clientY ?? t.y;
      const moved = Math.abs(x - g.current.startX) + Math.abs(y - g.current.startY);

      // 拖动过就不算点击
      if (moved >= 10) {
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
   * - 刚做过拖动/双指手势时那一下 click 不算（否则缩放着就取消选中了）
   */
  const handleStageTap = useCallback((e: any) => {
    if (gestureRef.current) {
      gestureRef.current = false;
      return;
    }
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
      const delta = cx - g.current.startX - (cy - g.current.startY);
      const scale = clamp(g.current.baseScale * (1 + delta * 0.005), MIN_SCALE, MAX_SCALE);
      setTransform((prev) => ({ ...prev, scale }));
    },
    [hasLayers, setTransform],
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

  const rulerOffset = useMemo(() => {
    const raw =
      tool === 'rotate'
        ? -transform.rotate * ROTATE_PX_PER_DEG
        : -Math.log2(transform.scale) * ZOOM_PX_PER_OCTAVE;
    return clamp(raw, -HALF_WIDTH, HALF_WIDTH);
  }, [tool, transform.rotate, transform.scale]);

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
        setTransform((prev) => ({
          ...prev,
          rotate: normalizeRotate(drag.startVal - dx / ROTATE_PX_PER_DEG),
        }));
      } else {
        const raw = drag.startVal * Math.pow(2, -dx / ZOOM_PX_PER_OCTAVE);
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

  // ========== 底部按钮 ==========

  /** 「前景图缺失」确认弹窗的显隐（前景图没图层时点 ✓ 弹出；组件见 components/missing-foreground-dialog） */
  const [missingDialogVisible, setMissingDialogVisible] = useState(false);

  const handleMissingDialogClose = useCallback(() => setMissingDialogVisible(false), []);

  /**
   * 弹窗点「确认」= 允许前景图留空继续制作
   * ⚠️ 提交制作还没做（用户 2026-10-08 选的是「✓ 仍先占位」），所以这里仍只给占位提示
   */
  const handleMissingDialogConfirm = useCallback(() => {
    setMissingDialogVisible(false);
    Taro.showToast({ title: '前景图保存开发中', icon: 'none' });
  }, []);

  /**
   * ✓（失焦也能点，见 `canConfirm`）：
   * - 背景图：有图层 → 切到前景图；没图层不响应（按钮本来就是禁用态）
   * - 前景图：没图层 → 弹「前景图缺失」确认弹窗；有图层 → 占位提示（提交制作未做）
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
    Taro.showToast({ title: '前景图保存开发中', icon: 'none' });
  }, [hasLayers, tab, handleTabClick]);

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
        // 文字图层的名字就是它的文案：把换行/连续空格折成一个空格（列表是单行 + 省略号），
        // 没输入内容时用默认占位文案
        label:
          layer.type === 'text'
            ? (layer.text ?? '').replace(/\s+/g, ' ').trim() || TEXT_PLACEHOLDER
            : undefined,
      })),
    [layers],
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
    layers,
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
    rulerOffset,
    rulerValue,
    handleRulerTouchStart,
    handleRulerTouchMove,
    handleRulerTouchEnd,
    handleBackdropTouch,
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
  };
}
