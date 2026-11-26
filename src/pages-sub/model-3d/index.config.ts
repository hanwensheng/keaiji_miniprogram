export default {
  // 这一页用**小程序原生导航栏**（全站默认是 `navigationStyle: 'custom'`，这里单独改回 default）：
  // 黑底 + 白字 + 白色返回箭头，标题「模型预览」（用户 2026-10-28）
  navigationStyle: 'default',
  navigationBarTitleText: '模型预览',
  navigationBarBackgroundColor: '#000000',
  navigationBarTextStyle: 'white',
  backgroundColor: '#000000',
  // xr-frame 原生组件（组件自身的 json 里声明了 `"renderer": "xr-frame"`）
  usingComponents: {
    'xr-model-viewer': './components/xr-model-viewer/index',
  },
};
