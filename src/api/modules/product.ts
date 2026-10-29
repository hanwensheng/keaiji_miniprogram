import { request } from '../request';

/** 商品（BizGoodsBeanVO） */
export interface BizGoods {
  pkId: string;
  width: string;
  height: string;
  price: number;
  intro: string;
  isShow: string;
  sellNum: string;
  sellNum2: string;
  leftC: string;
  topC: string;
  gmtCreate: string;
  gmtModified: string;
  goodsImg: string;
  modelLink3d: string;
  imgLinks: string[];
}

/** 产品详情（bizGoodsShow）图片详情项 */
export interface BizGoodsShowImg {
  pkId: string;
  /** 图片地址 */
  imgLink: string;
  /** 排序，值越小越靠前 */
  sort: string;
  gmtCreate: string;
  gmtModified: string;
}

/** 产品详情（bizGoodsShow）3D 模型项 */
export interface BizGoodsShowModel {
  pkId: string;
  /** 模型（glb）地址 */
  imgLink: string;
  /** 规格名，如 5.5*7cm */
  modelName: string;
  /** 排序，值越小越靠前 */
  sort: string;
  gmtCreate: string;
  gmtModified: string;
}

/** 产品详情数据：图片详情（固定展示） + 3D 模型（按 tab 切换） */
export interface BizGoodsShowData {
  imgList: BizGoodsShowImg[];
  modelList: BizGoodsShowModel[];
}

/** 热门套餐 */
export interface PackageItem {
  currentPrice: number;
  deliveryPrice: number;
  deliveryType: string;
  gmtCreate: string;
  gmtModified: string;
  isShow: string;
  merchantId: string;
  merchantName: string;
  originalPrice: number;
  packageImg: string;
  packageName: string;
  pkId: string;
  sellNum: string;
  sellNum2: string;
}

export interface PackageListData {
  list: PackageItem[];
  total: string;
}

/** 套餐内商品 */
export interface PackageGoodsItem {
  gmtCreate: string;
  gmtModified: string;
  height: string;
  intro: string;
  leftC: string;
  merchantPackageId: string;
  pkId: string;
  price: number;
  sort: string;
  topC: string;
  width: string;
  goodsImg: string;
}

/** 套餐详情（含商品列表） */
export interface PackageDetailData extends PackageItem {
  goodsList: PackageGoodsItem[];
}

export interface BizWord {
  content: string;
  gmtCreate: string;
  isShow: string;
  pkId: string;
}

export interface BizWordListData {
  list: BizWord[];
  total: string;
}

export interface BizTimeFont {
  fontLink: string;
  gmtCreate: string;
  isShow: string;
  pkId: number;
  timeImg: string;
}

/** 商户信息（含用户手机后四位） */
export interface BizMerchantInfo {
  pkId: number;
  merchantName: string;
  merchantAddress: string;
  merchantImg: string;
  merchantPhone: string;
  merchantLinkman: string;
  merchantQrcode: string;
  packageNum: number;
  status: number;
  userPhone: string;
  gmtCreate: string;
  isDelete: number;
  /** 定位展示图片列表（success 页三张装饰图） */
  imgList?: string[];
}

/** 热门设计作品 */
export interface BizPopularDesign {
  designImg: string;
  designName: string;
  designType: string;
  gmtCreate: string;
  gmtModified: string;
  height: string;
  isShow: string;
  pkId: string;
  showNum: string;
  sort: string;
  width: string;
}

export interface BizPopularDesignListData {
  list: BizPopularDesign[];
  total: string;
}

