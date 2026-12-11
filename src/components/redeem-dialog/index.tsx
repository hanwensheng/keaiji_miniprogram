import { useEffect, useRef, useState } from 'react';
import { Image, Input, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import {
  SINGLE_LAYER_PRINT_EFFECT_NAME,
  exchangeVoucher,
  type VoucherItem,
} from '@/api/modules/voucher';
import { isAuthExpiredCode } from '@/utils/auth-expired';
import DialogCloseIcon from '@/assets/edit/icon_edit_x.svg';
import RedeemInputIcon from '@/assets/svgs/icon_redeem_input.svg';
import CouponPhoneIcon from '@/assets/svgs/icon_coupon_phone.svg';
import './index.scss';

const VOUCHER_CODE_MIN_LENGTH = 13;
const VOUCHER_CODE_MAX_LENGTH = 14;

interface RedeemDialogProps {
  visible: boolean;
  onClose: () => void;
  /** 兑换成功弹窗点「查看」→ 跳转我的优惠券页 */
  onViewCoupons: () => void;
  /** 兑换成功弹窗点「去使用」→ 关闭弹窗并打开规格抽屉 */
  onUseCoupon: () => void;
}

function readErrorMessage(err: unknown): string {
  const record = (err && typeof err === 'object' ? err : {}) as {
    msg?: unknown;
    message?: unknown;
  };
  if (typeof record.msg === 'string' && record.msg.trim()) return record.msg.trim();
  if (typeof record.message === 'string' && record.message.trim()) return record.message.trim();
  return '兑换失败，请稍后重试';
}

/**
 * 兑换码兑换弹窗（Figma「我的e1-2」9645:32195、「我的e1-3」9645:32395 &「我的e1-4」10567:51446）
 *
 * 两步流程：
 * 1. `input`：未输入时按钮禁用；输入后校验 13-14 位长度并调用 `/v1/ordVoucher/exchange/{voucherNo}`
 * 2. `success`：展示获得的兑换券详情；普通券提供「查看」与「去使用」，单层图工艺券提示前往 app 并提供「查看」与「确认」
 */
export default function RedeemDialog({
  visible,
  onClose,
  onViewCoupons,
  onUseCoupon,
}: RedeemDialogProps) {
  const [step, setStep] = useState<'input' | 'success'>('input');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [redeemedVoucher, setRedeemedVoucher] = useState<VoucherItem | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!visible) {
      requestIdRef.current += 1;
      setStep('input');
      setCode('');
      setSubmitting(false);
      setRedeemedVoucher(null);
    }
  }, [visible]);

  if (!visible) return null;

  const trimmedCode = code.trim();
  const isSubmitDisabled = !trimmedCode || submitting;
  const isSingleLayerVoucher = redeemedVoucher?.printEffectName === SINGLE_LAYER_PRINT_EFFECT_NAME;
  const redeemSuccessDesc = redeemedVoucher?.desc
    ? isSingleLayerVoucher
      ? `${redeemedVoucher.desc}（app款）`
      : redeemedVoucher.desc
    : '';

  const handleRedeem = async () => {
    if (isSubmitDisabled) return;

    if (
      trimmedCode.length < VOUCHER_CODE_MIN_LENGTH ||
      trimmedCode.length > VOUCHER_CODE_MAX_LENGTH
    ) {
      Taro.showToast({ title: '兑换码错误，请检查后重新输入', icon: 'none' });
      return;
    }

    const reqId = ++requestIdRef.current;
    setSubmitting(true);
    try {
      const voucher = await exchangeVoucher(trimmedCode);
      if (reqId !== requestIdRef.current) return;
      setRedeemedVoucher(voucher);
      setStep('success');
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      const errCode = (err as { code?: string | number | null } | null)?.code;
      if (isAuthExpiredCode(errCode)) {
        onClose();
        return;
      }
      Taro.showToast({ title: readErrorMessage(err), icon: 'none' });
    } finally {
      if (reqId === requestIdRef.current) {
        setSubmitting(false);
      }
    }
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
                maxlength={32}
                disabled={submitting}
                onInput={(e) => setCode(e.detail.value)}
                placeholder='请输入兑换码'
                placeholderClass='redeem-input-placeholder'
                confirmType='done'
                onConfirm={() => {
                  void handleRedeem();
                }}
              />
            </View>

            <View className='redeem-input-actions'>
              <View
                className={`redeem-btn redeem-btn--primary${isSubmitDisabled ? ' redeem-btn--disabled' : ''}`}
                onClick={isSubmitDisabled ? undefined : () => void handleRedeem()}
              >
                <Text className='redeem-btn-text'>{submitting ? '兑换中...' : '立即兑换'}</Text>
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
                <Text className='redeem-success-name'>
                  {redeemedVoucher?.dialogTitle || '手机壳兑换券'}
                </Text>
                {!!redeemSuccessDesc && (
                  <Text className='redeem-success-desc'>{redeemSuccessDesc}</Text>
                )}
                {!!redeemedVoucher?.expireText && (
                  <Text className='redeem-success-expire'>{redeemedVoucher.expireText}</Text>
                )}
              </View>
            </View>

            {isSingleLayerVoucher && (
              <View className='redeem-success-tip'>
                <Text className='redeem-success-tip-line'>该兑换券为app款</Text>
                <Text className='redeem-success-tip-line'>请前往「刻爱记」app使用</Text>
              </View>
            )}

            <View className='redeem-success-actions'>
              <View className='redeem-btn redeem-btn--outline' onClick={onViewCoupons}>
                <Text className='redeem-btn-text'>查看</Text>
              </View>
              <View
                className='redeem-btn redeem-btn--primary'
                onClick={isSingleLayerVoucher ? onClose : onUseCoupon}
              >
                <Text className='redeem-btn-text'>{isSingleLayerVoucher ? '确认' : '去使用'}</Text>
              </View>
            </View>
          </>
        )}
      </View>
    </View>
  );
}
