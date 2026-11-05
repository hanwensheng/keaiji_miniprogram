export default definePageConfig({
  navigationBarTitleText: '首页',
  navigationStyle: 'custom',
  /**
   * 分享开关（2026-11-05）
   *
   * ⚠️ 不配这两个，右上角「转发」是灰的 / 不出现，`useShareAppMessage` / `useShareTimeline`
   * 也**不会**被调用 —— 逻辑写在 `index.logic.ts` 里也没用（之前就是漏了这一步）。
   * `enableShareTimeline` 需要基础库 2.11.3+（项目 3.17.2 ✓）。
   */
  enableShareAppMessage: true,
  enableShareTimeline: true,
});
