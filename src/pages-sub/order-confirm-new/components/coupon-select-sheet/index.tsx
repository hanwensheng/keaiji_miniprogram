import { useEffect, useState } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import IconClose from '@/assets/svgs/icon_popup_close.svg';
import IconCouponEmpty from '@/assets/svgs/icon_coupon_empty.svg';
import IconCouponEmptyZz from '@/assets/svgs/icon_coupon_empty_zz.svg';
import IconCouponPhone from '@/assets/svgs/icon_coupon_phone.svg';
import IconRadio from '@/assets/svgs/icon_radio.svg';
import IconYellowRadio from '@/assets/svgs/icon_yellow_radio.svg';
import TagBareBg from '@/assets/svgs/tag_coupon_bare.svg';
import TagMagneticBg from '@/assets/svgs/tag_coupon_magnetic.svg';
import './index.scss';

export interface OrderCouponItem {
  id: string;
  type: 'magnetic' | 'bare';
  badgeText: string;
  tagText: string;
  title: string;
  shortTag: string;
  desc: string;
  expireText: string;
  expireAt: string;
  usable: boolean;
}

interface CouponSelectSheetProps {
  visible: boolean;
  coupons: OrderCouponItem[];
  selectedId: string | null;
  onClose: () => void;
  onConfirm: (selectedId: string | null) => void;
}

/**
 * 确认订单页「选择优惠券」底部弹层（Figma 9652:32476）
 *
 * - 打开时同步外部 `selectedId` 到临时选中态 `draftId`
 * - 可用券支持单选 / 再次点击取消；不可用券置灰且不响应点击
 * - 点「确认」提交 `draftId`；点遮罩或 ✕ 丢弃改动关闭
 */
export default function CouponSelectSheet({
  visible,
  coupons,
  selectedId,
  onClose,
  onConfirm,
}: CouponSelectSheetProps) {
  const [draftId, setDraftId] = useState<string | null>(selectedId);

  useEffect(() => {
    if (visible) {
      setDraftId(selectedId);
    }
  }, [visible, selectedId]);

  if (!visible) return null;

  const handleCardClick = (item: OrderCouponItem) => {
    if (!item.usable) return;
    setDraftId((prev) => (prev === item.id ? null : item.id));
  };

  return (
    <>
      <View className='coupon-sheet-mask' catchMove onClick={onClose} />
      <View className='coupon-sheet' catchMove>
        <View className='coupon-sheet-header'>
          <Text className='coupon-sheet-title'>选择优惠券</Text>
          <View className='coupon-sheet-close' onClick={onClose}>
            <Image className='coupon-sheet-close-icon' src={IconClose} />
          </View>
        </View>

        <View className='coupon-sheet-body'>
          {coupons.length === 0 ? (
            <View className='coupon-sheet-empty'>
              <View className='coupon-sheet-empty-icon-wrap'>
                <Image className='coupon-sheet-empty-zz' src={IconCouponEmptyZz} />
                <Image className='coupon-sheet-empty-coupon' src={IconCouponEmpty} />
              </View>
              <Text className='coupon-sheet-empty-text'>暂无优惠券</Text>
            </View>
          ) : (
            <ScrollView className='coupon-sheet-scroll' scrollY>
              <View className='coupon-sheet-list'>
                {coupons.map((item) => {
                  const isMagnetic = item.type === 'magnetic';
                  const isSelected = item.usable && draftId === item.id;
                  const cardClass = [
                    'coupon-sheet-card',
                    isSelected ? 'coupon-sheet-card--selected' : '',
                    !item.usable ? 'coupon-sheet-card--disabled' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <View key={item.id} className={cardClass} onClick={() => handleCardClick(item)}>
                      <View className='coupon-sheet-card-left'>
                        {item.usable ? (
                          <Image
                            className='coupon-sheet-corner-bg'
                            src={isMagnetic ? TagMagneticBg : TagBareBg}
                          />
                        ) : (
                          <View className='coupon-sheet-corner-bg coupon-sheet-corner-bg--disabled' />
                        )}
                        <View className='coupon-sheet-corner-text'>
                          <Text
                            className={`coupon-sheet-corner-label ${
                              !item.usable
                                ? 'coupon-sheet-corner-label--disabled'
                                : isMagnetic
                                  ? 'coupon-sheet-corner-label--magnetic'
                                  : 'coupon-sheet-corner-label--bare'
                            }`}
                          >
                            {item.badgeText}
                          </Text>
                        </View>
                        <View className='coupon-sheet-left-content'>
                          <Image className='coupon-sheet-phone-icon' src={IconCouponPhone} />
                          <Text className='coupon-sheet-left-tag'>{item.tagText}</Text>
                        </View>
                      </View>

                      <View className='coupon-sheet-card-right'>
                        <View className='coupon-sheet-card-info'>
                          <Text className='coupon-sheet-card-title'>{item.title}</Text>
                          <Text className='coupon-sheet-card-desc'>{item.desc}</Text>
                          <Text className='coupon-sheet-card-expire'>{item.expireText}</Text>
                        </View>
                        {!item.usable ? (
                          <View className='coupon-sheet-radio-disabled' />
                        ) : (
                          <Image
                            className='coupon-sheet-radio'
                            src={isSelected ? IconYellowRadio : IconRadio}
                          />
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>

        <View className='coupon-sheet-footer'>
          <View className='coupon-sheet-confirm' onClick={() => onConfirm(draftId)}>
            <Text className='coupon-sheet-confirm-text'>确认</Text>
          </View>
        </View>
      </View>
    </>
  );
}
