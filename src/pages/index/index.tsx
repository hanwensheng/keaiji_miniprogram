import { View, Text, Image } from '@tarojs/components';
import { Swiper } from '@nutui/nutui-react-taro';
import BasePage from '@/components/base-page';
import SpecSelectPopup from '@/components/spec-select-popup';
import { useTabBar } from '@/hooks/useTabBar';
import Icon360 from '@/assets/svgs/icon_360.svg';
import IconDraft from '@/assets/svgs/icon_draft.svg';
import LogoIcon from '@/assets/svgs/icon_logo.svg';
import { useIndexLogic } from './index.logic';
import './index.scss';

/** 首页：导航栏 + 效果预览轮播 + 草稿箱入口 + 规格抽屉 */
export default function Index() {
  useTabBar(0);

  const {
    draftCount,
    popupVisible,
    previewIndex,
    previewImages,
    handlePreviewChange,
    handleDraftClick,
    handle360Click,
    handlePopupClose,
    handleConfirm,
  } = useIndexLogic();

  return (
    <BasePage
      navShowBack={false}
      navTitle='刻爱记'
      navTitleIcon={LogoIcon}
      backgroundColor='#E8EAEB'
      // 底部留白由页面自行处理（TabBar 高度 + 操作行间距），避免与安全区重复叠加
      paddingBottomSafe={false}
    >
      <View className='home'>
        {/* 效果预览提示 */}
        <View className='home-tip'>
          <View className='home-tip__label'>
            <Text className='home-tip__text'>效果预览图 · 双层精透</Text>
          </View>
          <Image className='home-tip__icon' src={Icon360} onClick={handle360Click} />
        </View>

        {/* 效果预览轮播 */}
        <View className='home-preview'>
          <Swiper
            className='home-preview__swiper'
            loop
            height='100%'
            onChange={handlePreviewChange}
          >
            {previewImages.map((img, index) => (
              <Swiper.Item key={index} className='home-preview__item'>
                <Image className='home-preview__img' src={img} mode='aspectFit' />
              </Swiper.Item>
            ))}
          </Swiper>
        </View>

        {/* 草稿箱入口 + 轮播指示器 */}
        <View className='home-bottom'>
          {/* TODO: 草稿箱入口暂时常驻显示，确认样式后可改回 draftCount > 0 */}
          <View className='home-draft' onClick={handleDraftClick}>
            <Image className='home-draft__icon' src={IconDraft} />
            {/* TODO: 没有草稿时暂时固定显示 3（对设计稿状态），接入草稿数据后改回 {draftCount} */}
            <View className='home-draft__badge'>{draftCount > 0 ? draftCount : 3}</View>
          </View>

          <View className='home-indicator'>
            {previewImages.map((_, index) => (
              <View
                key={index}
                className={`home-indicator__dot${
                  index === previewIndex ? ' home-indicator__dot--active' : ''
                }`}
              />
            ))}
          </View>
        </View>

        <SpecSelectPopup
          visible={popupVisible}
          onClose={handlePopupClose}
          onConfirm={handleConfirm}
        />
      </View>
    </BasePage>
  );
}
