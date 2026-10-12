import { useCallback } from 'react';
import Taro from '@tarojs/taro';
import { useAppStore } from '@/store';
import { userApi } from '@/api/modules/user';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { navigateToEditor } from '@/utils/editor';

/**
 * ⚠️ **临时开关**（用户 2026-10-12：微调完未登录态，要看已登录态长什么样）：
 * `true` = 不看 token、一律按「已登录」渲染，昵称 / ID 用设计图里那套假数据（头像走默认 `icon_avatar`）。
 * **看完就删掉这个开关 + 下面两行假数据**，把 hook 里那三行恢复成：
 * `const isLoggedIn = !!token` / `userInfo?.userName || '游客'` / `userInfo?.pkId ? \`id${userInfo.pkId}\` : ''`。
 */
const MOCK_LOGGED_IN: boolean = false;
/** 临时假数据：设计图上的昵称与 ID */
const MOCK_NAME = 'Ann Cullen';
const MOCK_USER_ID = 'id2728602_9931108';

/**
 * ⚠️ **临时开关**（用户 2026-10-12："我的页面 请先登录 拦截判断先关闭"）：
 * `true` = 未登录时点任何入口都**直接放行**（不再弹「请先登录」），方便登录接口没通时点进去看页面。
 * 要恢复拦截改成 `false` —— 两处入口都走 `ensureLoggedIn()`，改这一处就够。
 */
const SKIP_LOGIN_CHECK: boolean = true;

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
  // ⚠️ 这里的 `MOCK_LOGGED_IN` 是上面那个临时开关（看登录态样式用），看完删掉即可
  const isLoggedIn = MOCK_LOGGED_IN || !!token;

  const displayName = MOCK_LOGGED_IN ? MOCK_NAME : userInfo?.userName || '游客';

  /**
   * 昵称下面那行 ID（设计图：`id2728602_9931108`）。
   * ⚠️ 现在只拼得出 `pkId` 那一段，下划线后面那段（设计图里有）后端字段还没有 —— 等接口定了再补。
   */
  const userIdText = MOCK_LOGGED_IN ? MOCK_USER_ID : userInfo?.pkId ? `id${userInfo.pkId}` : '';

  /** 未登录拦截：返回 `true` = 放行（`SKIP_LOGIN_CHECK` 打开时一律放行） */
  const ensureLoggedIn = useCallback(() => {
    if (SKIP_LOGIN_CHECK || isLoggedIn) return true;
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
    userIdText,
    userInfo,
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
