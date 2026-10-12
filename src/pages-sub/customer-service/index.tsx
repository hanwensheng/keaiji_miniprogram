import { useState } from 'react';
import { View, Image, Text } from '@tarojs/components';
import Taro, { ENV_TYPE } from '@tarojs/taro';
import BasePage from '@/components/base-page';
import KfCodeImage from '@/assets/images/kf_code.png';
import './index.scss';

/** 客服联系方式（用户 2026-10-12 的文案） */
const HOTLINE = '18740006374';
const EMAIL = 'xkai@xxx.com';

/**
 * ⚠️ **底部那两行联系信息先隐藏**（用户 2026-10-12，原话"底部联系信息先隐藏吧"）。
 * 代码全部留着，要放出来把这个常量改成 `true` 即可（号码一露出来就能点，抽屉那段一直留着）。
 * 标注 `boolean` 类型，避免 TS 把 `SHOW_CONTACT && ...` 那段判成 unreachable。
 */
const SHOW_CONTACT_INFO: boolean = false;

export default function CustomerServicePage() {
  /** 号码底部抽屉（点号码弹出「呼叫 / 复制号码」——用户 2026-10-12 要的微信那种抽屉） */
  const [sheetVisible, setSheetVisible] = useState(false);

  /** 底部安全区（iPhone 的 home indicator）；BasePage 也是用 `safeArea` 手算的 */
  const [safeAreaBottom] = useState(() => {
    const info = Taro.getSystemInfoSync();
    if (Taro.getEnv() !== ENV_TYPE.WEAPP || !info.safeArea) return 0;
    const inset = info.screenHeight - info.safeArea.bottom;
    return inset > 0 ? inset : 0;
  });

  /**
   * 「呼叫」= `Taro.makePhoneCall`（即 `wx.makePhoneCall`），调起系统那套「呼叫 / 取消」弹窗。
   * ⚠️ 它只吃**纯数字**，所以先剥掉非数字字符。
   * ⚠️ 用户点「取消」会 reject（`makePhoneCall:fail cancel`）—— 正常操作，静默掉不出提示。
   * ⚠️ **开发者工具里不会真弹窗**（模拟器没有拨号能力），要真机才看得到，别在工具里判断"没生效"。
   */
  const handleCall = () => {
    setSheetVisible(false);
    Taro.makePhoneCall({ phoneNumber: HOTLINE.replace(/\D/g, '') }).catch(() => {});
  };

  /** 「复制号码」（口径同项目其它复制处：`success` 里自己 toast） */
  const handleCopy = () => {
    setSheetVisible(false);
    Taro.setClipboardData({
      data: HOTLINE,
      success: () => Taro.showToast({ title: '号码已复制', icon: 'none' }),
    });
  };

  const closeSheet = () => setSheetVisible(false);

  return (
    <BasePage navTitle='联系客服'>
      <View className='flex justify-center pt-[130px]'>
        <View className='relative flex h-[263px] w-[263px] items-center justify-center rounded-[16px] bg-white'>
          <Image
            className='h-[188px] w-[188px]'
            src={KfCodeImage}
            mode='aspectFit'
            showMenuByLongpress
          />
        </View>
      </View>

      {/* ⚠️ 底部联系信息**先隐藏着**（用户 2026-10-12）—— 要放出来把顶部 `SHOW_CONTACT_INFO`
          改成 `true` 即可；下面这段就是原来的实现（距屏幕底部 100、两行间距 20、整体水平居中；
          文字 12px / 行高 16；**电话号码单独用 `#08F`**）
          ⚠️ 本页内容一屏放得下、不滚动，所以 `fixed` 就等于"页面底部往上 100" */}
      {SHOW_CONTACT_INFO && (
        <View className='fixed bottom-[100px] left-0 right-0 flex flex-col items-center'>
          {/* 「客服热线：」和号码拆成两个 Text（不是嵌套）—— 号码单独绑 onClick 当拨号入口，
              拆开也不会因为换行在冒号和号码之间多出一个空格 */}
          <View className='flex items-center'>
            <Text className='text-[12px] leading-[16px] text-black'>客服热线：</Text>
            <Text
              className='text-[12px] leading-[16px] text-[#08F]'
              onClick={() => setSheetVisible(true)}
            >
              {HOTLINE}
            </Text>
          </View>
          <Text className='mt-[20px] text-[12px] leading-[16px] text-black'>发送邮件：{EMAIL}</Text>
        </View>
      )}

      {/*
        号码底部抽屉（用户 2026-10-12）：点号码弹出「呼叫 / 复制号码 / 取消」。
        ⚠️ 显隐用内联 `display`（项目口径：最稳）；遮罩铺满全屏**四个方向分开写**
        （Tailwind 的 `inset-0` 在 wxss 里会被静默忽略，见 CLAUDE.md 9.5）。
      */}
      <View
        className='kf-mask'
        style={{ display: sheetVisible ? 'block' : 'none' }}
        catchMove
        onClick={closeSheet}
      >
        {/* `stopPropagation` 是必须的：不然点面板内部会冒泡到遮罩、直接关掉 */}
        <View
          className={`kf-sheet ${sheetVisible ? 'kf-sheet--visible' : ''}`}
          style={{ paddingBottom: `${8 + safeAreaBottom}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <View className='kf-sheet-group'>
            <View className='kf-sheet-item kf-sheet-item--primary' onClick={handleCall}>
              呼叫
            </View>
            <View className='kf-sheet-item' onClick={handleCopy}>
              复制号码
            </View>
          </View>
          <View className='kf-sheet-group kf-sheet-cancel' onClick={closeSheet}>
            <View className='kf-sheet-item kf-sheet-item--cancel'>取消</View>
          </View>
        </View>
      </View>
    </BasePage>
  );
}
