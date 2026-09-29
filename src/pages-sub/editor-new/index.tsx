import { useMemo } from 'react';
import { View, Text, Image } from '@tarojs/components';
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
import { EDIT_TOOLS, MARK_COUNT, useEditorNewLogic } from './index.logic';
import './index.scss';

/** 刻度尺中间那根 */
const MARK_CENTER = (MARK_COUNT - 1) / 2;

/**
 * 编辑区（设计区）
 *
 * 图层从下到上：用户照片 → 线稿图（透明=可印区，摄像头不透明 → 照片盖不住摄像头）
 * 手势绑在工作区容器上，所以隔着线稿图照样能拖拽/缩放照片。
 */
export default function EditorNew() {
  const {
    art,
    layout,
    imageUrl,
    baseSize,
    transform,
    frameSize,
    hasImage,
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
    handleRemoveImage,
    handleLayerClick,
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
   * 默认按「焦点」算；图层 / ✓ 这类常驻按钮传 `hasImage`（失焦也能点，只要传过图）
   */
  const disabledCls = (suffix = '', enabled = focused) =>
    enabled ? '' : ` edit-${suffix}--disabled`;

  /** 控件点击：先掐断冒泡，别让「点控件」被当成「点空白」而失焦 */
  const stopAnd = (fn: () => void) => (e: any) => {
    e.stopPropagation();
    fn();
  };

  /** 照片的基准尺寸 + 变换：裁剪层和溢出层共用，保证两层完全重合 */
  const photoStyle = {
    width: `${baseSize.w}px`,
    height: `${baseSize.h}px`,
    transform: `translate(-50%, -50%) translate(${transform.x}px, ${transform.y}px) rotate(${transform.rotate}deg) scale(${transform.scale})`,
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
          const active = focused && tool === item.id;
          return (
            <View
              key={item.id}
              className={`edit-tool${active ? ' edit-tool--active' : ''}${focused ? '' : ' edit-tool--disabled'}`}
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
          onClick={focused ? stopAnd(handleRemoveImage) : undefined}
        >
          <View className='edit-round-border'>
            <Image className={`edit-round-img${disabledCls('round')}`} src={IconEditX} />
          </View>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        {/* 上传图片：任何时候都能点（其它按钮失焦时都禁用） */}
        <View className='edit-action' data-role='ui' onClick={stopAnd(handleChooseImage)}>
          <Image className='edit-action-icon' src={IconEditUpload} />
          <Text className='edit-action-text'>上传图片</Text>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        {/* 图层 / ✓：失焦也能点（和「上传图片」一样常驻可用），只是没传图时禁用 */}
        <View
          className='edit-action'
          data-role='ui'
          onClick={hasImage ? stopAnd(handleLayerClick) : undefined}
        >
          <Image
            className={`edit-action-icon${disabledCls('action', hasImage)}`}
            src={IconEditLayer}
          />
          <Text className={`edit-action-text${disabledCls('action', hasImage)}`}>图层</Text>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        <View
          className='edit-round'
          data-role='ui'
          onClick={hasImage ? stopAnd(handleConfirm) : undefined}
        >
          <View className='edit-round-border'>
            <Image className={`edit-round-img${disabledCls('round', hasImage)}`} src={IconEditY} />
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
        {/* 背景图 / 前景图：外层 80×36 白底 + 内层 74×30 描边；只有前景图在未传图时禁用 */}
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

          <View className={`edit-segment-item${hasImage ? '' : ' edit-segment-item--disabled'}`}>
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
            {/* 超出壳面的部分：不裁剪 + 30% 透明度显示（同裁剪页的 overflow 层） */}
            {focused && hasImage && imageUrl && baseSize.w > 0 && (
              <Image
                className='edit-photo-overflow'
                src={imageUrl}
                mode='aspectFill'
                style={photoStyle}
              />
            )}

            {/* 壳面：传图后按壳型裁切照片；未传图显示预览图 */}
            <View
              className='edit-workspace-canvas'
              style={{
                width: `${layout.width}px`,
                height: `${layout.height}px`,
                borderRadius: hasImage ? `${layout.radius}px` : '0',
              }}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            >
              {/* 未传图 / 清空后：显示预览图（icon_edit_img），不显示线稿图 */}
              {!hasImage && (
                <Image
                  className='edit-preview-img'
                  src={PreviewImg}
                  mode='aspectFit'
                  style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
                />
              )}

              {/* 壳面内的照片（被壳型裁切，全不透明）；data-role 用于判断「点的是图片还是空白」 */}
              {hasImage && imageUrl && baseSize.w > 0 && (
                <Image
                  className='edit-photo'
                  src={imageUrl}
                  mode='aspectFill'
                  style={photoStyle}
                  data-role='photo'
                />
              )}

              {/* 线稿图：传图后才出现；不透明区（摄像头）挡住照片，pointer-events:none 不拦手势 */}
              {hasImage && (
                <Image
                  className='edit-art'
                  src={art.src}
                  style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
                />
              )}
            </View>

            {/* 虚线框 + 手柄：**跟随图片大小**（放 canvas 外，才不会被壳型裁掉）；失焦时整体隐藏 */}
            {hasImage && focused && (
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
                  onClick={handleRemoveImage}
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
    </BasePage>
  );
}
