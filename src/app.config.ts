export default {
  pages: ['pages/index/index', 'pages/mine/index'],
  subPackages: [
    {
      root: 'pages-sub',
      name: 'pages-sub',
      pages: [
        'editor/index',
        'editor-new/index',
        'editor-crop/index',
        'order-confirm/index',
        'order-confirm-new/index',
        'my-orders/index',
        'my-orders-new/index',
        'order-detail/index',
        'order-detail-new/index',
        'logistics-detail/index',
        'customer-service/index',
        'address/index',
        'add-address/index',
        'edit-profile/index',
        'draft/index',
        'product-details/index',
        'preview/index',
      ],
    },
  ],
  requiredPrivateInfos: ['chooseAddress'],
  lazyCodeLoading: 'requiredComponents',
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#fff',
    navigationBarTitleText: '刻爱记',
    navigationBarTextStyle: 'black',
    navigationStyle: 'custom',
  },
  tabBar: {
    custom: true,
    list: [
      { pagePath: 'pages/index/index', text: '首页' },
      { pagePath: 'pages/mine/index', text: '我的' },
    ],
  },
};
