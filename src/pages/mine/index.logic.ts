import { useCallback } from 'react';
import Taro from '@tarojs/taro';
import { useAppStore } from '@/store';
import { userApi } from '@/api/modules/user';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { navigateToEditor } from '@/utils/editor';
import { loginByPhoneCode } from '@/utils/login';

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
  const token = useAppStore((s) => s.token);
  const userInfo = useAppStore((s) => s.userInfo);
  const isLoggedIn = !!token;

  const displayName = userInfo?.userName || '游客';

  /** 昵称下面那行 ID（用户 2026-10-28：只有 `pkId` 这一段，没有下划线后那部分） */
  const userIdText = userInfo?.pkId ? `id${userInfo.pkId}` : '';

  /** 未登录拦截：返回 `true` = 放行 */
  const ensureLoggedIn = useCallback(() => {
    if (isLoggedIn) return true;
    Taro.showToast({ title: '请先登录', icon: 'none' });
    return false;
  }, [isLoggedIn]);

  /** 订单状态入口（设计图那 5 个小格子）→ 打开订单列表并选中对应 tab */
  const handleOrderEntry = useCallback(
    (tabKey: string) => {
      if (!ensureLoggedIn()) return;
      Taro.navigateTo({ url: `/pages-sub/my-orders-new/index?tab=${tabKey}` });
    },
    [ensureLoggedIn],
  );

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
      if (!ensureLoggedIn()) return;
      navigateByType(type);
    },
    [ensureLoggedIn, navigateByType],
  );

  const handleLogin = useCallback(async (e: any) => {
    if (process.env.TARO_ENV !== 'weapp') {
      Taro.showToast({ title: '请使用微信小程序登录', icon: 'none' });
      return;
    }

    if (e.detail.errMsg !== 'getPhoneNumber:ok') {
      Taro.showToast({ title: '您已拒绝授权', icon: 'none' });
      return;
    }

    await loginByPhoneCode(e.detail.code);
  }, []);

  /** 退出登录：二次确认 → 调 `/logOut` → 清本地登录态 → 回首页 */
  const handleLogout = useCallback(() => {
    Taro.showModal({
      title: '提示',
      content: '确定要退出登录吗？',
    }).then(async (res) => {
      if (!res.confirm) return;
      try {
        await userApi.logOut();
      } catch {
        // 接口失败也照常清本地登录态，否则用户会卡在退不出去的状态
      }
      logout();
      Taro.switchTab({ url: '/pages/index/index' });
    });
  }, [logout]);

  const handleEditProfile = useCallback(() => {
    Taro.navigateTo({ url: '/pages-sub/edit-profile/index' });
  }, []);

  return {
    isLoggedIn,
    displayName,
    userIdText,
    handleMenuClick,
    handleOrderEntry,
    handleLogin,
    handleLogout,
    handleEditProfile,
    specDrawerVisible,
    closeSpecDrawer,
    handleSpecConfirm,
  };
}
