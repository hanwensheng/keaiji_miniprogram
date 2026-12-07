export default {
  pages: ['pages/index/index', 'pages/mine/index'],
  subPackages: [
    {
      root: 'pages-sub',
      name: 'pages-sub',
      /*
       * ⚠️ 2026-11-05 清理老项目，已删除的页面：
       * - `editor` / `editor-crop` / `order-confirm` / `my-orders` / `order-detail` /
       *   `logistics-detail`（新流程对应 `editor-new` / `order-confirm-new` /
       *   `my-orders-new` / `order-detail-new`，物流已并入订单详情）
       * - `product-details`（商品详情：360° 图 + 3D 模型，无任何入口）
       * - `edit-profile`（编辑资料：老占位页，全假数据、无入口）
       */
      pages: [
        'editor-new/index',
        'cutout-purchase/index',
        'cutout-recharge-records/index',
        'order-confirm-new/index',
        'my-orders-new/index',
        'order-detail-new/index',
        'customer-service/index',
        'merchant-center/index',
        'merchant-income/index',
        'merchant-pricing/index',
        'address/index',
        'add-address/index',
        'my-coupons/index',
        'draft/index',
        'model-3d/index',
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
