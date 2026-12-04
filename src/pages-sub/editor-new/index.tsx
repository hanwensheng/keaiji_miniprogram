import { Fragment, useMemo } from 'react';
import { View, Text, Image, Textarea } from '@tarojs/components';
import BasePage from '@/components/base-page';
import IconOperateSpin from '@/assets/edit/icon_edit_operate_spin.svg';
import IconOperateX from '@/assets/edit/icon_edit_operate_x.svg';
import IconOperateZoom from '@/assets/edit/icon_edit_operate_zoom.svg';
import IconEditLayer from '@/assets/edit/icon_edit_layer.svg';
import IconEditLink from '@/assets/edit/icon_edit_link.svg';
import IconEditUpload from '@/assets/edit/icon_edit_upload.svg';
import IconEditHint from '@/assets/edit/icon_edit_hint.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import ConfirmDialog from '@/components/confirm-dialog';
import DesignStage, { DesignTextLayer, layerTransform } from '@/components/design-stage';
import { toDevicePx } from '@/utils/ui-scale';
import {
  BACKDROP_TRACK_ID,
  EDIT_TOOLS,
  getImageOutlineWidth,
  MARK_COUNT,
  RULER_BAR_HEIGHT,
  RULER_STRIP_HALF_WIDTH,
  STROKE_DEFAULT_COLOR,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_MAX_LENGTH,
  TEXT_MEASURE_ID,
  TEXT_PLACEHOLDER,
  useEditorNewLogic,
} from './index.logic';
import LayerDrawer from './components/layer-drawer';
import ExitPopup from './components/exit-popup';
import TextSheet from './components/text-sheet';
import StrokeSheet from './components/stroke-sheet';
import CutoutSheet from './components/cutout-sheet';
import CutoutResultSheet from './components/cutout-result-sheet';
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
    stageScale,
    renderLayers,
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
    invalidSrcs,
    markImageInvalid,
    handleReplaceImage,
    rulerOffset,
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
    // 抠图弹层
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
    // 底部 ✕（前景图空场景 = 退回背景图）
    canRoundX,
    handleRoundX,
    // 返回拦截 + 草稿
    exitPopupVisible,
    handleNavLeftClick,
    handleSaveDraftAndExit,
    handleDirectExit,
    closeExitPopup,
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

  /** 当前选中图片图层的**可见描边宽度**：壳内那条 + 壳外 30% 那条共用，保证两边完全一致 */
  const activeImageOutline = activeLayer?.type === 'image' ? getImageOutlineWidth(activeLayer) : 0;

  // 注：这里原来有 `frameRadiusOf(layer)`（图片/描边/ghost 四层共用的屏幕 8px 圆角），
  // 2026-09-30 用户要求「虚线框 / 图片 / 描边（壳内壳外）全部取消圆角 → 直角」后已删除。
  // 若以后要恢复：`FRAME_RADIUS / Math.max(layer.transform.scale, 0.01)`（这几层都带 scale）。

  /**
   * 刻度尺只在「缩放 / 旋转」工具下出现（用户 2026-11-10）
   *
   * 它拖的是当前工具的数值（缩放 / 旋转角度），文字、描边两个工具没有可调数值 → 隐藏。
   * ⚠️ 底部栏的占位高度也按它算（`bottomBarHeight`）：不跟着缩会把省下的空间留成一条空白。
   * ⚠️ 它**不再影响画布尺寸/位置**：底栏始终按"有刻度尺"那一档预留（见下面的 `bottomBarHeight`），
   * 画布按整页缩放比 `UI_SCALE` 恒定尺寸，刻度尺显隐只是底栏内容变高。
   */
  const rulerVisible = focused && (tool === 'zoom' || tool === 'rotate');

  // 底部固定区：刻度尺（选中图层 + 缩放/旋转工具才出现）+ 工具行 + 按钮行
  const bottomBar = (
    <View className='edit-bottom' onClick={handleStageTap}>
      {rulerVisible && (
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
            {/* 刻度带用 `rulerStripOffset`：旋转时按 15° 取模（图案重复 → 不跳变、不触边，
                同 app），缩放时它就等于 `rulerOffset`。
                ⚠️ 居中用**整数半宽**（1000px）而不是 `-50%`：刻度带实宽 2001px，`-50%` 是 −1000.5px，
                半像素会让 401 根 1px 刻线全部发虚（iOS 上尤其明显） */}
            <View
              className='edit-ruler-marks'
              style={{
                transform: `translateX(calc(-${RULER_STRIP_HALF_WIDTH}px + ${rulerStripOffset}px))`,
              }}
            >
              {rulerMarks}
            </View>
            {/* 零点定位小圆点：**独立节点**（不用刻度上的 `::after` —— iOS 真机上伪元素
                跟着被 transform 的刻度层绘制，会被画两遍，2026-11-10）。
                位移用 `translate3d`（单独提层，见 scss 的 `will-change`）、`rulerOffset` 取整、
                尺寸/居中也是整数 px（`.edit-ruler-dot` 的 `margin-left: -2PX`）：
                "小数位置 + 小数尺寸"的小圆点在 iOS 上每帧重绘会被抗锯齿成好几颗淡残影（2026-11-11）。 */}
            {rulerOffset !== 0 && (
              <View
                className='edit-ruler-dot'
                style={{ transform: `translate3d(${rulerOffset}px, 0, 0)` }}
              />
            )}
          </View>
          <Text className='edit-ruler-value'>{rulerValue}</Text>
        </View>
      )}

      <View className='edit-tools'>
        {EDIT_TOOLS.map((item) => {
          // 「文字」和 app 一样不受"必须先选中图层"限制（点它就能新建一个文字图层）；
          // 「抠图」只对未抠图过的图片图层开放；缩放 / 旋转 / 描边都要求先选中图层
          // —— 描边**图片和文字都支持**（文字跟字形描边）
          const enabled = item.id === 'text' || (item.id === 'cutout' ? canCutout : focused);
          const active = enabled && tool === item.id;
          return (
            <View
              key={item.id}
              className={`edit-tool${active ? ' edit-tool--active' : ''}${enabled ? '' : ' edit-tool--disabled'}`}
              data-role='ui'
              onClick={enabled ? stopAnd(() => handleToolClick(item.id)) : undefined}
            >
              <Text className='edit-tool-text'>{item.label}</Text>
            </View>
          );
        })}
      </View>

      <View className='edit-actions'>
        {/* ✕：有选中图层 = 删除；**前景图场景一个图层都没有** = 退回背景图场景（见 canRoundX / handleRoundX）；
            有图层但没焦点仍是禁用 */}
        <View
          className='edit-round'
          data-role='ui'
          onClick={canRoundX ? stopAnd(handleRoundX) : undefined}
        >
          <View className='edit-round-border'>
            <Image className={`edit-round-img${disabledCls('round', canRoundX)}`} src={IconEditX} />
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
      /* ⚠️ 底栏高度**始终按"有刻度尺"那一档（161）预留**（用户 2026-11-20）：
         之前按 107/161 切换，导致一选中图层（刻度尺冒出来）画布就缩一下、取消又放大回来，
         来回缩放体验很差 → 固定按 161 预留，画布尺寸全程不变（刻度尺收起时底栏上方会多一条
         空白，用户已确认接受）。
         ⚠️ 底栏内部尺寸是 scss 设计稿 px（会被整体缩放），这个参数是内联 px → 必须过 `toDevicePx`。 */
      bottomBarHeight={toDevicePx(RULER_BAR_HEIGHT)}
      bottomBarComponent={bottomBar}
      // 返回拦截：有图层先弹「保存草稿并退出 / 直接退出 / 取消」（见 index.logic 的 handleNavLeftClick）
      onNavLeftClick={handleNavLeftClick}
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

        {/* 工作区（点空白失焦：隐藏虚线框、操作图标、壳外半透明部分）
            ⚠️ 画布跟着**整页缩放比**（`UI_SCALE`，设备常量）等比缩，和 rpx 尺寸同步，
            所以不需要任何运行时测量、也不会有"量完跳一下"；内部坐标仍是 430 的设计坐标，
            手势位移在 logic 里除以同一个系数。
            外层 `.edit-workspace` 负责**布局盒**（= 缩放后的尺寸），内层 `.edit-workspace-inner`
            才是 430 的画布坐标 + `transform: scale()`，两者尺寸一致就不会溢出到导航/底栏。 */}
        <View className='edit-stage'>
          <View
            className='edit-workspace'
            style={{
              width: `${layout.width * stageScale}px`,
              height: `${layout.height * stageScale}px`,
            }}
          >
            <View
              className='edit-workspace-inner'
              style={{
                width: `${layout.width}px`,
                height: `${layout.height}px`,
                transform: `scale(${stageScale})`,
              }}
            >
              {/* 选中图层超出壳面的部分：不裁剪 + 30% 透明度显示（同裁剪页的 overflow 层）
                形状与壳内那两层完全一致（现在都是直角，唯一区别就是这里的 30% 透明） */}
              {activeLayer?.type === 'image' && activeLayer.src && activeLayer.base.w > 0 && (
                <Fragment>
                  {/* 图片文件失效时同样画占位（壳外这层是页面自己写的，不在 `DesignStage` 里，
                    所以要和画布里的 `.edit-photo--invalid` 各改一份） */}
                  {invalidSrcs.includes(activeLayer.src) ? (
                    <View
                      className='edit-photo-overflow edit-photo--invalid'
                      style={{
                        width: `${activeLayer.base.w}px`,
                        height: `${activeLayer.base.h}px`,
                        transform: layerTransform(activeLayer),
                      }}
                      data-role='layer'
                      data-layer-id={activeLayer.id}
                      onTouchStart={onTouchStart}
                      onTouchMove={onTouchMove}
                      onTouchEnd={onTouchEnd}
                      onClick={() => handleReplaceImage(activeLayer.id)}
                    >
                      {/* 里层文字同样带 data-role：点在文字上时 target 是它，否则会被判成"点空白"而失焦 */}
                      <Text
                        className='edit-photo-invalid-text'
                        data-role='layer'
                        data-layer-id={activeLayer.id}
                      >
                        图片已失效
                      </Text>
                    </View>
                  ) : (
                    <Image
                      className='edit-photo-overflow'
                      src={activeLayer.src}
                      mode='aspectFill'
                      style={{
                        width: `${activeLayer.base.w}px`,
                        height: `${activeLayer.base.h}px`,
                        transform: layerTransform(activeLayer),
                      }}
                      // 壳外那半不在画布容器里 → 收不到画布上的手势，只能自己挂一套（同一批 handler，
                      // 位移全靠 clientX/Y 增量算，所以和壳内拖动完全等价）。
                      // 带 data-role / data-layer-id：点它等价于点这个图层，不会被判成「点空白」而失焦
                      data-role='layer'
                      data-layer-id={activeLayer.id}
                      onTouchStart={onTouchStart}
                      onTouchMove={onTouchMove}
                      onTouchEnd={onTouchEnd}
                    />
                  )}
                  {/* 壳外这层**也要显示描边**（用户 2026-09-30 要求：30% 半透明区也要有描边），
                    宽度与壳内那条同一个口径（`activeImageOutline`），同样直角。
                    变换用 `layerTransform`（和壳内那层同一个函数）—— 两层必须逐字一致才会重合。 */}
                  {activeImageOutline > 0 && (
                    <View
                      className='edit-photo-overflow-outline'
                      style={{
                        width: `${activeLayer.base.w}px`,
                        height: `${activeLayer.base.h}px`,
                        transform: layerTransform(activeLayer),
                        border: `${activeImageOutline}px solid ${
                          activeLayer.outlineColor ?? STROKE_DEFAULT_COLOR
                        }`,
                      }}
                    />
                  )}
                </Fragment>
              )}

              {/* 文字图层同理：选中时壳外那部分也是**不裁剪 + 30% 透明**（用户 2026-11-10：文字和图片
                要一致，不能超出壳面就直接看不见）。直接复用画布里那套渲染（`DesignTextLayer`），
                只多挂一个 `edit-text-overflow` → 位置/字号/描边/折行天然与壳内那层完全重合。
                ⚠️ `layout.width > 0` 的护栏：宽高没量到前外壳宽度是 0，文字会按 0 宽逐字折行 */}
              {activeTextLayer && layout.width > 0 && (
                <DesignTextLayer
                  layer={activeTextLayer}
                  wrapWidth={layout.width}
                  ghost
                  onTouchStart={onTouchStart}
                  onTouchMove={onTouchMove}
                  onTouchEnd={onTouchEnd}
                />
              )}

              {/* 壳面 + 图层 + 磁环 + 线稿图：**共用组件**（预览页也渲染它，口径只留一份）。
                分组从下到上：
                  ① 背景参照层（只有前景图场景有）—— 淡化到 `backdropOpacity`（左侧滑块可调）、只读
                  ② 当前场景图层 —— 可点选（带 data-role / data-layer-id）
                有磁吸时磁环夹在两组之间（组件内部按"第 1、2 组之间"处理）；线稿图组件也一起画。 */}
              {art.w > 0 ? (
                <DesignStage
                  artSrc={art.src}
                  layout={layout}
                  groups={[
                    { layers: backdropLayers, opacity: backdropOpacity, readonly: true },
                    // ⚠️ 用 `renderLayers`（当前选中图层套了弹层实时预览），不是原始 `layers`
                    { layers: renderLayers, interactive: true },
                  ]}
                  // 图片失效（2026-11-17）：预检结果 + `onError` 补充 → 画占位；点占位重新选图
                  invalidSrcs={invalidSrcs}
                  onImageError={markImageInvalid}
                  onInvalidImageClick={handleReplaceImage}
                  ringSrc={ringSrc}
                  empty={!hasCanvasContent}
                  onTouchStart={onTouchStart}
                  onTouchMove={onTouchMove}
                  onTouchEnd={onTouchEnd}
                >
                  {/* 空态（当前场景没图层、也没有背景参照层）：显示该机型的手机壳底图
                    （`modelImgList[0].modelImg`，用户 2026-10-30），不显示线稿图 */}
                  {!hasCanvasContent && (
                    <Image
                      className='edit-preview-img'
                      src={art.previewSrc}
                      mode='aspectFit'
                      style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
                    />
                  )}
                </DesignStage>
              ) : null}

              {/* 文字量尺：与画布上的文字**同样的宽度约束 + 同样的折行规则**，但不带任何变换，
                用来量真实宽高（直接量画布里那个会被缩放/旋转污染，量出来是斜框；
                放 canvas 外也不受壳型裁剪影响） */}
              {activeTextLayer && (
                <View className='edit-text-measure-wrap' style={{ width: `${layout.width}px` }}>
                  <Text
                    className='edit-text-measure'
                    id={TEXT_MEASURE_ID}
                    style={{
                      fontSize: `${activeTextLayer.fontSize ?? TEXT_DEFAULT_FONT_SIZE}px`,
                      // ⚠️ 量尺节点必须和画布上的文字**同一字体 / 同一字重**，否则量出来的宽高不对、
                      // 虚线框和手柄会偏（字体接口接上后才有的坑）
                      fontFamily: activeTextLayer.fontFamily || undefined,
                      fontWeight: activeTextLayer.fontWeight ?? 400,
                    }}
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
            {/* 点这个 hint 图标 → 弹「背景图透明度」说明（纯告知型弹窗，见下面的 ConfirmDialog） */}
            <Image
              className='edit-backdrop-hint'
              src={IconEditHint}
              onClick={handleBackdropTipOpen}
            />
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
        onPreview={handleStylePreview}
      />

      {/* 描边弹层：点底部「描边」tab 或右侧「样式」都会打开（图片和文字图层共用） */}
      <StrokeSheet
        visible={strokeSheetVisible}
        value={strokeSheetValue}
        onClose={handleStrokeSheetClose}
        onConfirm={handleStrokeSheetConfirm}
        onPreview={handleStylePreview}
      />

      {/* 抠图弹层：只有选中图片图层时底部「抠图」可点；次数 > 0 才能开始 */}
      <CutoutSheet
        visible={cutoutSheetVisible}
        imageSrc={cutoutImageSrc}
        remainingCount={cutoutCount}
        onClose={handleCutoutSheetClose}
        onStart={handleCutoutStart}
        onRecharge={handleCutoutRecharge}
      />

      {/* 抠图结果：常驻挂载，靠 visible 显隐避免收起瞬间闪现失败态 */}
      <CutoutResultSheet
        visible={Boolean(cutoutResult)}
        status={cutoutResult?.status}
        sourceSrc={cutoutResult?.sourceSrc}
        resultSrc={cutoutResult?.resultSrc}
        message={cutoutResult?.message}
        remainingCount={cutoutCount}
        onClose={handleCutoutResultClose}
        onConfirm={handleCutoutResultConfirm}
      />

      {/* 「前景图缺失」确认弹窗：前景图场景没有图层时点底部 ✓ 弹出（fixed 遮罩，盖在底部固定栏之上） */}
      <ConfirmDialog
        visible={missingDialogVisible}
        title='前景图缺失'
        content='您还没有上传前景图，确定提交制作吗?'
        onClose={handleMissingDialogClose}
        onConfirm={handleMissingDialogConfirm}
      />

      {/* 「背景图透明度」说明弹窗：点前景图左侧那个 hint 图标弹出。
          纯告知型 —— 只有「确认」一个黑底按钮（`showCancel={false}`），按钮和右上角 ✕ 都是关闭 */}
      <ConfirmDialog
        visible={backdropTipVisible}
        title='背景图透明度'
        content='背景透明度只为了制作时容易区分背景前景，提交制作时均为100%透明度'
        showCancel={false}
        onClose={closeBackdropTip}
        onConfirm={closeBackdropTip}
      />

      {/* 退出弹层：导航栏返回时拦截（有图层才弹），「保存草稿并退出」会把当前设计写进草稿箱 */}
      <ExitPopup
        visible={exitPopupVisible}
        onSaveAndExit={handleSaveDraftAndExit}
        onDirectExit={handleDirectExit}
        onCancel={closeExitPopup}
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
