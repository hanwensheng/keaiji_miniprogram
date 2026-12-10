import { useEffect, useState } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import IconClose from '@/assets/svgs/icon_popup_close.svg';
import IconCouponEmpty from '@/assets/images/icon_coupon_empty.png';
import IconCouponEmptyZz from '@/assets/images/icon_coupon_empty_zz.png';
import IconCouponPhone from '@/assets/svgs/icon_coupon_phone.svg';
import IconRadio from '@/assets/svgs/icon_radio.svg';
import IconYellowRadio from '@/assets/svgs/icon_yellow_radio.svg';
import TagBareBg from '@/assets/svgs/tag_coupon_bare.svg';
import TagMagneticBg from '@/assets/svgs/tag_coupon_magnetic.svg';
import './index.scss';

export interface OrderCouponItem {
  id: string;
  voucherNo: string;
  type: 'magnetic' | 'bare';
  badgeText: string;
  tagText: string;
  title: string;
  shortTag: string;
  desc: string;
  expireText: string;
  statusText: string;
  expireAt: string;
  usable: boolean;
}

interface CouponSelectSheetProps {
  visible: boolean;
  coupons: OrderCouponItem[];
  selectedId: string | null;
  loading: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  hasMore: boolean;
  errorMessage: string;
  onClose: () => void;
  onConfirm: (selectedId: string | null) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

/**
 * 确认订单页「选择优惠券」底部弹层（Figma 9652:32476）
 *
 * - 支持下拉刷新与上拉分页加载
 * - 打开时同步外部 `selectedId` 到临时选中态 `draftId`
 * - 可用券支持单选 / 再次点击取消；不可用券置灰且不响应点击
 * - 点「确认」提交 `draftId`；点遮罩或 ✕ 丢弃改动关闭
 */
export default function CouponSelectSheet({
  visible,
  coupons,
  selectedId,
  loading,
  loadingMore,
  refreshing,
  hasMore,
  errorMessage,
  onClose,
  onConfirm,
  onRefresh,
  onLoadMore,
  onRetry,
}: CouponSelectSheetProps) {
  const [draftId, setDraftId] = useState<string | null>(selectedId);

  useEffect(() => {
    if (visible) {
      setDraftId(selectedId);
    }
  }, [visible, selectedId]);

  useEffect(() => {
    if (!draftId) return;
    if (!coupons.some((one) => one.usable && one.id === draftId)) {
      setDraftId(null);
    }
  }, [coupons, draftId]);

  if (!visible) return null;

  const handleCardClick = (item: OrderCouponItem) => {
    if (!item.usable) return;
    setDraftId((prev) => (prev === item.id ? null : item.id));
  };

  return (
    <>
      <View className='coupon-sheet-mask' catchMove onClick={onClose} />
      <View className='coupon-sheet'>
        <View className='coupon-sheet-header' catchMove>
          <Text className='coupon-sheet-title'>选择优惠券</Text>
          <View className='coupon-sheet-close' onClick={onClose}>
            <Image className='coupon-sheet-close-icon' src={IconClose} />
          </View>
        </View>

        <View className='coupon-sheet-body'>
          <ScrollView
            className='coupon-sheet-scroll'
            scrollY
            refresherEnabled
            refresherBackground='#ffffff'
            refresherTriggered={refreshing}
            lowerThreshold={100}
            onRefresherRefresh={onRefresh}
            onScrollToLower={coupons.length > 0 ? onLoadMore : undefined}
          >
            {loading && coupons.length === 0 ? (
              <View className='coupon-sheet-state'>
                <View className='coupon-sheet-spinner' />
              </View>
            ) : coupons.length === 0 && errorMessage ? (
              <View className='coupon-sheet-state'>
                <Text className='coupon-sheet-state-text'>{errorMessage}</Text>
                <View className='coupon-sheet-retry' onClick={onRetry}>
                  <Text className='coupon-sheet-retry-text'>重新加载</Text>
                </View>
              </View>
            ) : coupons.length === 0 ? (
              <View className='coupon-sheet-empty'>
                <View className='coupon-sheet-empty-icon-wrap'>
                  <Image className='coupon-sheet-empty-zz' src={IconCouponEmptyZz} />
                  <Image className='coupon-sheet-empty-coupon' src={IconCouponEmpty} />
                </View>
                <Text className='coupon-sheet-empty-text'>暂无优惠券</Text>
              </View>
            ) : (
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
                          <Text className='coupon-sheet-card-expire'>
                            {item.statusText || item.expireText}
                          </Text>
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

                <View
                  className='coupon-sheet-more'
                  onClick={hasMore && !loadingMore ? onLoadMore : undefined}
                >
                  {loadingMore ? (
                    <>
                      <View className='coupon-sheet-spinner' />
                      <Text className='coupon-sheet-more-text'>加载中...</Text>
                    </>
                  ) : (
                    <Text className='coupon-sheet-more-text'>
                      {hasMore ? '点击加载更多' : '没有更多了'}
                    </Text>
                  )}
                </View>
              </View>
            )}
          </ScrollView>
        </View>

        <View className='coupon-sheet-footer' catchMove>
          <View className='coupon-sheet-confirm' onClick={() => onConfirm(draftId)}>
            <Text className='coupon-sheet-confirm-text'>确认</Text>
          </View>
        </View>
      </View>
    </>
  );
}
