import { Fragment, type ReactNode } from 'react';
import { Image, Text, View } from '@tarojs/components';
import {
  type EditorLayer,
  OUTLINE_WIDTH_SCALE,
  STROKE_DEFAULT_COLOR,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_PLACEHOLDER,
  TEXT_STROKE_EXTRA_PX,
  TEXT_STROKE_WIDTH_SCALE,
  getImageOutlineWidth,
} from './layer';
import './index.scss';

/**
 * 设计画布（壳面 + 图层 + 磁环 + 线稿图）—— 编辑页与预览页共用
 *
 * 为什么要有这个组件（用户 2026-10-09 要做预览页）：预览必须和编辑区**像素级一致**，
 * 而图层渲染里全是"口径"（图片外描边是外扩一圈、文字描边要两层渲染 + 宽度 ×2、占位文案
 * 也照常描边…），复制一份迟早会跑偏 —— 所以只留这一份，两个页面都渲染它。
 *
 * DOM 结构（从下到上）：
 *   `.design-stage`（定位父级，= layout 宽高）
 *     ├ `.edit-workspace-canvas`（壳面：**按壳型裁切所有图层**）
 *     │    ├ `children`（可选：编辑页的空态预览图 / 量尺节点）
 *     │    ├ `groups`：图层分组（数组顺序 = 从下到上）；有 `ringSrc` 时磁环夹在**第 1、2 组之间**
 *     │    │            （app 的层级语义："磁环线稿显示在背景图和前景图之间"）
 *     │    └ （没有其它东西）
 *     └ `.edit-art` 机型线稿图（**刻意画在壳面容器外面**，见下面那条注释）
 *
 * ⚠️ 类名保持 `edit-*` 不变（`.edit-photo` / `.edit-text-wrap` / `.edit-ring` / `.edit-art` …）：
 * 这些是编辑页验证过的样式，`CLAUDE.md` 里也按这些名字写，改名只会制造对不上的文档。
 *
 * ⚠️ 坐标系是"壳面 px"（= `layout` 那套，高 `WORKSPACE_HEIGHT` = 430）：图层的 `transform.x/y`
 * 和 `base` 都按它算。**预览页要显示得更大时不要重排**，直接把整块画布 `transform: scale(540/430)`
 * —— 重排要逐个换算位置/字号/描边，漏一个就偏。
 */

/** 画布尺寸（`getArtLayout` 的返回值：宽/高/壳型圆角，都是壳面 px） */
export interface DesignStageLayout {
  width: number;
  height: number;
  radius: number;
}

/**
 * 一组图层（编辑页 = 背景参照层 + 当前场景；预览页 = 背景 + 前景）
 *
 * 为什么要按组传：整组的不透明度 / 只读 / 可点选这三个状态是**按组**决定的，
 * 且图层用 `left:50%; top:50%` 定位，套一层「铺满画布」的壳不会让它们偏位。
 */
export interface DesignLayerGroup {
  /** 组内图层，数组顺序 = 从下到上 */
  layers: EditorLayer[];
  /** 整组不透明度（编辑页的背景参照层给 `backdropOpacity`）；不传 = 1 = 原样 */
  opacity?: number;
  /** 只读组：`pointer-events: none` → 点它等于点空白（不可选中、不参与手势） */
  readonly?: boolean;
  /** 组内图层带 `data-role` / `data-layer-id`（点哪层选中哪层）：只有"当前场景"那一组为 true */
  interactive?: boolean;
}

export interface DesignStageProps {
  /** 机型线稿图地址（`ModelArt.src`） */
  artSrc: string;
  /** 画布尺寸与壳型圆角（`getArtLayout(art)`） */
  layout: DesignStageLayout;
  /** 图层分组，从下到上；有 `ringSrc` 时磁环夹在第 1、2 组之间 */
  groups: DesignLayerGroup[];
  /** 磁环线稿（有磁吸且该机型有素材时给 `ModelArt.ringSrc`） */
  ringSrc?: string;
  /** 空态（一个图层都没有）：不画线稿图、壳型圆角归零，只显示 `children`（编辑页的预览图） */
  empty?: boolean;
  /** 画布内最底下的额外内容（编辑页的空态预览图 / 量尺节点） */
  children?: ReactNode;
  onTouchStart?: (e: any) => void;
  onTouchMove?: (e: any) => void;
  onTouchEnd?: (e: any) => void;
}

