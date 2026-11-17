import { useCallback } from 'react';
import Taro, { useDidShow } from '@tarojs/taro';
import { useAppStore } from '@/store';
import { userApi } from '@/api/modules/user';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { navigateToEditor } from '@/utils/editor';
import { loginByPhoneCode } from '@/utils/login';
import { restoreAfterLogin } from '@/utils/login-return';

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

  /**
   * 进本页静默校验一次 token 是否还有效（`GET /getUserInfo`，同 App 的 `loadAccountProfile`）
   *
   * 本机 token 会被 **App 端登录顶掉**：只判"token 存在"会出现"看着已登录、点订单才被踢"
   * （2026-11-17 用户反馈）。
   *
   * - 失效（401 / 3003 / 3004 / 3005）→ 拦截器统一 `handleAuthExpired()`：清登录态 + 提示，
   *   本页随即变未登录态（它本身就是登录入口，不用再跳）；
   * - **网络异常不处理**（拦截器只认那几个码，`catch` 只是吞掉 reject，不清登录态）。
   *
   * ⚠️ 读 store 而不是闭包里的 `token`：`useDidShow` 的回调只注册一次，闭包会拿到首帧的值。
   */
  useDidShow(() => {
    if (!useAppStore.getState().token) return;
    userApi.getUserInfo().catch(() => {});
  });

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

    const ok = await loginByPhoneCode(e.detail.code);
    // 登录成功且之前是「登录态失效被踢回来」的 → 回到当时那一页（如确认订单页），设计没丢
    if (ok) restoreAfterLogin();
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

  return {
    isLoggedIn,
    displayName,
    userIdText,
    handleMenuClick,
    handleOrderEntry,
    handleLogin,
    handleLogout,
    specDrawerVisible,
    closeSpecDrawer,
    handleSpecConfirm,
  };
}
