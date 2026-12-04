/**
 * 设计图层的**模型**与**渲染口径**（编辑页 / 预览页共用）
 *
 * 2026-10-09 从 `pages-sub/editor-new/index.logic.ts` 搬过来：预览页（`pages-sub/preview`）也要
 * 渲染同一套图层，而「图片外描边 / 文字两层描边 / 可见宽度」这些口径**必须只有一份**
 * （复制一份 = 两边的粗细迟早不一致）。`index.logic.ts` 会把这些名字**原样再导出**，
 * 所以引用方（`index.tsx` / `stroke-sheet` / `text-sheet` / `layer-drawer`）不用改 import 路径。
 *
 * 同目录还有：
 * - `model-art.ts`：机型线稿图 + 圆角 + 磁环素材（原也在 `editor-new/` 下，两个页面都要用）
 * - `index.tsx` / `index.scss`：画布 + 图层渲染（`DesignStage`）
 */

/** 图层变换（位移 / 缩放 / 旋转 / 镜像）；基准尺寸见 `base`，变换套在元素自己身上 */
export interface Transform {
  scale: number;
  x: number;
  y: number;
  rotate: number;
  /** 水平镜像（右侧面板的「水平」）；app 里也是 flip，不是转 180° */
  flipX?: boolean;
  /** 垂直镜像（右侧面板的「垂直」） */
  flipY?: boolean;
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
  /** 是否已完成抠图（抠图确认带入后置为 true，再次选中该图层时禁用「抠图」工具；重新选图替换时清除） */
  isCutout?: boolean;
  /** 文字图层的文案（空串 = 还没输入，界面上显示「点击编辑文字」占位） */
  text?: string;
  /** 文字图层的字号（px，app 默认 24、范围 12~72） */
  fontSize?: number;
  /** 文字图层的颜色 */
  color?: string;
  /**
   * 文字图层的字体**稳定键**：`remote-font-<pkId>`（接口字体，见 `font-library.ts`）
   *
   * 弹层里用它比选中态；**渲染不用它**（渲染用下面的 `fontFamily`，不依赖列表是否已加载）。
   * 老数据 / 没选过字体时为空 → 用系统默认字体。
   */
  fontPresetKey?: string;
  /**
   * 文字图层的**运行时字体族名**：`DiyRemoteFont-<pkId>`（`wx.loadFontFace` 注册的名字）
   *
   * 直接写进 `style.fontFamily` 渲染；草稿 / 预览页恢复时由 `DesignStage` 自动重新注册。
   */
  fontFamily?: string;
  /**
   * 文字图层的字重（250 / 300 / 350 / 400 / 500 / 600 / 700 / 900）
   *
   * ⚠️ 对**接口字体**来说它只是"选了哪个变体"的标记：真正的粗细由 `fontFamily` 对应的
   * 那份字体文件决定，渲染时 `font-weight` 一律写 400（否则会叠一次伪加粗）。
   * 只有没设 `fontFamily`（系统默认字体）时才真的把 `font-weight` 写进样式。
   */
  fontWeight?: number;
  /**
   * 描边颜色（**图片 / 文字**图层都支持；`STROKE_COLOR_PRESETS`，没设置过时用 `STROKE_DEFAULT_COLOR`）
   *
   * 渲染方式按图层类型分：图片 = 矩形外描边（`.edit-photo-outline`）；
   * 文字 = 跟着**字形**描边（`-webkit-text-stroke`，异形）—— 两者共用同一个描边弹层与字段
   */
  outlineColor?: string;
  /**
   * 描边粗细（档位表 `STROKE_WIDTH_OPTIONS` / 默认值 `STROKE_DEFAULT_WIDTH`；0 = 关闭）
   *
   * ⚠️ 是"档位值"，**不等于屏幕可见宽度**：图片描边可见宽度 = 档位值（`getImageOutlineWidth`），
   * 文字描边被压到 0~2px 内平分（`getTextOutlineWidth`）。
   * ⚠️ 是"逻辑单位"：渲染时**不乘图层自身的 `transform.scale`**（同 app 口径，放大图层描边不会变粗）；
   * 图片的换算系数见 `OUTLINE_WIDTH_SCALE`（文字不乘它，走 `getTextOutlineWidth`）
   */
  outlineWidth?: number;
  /** 基准尺寸：`transform.scale = 1` 时占的宽高（虚线框、缩略图、铺满换算都用它）
      图片图层由 getImageInfo 得出；文字图层渲染后由量尺节点量出来回写 */
  base: { w: number; h: number };
  transform: Transform;
}

