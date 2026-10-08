import { Fragment, useMemo } from 'react';
import { View, Text, Image, Textarea } from '@tarojs/components';
import BasePage from '@/components/base-page';
import PreviewImg from '@/assets/edit/icon_edit_img.png';
import IconOperateSpin from '@/assets/edit/icon_edit_operate_spin.svg';
import IconOperateX from '@/assets/edit/icon_edit_operate_x.svg';
import IconOperateZoom from '@/assets/edit/icon_edit_operate_zoom.svg';
import IconEditLayer from '@/assets/edit/icon_edit_layer.svg';
import IconEditLink from '@/assets/edit/icon_edit_link.svg';
import IconEditUpload from '@/assets/edit/icon_edit_upload.svg';
import IconEditHint from '@/assets/edit/icon_edit_hint.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import {
  BACKDROP_TRACK_ID,
  EDIT_TOOLS,
  getImageOutlineWidth,
  MARK_COUNT,
  OUTLINE_WIDTH_SCALE,
  STROKE_DEFAULT_COLOR,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_MAX_LENGTH,
  TEXT_MEASURE_ID,
  TEXT_PLACEHOLDER,
  TEXT_STROKE_EXTRA_PX,
  TEXT_STROKE_WIDTH_SCALE,
  useEditorNewLogic,
} from './index.logic';
import type { EditorLayer } from './index.logic';
import LayerDrawer from './components/layer-drawer';
import MissingForegroundDialog from './components/missing-foreground-dialog';
import TextSheet from './components/text-sheet';
import StrokeSheet from './components/stroke-sheet';
import './index.scss';

/** 刻度尺中间那根 */
const MARK_CENTER = (MARK_COUNT - 1) / 2;

/**
 * 编辑区（设计区）
 *
 * 图层从下到上：当前场景的图层数组（靠后的盖在上面）→ 线稿图（透明=可印区，摄像头不透明 → 挡住下面图层）
 * 手势绑在工作区容器上，所以隔着线稿图照样能拖拽/缩放当前选中的图层。
 */
