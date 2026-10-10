import { useCallback } from 'react';
import Taro from '@tarojs/taro';
import { useAppStore } from '@/store';
import { userApi } from '@/api/modules/user';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { navigateToEditor } from '@/utils/editor';

export function useMineLogic() {
  // 规格抽屉（TabBar 下标 1 = 我的；中间 add 按钮广播后由本页打开）
  const { specDrawerVisible, closeSpecDrawer } = useSpecDrawer(1);

  /** 抽屉「去制作」回调：关抽屉 → 进编辑页（与首页 handleConfirm 完全一致） */
  const handleSpecConfirm = useCallback(
    (selection: SpecSelection) => {
      closeSpecDrawer();
      navigateToEditor(selection);
    },
    [closeSpecDrawer],
  );

  const logout = useAppStore((s) => s.logout);
  const setToken = useAppStore((s) => s.setToken);
  const setUserInfo = useAppStore((s) => s.setUserInfo);
  const token = useAppStore((s) => s.token);
  const userInfo = useAppStore((s) => s.userInfo);
  const isLoggedIn = !!token;

  const displayName = userInfo?.userName || '游客';

  const navigateByType = useCallback((type: string) => {
    switch (type) {
      case 'address':
        Taro.navigateTo({ url: '/pages-sub/address/index' });
        break;
      case 'order':
        Taro.navigateTo({ url: '/pages-sub/my-orders-new/index' });
        break;
      case 'service':
        Taro.navigateTo({ url: '/pages-sub/customer-service/index' });
        break;
    }
  }, []);

  const handleMenuClick = useCallback(
    (type: string) => {
      if (!isLoggedIn) {
        Taro.showToast({ title: '请先登录', icon: 'none' });
        return;
      }
      navigateByType(type);
    },
    [isLoggedIn, navigateByType],
  );

  const handleLogin = useCallback(
    async (e: any) => {
      if (process.env.TARO_ENV !== 'weapp') {
        Taro.showToast({ title: '请使用微信小程序登录', icon: 'none' });
        return;
      }

      if (e.detail.errMsg !== 'getPhoneNumber:ok') {
        Taro.showToast({ title: '您已拒绝授权', icon: 'none' });
        return;
      }

      const phoneCode = e.detail.code;
      Taro.showLoading({ title: '登录中...' });

      try {
        const loginRes = await Taro.login();
        const res = await userApi.miniProgramLogin({
          loginCode: loginRes.code,
          phoneCode,
        });

        if (res.token) {
          Taro.setStorageSync('token', res.token);
          Taro.setStorageSync('userInfo', JSON.stringify(res));
          setToken(res.token);
          setUserInfo(res);
        } else {
          Taro.showToast({ title: '登录失败', icon: 'none' });
        }
      } catch {
        Taro.showToast({ title: '登录失败，请重试', icon: 'none' });
      } finally {
        Taro.hideLoading();
      }
    },
    [setToken, setUserInfo],
  );

  const handleLogout = useCallback(() => {
    Taro.showModal({
      title: '提示',
      content: '确定要退出登录吗？',
    }).then((res) => {
      if (res.confirm) {
        logout();
        Taro.switchTab({ url: '/pages/index/index' });
      }
    });
  }, [logout]);

  const handleEditProfile = useCallback(() => {
    Taro.navigateTo({ url: '/pages-sub/edit-profile/index' });
  }, []);

  return {
    isLoggedIn,
    displayName,
    userInfo,
    handleMenuClick,
    handleLogin,
    handleLogout,
    handleEditProfile,
    specDrawerVisible,
    closeSpecDrawer,
    handleSpecConfirm,
  };
}
