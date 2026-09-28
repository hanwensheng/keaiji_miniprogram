import { View, Text, Image } from '@tarojs/components';
import BasePage from '@/components/base-page';
import IconEditLayer from '@/assets/edit/icon_edit_layer.svg';
import IconEditLink from '@/assets/edit/icon_edit_link.svg';
import IconEditUpload from '@/assets/edit/icon_edit_upload.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import PreviewImg from '@/assets/edit/icon_edit_img.png';
import { EDIT_TOOLS, useEditorNewLogic } from './index.logic';
import './index.scss';

/**
 * 编辑区（设计区）初始页
 *
 * 进页面默认弹出相册选择弹层；点空白关闭后就是「初始态」：除「上传图片」外全部按钮禁用（透明度 0.3）
 */
export default function EditorNew() {
  const { safeAreaBottom, sheetVisible, openSheet, closeSheet, handleCamera, handleAlbum } =
    useEditorNewLogic();

  // 底部固定区：工具行 + 按钮行（圆按钮与白按钮之间用 12×22 的 link 素材拼出设计图的融合缺口）
  const bottomBar = (
    <View className='edit-bottom'>
      <View className='edit-tools'>
        {EDIT_TOOLS.map((tool) => (
          <View key={tool} className='edit-tool'>
            <Text className='edit-tool-text'>{tool}</Text>
          </View>
        ))}
      </View>

      <View className='edit-actions'>
        <View className='edit-round'>
          <View className='edit-round-border'>
            <Image className='edit-round-img edit-round--disabled' src={IconEditX} />
          </View>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        <View className='edit-action' onClick={openSheet}>
          <Image className='edit-action-icon' src={IconEditUpload} />
          <Text className='edit-action-text'>上传图片</Text>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        <View className='edit-action'>
          <Image className='edit-action-icon edit-action--disabled' src={IconEditLayer} />
          <Text className='edit-action-text edit-action--disabled'>图层</Text>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        <View className='edit-round'>
          <View className='edit-round-border'>
            <Image className='edit-round-img edit-round--disabled' src={IconEditY} />
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <BasePage
      navTitle='设计区'
      paddingBottomSafe={false}
      bottomBarHeight={107}
      bottomBarComponent={bottomBar}
    >
      {/* 背景图 / 前景图：每侧都是「80×36 白底 + 里面 74×30 描边按钮」两层；中间用 link 补融合缺口 */}
      <View className='edit-segment'>
        <View className='edit-segment-item'>
          <View className='edit-segment-btn edit-segment-btn--active'>
            <Text>背景图</Text>
          </View>
        </View>

        <Image className='edit-link' src={IconEditLink} />

        <View className='edit-segment-item'>
          <View className='edit-segment-btn'>
            <Text className='edit-segment-item--disabled'>前景图</Text>
          </View>
        </View>
      </View>

      {/* 手机壳预览底图（TODO: 按所选机型取对应壳型底图，当前是统一的占位壳） */}
      <View className='edit-preview'>
        <Image className='edit-preview-img' src={PreviewImg} mode='aspectFit' />
      </View>

      {/* 相册选择弹层：默认展开，点遮罩空白处关闭 */}
      <View className={`edit-sheet${sheetVisible ? ' edit-sheet--visible' : ''}`}>
        <View className='edit-sheet-mask' onClick={closeSheet} />
        <View className='edit-sheet-panel' style={{ paddingBottom: `${safeAreaBottom}px` }}>
          <View className='edit-sheet-group'>
            <View className='edit-sheet-row' onClick={handleCamera}>
              <Text className='edit-sheet-row-text'>拍摄</Text>
            </View>
            <View className='edit-sheet-divider' />
            <View className='edit-sheet-row' onClick={handleAlbum}>
              <Text className='edit-sheet-row-text'>从手机相册选择</Text>
            </View>
          </View>

          <View className='edit-sheet-group'>
            <View className='edit-sheet-row' onClick={closeSheet}>
              <Text className='edit-sheet-row-text'>取消</Text>
            </View>
          </View>
        </View>
      </View>
    </BasePage>
  );
}
