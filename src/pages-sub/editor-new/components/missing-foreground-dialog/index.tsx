import { View, Text, Image } from '@tarojs/components';
import IconEditWarn from '@/assets/edit/icon_edit_warn.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import './index.scss';

interface MissingForegroundDialogProps {
  visible: boolean;
  /** ✕ / 「取消」：关掉弹窗，不继续 */
  onClose: () => void;
  /** 「确认」：允许前景图留空继续（提交制作还没做，调用方现在仍只给占位提示） */
  onConfirm: () => void;
}

/**
 * 「前景图缺失」确认弹窗（前景图场景里没有图层时点底部 ✓ 弹出来）
 *
 * ⚠️ **具体尺寸/颜色一律以 `index.scss` 为准**：初版是按用户 2026-10-08 给的设计图量的
 * （`tools/png-measure.mjs`，标尺 = 卡片宽 300），但**用户随后自己手调过**
 * （圆角 8、正文 `rgba(30,30,30,.5)` + 上下 margin、按钮 68×38 / 间距 16 / 3PX 描边、去掉 gap …），
 * 不要再按设计图量出来的旧值"纠正"回去（同 spec-drawer 那条惯例）。
 *
 * ⚠️ **点遮罩不关闭**：出口只有 ✕ / 取消 / 确认（确认类弹窗，避免误触把手势一起吃掉）。
 */
export default function MissingForegroundDialog({
  visible,
  onClose,
  onConfirm,
}: MissingForegroundDialogProps) {
  if (!visible) return null;

  return (
    <View className='missing-dialog-mask' data-role='ui' catchMove>
      <View className='missing-dialog'>
        <View className='missing-dialog-head'>
          <Image className='missing-dialog-warn' src={IconEditWarn} />
          <Text className='missing-dialog-title'>前景图缺失</Text>
          <Image className='missing-dialog-close' src={IconEditX} onClick={onClose} />
        </View>

        <Text className='missing-dialog-text'>您还没有上传前景图，确定提交制作吗?</Text>

        <View className='missing-dialog-actions'>
          <View className='missing-dialog-btn' data-role='ui' onClick={onClose}>
            <Text className='missing-dialog-btn-text'>取消</Text>
          </View>
          <View
            className='missing-dialog-btn missing-dialog-btn--primary'
            data-role='ui'
            onClick={onConfirm}
          >
            <Text className='missing-dialog-btn-text'>确认</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