/* ---------------- 文字渲染的默认值 ---------------- */

/** 新文字图层的默认字号（app：12~72，默认 24）；渲染时也是 `fontSize` 的缺省值 */
export const TEXT_DEFAULT_FONT_SIZE = 24;
/**
 * 文字行高倍数 —— ⚠️ **必须和同目录 `index.scss` 里 `.edit-text { line-height }` 保持一致**
 *
 * 编辑页新建文字图层时按它估初始宽高（`estimateTextSize`），两边不一致会让虚线框和文字对不上。
 */
export const TEXT_LINE_HEIGHT = 1.2;
/**
 * 文字图层还没输入内容时显示的占位文案（也是点「文字」后看到的那个"可点的工作区"）
 *
 * ⚠️ 渲染时它**和真文字完全一样**（吃图层自己的颜色、也照常描边）—— 它是"这段文字还没写内容"
 * 时的样子，不是灰色提示文案（用户 2026-10-08 明确）。
 */
export const TEXT_PLACEHOLDER = '点击编辑文字';

/* ---------------- 描边渲染口径 ---------------- */

/** 描边粗细档位（0 = 关闭描边）—— 弹层刻度与图层字段 `outlineWidth` 用的都是这套**档位值** */
export const STROKE_WIDTH_OPTIONS = [0, 2, 4, 6, 8, 10];

export const STROKE_DEFAULT_WIDTH = 4;

/** 档位表的最大档位值（当前 = 10）：文字描边按它把档位等比压到 `TEXT_STROKE_MAX_PX` 内 */
const STROKE_WIDTH_MAX = Math.max(...STROKE_WIDTH_OPTIONS);

export const STROKE_DEFAULT_COLOR = '#FFFFFF';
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
 * `-webkit-text-stroke` 是**跨着字形轮廓**画的（内侧一半 + 外侧一半），而填充层会盖住内侧那一半
 * —— 所以屏幕上看得到的只有 `w / 2`。乘 2 之后"看得见的宽度"才等于 `getTextOutlineWidth` 的值。
 * （同 app 抠图描边：`strokeWidth = (outlineWidth * 2) / scale`，
 * 注释原文"原图盖住内侧一半，故画两倍"。）
 */
export const TEXT_STROKE_WIDTH_SCALE = 2;
/**
 * 文字描边"可见宽度"的上限（px）：**2**
 *
 * 2026-10-28 用户要求：「文字描边用 0/2/4/6/8/10 这几档太粗了，文字最大只能是 2px，
 * 这几档在 2px 里平分」→ 可见宽度 = 档位值 / 最大档位 × 2 = 0 / 0.4 / 0.8 / 1.2 / 1.6 / 2。
 * **只影响文字**（图片描边仍 = 档位值，见 `getImageOutlineWidth`），弹层刻度照旧是 0~10 档位值。
 */
export const TEXT_STROKE_MAX_PX = 2;
/**
 * 文字描边的"可见宽度基准"（px）：**当前为 0**
 *
 * 2026-10-08 用户要求「不要额外垫基准」，故归零；2026-10-28 起档位先压到 `TEXT_STROKE_MAX_PX`，
 * 基准仍只在 `outlineWidth > 0` 时生效。要整体加减文字描边仍只调这个数。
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
/**
 * 文字图层的**可见描边宽度**（px）= 档位值等比压到 `TEXT_STROKE_MAX_PX` 内 + 基准（当前 0）
 *
 * 档位 0/2/4/6/8/10 → 可见 0 / 0.4 / 0.8 / 1.2 / 1.6 / 2（2026-10-28：档位值对文字太粗）。
 * 写进 `-webkit-text-stroke-width` 时还要再 × `TEXT_STROKE_WIDTH_SCALE`（内侧一半会被填充层盖住）。
 * ⚠️ `0` = 关闭描边，必须真的是 0。
 */
export function getTextOutlineWidth(layer: EditorLayer) {
  const ow = layer.outlineWidth ?? 0;
  if (ow <= 0) return 0;
  return (ow / STROKE_WIDTH_MAX) * TEXT_STROKE_MAX_PX + TEXT_STROKE_EXTRA_PX;
}
