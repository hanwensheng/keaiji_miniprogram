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
  /**
   * 是否显示左（取消）按钮，默认 `true`。
   * 传 `false` = **只读告知型**弹窗（用户 2026-10-10 的预览页「图片版权免责声明」），
   * 按钮行只剩右侧那个黑色确认按钮（仍靠右）。
   */
  showCancel?: boolean;
  /**
   * 是否显示右上角 ✕，默认 `true`。
   * 传 `false` = 不留"右上角随手关掉"这个出口（同上那个免责声明弹窗，用户 2026-10-10：
   * "不要右上角的关闭符号"）—— 出口只剩按钮。
   */
  showClose?: boolean;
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
 * ⚠️ **按钮最多两个**（左 / 右），**按钮文案是内容、不是开关**：默认「取消 / 确认」，
 * 需要别的词就传 `cancelText` / `confirmText`（例如首页「意外退出」用的是「忽略 / 重新打开」）。
 *
 * ⚠️ **行为开关只有两个**，都是 2026-10-10 为预览页那个「只读告知型」弹窗加的：
 * `showCancel={false}`（去掉左按钮）、`showClose={false}`（去掉右上角 ✕）—— 两个都关掉时
 * **唯一出口就是那个黑色确认按钮**。除这两个布尔以外别再往这里加行为开关，要别的形态就新写组件。
 *
 * ⚠️ **点遮罩不关闭**：出口只有 ✕ / 左按钮 / 右按钮（确认类弹窗，避免误触把手势一起吃掉）。
 */
export default function ConfirmDialog({
  visible,
  title,
  content,
  cancelText = '取消',
  showCancel = true,
  showClose = true,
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
          {showClose && (
            <Image className='confirm-dialog-close' src={IconEditX} onClick={onClose} />
          )}
        </View>

        <Text className='confirm-dialog-text'>{content}</Text>

        <View className='confirm-dialog-actions'>
          {showCancel && (
            <View className='confirm-dialog-btn' data-role='ui' onClick={onClose}>
              <Text className='confirm-dialog-btn-text'>{cancelText}</Text>
            </View>
          )}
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
