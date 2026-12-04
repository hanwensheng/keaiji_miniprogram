import { create } from 'zustand';
import Taro from '@tarojs/taro';
import { resetCutoutSession } from '@/utils/cutout-session';

export interface UserInfo {
  accountType: number;
  douyinOpenId: string;
  gmtCreate: string;
  /** 后端返回的是**字符串**（19 位雪花 ID，转 number 会丢精度） */
  pkId: string;
  refreshToken: string;
  status: number;
  token: string;
  userImg: string;
  userName: string;
  userPhone: string;
  wechatOpenId: string;
}

interface AppState {
  isLoading: boolean;
  hasError: boolean;
  error: string | null;
  userInfo: UserInfo | null;
  token: string | null;
  /** 扫码进入时的商户上下文 */
  merchantId: string | null;
  merchantPromoterId: string | null;
  merchantPackageId: string | null;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  reset: () => void;
  setUserInfo: (info: UserInfo | null) => void;
  setToken: (token: string | null) => void;
  setMerchantContext: (
    ctx: { merchantId: string; merchantPromoterId?: string; merchantPackageId?: string } | null,
  ) => void;
  isLoggedIn: () => boolean;
  /**
   * 退出登录（清 token / userInfo / 商户上下文 / 跨页用户缓存）
   *
   * @param options.keepUserData 保留跨页用户数据（`designPreview` / `selectedAddress` / 商户上下文）——
   *   **只在"登录态被动失效"时用**：用户可能正在确认订单页，登录完还要接着提交，不能白编辑
   *   （见 `utils/auth-expired.ts`）。用户主动点「退出登录」不传，走原来的全清。
   */
  logout: (options?: { keepUserData?: boolean }) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  isLoading: false,
  hasError: false,
  error: null,
  userInfo: (() => {
    try {
      const str = Taro.getStorageSync('userInfo');
      return str ? JSON.parse(str) : null;
    } catch {
      return null;
    }
  })(),
  token: Taro.getStorageSync('token') || null,
  merchantId: (() => {
    try {
      const raw = Taro.getStorageSync('merchantContext');
      return raw ? JSON.parse(raw).merchantId : null;
    } catch {
      return null;
    }
  })(),
  merchantPromoterId: (() => {
    try {
      const raw = Taro.getStorageSync('merchantContext');
      return raw ? JSON.parse(raw).merchantPromoterId || null : null;
    } catch {
      return null;
    }
  })(),
  merchantPackageId: (() => {
    try {
      const raw = Taro.getStorageSync('merchantContext');
      return raw ? JSON.parse(raw).merchantPackageId || null : null;
    } catch {
      return null;
    }
  })(),
  setLoading: (loading: boolean) => set({ isLoading: loading }),
  setError: (error: string | null) => set({ hasError: !!error, error }),
  reset: () => set({ isLoading: false, hasError: false, error: null }),
  setUserInfo: (info: UserInfo | null) => set({ userInfo: info }),
  setToken: (token: string | null) => set({ token }),
  setMerchantContext: (ctx) => {
    if (ctx === null) {
      Taro.removeStorageSync('merchantContext');
      set({ merchantId: null, merchantPromoterId: null, merchantPackageId: null });
    } else {
      /**
       * storage **只写实际有值的字段**
       *
       * 扫码 `?scene=` 只带商户 id，之前会把 `merchantPromoterId: ''` / `merchantPackageId: '1'`
       * 也一起塞进去（2026-11-05 用户疑问）—— 那两个是**老项目套餐支付**的字段
       * （`bizMerchantOrder/saveAppend` 用，推广员 + 套餐），新 `ordOrder` 流程完全不用，
       * 存个默认值只会让人困惑。
       */
      const payload: {
        merchantId: string;
        merchantPromoterId?: string;
        merchantPackageId?: string;
      } = { merchantId: ctx.merchantId };

      if (ctx.merchantPromoterId) payload.merchantPromoterId = ctx.merchantPromoterId;
      if (ctx.merchantPackageId) payload.merchantPackageId = ctx.merchantPackageId;

      Taro.setStorageSync('merchantContext', JSON.stringify(payload));
      set({
        merchantId: ctx.merchantId,
        merchantPromoterId: ctx.merchantPromoterId || null,
        merchantPackageId: ctx.merchantPackageId || null,
      });
    }
  },
  isLoggedIn: () => !!get().token,
  logout: (options) => {
    Taro.removeStorageSync('token');
    Taro.removeStorageSync('userInfo');
    Taro.removeStorageSync('keaiji_drag_hint_shown');
    Taro.removeStorageSync('keaiji_single_draft');
    Taro.removeStorageSync('keaiji_package_draft');
    // ⚠️ `keaiji_editor_drafts`（草稿箱）**故意不清**（用户 2026-10-09："加个用户标识不就行了吗"）：
    // 草稿按账号隔离（每条带 `userId` = `userInfo.pkId`，见 `utils/design-draft.ts`），退出登录后
    // 草稿还在，但已经不是"当前账号"的了 —— 换账号进来看到的是空列表，同一账号再登录又都回来。
    // 这两个是**跨页缓存里的用户数据**，主动退出登录要清（用户 2026-10-09）：
    // - `selectedAddress`：刚选的那个收货地址（含姓名/电话/详址）—— 不清的话，换账号进地址页
    //   / 确认订单页会把上一个人的地址带出来
    // - `designPreview`：最近一次提交的设计快照（`utils/design-preview.ts`），图层里还带着图片
    // ⚠️ `designWorking`（「意外退出」的工作快照）**故意不清**（2026-11-10）：
    // 它同样带用户数据，但**靠 `userId` 过滤**（`utils/design-working.ts` 的 `readWorkingDesign`）——
    // 换账号进来读不到上一个人的快照，而原账号再登录还能接着做。
    // 不能在这里清：401 / 3005 会**自动** `logout()`（`utils/auth-expired.ts` 的 `handleAuthExpired`，
    // `ENABLE_LOGIN_GUARD = true`），那条路径可能正好发生在用户编辑到一半时 —— 清掉就等于
    // 把他还没保存的设计直接扔了。
    // ⚠️ **登录态被动失效**（`keepUserData: true`，用户 2026-11-17）连上面两个跨页缓存和商户上下文
    // 一起保留：失效时用户可能正停在确认订单页，登录完要直接回到那一页继续提交（见 `utils/login-return.ts`），
    // 清了他的设计就白编辑了。换账号的兜底在 `restoreAfterLogin` 里做（userId 不一致就丢弃）。
    /** 主动退出登录才清这两项（带用户数据的跨页缓存）与商户上下文 */
    const clearUserData = !options?.keepUserData;

    resetCutoutSession();

    if (clearUserData) {
      Taro.removeStorageSync('selectedAddress');
      Taro.removeStorageSync('designPreview');
      Taro.removeStorageSync('merchantContext');
    }
    set({
      token: null,
      userInfo: null,
      ...(clearUserData
        ? { merchantId: null, merchantPromoterId: null, merchantPackageId: null }
        : {}),
    });
  },
}));
