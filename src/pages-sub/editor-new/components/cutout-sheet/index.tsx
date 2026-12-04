import { View, Text, Image } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconCutoutVip from '@/assets/edit/icon_cutout_vip.svg';
import IconCutoutArrow from '@/assets/edit/icon_cutout_arrow.svg';
import './index.scss';

interface CutoutSheetProps {
  visible: boolean;
  /** 当前选中图片图层的图（抠图预览用；没有就不渲染图片） */
  imageSrc?: string;
  /** 剩余抠图次数（打开弹层时由父组件强制拉一次 /v1/appUser/find） */
  remainingCount: number;
  onClose: () => void;
  onStart: () => void;
  onRecharge: () => void;
}

/**
 * 抠图预览弹层（Figma「设计区 抠图c5-1 / c5-3」）
 *
 * 结构：标题 + 金色次数卡（无次数显示引导文案，有次数显示剩余次数）+ 335×335 预览区 + 开始抠图按钮。
 * 次数 > 0 时按钮高亮、文案「开始抠图（消耗1次）」；次数为 0 时按钮置灰不可点。
 * 遮罩 / 弹层壳沿用本项目底部弹层那一套：自绘遮罩（常驻 DOM、只切 display）+
 * NutUI Popup `overlay={false}` + `transition='none'`，滑入动画挂在自己的打开态类上。
 */
export default function CutoutSheet({
  visible,
  imageSrc,
  remainingCount,
  onClose,
  onStart,
  onRecharge,
}: CutoutSheetProps) {
  const hasCredits = remainingCount > 0;

  return (
    <View onClick={(e) => e.stopPropagation()}>
      {/* 自绘遮罩：不能用 `inset-0`（小程序 wxss 不认 inset 简写），四个方向分开写 */}
      <View
        className='fixed top-0 right-0 bottom-0 left-0'
        style={{
          zIndex: 1001,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: visible ? 'block' : 'none',
        }}
        onClick={onClose}
      />

      <Popup
        visible={visible}
        position='bottom'
        onClose={onClose}
        round
        overlay={false}
        transition='none'
        className={`cutout-sheet${visible ? ' cutout-sheet-visible' : ''}`}
        style={{ backgroundColor: '#ffffff' }}
        zIndex={1002}
      >
        <View className='cutout-sheet-header'>
          <Text className='cutout-sheet-title'>抠图</Text>
          <Image className='cutout-sheet-close' src={CloseIcon} onClick={onClose} />
        </View>

        {/* 次数卡：白底 + 金色描边，右上角一块模糊金色光晕 */}
        <View className='cutout-promo'>
          <View className='cutout-promo-glow' />
          <View className='cutout-promo-icon'>
            <Image className='cutout-promo-vip' src={IconCutoutVip} />
          </View>
          {hasCredits ? (
            <View className='cutout-promo-count'>
              <Text className='cutout-promo-count-label'>剩余抠图次数</Text>
              <Text className='cutout-promo-count-num'>{remainingCount}</Text>
              <Text className='cutout-promo-count-unit'>次</Text>
            </View>
          ) : (
            <View className='cutout-promo-empty'>
              <Text className='cutout-promo-empty-title'>轻松抠图 更便捷</Text>
              <Text className='cutout-promo-empty-sub'>开通即享-智能抠图权益</Text>
            </View>
          )}
          <View className='cutout-promo-btn' onClick={onRecharge}>
            <Text className='cutout-promo-btn-text'>立即充值</Text>
            <Image className='cutout-promo-btn-arrow' src={IconCutoutArrow} />
          </View>
        </View>

        {/* 预览区：335×335 居中展示原图，不裁切 */}
        <View className='cutout-preview'>
          {imageSrc ? (
            <Image className='cutout-preview-img' src={imageSrc} mode='aspectFit' />
          ) : null}
        </View>

        <View
          className={`cutout-start${hasCredits ? ' cutout-start--enabled' : ''}`}
          onClick={hasCredits ? onStart : undefined}
        >
          <Text className='cutout-start-text'>
            {hasCredits ? '开始抠图（消耗1次）' : '开始抠图'}
          </Text>
        </View>
      </Popup>
    </View>
  );
}
