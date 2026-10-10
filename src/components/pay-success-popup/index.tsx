import { View, Text, Image } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { Popup } from '@nutui/nutui-react-taro';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import IconLocation from '@/assets/svgs/icon_car.svg';
import type { AddressItem } from '@/api/modules/address';

import './index.scss';

/**
 * 倒计时秒数（到点自动关弹窗 + 回首页；设计图上就是「当前页面将在 5 秒后自动返回首页」）
 *
 * 调样式时可临时把下面的 `setInterval` 那几行注掉，弹窗就会一直留着。
 */
const COUNTDOWN_SECONDS = 5;

/**
 * 收货地址行：**当前设计图没有这一行**（用户 2026-10-09）→ 关闭
 *
 * ⚠️ **代码先留着别删**（用户："先别删以后没准会加"）—— 以后要显示，把这里改成 `true` 就行；
 * `address` 一直是确认订单页传进来的默认地址（`addressApi.findDefault`），不用动调用方。
 */
const SHOW_ADDRESS = false;

interface PaySuccessPopupProps {
  visible: boolean;
  onClose: () => void;
  address: AddressItem | null;
  /**
   * 商品图内容（**自定义节点**，放进组件自带的 80×80 圆角框里）
   *
   * 确认订单页传"实时渲染的设计缩略图"；要放图片就传
   * `<Image src={...} mode='aspectFill' style={{ width: '100%', height: '100%' }} />`。
   */
  product?: ReactNode;
}

/** 支付成功弹窗：支付成功 → 排期制作 → 商品图 + 发货承诺 + 查看订单 / 返回首页 */
export default function PaySuccessPopup({
  visible,
  onClose,
  address,
  product,
}: PaySuccessPopupProps) {
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!visible) {
      setCountdown(COUNTDOWN_SECONDS);
      return;
    }

    setCountdown(COUNTDOWN_SECONDS);

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onCloseRef.current();
          Taro.switchTab({ url: '/pages/index/index' });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [visible]);

  const handleBackHome = () => {
    onClose();
    Taro.switchTab({ url: '/pages/index/index' });
  };

  const handleViewOrder = () => {
    onClose();
    Taro.reLaunch({ url: '/pages-sub/my-orders-new/index?from=cancel-pay' });
  };

  const addressText = address
    ? `${address.province}${address.city}${address.district}${address.detailAddress}`
    : '';

  return (
    <Popup
      visible={visible}
      position='bottom'
      onClose={onClose}
      closeOnOverlayClick={false}
      round
      closeable={false}
      className='pay-success-popup'
      style={{ backgroundColor: '#F2F2F2' }}
      zIndex={1000}
    >
      <View className='pay-success-content'>
        <View className='pay-success-header'>
          <Text className='pay-success-title'>支付成功</Text>
          <Text className='pay-success-subtitle'>已成功排期制作</Text>
        </View>

        <View className='pay-success-card'>
          <View className='pay-success-image'>{product}</View>
          <View className='pay-success-info'>
            <Text className='pay-success-delivery'>预计2个工作日内发货</Text>
            {/* 收货地址行：当前设计没有 → 由 `SHOW_ADDRESS` 关掉（代码保留，见上面常量注释） */}
            {SHOW_ADDRESS && addressText && (
              <View className='pay-success-address'>
                <Image className='pay-success-address-icon' src={IconLocation} />
                <Text className='pay-success-address-text'>{addressText}</Text>
              </View>
            )}
          </View>
          <View className='pay-success-view-btn' onClick={handleViewOrder}>
            <Text className='pay-success-view-text'>查看订单</Text>
          </View>
        </View>

        <Text className='pay-success-countdown'>
          当前页面将在 <Text className='pay-success-countdown-num'>{countdown}</Text>{' '}
          秒后自动返回首页
        </Text>

        <View
          className='pay-success-home-btn'
          onClick={handleBackHome}
          style={{ marginBottom: 'max(env(safe-area-inset-bottom), 34px)' }}
        >
          <Text className='pay-success-home-text'>返回首页</Text>
        </View>
      </View>
    </Popup>
  );
}
