import { View, Text, Image } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
// TODO: 接口恢复后取消注释（登录判断相关 import，Button 也需从 @tarojs/components 引入）
// import { Button } from '@tarojs/components';
// import { useCallback } from 'react';
// import Taro from '@tarojs/taro';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
// import { useAppStore } from '@/store';
// import { userApi } from '@/api/modules/user';

import './index.scss';

/**
 * ⚠️ 临时改动：登录判断已注释（接口不通），先让「去制作」直接走回调。
 * 接口恢复后，搜索本文件的 `TODO: 接口恢复后取消注释`，把注释掉的代码恢复即可。
 */

/** 规格数据（编辑器 /pages-sub/editor 也在复用该类型） */
export interface SelectedSpec {
  id: string;
  name: string;
  price: number;
  quantity: number;
  intro: string;
}

interface SpecSelectPopupProps {
  visible: boolean;
  onClose: () => void;
  /**
   * 点击「去制作」时触发，把选中的规格交给调用方
   * （首页据此跳编辑器、编辑器页据此新增一个规格）
   */
  onConfirm?: (selectedItems: SelectedSpec[]) => void;
}

/** 抽屉内容待重写，暂时没有可选规格，先传空数组 */
const EMPTY_SPECS: SelectedSpec[] = [];

/**
 * 规格抽屉
 *
 * 当前只保留：弹层外壳 + 底部「去制作」按钮，内容待重写。
 *
 * 登录判断逻辑（临时注释）：
 * - 未登录：点「去制作」弹出微信手机号授权，登录成功后继续执行 onConfirm
 * - 已登录：点「去制作」直接执行 onConfirm
 */
export default function SpecSelectPopup({ visible, onClose, onConfirm }: SpecSelectPopupProps) {
  // TODO: 接口恢复后取消注释（登录判断）
  // const token = useAppStore((s) => s.token);
  // const setToken = useAppStore((s) => s.setToken);
  // const setUserInfo = useAppStore((s) => s.setUserInfo);
  // const isLoggedIn = !!token;

  // TODO: 接口恢复后取消注释（微信手机号登录）
  // /** 微信手机号登录：登录成功后继续后续流程 */
  // const handleLogin = useCallback(
  //   async (e: any) => {
  //     if (process.env.TARO_ENV !== 'weapp') {
  //       Taro.showToast({ title: '请使用微信小程序登录', icon: 'none' });
  //       return;
  //     }
  //
  //     if (e.detail.errMsg !== 'getPhoneNumber:ok') {
  //       Taro.showToast({ title: '您已拒绝授权', icon: 'none' });
  //       return;
  //     }
  //
  //     const phoneCode = e.detail.code;
  //     Taro.showLoading({ title: '登录中...' });
  //
  //     try {
  //       const loginRes = await Taro.login();
  //       const res = await userApi.miniProgramLogin({
  //         loginCode: loginRes.code,
  //         phoneCode,
  //       });
  //
  //       if (res.token) {
  //         Taro.setStorageSync('token', res.token);
  //         Taro.setStorageSync('userInfo', JSON.stringify(res));
  //         setToken(res.token);
  //         setUserInfo(res);
  //         // TODO: 抽屉内容重写后换成真实选中的规格
  //         onConfirm?.(EMPTY_SPECS);
  //       } else {
  //         Taro.showToast({ title: '登录失败', icon: 'none' });
  //       }
  //     } catch {
  //       Taro.showToast({ title: '登录失败，请重试', icon: 'none' });
  //     } finally {
  //       Taro.hideLoading();
  //     }
  //   },
  //   [onConfirm, setToken, setUserInfo],
  // );

  const handleConfirm = () => {
    // TODO: 接口恢复后取消注释（未登录直接返回，由下面的 getPhoneNumber 按钮接管）
    // if (!isLoggedIn) return;
    // TODO: 抽屉内容重写后换成真实选中的规格
    onConfirm?.(EMPTY_SPECS);
  };

  return (
    <>
      {/* 自定义遮罩：始终存在于 DOM 中，仅通过 opacity 控制显示/隐藏，避免 DOM 增删导致的闪烁 */}
      <View
        className='fixed inset-0'
        style={{
          zIndex: 1001,
          backgroundColor: 'rgba(0,0,0,0.5)',
          opacity: visible ? 1 : 0,
          pointerEvents: visible ? 'auto' : 'none',
          transition: 'opacity 0.3s',
        }}
        onClick={onClose}
      />
      <Popup
        visible={visible}
        position='bottom'
        onClose={onClose}
        round
        closeable
        overlay={false}
        closeIcon={<Image src={CloseIcon} className='h-[16px] w-[16px]' />}
        className={`spec-select-popup${visible ? ' spec-select-popup-visible' : ''}`}
        style={{ backgroundColor: '#F2F2F2' }}
        zIndex={1002}
      >
        {/* TODO: 抽屉内容待重写（原商品规格列表、价格、步进器、促销文案、查看详情均在此区域） */}

        {/* 去制作：点击直接回调 */}
        <View className='spec-popup-footer'>
          <View
            className='flex h-[56px] w-[310px] items-center justify-center rounded-full bg-[#1c1c1e]'
            onClick={handleConfirm}
          >
            <Text className='text-base text-white'>去制作</Text>
          </View>
          {/* TODO: 接口恢复后取消注释（未登录时渲染 getPhoneNumber 按钮走微信手机号登录）
          {isLoggedIn ? (
            <View
              className='flex h-[56px] w-[310px] items-center justify-center rounded-full bg-[#1c1c1e]'
              onClick={handleConfirm}
            >
              <Text className='text-base text-white'>去制作</Text>
            </View>
          ) : (
            <Button
              className='flex h-[56px] w-[310px] items-center justify-center rounded-full bg-[#1c1c1e] !border-none !p-0'
              openType='getPhoneNumber'
              onGetPhoneNumber={handleLogin}
            >
              <Text className='text-base text-white'>去制作</Text>
            </Button>
          )}
          */}
        </View>
      </Popup>
    </>
  );
}
