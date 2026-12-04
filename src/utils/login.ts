import Taro from '@tarojs/taro';
import { userApi } from '@/api/modules/user';
import { useAppStore } from '@/store';
import { syncCutoutCount } from '@/utils/cutout-session';

/**
 * 微信手机号快速登录（规格抽屉的「去制作」与「我的」页的「立即登录」共用）
 *
 * 入参是 `<Button openType='getPhoneNumber'>` 回调里的 `e.detail.code`；内部再取 `Taro.login()`
 * 的 code 一起调 `/miniProgram/login`，成功后写 storage + store。
 * 返回 `true` = 登录成功，调用方可以**接着走原来的流程**（不打断用户）。
 */
export async function loginByPhoneCode(phoneCode: string): Promise<boolean> {
  Taro.showLoading({ title: '登录中...' });

  try {
    const loginRes = await Taro.login();
    const res = await userApi.miniProgramLogin({
      loginCode: loginRes.code,
      phoneCode,
    });

    if (!res.token) {
      Taro.showToast({ title: '登录失败', icon: 'none' });
      return false;
    }

    Taro.setStorageSync('token', res.token);
    Taro.setStorageSync('userInfo', JSON.stringify(res));
    const { setToken, setUserInfo } = useAppStore.getState();
    setToken(res.token);
    setUserInfo(res);
    // 登录后立刻同步抠图剩余次数（首页抽屉「去制作」和「我的」页登录共用本函数）
    void syncCutoutCount({ force: true });
    return true;
  } catch {
    Taro.showToast({ title: '登录失败，请重试', icon: 'none' });
    return false;
  } finally {
    Taro.hideLoading();
  }
}
