import Taro from '@tarojs/taro';

/**
 * **登录入口** = 未登录态的「我的」页（本项目没有独立登录页，手机号授权按钮在这页 / 规格抽屉里）
 *
 * 登录态失效（`utils/auth-expired.ts`）和登录后回跳（`utils/login-return.ts`）都以它为准。
 */
export const LOGIN_PAGE_URL = '/pages/mine/index';

/**
 * 跳转到指定页面（清掉除本页外的页面栈）
 *
 * 优先 `switchTab`（tabBar 页），失败兜底 `reLaunch` —— 所以**普通分包页也能传**：
 * `switchTab` 会先失败一次，再由 `reLaunch` 落地。
 */
function goPage(url: string) {
  Taro.switchTab({ url }).catch(() => {
    Taro.reLaunch({ url }).catch(() => {});
  });
}

/**
 * 返回上一页（页面栈只剩一层时去 `fallbackTab`）
 *
 * ⚠️ 外链 / 微信订单中心 path 直达、`reLaunch` 落地等场景下，页面栈里只有本页，
 * `navigateBack` 必然失败（`catch` 掉就变成"点了返回没反应"，页面退不出去）。
 * 所以这里**靠运行时页面栈深度判断**，不依赖路由参数 —— 同老项目 `utils/navigation`。
 *
 * 页面栈有上一页时行为与 `navigateBack` 完全一致，可以放心用它替换页面内的
 * `Taro.navigateBack().catch(() => {})`。
 *
 * @param fallbackTab 栈底时的去处，默认首页；填普通分包页也行（见 `goPage`）
 */
export function goBackOrTab(fallbackTab = '/pages/index/index') {
  const stack = Taro.getCurrentPages() ?? [];
  if (stack.length > 1) {
    Taro.navigateBack().catch(() => goPage(fallbackTab));
    return;
  }
  goPage(fallbackTab);
}
