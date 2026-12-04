import { useEffect, useState } from 'react';
import { Image, Text, View } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconCutoutFailed from '@/assets/edit/icon_cutout_failed.svg';
import IconCutoutLoading from '@/assets/edit/icon_cutout_loading.svg';
import IconCutoutSuccess from '@/assets/edit/icon_cutout_success.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import './index.scss';

export type CutoutResultStatus = 'processing' | 'success' | 'failure';

interface CutoutResultSheetProps {
  visible: boolean;
  status?: CutoutResultStatus;
  sourceSrc?: string;
  resultSrc?: string;
  message?: string;
  remainingCount: number;
  onClose: () => void;
  onConfirm: () => void;
}

interface CachedResult {
  status: CutoutResultStatus;
  sourceSrc: string;
  resultSrc?: string;
  message?: string;
}

/**
 * 抠图结果弹层（Figma「设计区 抠图c5-4 / c5-5」，交互对齐 App `DiySelectedImageCutoutDialog`）
 *
 * - 常驻挂载，仅靠 `visible` 显隐，并用 `cached` 保存最近一次状态，避免收起瞬间闪现失败态
 * - 展示处理中（标题 + 原图 + 旋转图标 + 抠图中...）、成功（棋盘格透明底 + 扣次提示 + 双环 ✕ / ✓）、失败态
 */
export default function CutoutResultSheet({
  visible,
  status,
  sourceSrc,
  resultSrc,
  message,
  remainingCount,
  onClose,
  onConfirm,
}: CutoutResultSheetProps) {
  const [cached, setCached] = useState<CachedResult | null>(null);

  useEffect(() => {
    if (visible && status && sourceSrc) {
      setCached({ status, sourceSrc, resultSrc, message });
    }
  }, [visible, status, sourceSrc, resultSrc, message]);

  const activeStatus = status ?? cached?.status ?? 'processing';
  const activeSource = sourceSrc ?? cached?.sourceSrc ?? '';
  const activeResult = resultSrc ?? cached?.resultSrc;
  const activeMessage = message ?? cached?.message;

  const processing = activeStatus === 'processing';
  const success = activeStatus === 'success';
  const failure = activeStatus === 'failure';
  const previewSrc = success && activeResult ? activeResult : activeSource;
  const statusText = processing ? '抠图中...' : failure ? '抠图失败' : '抠图完成';

  return (
    <View onClick={(e) => e.stopPropagation()}>
      <View
        className='fixed top-0 right-0 bottom-0 left-0'
        style={{
          zIndex: 1003,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: visible ? 'block' : 'none',
        }}
        onClick={processing ? undefined : onClose}
      />
      <Popup
        visible={visible}
        position='bottom'
        onClose={processing ? undefined : onClose}
        round
        overlay={false}
        transition='none'
        className={`cutout-result-sheet${visible ? ' cutout-result-sheet--visible' : ''}`}
        style={{ backgroundColor: '#ffffff' }}
        zIndex={1004}
      >
        <View className='cutout-result-header'>
          <Text className='cutout-result-header-title'>抠图</Text>
          {!processing ? (
            <Image className='cutout-result-close' src={CloseIcon} onClick={onClose} />
          ) : null}
        </View>

        <View
          className={`cutout-result-preview${success ? ' cutout-result-preview--success' : ''}`}
        >
          {success ? <View className='cutout-result-checker' /> : null}
          {previewSrc ? (
            <Image className='cutout-result-image' src={previewSrc} mode='aspectFit' />
          ) : null}
        </View>

        <View className='cutout-result-status-row'>
          {processing ? (
            <Image className='cutout-result-loading-icon' src={IconCutoutLoading} />
          ) : success ? (
            <Image className='cutout-result-success-icon' src={IconCutoutSuccess} />
          ) : failure ? (
            <Image className='cutout-result-failed-icon' src={IconCutoutFailed} />
          ) : null}
          <Text className='cutout-result-status-text'>{statusText}</Text>
        </View>

        {success ? (
          <View className='cutout-result-tip'>
            <Text className='cutout-result-tip-line'>次数-1，剩余次数{remainingCount}</Text>
            <Text className='cutout-result-tip-line'>（抠图已完成，不使用本图次数不予归还）</Text>
          </View>
        ) : null}

        {failure && activeMessage ? (
          <Text className='cutout-result-message'>{activeMessage}</Text>
        ) : null}

        {!processing ? (
          <View className='cutout-result-actions'>
            <View className='cutout-result-action' onClick={onClose}>
              <View className='cutout-result-action-ring'>
                <Image className='cutout-result-icon' src={IconEditX} />
              </View>
            </View>
            {success ? (
              <View className='cutout-result-action' onClick={onConfirm}>
                <View className='cutout-result-action-ring'>
                  <Image className='cutout-result-icon' src={IconEditY} />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </Popup>
    </View>
  );
}
