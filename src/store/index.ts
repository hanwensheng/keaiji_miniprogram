import { create } from 'zustand';
import Taro from '@tarojs/taro';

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
  logout: () => void;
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
      const payload = {
        merchantId: ctx.merchantId,
        merchantPromoterId: ctx.merchantPromoterId || '',
        merchantPackageId: ctx.merchantPackageId || '1',
      };
      Taro.setStorageSync('merchantContext', JSON.stringify(payload));
      set(payload);
    }
  },
  isLoggedIn: () => !!get().token,
  logout: () => {
    Taro.removeStorageSync('token');
    Taro.removeStorageSync('userInfo');
    Taro.removeStorageSync('keaiji_drag_hint_shown');
    Taro.removeStorageSync('keaiji_single_draft');
    Taro.removeStorageSync('keaiji_package_draft');
    // ⚠️ `keaiji_editor_drafts`（草稿箱）**故意不清**（用户 2026-10-09："加个用户标识不就行了吗"）：
    // 草稿按账号隔离（每条带 `userId` = `userInfo.pkId`，见 `utils/design-draft.ts`），退出登录后
    // 草稿还在，但已经不是"当前账号"的了 —— 换账号进来看到的是空列表，同一账号再登录又都回来。
    // 这两个是**跨页缓存里的用户数据**，退出登录必须清（用户 2026-10-09）：
    // - `selectedAddress`：刚选的那个收货地址（含姓名/电话/详址）—— 不清的话，换账号进地址页
    //   / 确认订单页会把上一个人的地址带出来
    // - `designPreview`：最近一次提交的设计快照（`utils/design-preview.ts`），图层里还带着图片
    Taro.removeStorageSync('selectedAddress');
    Taro.removeStorageSync('designPreview');
    Taro.removeStorageSync('merchantContext');
    set({
      token: null,
      userInfo: null,
      merchantId: null,
      merchantPromoterId: null,
      merchantPackageId: null,
    });
  },
}));
