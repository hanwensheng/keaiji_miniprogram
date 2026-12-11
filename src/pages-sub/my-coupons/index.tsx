import { useMemo } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import Taro, { ENV_TYPE } from '@tarojs/taro';
import { SINGLE_LAYER_PRINT_EFFECT_NAME, VoucherStatus } from '@/api/modules/voucher';
import BasePage from '@/components/base-page';
import TagMagneticBg from '@/assets/svgs/tag_coupon_magnetic.svg';
import TagBareBg from '@/assets/svgs/tag_coupon_bare.svg';
import CouponPhoneIcon from '@/assets/svgs/icon_coupon_phone.svg';
import CouponEmptyIcon from '@/assets/images/icon_coupon_empty.png';
import CouponEmptyZzIcon from '@/assets/images/icon_coupon_empty_zz.png';
import CouponUsedStampIcon from '@/assets/svgs/icon_coupon_used_stamp.svg';
import { COUPON_TABS, useMyCouponsLogic } from './index.logic';
import './index.scss';

/**
 * 我的优惠券（Figma「我的 我的优惠券e2」9645:30476 &「缺省e2-1」9929:33166）
 */
export default function MyCouponsPage() {
  const {
    activeTab,
    coupons,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    handleTabChange,
    reload,
    refresh,
    loadMore,
    handleUseCoupon,
  } = useMyCouponsLogic();

  /** 页面内容区高度 = 窗口高 - 自定义导航栏高 */
  const pageHeight = useMemo(() => {
    const windowInfo = Taro.getWindowInfo();
    const statusBarH = windowInfo.statusBarHeight || 0;
    let menu = { top: statusBarH + 4, height: 32 };
    if (Taro.getEnv() === ENV_TYPE.WEAPP) {
      try {
        menu = Taro.getMenuButtonBoundingClientRect();
      } catch {
        // 取不到胶囊就用默认值
      }
    }
    const navBarHeight = statusBarH + menu.height + (menu.top - statusBarH) * 2;
    return Math.max(0, windowInfo.windowHeight - navBarHeight);
  }, []);

  return (
    <BasePage
      navTitle='我的优惠券'
      backgroundColor='#F7F8FA'
      navBackgroundColor='#F7F8FA'
      paddingBottomSafe={false}
    >
      <View className='coupons-page' style={{ height: `${pageHeight}px` }}>
        <View className='coupons-tabs'>
          <View className='coupons-tabs-inner'>
            {COUPON_TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <View
                  key={tab.key}
                  className={`coupons-tab${isActive ? ' coupons-tab--active' : ''}`}
                  onClick={() => handleTabChange(tab.key)}
                >
                  <Text className='coupons-tab-text'>{tab.label}</Text>
                  {isActive && <View className='coupons-tab-line' />}
                </View>
              );
            })}
          </View>
        </View>

        <View className='coupons-body'>
          <ScrollView
            key={activeTab}
            className='coupons-scroll'
            scrollY
            refresherEnabled
            refresherBackground='#f7f8fa'
            refresherTriggered={refreshing}
            onRefresherRefresh={() => {
              void refresh();
            }}
            onScrollToLower={
              coupons.length > 0
                ? () => {
                    void loadMore();
                  }
                : undefined
            }
            lowerThreshold={100}
          >
            {loading && coupons.length === 0 ? (
              <View className='coupons-state'>
                <View className='coupons-spinner' />
              </View>
            ) : coupons.length === 0 && errorMessage ? (
              <View className='coupons-state'>
                <Text className='coupons-state-text'>{errorMessage}</Text>
                <View className='coupons-retry' onClick={() => void reload()}>
                  <Text className='coupons-retry-text'>重新加载</Text>
                </View>
              </View>
            ) : coupons.length === 0 ? (
              <View className='coupons-empty'>
                <View className='coupons-empty-icon-wrap'>
                  <Image className='coupons-empty-zz' src={CouponEmptyZzIcon} />
                  <Image className='coupons-empty-coupon' src={CouponEmptyIcon} />
                </View>
                <Text className='coupons-empty-text'>暂无优惠券</Text>
              </View>
            ) : (
              <View className='coupons-list'>
                {coupons.map((item) => {
                  const isMagnetic = item.type === 'magnetic';
                  const isUnsupportedEffect =
                    item.printEffectName === SINGLE_LAYER_PRINT_EFFECT_NAME;
                  const isUnavailable = !item.usable || isUnsupportedEffect;
                  const isUsed =
                    !item.usable &&
                    (item.voucherStatus === VoucherStatus.USED || item.statusText === '已使用');

                  return (
                    <View
                      key={item.id}
                      className={`coupon-card${isUnavailable ? ' coupon-card--unavailable' : ''}`}
                    >
                      <View className='coupon-card-left'>
                        {isUnavailable ? (
                          <View className='coupon-corner-bg coupon-corner-bg--disabled' />
                        ) : (
                          <Image
                            className='coupon-corner-bg'
                            src={isMagnetic ? TagMagneticBg : TagBareBg}
                          />
                        )}
                        <View className='coupon-corner-text'>
                          <Text
                            className={`coupon-corner-label ${
                              isUnavailable
                                ? 'coupon-corner-label--disabled'
                                : isMagnetic
                                  ? 'coupon-corner-label--magnetic'
                                  : 'coupon-corner-label--bare'
                            }`}
                          >
                            {item.badgeText}
                          </Text>
                        </View>
                        <View className='coupon-left-content'>
                          <Image className='coupon-phone-icon' src={CouponPhoneIcon} />
                          <Text className='coupon-left-tag'>{item.tagText}</Text>
                        </View>
                      </View>

                      <View className='coupon-card-right'>
                        <Text className='coupon-title'>{item.title}</Text>
                        <Text className='coupon-desc'>
                          {isUnsupportedEffect ? `${item.desc}（app款）` : item.desc}
                        </Text>
                        <View className='coupon-card-foot'>
                          <Text className='coupon-expire'>
                            {isUnavailable
                              ? isUsed
                                ? item.expireText || item.statusText
                                : item.statusText || item.expireText
                              : item.expireText}
                          </Text>
                          {!isUnavailable && (
                            <View className='coupon-use-btn' onClick={handleUseCoupon}>
                              <Text className='coupon-use-btn-text'>去使用</Text>
                            </View>
                          )}
                        </View>
                      </View>

                      {isUsed && <Image className='coupon-used-stamp' src={CouponUsedStampIcon} />}
                    </View>
                  );
                })}

                <View
                  className='coupons-more'
                  onClick={hasMore && !loadingMore ? () => void loadMore() : undefined}
                >
                  {loadingMore ? (
                    <>
                      <View className='coupons-spinner' />
                      <Text className='coupons-more-text'>加载中...</Text>
                    </>
                  ) : (
                    <Text className='coupons-more-text'>
                      {hasMore ? '点击加载更多' : '没有更多了'}
                    </Text>
                  )}
                </View>
                <View className='coupons-safe-bottom' />
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </BasePage>
  );
}
