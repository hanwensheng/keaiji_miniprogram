import { useCallback, useEffect, useRef, useState } from 'react';
import Taro, { useDidShow } from '@tarojs/taro';
import { useAppStore } from '@/store';
import { userApi } from '@/api/modules/user';
import { useSpecDrawer, SPEC_DRAWER_OPEN_EVENT } from '@/hooks/useSpecDrawer';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { navigateToEditor } from '@/utils/editor';
import { loginByPhoneCode } from '@/utils/login';
import { restoreAfterLogin } from '@/utils/login-return';
import { syncCutoutCount, useCutoutCount } from '@/utils/cutout-session';

export function useMineLogic() {
  // 规格抽屉（TabBar 下标 1 = 我的；中间 add 按钮广播后由本页打开）
  const { specDrawerVisible, closeSpecDrawer } = useSpecDrawer(1);

  /** 兑换码弹窗显隐（点击「兑换码兑换」前需先校验登录） */
  const [redeemDialogVisible, setRedeemDialogVisible] = useState(false);
  const closeRedeemDialog = useCallback(() => setRedeemDialogVisible(false), []);

  /** 兑换成功弹窗点「查看」→ 关闭弹窗并跳转我的优惠券页 */
  const handleViewCoupons = useCallback(() => {
    closeRedeemDialog();
    Taro.navigateTo({ url: '/pages-sub/my-coupons/index' });
  }, [closeRedeemDialog]);

  /** 兑换成功弹窗点「去使用」→ 关闭弹窗并打开本页规格抽屉 */
  const handleUseRedeemedCoupon = useCallback(() => {
    closeRedeemDialog();
    Taro.eventCenter.trigger(SPEC_DRAWER_OPEN_EVENT, 1);
  }, [closeRedeemDialog]);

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
  const [isPromoter, setIsPromoter] = useState(false);
  const checkingPromoterRef = useRef(false);

  /** 抠图剩余次数（跨页内存态，来源 `GET /v1/appUser/find`，同 App）；> 0 时卡片显示「详情 + 剩余次数」 */
  const cutoutCount = useCutoutCount();
  const hasCutoutCredits = cutoutCount > 0;
  const awaitingCutoutPurchaseReturnRef = useRef(false);

  /** 登录态就绪后同步一次次数（退出 / 失效时 `syncCutoutCount` 内部会清零） */
  useEffect(() => {
    void syncCutoutCount();
  }, [token]);

  /** 抠图权益卡：进购买页（`source=mine`：支付成功留在购买页，不自动返回） */
  const handleOpenCutoutPurchase = useCallback(() => {
    awaitingCutoutPurchaseReturnRef.current = true;
    Taro.navigateTo({ url: '/pages-sub/cutout-purchase/index?source=mine' }).catch(() => {
      awaitingCutoutPurchaseReturnRef.current = false;
    });
  }, []);

  /**
   * 静默查询推广商户权限（`POST /isPromoter`），同时兼作登录态探活：
   * - 返回 `true` 才展示「商户中心」入口；
   * - 该接口走后端 token 鉴权，若本机 token 被 App 端登录顶掉（401 / 3003 / 3004 / 3005），
   *   `api/request.ts` 拦截器会统一触发 `handleAuthExpired()` 清登录态并切回未登录 UI
   *   （替代原 `GET /getUserInfo` 探活，避免进页并发发两个接口）；
   * - 网络异常不处理（仅吞掉 reject，不清登录态也不闪掉已有入口状态）。
   */
  const fetchPromoterStatus = useCallback(() => {
    const reqToken = useAppStore.getState().token;
    if (!reqToken) {
      setIsPromoter(false);
      return;
    }
    if (checkingPromoterRef.current) return;
    checkingPromoterRef.current = true;
    userApi
      .isPromoter()
      .then((res) => {
        if (useAppStore.getState().token !== reqToken) return;
        setIsPromoter(!!res);
      })
      .catch(() => {
        // token 失效由拦截器清 token → 上方 effect 自动重置 isPromoter；纯网络异常保持原态不误隐藏
      })
      .finally(() => {
        checkingPromoterRef.current = false;
      });
  }, []);

  /** 登录态变化（如在本页完成登录/退出登录）立即同步商户中心权限与弹窗状态 */
  useEffect(() => {
    if (!token) {
      setIsPromoter(false);
      setRedeemDialogVisible(false);
      return;
    }
    fetchPromoterStatus();
  }, [token, fetchPromoterStatus]);

  const displayName = userInfo?.userName || '游客';

  /** 昵称下面那行 ID（用户 2026-10-28：只有 `pkId` 这一段，没有下划线后那部分） */
  const userIdText = userInfo?.pkId ? `id${userInfo.pkId}` : '';

  /**
   * 每次回到本页静默调一次 `/isPromoter`（已通过 `checkingPromoterRef` 防首次挂载并发重复）：
   * 实时感知商户权限变化 + 检测本机 token 是否被 App 端顶掉。
   * ⚠️ 读 store 而不是闭包里的 `token`：`useDidShow` 的回调只注册一次，闭包会拿到首帧的值。
   */
  useDidShow(() => {
    if (!useAppStore.getState().token) {
      setIsPromoter(false);
      return;
    }
    fetchPromoterStatus();
    // 平时走缓存（不重复请求），仅从购买页返回或尚未同步过时请求（对齐 App）
    const returnedFromPurchase = awaitingCutoutPurchaseReturnRef.current;
    awaitingCutoutPurchaseReturnRef.current = false;
    void syncCutoutCount(returnedFromPurchase ? { force: true } : undefined);
  });

  /** 未登录拦截：返回 `true` = 放行 */
  const ensureLoggedIn = useCallback(() => {
    if (isLoggedIn) return true;
    Taro.showToast({ title: '请先登录', icon: 'none' });
    return false;
  }, [isLoggedIn]);

  const openRedeemDialog = useCallback(() => {
    if (!ensureLoggedIn()) return;
    setRedeemDialogVisible(true);
  }, [ensureLoggedIn]);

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
      case 'coupons':
        Taro.navigateTo({ url: '/pages-sub/my-coupons/index' });
        break;
      case 'order':
        Taro.navigateTo({ url: '/pages-sub/my-orders-new/index' });
        break;
      case 'service':
        Taro.navigateTo({ url: '/pages-sub/customer-service/index' });
        break;
      case 'merchant':
        Taro.navigateTo({ url: '/pages-sub/merchant-center/index' });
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
    isPromoter,
    displayName,
    userIdText,
    cutoutCount,
    hasCutoutCredits,
    handleOpenCutoutPurchase,
    handleMenuClick,
    handleOrderEntry,
    handleLogin,
    handleLogout,
    specDrawerVisible,
    closeSpecDrawer,
    handleSpecConfirm,
    redeemDialogVisible,
    openRedeemDialog,
    closeRedeemDialog,
    handleViewCoupons,
    handleUseRedeemedCoupon,
  };
}
