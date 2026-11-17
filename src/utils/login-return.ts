import Taro from '@tarojs/taro';
import { useAppStore } from '@/store';
import { saveDesignDraft } from '@/utils/design-draft';
import { readDesignPreview, saveDesignPreview } from '@/utils/design-preview';
import { clearWorkingDesign } from '@/utils/design-working';
import { LOGIN_PAGE_URL } from '@/utils/navigation';

/**
 * 登录后回跳（照 App 的 `loginReturnTo` / `returnAfterLogin`，用户 2026-11-17）
 *
 * 场景：用户在小程序里编辑完点「微信支付」，这时才第一次走需要登录的接口 —— 如果 token 早被
 * **App 端登录顶掉**，接口回 `3005` / `401`，用户被自动踢到「我的」重新登录。
 * 不记录去向的话，登录完只能从首页重新走一遍，等于白编辑（App 没这个问题，它会 `replace` 回原页）。
 *
 * 做法：
 * - 失效时（`utils/auth-expired.ts`）把**当前页面的路径 + 参数**记在内存里（`rememberLoginReturn`）；
 * - 「我的」页登录成功后（`pages/mine` 的 `handleLogin`）调 `restoreAfterLogin()` 回到那一页；
 * - **只回一层、不补栈**（用户 2026-11-17 否掉了连跳三层的版本）：确认订单页带 `from=relogin`，
 *   它的返回键改成回首页；回跳前先存一份草稿，用户不付款也能从首页草稿箱接着改。
 *
 * ⚠️ 只放内存、不落 storage：小程序被杀掉就没了（设计本身已在草稿箱，不会真丢）。
 * ⚠️ 带 `userId`：如果重新登录的是**另一个账号**，丢弃上一份 `designPreview` / `selectedAddress`，
 * 不回跳（避免把上一个人的设计和地址带出来）。
 */

interface LoginReturnRecord {
  /** 失效时所在的页面（含查询串，如 `/pages-sub/order-detail-new/index?pkId=xxx`） */
  url: string;
  /** 失效前登录的账号（`userInfo.pkId`，可能为空：本来就没登录） */
  userId: string;
}

/** 当前待消费的"登录后回跳"记录（内存单例） */
let pending: LoginReturnRecord | null = null;

/** 正在回跳（防重复调用把页面垫出两套） */
let restoring = false;

/** TabBar 页面（只能用 `switchTab` 跳） */
const TAB_PAGE_ROUTES = ['pages/index/index', 'pages/mine/index'];

/** 确认订单页（回跳时先存一份草稿 + 打 `from=relogin` 标记，见 `restoreAfterLogin`） */
const ORDER_CONFIRM_ROUTE = 'pages-sub/order-confirm-new/index';

/** 当前页面栈顶的路径 + 参数（拿不到就返回空串） */
function readCurrentPageUrl(): string {
  try {
    const stack = Taro.getCurrentPages() ?? [];
    const page = stack[stack.length - 1] as
      { route?: string; options?: Record<string, unknown> } | undefined;
    const route = page?.route ?? '';
    if (!route) return '';

    // 参数优先取 Taro 的 router（`page.options` 是微信原生那份，个别场景可能没有）
    const params: Record<string, unknown> =
      (Taro.getCurrentInstance()?.router?.params as Record<string, unknown> | undefined) ??
      page?.options ??
      {};

    const query = Object.keys(params)
      .filter((key) => params[key] !== undefined && params[key] !== '')
      .map((key) => `${key}=${encodeURIComponent(String(params[key]))}`)
      .join('&');

    return `/${route}${query ? `?${query}` : ''}`;
  } catch {
    return '';
  }
}

/**
 * 记下"登录后要回到哪"（登录态失效时调，必须在 `logout()` **之前**调，才能读到当前账号 id）
 *
 * 已经在登录入口（「我的」）就不记 —— 没有可回的页面。
 */
export function rememberLoginReturn() {
  const url = readCurrentPageUrl();
  if (!url) return;

  const route = url.split('?')[0].replace(/^\//, '');
  if (route === LOGIN_PAGE_URL.replace(/^\//, '')) return;

  pending = { url, userId: useAppStore.getState().userInfo?.pkId ?? '' };
}

/** 丢掉待回跳记录（登录成功但没回去、或换了账号时清） */
export function clearLoginReturn() {
  pending = null;
}

/** 回跳时给确认订单页打的标记（查询串片段）：它的返回键要改成"回首页"（见 `order-confirm-new`） */
export const RELOGIN_RESTORE_QUERY = 'from=relogin';

/**
 * 登录成功后回到失效时那一页（「我的」页登录成功时调）
 *
 * - 没记录 / 记录的是 TabBar 页 → 不跳（TabBar 页要么就是首页，没必要）
 * - 记录的账号和刚登录的账号**不一致** → 丢掉上一份 `designPreview` / `selectedAddress`，不回跳
 * - 其余用 `navigateTo`（「我的」留在栈里，用户点返回还能回来；分包页也能直接进）
 *
 * ⚠️ **不补栈**（用户 2026-11-17 否掉了"垫回编辑页 → 预览页"的版本：连跳三层太不友好）。
 * 回跳只有一层，返回就回「我的」；为此确认订单页带 `from=relogin` 标记，**返回键改成回首页**
 * （首页有草稿入口，能接着改设计）。
 */
export function restoreAfterLogin() {
  // 防重复：授权回调万一触发两次，别把同一个页面叠两层
  if (restoring) return;

  const record = pending;
  clearLoginReturn();
  if (!record) return;

  restoring = true;
  setTimeout(() => {
    restoring = false;
  }, 2000);

  const currentUserId = useAppStore.getState().userInfo?.pkId ?? '';
  if (record.userId && currentUserId && record.userId !== currentUserId) {
    Taro.removeStorageSync('designPreview');
    Taro.removeStorageSync('selectedAddress');
    return;
  }

  const path = record.url.split('?')[0].replace(/^\//, '');
  if (TAB_PAGE_ROUTES.includes(path)) return;

  if (path === ORDER_CONFIRM_ROUTE) {
    /**
     * 回确认订单页之前**先落一份草稿**（用户 2026-11-17："草稿会默认保存吗"）
     *
     * 用户被踢回来时可能还没点过「微信支付」（比如进页面拉默认地址就 3005），那样草稿箱是空的；
     * 这时再返回首页就真没地方找设计了。这里存一份（`fromDraftId` 有值就是原地更新那条，
     * 不会越点越多），并把快照里的 `fromDraftId` 写回去 —— 之后正常下单还是更新这一条。
     */
    const design = readDesignPreview();
    if (design) {
      const draftId = saveDesignDraft(design, design.fromDraftId);
      if (draftId && draftId !== design.fromDraftId) {
        saveDesignPreview({ ...design, fromDraftId: draftId });
      }
      // 设计已经进草稿箱了 → 清掉"意外退出"的工作快照，别让首页再弹一次"继续编辑"
      clearWorkingDesign();
    }

    const url = record.url.includes('?')
      ? `${record.url}&${RELOGIN_RESTORE_QUERY}`
      : `${record.url}?${RELOGIN_RESTORE_QUERY}`;
    Taro.navigateTo({ url }).catch(() => {});
    return;
  }

  Taro.navigateTo({ url: record.url }).catch(() => {});
}
