import { useMemo } from 'react';
import { View, Text, Image } from '@tarojs/components';
import Taro from '@tarojs/taro';
import IconSave from '@/assets/svgs/icon_save.svg';
import IconExit from '@/assets/svgs/icon_exit.svg';
import IconClose2 from '@/assets/svgs/icon_close2.svg';
import './index.scss';

interface ExitPopupProps {
  visible: boolean;
  /** 「保存草稿并退出」：存一条草稿（草稿箱进来的顶掉旧的）再返回 */
  onSaveAndExit: () => void;
  /** 「直接退出」：不存草稿直接返回（下次进来是空画布） */
  onDirectExit: () => void;
  /** 「取消」/ 点遮罩：留在编辑页继续画 */
  onCancel: () => void;
}

/**
 * 编辑页的**退出弹层**（用户 2026-10-09："点返回的时候拦截一下，参考老项目"）
 *
 * 老编辑页同款、样式照搬：全屏遮罩 + 导航栏下方一列 220 宽的 3 项
 * （保存草稿并退出 = 白底黑字；直接退出 / 取消 = 深底白字），三项都带 16px 图标。
 * 点遮罩 = 取消。
 */
export default function ExitPopup({
  visible,
  onSaveAndExit,
  onDirectExit,
  onCancel,
}: ExitPopupProps) {
  /**
   * 面板上沿 = 导航栏下沿 + 20（老页口径：状态栏高 + 胶囊高 + 上下间距 ×2，再 +20）
   *
   * 自绘导航栏拿不到它的高度，所以和 `base-nav-bar` 一样按胶囊按钮反推。
   */
  const top = useMemo(() => {
    const systemInfo = Taro.getSystemInfoSync();
    const statusBarHeight = systemInfo.statusBarHeight || 0;
    let menuButtonInfo: { top: number; height: number };
    try {
      menuButtonInfo = Taro.getMenuButtonBoundingClientRect();
    } catch {
      menuButtonInfo = { top: statusBarHeight + 4, height: 32 };
    }
    const gap = menuButtonInfo.top - statusBarHeight;
    return statusBarHeight + menuButtonInfo.height + gap * 2 + 20;
  }, []);

  if (!visible) return null;

  return (
    <View className='exit-popup-mask' onClick={onCancel} data-role='ui' catchMove>
      {/* 面板自身要吃掉点击，否则点「保存草稿并退出」会冒泡到遮罩变成「取消」 */}
      <View
        className='exit-popup-container'
        style={{ top: `${top}px` }}
        onClick={(e) => e.stopPropagation()}
      >
        <View className='exit-popup-item exit-popup-item--save' onClick={onSaveAndExit}>
          <Image className='exit-popup-icon' src={IconSave} />
          <Text className='exit-popup-text'>保存草稿并退出</Text>
        </View>
        <View className='exit-popup-item exit-popup-item--dark' onClick={onDirectExit}>
          <Image className='exit-popup-icon' src={IconExit} />
          <Text className='exit-popup-text'>直接退出</Text>
        </View>
        <View className='exit-popup-item exit-popup-item--dark' onClick={onCancel}>
          <Image className='exit-popup-icon' src={IconClose2} />
          <Text className='exit-popup-text'>取消</Text>
        </View>
      </View>
    </View>
  );
}
