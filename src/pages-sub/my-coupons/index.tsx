import { Image, Text, View } from '@tarojs/components';
import BasePage from '@/components/base-page';
import TagMagneticBg from '@/assets/svgs/tag_coupon_magnetic.svg';
import TagBareBg from '@/assets/svgs/tag_coupon_bare.svg';
import CouponPhoneIcon from '@/assets/svgs/icon_coupon_phone.svg';
import CouponEmptyIcon from '@/assets/svgs/icon_coupon_empty.svg';
import CouponEmptyZzIcon from '@/assets/svgs/icon_coupon_empty_zz.svg';
import { useMyCouponsLogic } from './index.logic';
import './index.scss';

/**
 * 我的优惠券（静态页，Figma「我的 我的优惠券e2」9645:30476）
 */
export default function MyCouponsPage() {
  const { coupons, handleUseCoupon } = useMyCouponsLogic();

  return (
    <BasePage navTitle='我的优惠券' backgroundColor='#F7F8FA' navBackgroundColor='#F7F8FA'>
      {coupons.length === 0 ? (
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
            return (
              <View key={item.id} className='coupon-card'>
                <View className='coupon-card-left'>
                  <Image
                    className='coupon-corner-bg'
                    src={isMagnetic ? TagMagneticBg : TagBareBg}
                  />
                  <View className='coupon-corner-text'>
                    <Text
                      className={`coupon-corner-label ${
                        isMagnetic ? 'coupon-corner-label--magnetic' : 'coupon-corner-label--bare'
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
                  <Text className='coupon-desc'>{item.desc}</Text>
                  <View className='coupon-card-foot'>
                    <Text className='coupon-expire'>{item.expireText}</Text>
                    <View className='coupon-use-btn' onClick={handleUseCoupon}>
                      <Text className='coupon-use-btn-text'>去使用</Text>
                    </View>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </BasePage>
  );
}
