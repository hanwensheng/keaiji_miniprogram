export default {
  navigationBarTitleText: '我的订单',
  /**
   * ⚠️ **关掉页面级下拉刷新**（用户 2026-11-04 真机反馈）
   *
   * 页面用的是自定义导航栏（`BasePage`），而页面级下拉刷新的指示器固定在最顶部（状态栏位置），
   * 会被导航栏压住、只露一条缝。改成列表 `ScrollView` 自带的 `refresher-*`：
   * 指示器出现在滚动容器顶部（tab 栏下方），位置正确、样式还是原生的。
   */
  enablePullDownRefresh: false,
};