export default function EditorNew() {
  const {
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
    activeTextLayer,
    textValue,
    textEditing,
    keyboardHeight,
    handleTextChange,
    handleTextEditDone,
    textSheet,
    textSheetValue,
    handleTextSheetClose,
    handleTextSheetConfirm,
    strokeSheetVisible,
    strokeSheetValue,
    handleStrokeSheetClose,
    handleStrokeSheetConfirm,
  } = useEditorNewLogic();

  // 刻度线是静态的：缓存成同一批 element，拖动时 React 直接跳过这 201 个节点的 diff
  const rulerMarks = useMemo(
    () =>
      Array.from({ length: MARK_COUNT }).map((_, i) => {
        // 每 5 根一个长刻度（两根长刻度之间有 4 根浅色短刻度）
        const isMajor = i % 5 === 0;
        const isCenter = i === MARK_CENTER;
        return (
          <View
            key={i}
            className={`edit-ruler-mark${isCenter ? ' edit-ruler-mark--center' : ''}${isMajor ? ' edit-ruler-mark--major' : ''}`}
          />
        );
      }),
    [],
  );

  /**
   * 禁用态：0.3 透明度 + 点了没反应
   * 默认按「焦点」算；图层 / ✓ 这类常驻按钮传 `hasLayers`（没选中也能点，只要当前场景有图层）
   */
  const disabledCls = (suffix = '', enabled = focused) =>
    enabled ? '' : ` edit-${suffix}--disabled`;

  /** 控件点击：先掐断冒泡，别让「点控件」被当成「点空白」而失焦 */
  const stopAnd = (fn: () => void) => (e: any) => {
    e.stopPropagation();
    fn();
  };

  /**
   * 某个图层的基准尺寸 + 变换：壳内那层和壳外溢出层共用，保证两层完全重合
   * 末尾两个 scaleX/scaleY 是「水平 / 垂直」的镜像（围绕元素中心翻，transform-origin: center）
   * 注意：**文字图层不写宽高**，让它按自身内容撑开（base 是量出来的，只给虚线框用）
   */
  const layerStyle = (layer: EditorLayer) => {
    const { transform: t } = layer;
    const transformCss = `translate(-50%, -50%) translate(${t.x}px, ${t.y}px) rotate(${t.rotate}deg) scale(${t.scale}) scaleX(${t.flipX ? -1 : 1}) scaleY(${t.flipY ? -1 : 1})`;

    if (layer.type === 'text') {
      return { transform: transformCss };
    }
    return { width: `${layer.base.w}px`, height: `${layer.base.h}px`, transform: transformCss };
  };

  /**
   * 渲染一个图层（图片 / 文字）。
   *
   * 当前场景的图层和**前景图场景下的背景参照层**共用这一段 —— 图片外描边、文字两层描边这些
   * 口径只维护一份，改一处两边一起变。
   *
   * `interactive`：当前场景的图层传 `true` → 带 `data-role` / `data-layer-id`（点它就是选中它）；
   * 背景参照层传 `false` → 两个属性都不带（配合外层 `pointer-events: none`：点不到也选不中）。
   */
  const renderLayer = (layer: EditorLayer, interactive: boolean) => {
    const layerAttrs: Record<string, string> = interactive
      ? { 'data-role': 'layer', 'data-layer-id': layer.id }
      : {};

    if (layer.type === 'image' && layer.src) {
      // 描边可见宽度：口径统一在 index.logic 的 getImageOutlineWidth（壳外那层也用它）
      const outlineWidth = getImageOutlineWidth(layer);
      return (
        <Fragment key={layer.id}>
          <Image
            className='edit-photo'
            src={layer.src}
            mode='aspectFill'
            style={layerStyle(layer)}
            {...layerAttrs}
          />
          {/* 图片描边（app 同款**外描边**）：整圈画在图片外侧，宽 = outlineWidth；
              与图片同变换同层序（直角，无圆角），带 data-role → 点/拖描边等价于点/拖图片。
              抠图（v1 不做）以后只需把这一块换成「按 alpha 轮廓画」，其余都不用动。 */}
          {outlineWidth > 0 && (
            <View
              className='edit-photo-outline'
              style={{
                ...layerStyle(layer),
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
          key={layer.id}
          style={{
            width: `${layout.width}px`,
            transform: layerStyle(layer).transform,
          }}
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
  };

  /** 当前选中图片图层的**可见描边宽度**：壳内那条 + 壳外 30% 那条共用，保证两边完全一致 */
  const activeImageOutline = activeLayer?.type === 'image' ? getImageOutlineWidth(activeLayer) : 0;

  // 注：这里原来有 `frameRadiusOf(layer)`（图片/描边/ghost 四层共用的屏幕 8px 圆角），
  // 2026-09-30 用户要求「虚线框 / 图片 / 描边（壳内壳外）全部取消圆角 → 直角」后已删除。
  // 若以后要恢复：`FRAME_RADIUS / Math.max(layer.transform.scale, 0.01)`（这几层都带 scale）。

  // 底部固定区：刻度尺（选中图层后才出现）+ 工具行 + 按钮行
  const bottomBar = (
    <View className='edit-bottom' onClick={handleStageTap}>
      {focused && (
        <View
          className={`edit-ruler${rulerOffset !== 0 ? ' edit-ruler--active' : ''}`}
          data-role='ui'
          catchMove
          onClick={(e) => e.stopPropagation()}
          onTouchStart={handleRulerTouchStart}
          onTouchMove={handleRulerTouchMove}
          onTouchEnd={handleRulerTouchEnd}
        >
          <View className='edit-ruler-scale'>
            <View className='edit-ruler-line' />
            <View
              className='edit-ruler-marks'
              style={{ transform: `translateX(calc(-50% + ${rulerOffset}px))` }}
            >
              {rulerMarks}
            </View>
          </View>
          <Text className='edit-ruler-value'>{rulerValue}</Text>
        </View>
      )}

      <View className='edit-tools'>
        {EDIT_TOOLS.map((item) => {
          // 「文字」和 app 一样不受"必须先选中图层"限制（点它就能新建一个文字图层）；
          // 缩放 / 旋转 / 描边都要求先选中图层 —— 描边**图片和文字都支持**（文字跟字形描边）
          const enabled = item.id === 'text' || focused;
          const active = enabled && tool === item.id;
          return (
            <View
              key={item.id}
              className={`edit-tool${active ? ' edit-tool--active' : ''}${enabled ? '' : ' edit-tool--disabled'}`}
              data-role='ui'
              onClick={stopAnd(() => handleToolClick(item.id))}
            >
              <Text className='edit-tool-text'>{item.label}</Text>
            </View>
          );
        })}
      </View>

      <View className='edit-actions'>
        <View
          className='edit-round'
          data-role='ui'
          onClick={focused ? stopAnd(() => handleDeleteLayer()) : undefined}
        >
          <View className='edit-round-border'>
            <Image className={`edit-round-img${disabledCls('round')}`} src={IconEditX} />
          </View>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        {/* 上传图片：不受焦点限制、随时可点（但受 20 个图层上限约束，超限弹提示） */}
        <View className='edit-action' data-role='ui' onClick={stopAnd(handleChooseImage)}>
          <Image className='edit-action-icon' src={IconEditUpload} />
          <Text className='edit-action-text'>上传图片</Text>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        {/* 图层 / ✓：失焦也能点（和「上传图片」一样常驻可用），没有图层时禁用 */}
        <View
          className='edit-action'
          data-role='ui'
          onClick={hasLayers ? stopAnd(handleLayerClick) : undefined}
        >
          <Image
            className={`edit-action-icon${disabledCls('action', hasLayers)}`}
            src={IconEditLayer}
          />
          <Text className={`edit-action-text${disabledCls('action', hasLayers)}`}>图层</Text>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        {/* ✓：背景图要求先有图层；**前景图常驻可点**（没图层点了弹「前景图缺失」）—— 见 canConfirm */}
        <View
          className='edit-round'
          data-role='ui'
          onClick={canConfirm ? stopAnd(handleConfirm) : undefined}
        >
          <View className='edit-round-border'>
            <Image
              className={`edit-round-img${disabledCls('round', canConfirm)}`}
              src={IconEditY}
            />
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <BasePage
      navTitle='设计区'
      paddingBottomSafe={false}
      bottomBarHeight={focused ? 161 : 107}
      bottomBarComponent={bottomBar}
    >
      {/* 整页承接触摸：点空白（不只是线稿图内）就失焦 */}
      <View className='edit-content' onClick={handleStageTap}>
        {/* 背景图 / 前景图：外层 80×36 白底 + 内层 74×30 描边；背景图场景还没有图层时前景图禁用 */}
        <View className='edit-segment'>
          <View className='edit-segment-item'>
            <View
              className={`edit-segment-btn${tab === 'bg' ? ' edit-segment-btn--active' : ''}`}
              data-role='ui'
              onClick={stopAnd(() => handleTabClick('bg'))}
            >
              <Text>背景图</Text>
            </View>
          </View>

          <Image className='edit-link' src={IconEditLink} />

          <View
            className={`edit-segment-item${canUseForeground ? '' : ' edit-segment-item--disabled'}`}
          >
            <View
              className={`edit-segment-btn${tab === 'fg' ? ' edit-segment-btn--active' : ''}`}
              data-role='ui'
              onClick={stopAnd(() => handleTabClick('fg'))}
            >
              <Text>前景图</Text>
            </View>
          </View>
        </View>

        {/* 工作区（点空白失焦：隐藏虚线框、操作图标、壳外半透明部分） */}
        <View className='edit-stage'>
          <View className='edit-workspace'>
            {/* 选中图层超出壳面的部分：不裁剪 + 30% 透明度显示（同裁剪页的 overflow 层）
                形状与壳内那两层完全一致（现在都是直角，唯一区别就是这里的 30% 透明） */}
            {activeLayer?.type === 'image' && activeLayer.src && activeLayer.base.w > 0 && (
              <Fragment>
                <Image
                  className='edit-photo-overflow'
                  src={activeLayer.src}
                  mode='aspectFill'
                  style={layerStyle(activeLayer)}
                />
                {/* 壳外这层**也要显示描边**（用户 2026-09-30 要求：30% 半透明区也要有描边），
                    宽度与壳内那条同一个口径（`activeImageOutline`），同样直角。 */}
                {activeImageOutline > 0 && (
                  <View
                    className='edit-photo-overflow-outline'
                    style={{
                      ...layerStyle(activeLayer),
                      border: `${activeImageOutline}px solid ${
                        activeLayer.outlineColor ?? STROKE_DEFAULT_COLOR
                      }`,
                    }}
                  />
                )}
              </Fragment>
            )}

            {/* 壳面：按壳型裁切所有图层；连参照层都没有（= 空态）才显示预览图 */}
            <View
              className='edit-workspace-canvas'
              style={{
                width: `${layout.width}px`,
                height: `${layout.height}px`,
                borderRadius: hasCanvasContent ? `${layout.radius}px` : '0',
              }}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            >
              {/* 空态（当前场景没图层、也没有背景参照层）：显示预览图（icon_edit_img），不显示线稿图 */}
              {!hasCanvasContent && (
                <Image
                  className='edit-preview-img'
                  src={PreviewImg}
                  mode='aspectFit'
                  style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
                />
              )}

              {/* 前景图场景：背景图**同屏显示在下面**当参照（淡化 `backdropOpacity`，左侧滑块可调）。
                  只读 —— 不带 data-role，外层 pointer-events:none，点它等于点空白，不会被选中 */}
              {backdropLayers.length > 0 && (
                <View className='edit-scene-backdrop' style={{ opacity: backdropOpacity }}>
                  {backdropLayers.map((layer) => renderLayer(layer, false))}
                </View>
              )}

              {/* 磁环线稿（首页选了「有磁吸」+ 该机型有素材时；**只在 fg 场景**）：
                  夹在**背景参照层与前景图层之间**（app 语义："磁环线稿显示在背景图和前景图之间"）。
                  素材是整张画布、与机型线稿同坐标系 → 按 layout 宽高铺满即可；纯视觉层（scss 里 pointer-events:none），
                  也不跟左侧「背景透明」滑杆淡化（滑杆只管背景参照层） */}
              {ringSrc && (
                <Image
                  className='edit-ring'
                  src={ringSrc}
                  style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
                />
              )}

              {/* 当前场景的所有图层：数组顺序就是从下到上，各自带自己的变换；
                  data-role / data-layer-id 用于「点哪个图层就选中哪个」；渲染口径见 renderLayer */}
              {layers.map((layer) => renderLayer(layer, true))}
            </View>

            {/* 线稿图：**必须放在裁切容器外面**。
                它自己就带圆角（PNG alpha 边缘 + 灰色描边），如果放进 `.edit-workspace-canvas`，
                会被壳型圆角（`layout.radius`，那是给照片用的）再裁一次 —— 四个角的灰边就被啃掉 ~1px。
                几何位置完全一样（`position:absolute; left:0; top:0`，父级 .edit-workspace 定位），
                但它排在 canvas 之后 → 依然盖在所有图层上面（摄像头不透明区照旧挡住照片）。
                纯视觉层、pointer-events:none，挪出来不影响手势。 */}
            {hasCanvasContent && (
              <Image
                className='edit-art'
                src={art.src}
                style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
              />
            )}

            {/* 文字量尺：与画布上的文字**同样的宽度约束 + 同样的折行规则**，但不带任何变换，
                用来量真实宽高（直接量画布里那个会被缩放/旋转污染，量出来是斜框；
                放 canvas 外也不受壳型裁剪影响） */}
            {activeTextLayer && (
              <View className='edit-text-measure-wrap' style={{ width: `${layout.width}px` }}>
                <Text
                  className='edit-text-measure'
                  id={TEXT_MEASURE_ID}
                  style={{ fontSize: `${activeTextLayer.fontSize ?? TEXT_DEFAULT_FONT_SIZE}px` }}
                >
                  {activeTextLayer.text || TEXT_PLACEHOLDER}
                </Text>
              </View>
            )}

            {/* 虚线框 + 手柄：**跟随当前选中的那个图层**（放 canvas 外，才不会被壳型裁掉）；
                没选中就整体隐藏；尺寸还没量出来时也先不画（否则 0×0 的框会让手柄挤成一团再撑开） */}
            {focused && frameReady && (
              <View
                className='edit-frame-group'
                style={{
                  width: `${frameSize.w}px`,
                  height: `${frameSize.h}px`,
                  transform: `translate(calc(-50% + ${transform.x}px), calc(-50% + ${transform.y}px)) rotate(${transform.rotate}deg)`,
                }}
              >
                <View className='edit-frame' />

                {/* 左上：删除 */}
                <View
                  className='edit-handle edit-handle--tl'
                  catchMove
                  data-role='handle'
                  onClick={() => handleDeleteLayer()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <Image className='edit-handle-icon' src={IconOperateX} />
                </View>

                {/* 右上：放大 / 缩小 */}
                <View
                  className='edit-handle edit-handle--tr'
                  catchMove
                  data-role='handle'
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={onScaleHandleStart}
                  onTouchMove={onScaleHandleMove}
                >
                  <Image className='edit-handle-icon' src={IconOperateZoom} />
                </View>

                {/* 右下：旋转 */}
                <View
                  className='edit-handle edit-handle--br'
                  catchMove
                  data-role='handle'
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={onRotateHandleStart}
                  onTouchMove={onRotateHandleMove}
                >
                  <Image className='edit-handle-icon' src={IconOperateSpin} />
                </View>
              </View>
            )}
          </View>
        </View>

        {/* 左侧「背景透明」滑块：**只在前景图场景**出现 —— 它调的是背景参照层的不透明度
            （竖向：从底往上 = 0%~100%，把手位置就是当前值；`catchMove` 防拖动时页面跟着滚） */}
        {tab === 'fg' && (
          <View
            className='edit-backdrop'
            data-role='ui'
            catchMove
            onClick={(e) => e.stopPropagation()}
          >
            <Image className='edit-backdrop-hint' src={IconEditHint} />
            {/* 文案里带换行 →「背景」/「透明」两行（同设计图），配合 scss 的 pre-wrap */}
            <Text className='edit-backdrop-label'>{'背景\n透明'}</Text>

            <View
              className='edit-backdrop-track'
              id={BACKDROP_TRACK_ID}
              onTouchStart={handleBackdropTouch}
              onTouchMove={handleBackdropTouch}
            >
              <View className='edit-backdrop-bar'>
                <View
                  className='edit-backdrop-fill'
                  style={{ height: `${backdropOpacity * 100}%` }}
                />
                <View
                  className='edit-backdrop-dot'
                  style={{ bottom: `${backdropOpacity * 100}%` }}
                />
              </View>
            </View>

            <Text className='edit-backdrop-value'>{Math.round(backdropOpacity * 100)}%</Text>
          </View>
        )}

        {/* 右侧操作区：fixed 贴屏幕右边（不是工作区右边）、上下居中；按当前工具联动 */}
        {focused && panelItems.length > 0 && (
          <View className='edit-panel' data-role='ui'>
            {panelItems.map((item) => (
              <View
                key={item.id}
                className='edit-panel-item'
                data-role='ui'
                onClick={stopAnd(() => handlePanelItem(item.id, item.label))}
              >
                <Image className='edit-panel-icon' src={item.icon} />
                <Text className='edit-panel-text'>{item.label}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* 图层抽屉：底部弹出、列表可拖动排序；数据就是当前场景的图层（放内容层外面，
          抽屉里的点击不会碰到「点空白取消选中」） */}
      <LayerDrawer
        visible={layerDrawerVisible}
        onClose={handleLayerDrawerClose}
        layers={layerItems}
        onReorder={handleReorder}
        onDelete={handleDeleteLayer}
      />

      {/* 文字弹层：右侧面板点「字体」/「样式」打开；样式里的「自定义」再进色板
          （visible 用 textSheet 是否为空控制，openMode 决定打开哪个一级视图） */}
      <TextSheet
        visible={textSheet !== null}
        openMode={textSheet ?? 'font'}
        value={textSheetValue}
        onClose={handleTextSheetClose}
        onConfirm={handleTextSheetConfirm}
      />

      {/* 描边弹层：点底部「描边」tab 或右侧「样式」都会打开（图片和文字图层共用） */}
      <StrokeSheet
        visible={strokeSheetVisible}
        value={strokeSheetValue}
        onClose={handleStrokeSheetClose}
        onConfirm={handleStrokeSheetConfirm}
      />

      {/* 「前景图缺失」确认弹窗：前景图场景没有图层时点底部 ✓ 弹出（fixed 遮罩，盖在底部固定栏之上） */}
      <MissingForegroundDialog
        visible={missingDialogVisible}
        onClose={handleMissingDialogClose}
        onConfirm={handleMissingDialogConfirm}
      />

      {/* 文字编辑条：固定在键盘上方（keyboardHeight 来自 onKeyboardHeightChange），
          用 Textarea 支持多行（回车换行 / 长文案自动折行），输入即改图层文案 → 画布实时跟着变 */}
      {textEditing && (
        <View className='edit-text-bar' style={{ bottom: `${keyboardHeight}px` }}>
          {/* 输入框 + 内嵌计数：计数叠在输入框右下角（输入框里已给它留出底部一条） */}
          <View className='edit-text-field'>
            <Textarea
              className='edit-text-input'
              value={textValue}
              focus
              autoHeight
              adjustPosition={false}
              showConfirmBar={false}
              disableDefaultPadding
              /* 上限交给原生拦（它是静默拦截，超限那一刻拿不到事件，所以不在这里做提示） */
              maxlength={TEXT_MAX_LENGTH}
              placeholder={TEXT_PLACEHOLDER}
              onInput={(e) => handleTextChange(e.detail.value)}
              onConfirm={handleTextEditDone}
              onBlur={handleTextEditDone}
            />
            {/* 字数计数：常驻灰字（换行也算 1 个），到上限变红提示 —— 到顶时原生会拦掉输入，
                这里给出「为什么打不进去了」的弱提示，不弹窗、不打断输入 */}
            <Text
              className={`edit-text-count${
                textValue.length >= TEXT_MAX_LENGTH ? ' edit-text-count--full' : ''
              }`}
            >
              {textValue.length >= TEXT_MAX_LENGTH
                ? '已达上限'
                : `${textValue.length}/${TEXT_MAX_LENGTH}`}
            </Text>
          </View>
          <Text className='edit-text-done' onClick={handleTextEditDone}>
            完成
          </Text>
        </View>
      )}
    </BasePage>
  );
}
