import { useEffect, useState } from 'react';
import { Image, Input, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import DialogCloseIcon from '@/assets/edit/icon_edit_x.svg';
import RedeemInputIcon from '@/assets/svgs/icon_redeem_input.svg';
import CouponPhoneIcon from '@/assets/svgs/icon_coupon_phone.svg';
import './index.scss';

interface RedeemDialogProps {
  visible: boolean;
  onClose: () => void;
  /** 兑换成功弹窗点「查看」→ 跳转我的优惠券页 */
  onViewCoupons: () => void;
  /** 兑换成功弹窗点「去使用」→ 关闭弹窗并打开规格抽屉 */
  onUseCoupon: () => void;
}

/**
 * 兑换码兑换弹窗（Figma「我的e1-2」9645:32195 &「我的e1-3」9645:32395）
 *
 * 静态交互两步：
 * 1. `input`：输入兑换码 → 点「立即兑换」校验非空后切换为 `success`
 * 2. `success`：展示获得的兑换券预览，提供「查看」与「去使用」两个出口
 */
export default function RedeemDialog({
  visible,
  onClose,
  onViewCoupons,
  onUseCoupon,
}: RedeemDialogProps) {
  const [step, setStep] = useState<'input' | 'success'>('input');
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!visible) {
      setStep('input');
      setCode('');
    }
  }, [visible]);

  if (!visible) return null;

  const handleRedeem = () => {
    if (!code.trim()) {
      Taro.showToast({ title: '请输入兑换码', icon: 'none' });
      return;
    }
    setStep('success');
  };

  return (
    <View className='redeem-dialog-mask' data-role='ui' catchMove>
      <View className={`redeem-dialog${step === 'success' ? ' redeem-dialog--success' : ''}`}>
        <View className='redeem-dialog-close' onClick={onClose}>
          <Image className='redeem-dialog-close-icon' src={DialogCloseIcon} />
        </View>

        {step === 'input' ? (
          <>
            <Text className='redeem-dialog-title'>兑换码兑换</Text>
            <Text className='redeem-dialog-sub'>请输入您获得的兑换码</Text>

            <View className='redeem-input-box'>
              <Image className='redeem-input-icon' src={RedeemInputIcon} />
              <Input
                className='redeem-input'
                value={code}
                onInput={(e) => setCode(e.detail.value)}
                placeholder='请输入兑换码'
                placeholderClass='redeem-input-placeholder'
                confirmType='done'
                onConfirm={handleRedeem}
              />
            </View>

            <View className='redeem-input-actions'>
              <View className='redeem-btn redeem-btn--primary' onClick={handleRedeem}>
                <Text className='redeem-btn-text'>立即兑换</Text>
              </View>
            </View>
          </>
        ) : (
          <>
            <Text className='redeem-success-title'>兑换成功</Text>
            <Text className='redeem-success-sub'>您已获得1张DIY手机壳兑换券</Text>

            <View className='redeem-success-card'>
              <Image className='redeem-success-phone' src={CouponPhoneIcon} />
              <View className='redeem-success-info'>
                <Text className='redeem-success-name'>手机壳兑换券(磁吸款)</Text>
                <Text className='redeem-success-desc'>可用于兑换1个磁吸款DIY手机壳</Text>
                <Text className='redeem-success-expire'>有效期至2026.12.31</Text>
              </View>
            </View>

            <View className='redeem-success-actions'>
              <View className='redeem-btn redeem-btn--outline' onClick={onViewCoupons}>
                <Text className='redeem-btn-text'>查看</Text>
              </View>
              <View className='redeem-btn redeem-btn--primary' onClick={onUseCoupon}>
                <Text className='redeem-btn-text'>去使用</Text>
              </View>
            </View>
          </>
        )}
      </View>
    </View>
  );
}
