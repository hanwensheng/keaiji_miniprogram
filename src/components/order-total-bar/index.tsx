import type { CSSProperties } from 'react';
import { View, Text } from '@tarojs/components';

import './index.scss';

interface OrderTotalBarProps {
  /** 总计金额（商品金额 + 运费） */
  totalAmount: number;
  /** 点击「微信支付」 */
  onPay?: () => void;
  /** 按钮文案，默认「微信支付」（使用兑换券时传「立即支付」） */
  payText?: string;
  /** 禁用（提交中）：变淡且不响应点击，避免重复下单 */
  disabled?: boolean;
  /** 自定义类名（弹层里补布局差异用） */
  className?: string;
  style?: CSSProperties;
}

/**
 * 订单底部总计栏：「总计 ¥xx」+「微信支付」
 *
 * 只有这一种形态：标签固定「总计」、没有件数行 / 优惠明细入口、
 * 人民币符号固定比金额小一档（12px，见 scss 的 `.order-total-bar-symbol`）。
 * 需要别的形态就直接改这里，别再挂可选开关。
 */
export default function OrderTotalBar({
  totalAmount,
  onPay,
  payText = '微信支付',
  disabled,
  className = '',
  style,
}: OrderTotalBarProps) {
  return (
    <View className={`order-total-bar ${className}`} style={style}>
      <View className='order-total-bar-info'>
        <Text className='order-total-bar-label'>总计</Text>
        <Text className='order-total-bar-price'>
          {/* 「¥」单独一层：它比金额数字小一档（`.order-total-bar-symbol`，12px） */}
          <Text className='order-total-bar-symbol'>¥</Text> {totalAmount.toFixed(2)}
        </Text>
      </View>
      {onPay && (
        <View
          className={`order-total-bar-pay-btn${disabled ? ' order-total-bar-pay-btn--disabled' : ''}`}
          onClick={disabled ? undefined : onPay}
        >
          <Text className='order-total-bar-pay-text'>{payText}</Text>
        </View>
      )}
    </View>
  );
}