/**
 * 图层变换（位移 / 缩放 / 旋转 / 镜像）—— 图片本体和它的描边共用，保证两层完全重合。
 * 末尾两个 scaleX/scaleY 是「水平 / 垂直」的镜像（围绕元素中心翻，`transform-origin: center`）。
 * 注意：**文字图层不写宽高**，让它按自身内容撑开（`base` 是量出来的，只给虚线框用）。
 *
 * ⚠️ 编辑页那个「壳外 30% 溢出层」（在画布外再画一遍的 30% 半透明层 + 它的描边）也用这个函数
 * —— 两边必须逐字一致，否则两层不会重合，所以导出。
 */
export function layerTransform(layer: EditorLayer) {
  const t = layer.transform;
  return `translate(-50%, -50%) translate(${t.x}px, ${t.y}px) rotate(${t.rotate}deg) scale(${t.scale}) scaleX(${t.flipX ? -1 : 1}) scaleY(${t.flipY ? -1 : 1})`;
}

/**
 * 单个图层的渲染（图片 / 文字）—— 口径都在这里，改粗细/描边只改这一处
 *
 * `interactive`：当前场景的图层传 `true` → 带 `data-role` / `data-layer-id`（点它就是选中它）；
 * 参照层 / 预览页传 `false` → 两个属性都不带（配合外层的 `pointer-events: none`：点不到也选不中）。
 */
function DesignLayer({
  layer,
  wrapWidth,
  interactive,
}: {
  layer: EditorLayer;
  /** 文字外壳的宽度 = 壳内宽（也就是折行宽度）；图片图层用不到 */
  wrapWidth: number;
  interactive?: boolean;
}) {
  const layerAttrs: Record<string, string> = interactive
    ? { 'data-role': 'layer', 'data-layer-id': layer.id }
    : {};

  if (layer.type === 'image' && layer.src) {
    // 描边可见宽度：口径统一在 layer.ts 的 getImageOutlineWidth（编辑页壳外那层也用它）
    const outlineWidth = getImageOutlineWidth(layer);
    return (
      <Fragment>
        <Image
          className='edit-photo'
          src={layer.src}
          mode='aspectFill'
          style={{
            width: `${layer.base.w}px`,
            height: `${layer.base.h}px`,
            transform: layerTransform(layer),
          }}
          {...layerAttrs}
        />
        {/* 图片描边（app 同款**外描边**）：整圈画在图片外侧，宽 = outlineWidth；
            与图片同变换同层序（直角，无圆角），带 data-role → 点/拖描边等价于点/拖图片。
            抠图（v1 不做）以后只需把这一块换成「按 alpha 轮廓画」，其余都不用动。 */}
        {outlineWidth > 0 && (
          <View
            className='edit-photo-outline'
            style={{
              width: `${layer.base.w}px`,
              height: `${layer.base.h}px`,
              transform: layerTransform(layer),
              border: `${outlineWidth}px solid ${layer.outlineColor ?? STROKE_DEFAULT_COLOR}`,
            }}
            {...layerAttrs}
          />
        )}
      </Fragment>
    );
  }

  if (layer.type === 'text') {
    /**
     * 文字描边（异形描边）—— **两层渲染**，不依赖 `paint-order`：
     * - 描边层（留在文档流里、在下）：`-webkit-text-stroke` 跟着**字形**描边，字色也取描边色
     * - 填充层（绝对定位、在上）：只填字色，盖住描边内侧那一半
     *
     * ⚠️ 为什么不用单层 + `paint-order: stroke fill`：真机认、**微信开发者工具不认**，
     * 单层时整个字会被描边色糊掉（实测）。两层方案任何渲染器都对。
     * 宽度：`outlineWidth + TEXT_STROKE_EXTRA_PX` 是**可见宽度**（基准当前为 0，即可见宽度 = 档位值），
     * 再 × `TEXT_STROKE_WIDTH_SCALE` = 2 —— text-stroke 跨着字形轮廓画、内侧一半会被填充层盖住，
     * 所以写进样式的值要翻倍。
     * ⚠️ **占位文案（还没输入内容时的「点击编辑文字」）和真文字一模一样地渲染**（用户 2026-10-08）：
     * 吃图层自己的颜色、也照常描边 —— 它是"这段文字还没写内容"时的样子，不是灰色提示文案。
     */
    // ⚠️ 基准只在"开着描边"（`ow > 0`）时垫 —— 0 档 = 关闭必须真的是 0，
    // 否则 `(0 + 基准) × 2` 会在关闭时也画出描边来（上一版就是这个 bug）
    const ow = layer.outlineWidth ?? 0;
    const strokeCss =
      ow <= 0 ? 0 : (ow * OUTLINE_WIDTH_SCALE + TEXT_STROKE_EXTRA_PX) * TEXT_STROKE_WIDTH_SCALE;
    const strokeColor = layer.outlineColor ?? STROKE_DEFAULT_COLOR;
    const fontSize = `${layer.fontSize ?? TEXT_DEFAULT_FONT_SIZE}px`;
    /** 真正渲染的文案：还没输入内容时用占位 —— **两层都用它**（占位一样要描边） */
    const content = layer.text || TEXT_PLACEHOLDER;
    return (
      // 外壳：宽度 = 壳内宽（折行宽度），内部文字居中；变换套在外壳上
      <View
        className='edit-text-wrap'
        style={{ width: `${wrapWidth}px`, transform: layerTransform(layer) }}
        {...layerAttrs}
      >
        {/* 描边层：在下 —— 字形和描边都用描边色，露在字形之外的那半圈就是描边 */}
        {strokeCss > 0 && (
          <Text
            className='edit-text'
            style={{
              fontSize,
              color: strokeColor,
              WebkitTextStrokeWidth: `${strokeCss}px`,
              WebkitTextStrokeColor: strokeColor,
            }}
            {...layerAttrs}
          >
            {content}
          </Text>
        )}
        {/* 填充层：在上 —— 只填字色，盖住描边内侧那一半（有描边时脱离文档流压上去） */}
        <Text
          className={`edit-text${strokeCss > 0 ? ' edit-text--over-stroke' : ''}`}
          style={{ fontSize, color: layer.color }}
          {...layerAttrs}
        >
          {content}
        </Text>
      </View>
    );
  }

  return null;
}

