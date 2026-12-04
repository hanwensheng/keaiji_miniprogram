import { request } from '../request';

interface MiniProgramLoginParams {
  loginCode: string;
  phoneCode: string;
}

interface MerchantPromoterBindParams {
  loginCode: string;
  phoneCode: string;
  merchantId: string;
}

export interface LoginResult {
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

export const userApi = {
  /**
   * **当前用户抠图权益**（`GET /v1/appUser/find`，与 App `userApi.find` 同一个接口）
   *
   * 抠图剩余次数 `remainingCount` 以这个接口为准；`GET /getUserInfo` 只用来校验登录态。
   */
  find() {
    return request<Record<string, any>>({
      url: '/v1/appUser/find',
      method: 'GET',
      showLoading: false,
      showError: false,
    });
  },

  /** 小程序手机号登录 */
  miniProgramLogin(params: MiniProgramLoginParams) {
    return request<LoginResult>({
      url: '/miniProgram/login',
      method: 'POST',
      data: `loginCode=${params.loginCode}&phoneCode=${params.phoneCode}`,
      header: { 'content-type': 'application/x-www-form-urlencoded' },
    });
  },

  /**
   * **当前登录用户信息**（`GET /getUserInfo`，与 App `authApi.getUserInfo` 同一个接口）
   *
   * 用途：在「我的」页静默探一次，确认本地 token 是否还有效 —— 本机 token 会被 App 端登录顶掉，
   * 只判"token 存在"会一直显示登录态，直到某个需要登录的接口才被踢（2026-11-17 用户反馈）。
   * 失效由 `api/request.ts` 的拦截器统一处理（清登录态 + 自动进登录入口）。
   */
  getUserInfo() {
    return request<Record<string, any>>({
      url: '/getUserInfo',
      method: 'GET',
      showLoading: false,
      showError: false,
    });
  },

  /** 退出登录（GET） */
  logOut() {
    return request<null>({
      url: '/logOut',
      method: 'GET',
      // 退出登录自己会清本地登录态、失败也不该弹"请先登录"，所以静默
      showLoading: false,
      showError: false,
    });
  },

  /** 推广员绑定商户 - 返回二维码 URL 字符串或 null（商户绑定成功） */
  merchantPromoterBind(params: MerchantPromoterBindParams) {
    return request<string | null>({
      url: '/miniProgram/bind',
      method: 'POST',
      data: `loginCode=${params.loginCode}&phoneCode=${params.phoneCode}&merchantId=${params.merchantId}`,
      header: { 'content-type': 'application/x-www-form-urlencoded' },
    });
  },

  /** 是否为推广商户（是否有商户中心权限） */
  isPromoter() {
    return request<boolean>({
      url: '/isPromoter',
      method: 'POST',
      showLoading: false,
      showError: false,
    });
  },
};
