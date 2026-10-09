import { View, Text, Image } from '@tarojs/components';
import IconEditWarn from '@/assets/edit/icon_edit_warn.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import './index.scss';

interface ConfirmDialogProps {
  visible: boolean;
  /** 标题（✕ 左侧，warn 图标右边） */
  title: string;
  /** 正文一句话说明 */
  content: string;
  /** 左按钮文案，默认「取消」 */
  cancelText?: string;
  /** 右按钮文案，默认「确认」 */
  confirmText?: string;
  /** ✕ / 左按钮：关掉弹窗，不继续 */
  onClose: () => void;
  /** 右按钮：继续 */
  onConfirm: () => void;
}

/**
 * 通用**确认弹窗**（`icon_edit_warn` + 标题 + ✕ + 一句话 + 「取消 / 确认」）
 *
 * 用户 2026-10-09："删除弹层样式跟编辑页面的缺失前景图的弹窗一样的，可以提出来公共弹窗组件，
 * 因为别的页面还有这样的弹窗" —— 所以从「前景图缺失」那份抽出来，样式沿用同一套（尺寸/颜色不再按设计图量）。
 *
 * ⚠️ **只有两个按钮**（左 / 右），**按钮文案是内容、不是开关**：默认「取消 / 确认」，
 * 需要别的词就传 `cancelText` / `confirmText`（例如首页「意外退出」用的是「忽略 / 重新打开」）。
 * 单按钮之类**行为**上的变体不要在这里加。
 *
 * ⚠️ **点遮罩不关闭**：出口只有 ✕ / 左按钮 / 右按钮（确认类弹窗，避免误触把手势一起吃掉）。
 */
export default function ConfirmDialog({
  visible,
  title,
  content,
  cancelText = '取消',
  confirmText = '确认',
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  if (!visible) return null;

  return (
    <View className='confirm-dialog-mask' data-role='ui' catchMove>
      <View className='confirm-dialog'>
        <View className='confirm-dialog-head'>
          <Image className='confirm-dialog-warn' src={IconEditWarn} />
          <Text className='confirm-dialog-title'>{title}</Text>
          <Image className='confirm-dialog-close' src={IconEditX} onClick={onClose} />
        </View>

        <Text className='confirm-dialog-text'>{content}</Text>

        <View className='confirm-dialog-actions'>
          <View className='confirm-dialog-btn' data-role='ui' onClick={onClose}>
            <Text className='confirm-dialog-btn-text'>{cancelText}</Text>
          </View>
          <View
            className='confirm-dialog-btn confirm-dialog-btn--primary'
            data-role='ui'
            onClick={onConfirm}
          >
            <Text className='confirm-dialog-btn-text'>{confirmText}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
