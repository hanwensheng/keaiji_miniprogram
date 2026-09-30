import { useMemo } from 'react';
import { View, Text, Image, Textarea } from '@tarojs/components';
import BasePage from '@/components/base-page';
import PreviewImg from '@/assets/edit/icon_edit_img.png';
import IconOperateSpin from '@/assets/edit/icon_edit_operate_spin.svg';
import IconOperateX from '@/assets/edit/icon_edit_operate_x.svg';
import IconOperateZoom from '@/assets/edit/icon_edit_operate_zoom.svg';
import IconEditLayer from '@/assets/edit/icon_edit_layer.svg';
import IconEditLink from '@/assets/edit/icon_edit_link.svg';
import IconEditUpload from '@/assets/edit/icon_edit_upload.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import {
  EDIT_TOOLS,
  FRAME_RADIUS,
  MARK_COUNT,
  TEXT_DEFAULT_FONT_SIZE,
  TEXT_MAX_LENGTH,
  TEXT_MEASURE_ID,
  TEXT_PLACEHOLDER,
  useEditorNewLogic,
} from './index.logic';
import type { EditorLayer } from './index.logic';
import LayerDrawer from './components/layer-drawer';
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
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onScaleHandleStart,
    onScaleHandleMove,
    onRotateHandleStart,
    onRotateHandleMove,
    handleConfirm,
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
          // 「描边」只作用于图片图层 —— 选中文字图层时置灰禁用（逻辑里也拦了一道）
          const enabled =
            item.id === 'text' || (item.id === 'stroke' ? activeLayer?.type === 'image' : focused);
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

        <View
          className='edit-round'
          data-role='ui'
          onClick={hasLayers ? stopAnd(handleConfirm) : undefined}
        >
          <View className='edit-round-border'>
            <Image className={`edit-round-img${disabledCls('round', hasLayers)}`} src={IconEditY} />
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
                圆角要跟选中虚线框一致（8px）；这层带 scale，所以要**除以缩放**才是屏幕上的 8px */}
            {activeLayer?.type === 'image' && activeLayer.src && activeLayer.base.w > 0 && (
              <Image
                className='edit-photo-overflow'
                src={activeLayer.src}
                mode='aspectFill'
                style={{
                  ...layerStyle(activeLayer),
                  borderRadius: `${FRAME_RADIUS / Math.max(activeLayer.transform.scale, 0.01)}px`,
                }}
              />
            )}

            {/* 壳面：按壳型裁切所有图层；没图层时显示预览图 */}
            <View
              className='edit-workspace-canvas'
              style={{
                width: `${layout.width}px`,
                height: `${layout.height}px`,
                borderRadius: hasLayers ? `${layout.radius}px` : '0',
              }}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            >
              {/* 当前场景还没有图层：显示预览图（icon_edit_img），不显示线稿图 */}
              {!hasLayers && (
                <Image
                  className='edit-preview-img'
                  src={PreviewImg}
                  mode='aspectFit'
                  style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
                />
              )}

              {/* 当前场景的所有图层：数组顺序就是从下到上，各自带自己的变换；
                  data-role / data-layer-id 用于「点哪个图层就选中哪个」 */}
              {layers.map((layer) => {
                if (layer.type === 'image' && layer.src) {
                  return (
                    <Image
                      className='edit-photo'
                      key={layer.id}
                      src={layer.src}
                      mode='aspectFill'
                      style={layerStyle(layer)}
                      data-role='layer'
                      data-layer-id={layer.id}
                    />
                  );
                }

                if (layer.type === 'text') {
                  const empty = !layer.text;
                  return (
                    // 外壳：宽度 = 壳内宽（折行宽度），内部文字居中；变换套在外壳上
                    <View
                      className='edit-text-wrap'
                      key={layer.id}
                      style={{
                        width: `${layout.width}px`,
                        transform: layerStyle(layer).transform,
                      }}
                      data-role='layer'
                      data-layer-id={layer.id}
                    >
                      <Text
                        className={`edit-text${empty ? ' edit-text--placeholder' : ''}`}
                        style={{
                          fontSize: `${layer.fontSize ?? TEXT_DEFAULT_FONT_SIZE}px`,
                          color: empty ? undefined : layer.color,
                        }}
                        data-role='layer'
                        data-layer-id={layer.id}
                      >
                        {empty ? TEXT_PLACEHOLDER : layer.text}
                      </Text>
                    </View>
                  );
                }

                return null;
              })}
            </View>

            {/* 线稿图：**必须放在裁切容器外面**。
                它自己就带圆角（PNG alpha 边缘 + 灰色描边），如果放进 `.edit-workspace-canvas`，
                会被壳型圆角（`layout.radius`，那是给照片用的）再裁一次 —— 四个角的灰边就被啃掉 ~1px。
                几何位置完全一样（`position:absolute; left:0; top:0`，父级 .edit-workspace 定位），
                但它排在 canvas 之后 → 依然盖在所有图层上面（摄像头不透明区照旧挡住照片）。
                纯视觉层、pointer-events:none，挪出来不影响手势。 */}
            {hasLayers && (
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

      {/* 描边弹层：描边工具下点右侧「样式」打开（只作用于图片图层） */}
      <StrokeSheet
        visible={strokeSheetVisible}
        value={strokeSheetValue}
        onClose={handleStrokeSheetClose}
        onConfirm={handleStrokeSheetConfirm}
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