/** 效果预览（bizPrintEffect，首页轮播的数据源；字段按接口实测 2026-10-28） */
export interface BizPrintEffect {
  pkId: string;
  /** 效果名，如「双层图立体高级」 */
  effectName: string;
  /** 效果主图 */
  effectImg: string;
  /** 效果文案 */
  effectIntro: string;
  /** 3D 效果模型（glb） */
  effectLink3d: string;
  effectPrice: number;
  goodsGuidePrice: number;
  ringGuidePrice: number;
  /** 轮播图列表（首页取第一条的它） */
  imgLinks: string[];
  imgNum: string;
  /** 1 = 带磁环 */
  isRing: string;
  isShow: string;
  editAreaType: string;
  /** 机型模型（glb）列表 */
  modelLinks: string[];
  gmtCreate: string;
  gmtModified: string;
}

export const productApi = {
  /**
   * 首页「效果预览」轮播（`/v1/bizPrintEffect/findAllBySearch`）
   *
   * ⚠️ 首页**只用到第一条**（`data[0].imgLinks` 当轮播图，用户 2026-10-28）；
   * 其余字段（价格 / 3D 模型 / 编辑区类型…）暂未消费，先按接口原样声明。
   */
  getPrintEffects(params?: { pageNum?: number; pageSize?: number }) {
    return request<BizPrintEffect[]>({
      url: '/v1/bizPrintEffect/findAllBySearch',
      method: 'POST',
      data: { pageNum: 1, pageSize: 999, ...params },
      showLoading: false,
    });
  },

  /** 获取话语列表 */
  getWordList() {
    return request<BizWordListData>({
      url: '/v1/bizWord/findPageBySearch',
      method: 'POST',
      data: { isShow: 1, pageNum: 1, pageSize: 999 },
    });
  },

  /** 获取时间戳样式列表 */
  getTimeFontList() {
    return request<BizTimeFont[]>({
      url: '/v1/bizTimeFont/findAllBySearch',
      method: 'POST',
      data: { isShow: 1, pageNum: 1, pageSize: 999 },
    });
  },

  /**
   * 查询所有上架商品
   * @param params 查询条件
   * @param options 请求行为（用于取最新价时静默调用：不显示 loading、失败不弹窗）
   */
  getGoodsList(
    params?: { isShow?: number; pageNum?: number; pageSize?: number },
    options?: { showLoading?: boolean; showError?: boolean },
  ) {
    return request<BizGoods[]>({
      url: '/v1/bizGoods/findAllBySearch',
      method: 'POST',
      data: { isShow: 1, pageNum: 1, pageSize: 999, ...params },
      ...options,
    });
  },

  /**
   * 查询产品详情（图片详情 + 3D 模型）
   * @param params 查询条件
   * @param options 请求行为（不显示 loading 等）
   */
  getGoodsShow(
    params?: { pageNum?: number; pageSize?: number },
    options?: { showLoading?: boolean; showError?: boolean },
  ) {
    return request<BizGoodsShowData>({
      url: '/v1/bizGoodsShow/findAllBySearch',
      method: 'POST',
      data: { pageNum: 1, pageSize: 999, ...params },
      ...options,
    });
  },

  /** 获取热门套餐列表 */
  getPackageList(params?: {
    isShow?: string;
    merchantId?: string;
    pageNum?: number;
    pageSize?: number;
  }) {
    return request<PackageListData>({
      url: '/v1/bizMerchantPackage/findPageBySearch',
      method: 'POST',
      data: { isShow: '', merchantId: '', pageNum: 1, pageSize: 999, ...params },
    });
  },

  /** 根据id查询套餐详情与商品 */
  getPackageDetail(pkId: string) {
    return request<PackageDetailData>({
      url: `/v1/bizMerchantPackage/findById/${pkId}`,
    });
  },

  /** 查询商户信息与用户手机后四位 */
  getMerchantById(pkId: string | number) {
    return request<BizMerchantInfo>({
      url: `/v1/bizMerchant/findById/${pkId}`,
    });
  },

  /** 获取热门设计作品列表 */
  getPopularDesignList(params?: { pageNum?: number; pageSize?: number }) {
    return request<BizPopularDesignListData>({
      url: '/v1/bizPopularDesign/findPageBySearch',
      method: 'POST',
      data: { pageNum: 1, pageSize: 10, ...params },
    });
  },
};