export default function DesignStage({
  artSrc,
  layout,
  groups,
  ringSrc,
  empty = false,
  children,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
}: DesignStageProps) {
  return (
    <View
      className='design-stage'
      style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
    >
      <View
        className='edit-workspace-canvas'
        style={{
          width: `${layout.width}px`,
          height: `${layout.height}px`,
          // 按壳型裁切所有图层（空态时是直角 —— 那时还没有线稿图可参照）
          borderRadius: empty ? '0' : `${layout.radius}px`,
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}

        {groups.map((group, index) => (
          <Fragment key={index}>
            {/* 磁环线稿：夹在第 1、2 组之间（app：「显示在背景图和前景图之间」）；
                素材与机型线稿同坐标系，所以按 layout 宽高铺满即可、不需要定位 */}
            {index === 1 && ringSrc && (
              <Image
                className='edit-ring'
                src={ringSrc}
                style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
              />
            )}

            {group.layers.length > 0 && (
              <View
                className={`design-stage-group${group.readonly ? ' design-stage-group--readonly' : ''}`}
                style={group.opacity === undefined ? undefined : { opacity: group.opacity }}
              >
                {group.layers.map((layer) => (
                  <DesignLayer
                    key={layer.id}
                    layer={layer}
                    wrapWidth={layout.width}
                    interactive={group.interactive}
                  />
                ))}
              </View>
            )}
          </Fragment>
        ))}
      </View>

      {/* 线稿图：**必须画在壳面容器外面**。
          它自己就带圆角（PNG alpha 边缘 + 灰色描边），放进 `.edit-workspace-canvas` 会被壳型圆角
          （`layout.radius`，那是给照片用的）再裁一次 —— 四个角的灰边就被啃掉 ~1px。
          几何位置完全一样（同一个定位父级、`left:0; top:0`），但排在 canvas 之后
          → 依然盖在所有图层上面（摄像头不透明区照旧挡住照片）。
          纯视觉层、`pointer-events:none`，不参与点选/手势。 */}
      {!empty && (
        <Image
          className='edit-art'
          src={artSrc}
          style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
        />
      )}
    </View>
  );
}
