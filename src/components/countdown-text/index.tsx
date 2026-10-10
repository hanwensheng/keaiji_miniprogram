import { Text } from '@tarojs/components';
import './index.scss';

interface CountdownTextProps {
  /** 形如 `14:59`（位数固定，由 `utils/order-countdown.ts` 的 `formatCountdown` 产出） */
  text: string;
  /** 外层额外类名（宽度、颜色等由使用方给） */
  className?: string;
}

/**
 * 倒计时文本（订单列表 / 订单详情共用）
 *
 * ⚠️ **必须逐字符定宽**（用户 2026-10-10 反馈"倒计时本身还是会变动"）：比例字体下 `1` 比 `8` 窄，
 * 整段放在定宽容器里居中也会左右微动。字符宽度用 `em`，跟着字号自适应。
 * ⚠️ 外面那层容器**不要加 `overflow: hidden`** —— 非 visible 的 inline-block 基线会变成盒子底边，
 * 倒计时会被抬高，和「去支付」不在同一条基线上（同一天踩过的另一个坑）。
 */
export default function CountdownText({ text, className }: CountdownTextProps) {
  return (
    <Text className={`countdown-text ${className || ''}`}>
      {text.split('').map((char, index) => (
        <Text
          key={`${char}-${index}`}
          className={`countdown-text-char ${char === ':' ? 'countdown-text-char--colon' : ''}`}
        >
          {char}
        </Text>
      ))}
    </Text>
  );
}
