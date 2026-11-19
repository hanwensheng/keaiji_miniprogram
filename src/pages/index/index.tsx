import { View, Text, Image, Swiper, SwiperItem } from '@tarojs/components';
import BasePage from '@/components/base-page';
import ConfirmDialog from '@/components/confirm-dialog';
import SpecDrawer from '@/components/spec-drawer';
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
    resumeDesign,
    handleResumeIgnore,
    handleResumeReopen,
    popupVisible,
    previewIndex,
    previewImages,
    previewLoading,
    offShelf,
    handlePreviewChange,
    handlePreviewImageReady,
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

        {/* 效果预览轮播：用微信原生 `swiper`（NutUI 那层在小程序里手势不可靠，手动划不动） */}
        <View className='home-preview'>
          {previewImages.length > 0 ? (
            <Swiper className='home-preview__swiper' circular onChange={handlePreviewChange}>
              {previewImages.map((img, index) => (
                <SwiperItem key={img} className='home-preview__item'>
                  <Image
                    className='home-preview__img'
                    src={img}
                    mode='aspectFit'
                    // 只有首图需要：它出来了就说明轮播区能看了（loading 期间遮挡着，用户也划不走）
                    onLoad={index === 0 ? handlePreviewImageReady : undefined}
                    onError={index === 0 ? handlePreviewImageReady : undefined}
                  />
                </SwiperItem>
              ))}
            </Swiper>
          ) : (
            /* 商品下架时给一句空态（页面内提示、不弹窗），避免看起来像图片没加载出来 */
            offShelf && (
              <View className='home-preview__empty'>
                <Text className='home-preview__empty-text'>商品已下架，敬请期待</Text>
              </View>
            )
          )}

          {/* 网络慢时的空档（接口未回 / 首图未下载完）：盖一层转圈，别让轮播区整块空白 */}
          {previewLoading && (
            <View className='home-preview__loading'>
              <View className='home-preview__spinner' />
            </View>
          )}
        </View>

        {/* 草稿箱入口 + 轮播指示器 */}
        <View className='home-bottom'>
          {/* 草稿箱入口：有草稿才显示，角标 = 真实条数（用户 2026-10-09：接入草稿数据）
              ⚠️ 商品下架时整个入口隐藏（用户 2026-10-30）—— 草稿能绕过规格抽屉直达编辑页 */}
          {draftCount > 0 && !offShelf && (
            <View className='home-draft' onClick={handleDraftClick}>
              <Image className='home-draft__icon' src={IconDraft} />
              <View className='home-draft__badge'>{draftCount}</View>
            </View>
          )}

          {/* 指示器：图还没到手时整块不渲染，避免出现一个空白胶囊 */}
          {previewImages.length > 0 && (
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
          )}
        </View>

        <SpecDrawer visible={popupVisible} onClose={handlePopupClose} onConfirm={handleConfirm} />

        {/* 「意外退出」：上次在编辑页没走正常出口（保存草稿并退出 / 直接退出 / 下单成功）留下的残留。
            「忽略 / ✕」= 存进草稿箱，「重新打开」= 回编辑页接着做 —— 一次意外只问一次（见 utils/design-working.ts） */}
        <ConfirmDialog
          visible={!!resumeDesign}
          title='意外退出'
          content='点击"重新打开"以再次打开未完成的定制流程，若忽略提醒该定制会保存至草稿箱。'
          cancelText='忽略'
          confirmText='重新打开'
          onClose={handleResumeIgnore}
          onConfirm={handleResumeReopen}
        />
      </View>
    </BasePage>
  );
}
