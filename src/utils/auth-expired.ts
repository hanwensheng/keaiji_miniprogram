import Taro from '@tarojs/taro';
import { useAppStore } from '@/store';
import { rememberLoginReturn } from '@/utils/login-return';
import { LOGIN_PAGE_URL } from '@/utils/navigation';

/**
 * 登录态失效（token 过期 / 被 App 端登录顶掉 / 没有凭证）的统一处理
 *
 * 口径照 App（`keaiji_app/api/interceptors.ts` 的 `handleAuthExpired`）：**不弹确认弹窗**，
 * 清掉本地登录态 + 一句短提示 + **自动**把用户带到登录入口，全程不需要点按钮。
 *
 * ⚠️ 本项目的「登录页」就是未登录态的「我的」页（手机号授权按钮在那儿），所以"回登录"= `switchTab` 这页。
 * ⚠️ 失效时记下当前页面（`utils/login-return.ts`），登录成功后回到那一页 —— 用户可能正停在确认订单页，
 * 不回来的话这次编辑就白做了（同 App 的 `returnTo`）。
 *
 * 触发点只有一个：`api/request.ts` 收到 HTTP 401 / 业务码 `3003` / `3004` / `3005` / `401`。
 */

/** 用于比对当前页面栈顶（`getCurrentPages()` 给的 route 不带前导斜杠） */
const LOGIN_PAGE_ROUTE = LOGIN_PAGE_URL.replace(/^\//, '');

/** 登录态失效的业务码（与 App 同一套；`401` 是 HTTP / 业务层共用的那个） */
const AUTH_EXPIRED_CODES = ['401', '3003', '3004', '3005'];

/** 并发请求一起失效时，这么多毫秒内只处理一次（只跳一次、只提示一次） */
const DEDUPE_MS = 2000;

/**
 * 跳转的延迟
 *
 * `showToast` 与 `showLoading` 共用一个原生浮层：失效发生在请求的 `try` 里，紧接着 `finally`
 * 会 `hideLoading()`；各页面 `catch` 里还会再弹自己的 toast / 关自己的 loading。
 * 等这些收尾动作跑完再跳，避免"刚跳过去又被原页面的 hideLoading / toast 打断"。
 */
const DEFER_MS = 300;

/** 提示统一走这里（2000ms，纯文字） */
function showExpiredToast(message: string) {
  Taro.showToast({ title: message, icon: 'none', duration: 2000 });
}

/** 正在处理一次失效（防并发重复跳转 / 重复提示） */
let handling = false;

/** 这个业务码是不是"登录态失效" */
export function isAuthExpiredCode(code?: string | number | null): boolean {
  return AUTH_EXPIRED_CODES.includes(String(code ?? ''));
}

/** 当前页面是不是已经是登录入口（在「我的」页就不用再跳，清完登录态它自然变未登录态） */
function isOnLoginPage(): boolean {
  const stack = Taro.getCurrentPages() ?? [];
  return (stack[stack.length - 1]?.route ?? '') === LOGIN_PAGE_ROUTE;
}

/**
 * 处理登录态失效：记下去向 → 清登录态 → 提示 → 自动进登录入口
 *
 * @param message 提示文案；`3005`（压根没有凭证）传「请先登录」，token 过期用默认文案
 */
export function handleAuthExpired(message = '登录已过期，请重新登录') {
  if (handling) return;
  handling = true;
  setTimeout(() => {
    handling = false;
  }, DEFER_MS + DEDUPE_MS);

  // ⚠️ 必须在 `logout()` 之前记：要从 store 读"失效前是哪个账号"（换账号时不带回上一份设计）
  rememberLoginReturn();

  // 清登录态（**保留跨页用户数据**：用户可能正停在确认订单页，登录完要回来接着提交，不能白编辑）
  useAppStore.getState().logout({ keepUserData: true });

  setTimeout(() => {
    if (isOnLoginPage()) {
      showExpiredToast(message);
      return;
    }

    /**
     * ⚠️ **提示要等"跳过去之后"再弹**（2026-11-17 用户实测"啥都没弹就跳走了"）
     *
     * 在原页面弹的话，紧接着页面自己的 `Taro.hideLoading()`（与 toast 共用同一个原生浮层）
     * 会把它顶掉 —— 用户只看到页面被切走，不知道为什么。落地页是「我的」，
     * 目标页此时不会再有 loading 收尾，提示一定看得见。
     */
    // TabBar 页用 switchTab（会清掉分包页面栈）；极端情况下失败再 reLaunch 兜底
    Taro.switchTab({ url: LOGIN_PAGE_URL })
      .catch(() => Taro.reLaunch({ url: LOGIN_PAGE_URL }))
      .then(() => showExpiredToast(message))
      .catch(() => {});
  }, DEFER_MS);
}
