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

/** 手机品牌（BizBrandBeanVO） */
export interface BizBrand {
  pkId: number;
  /** 品牌名称，如「华为」 */
  brandName: string;
  /** 品牌 logo */
  brandLogo: string;
  /** 排序 */
  sortNum: number;
  gmtCreate: string;
  gmtModified: string;
}

/** 型号的「手机壳底图」项（`BizModel.modelImgList` 的元素） */
export interface BizModelImg {
  /** 手机壳底图 */
  modelImg: string;
  /** 其它字段（壳色 / 材质之类）暂不使用，接口加字段不影响这里 */
  [key: string]: unknown;
}

/** 手机型号（BizModelBeanVO） */
export interface BizModel {
  pkId: number;
  brandId: number;
  brandName: string;
  /** 型号名称，如「x60」 */
  modelName: string;
  /**
   * 机型识别别名 / 内部代号（后台管理系统配置，用于识别用户手机型号）
   *
   * 实测为**逗号分隔的字符串**（中英文逗号都有，如 `PLR-AL00，PLR-AL30，PLR-AL50`），数组也兼容；
   * 前端归一化后与手机的 `model` 值比对（详见 `components/spec-drawer/phone-models.ts` 的匹配键逻辑）。
   * 同时兼容 `modelCode` / `alias` / `aliases` 等命名，后端改叫法不用改前端。
   */
  modelAlias?: string | string[];
  /** 手机壳底图 */
  modelImg: string;
  /** 手机壳底图列表（编辑页空态预览图取**第一个元素**的 `modelImg`，用户 2026-10-30） */
  modelImgList?: BizModelImg[];
  /** 线稿图 */
  modelDrawImg: string;
  /**
   * **小程序线稿图（2 倍图）** —— 编辑页 / 预览页画布用的就是这张（用户 2026-10-30）
   *
   * ⚠️ 不要用 `modelDrawImg`：那是 1 倍图，小程序要高清的这张。宽高走 `Taro.getImageInfo` 现量，
   * 不落接口字段（2 倍图读出来就是 2 倍像素，画布按 430 高缩放时倍率自动消化）。
   */
  modelAppletDrawImg?: string;
  /**
   * 磁环线稿图（**原尺寸大图**，比例与线稿图一致 → 画布按 layout 宽高铺满即可）
   *
   * 用户 2026-10-30 确认字段名就是 `modelRingImg`；只在前景图场景、选了「有磁吸」时渲染。
   */
  modelRingImg?: string;
  /** 遮罩图（不可编辑） */
  modelEditImg: string;
  /** 3D 模型文件（glb） */
  modelLink3d: string;
  /** 是否有磁环（0 没有 1 有） */
  isRing: number;
  /** 是否上架（0 未上架 1 已上架） */
  isShow: number;
  /** 排序 */
  sortNum: number;
  gmtCreate: string;
  gmtModified: string;
}

/**
 * 效果 / 工艺（bizPrintEffect）
 *
 * 首页轮播、360° 3D 预览、规格抽屉的「磁吸 + 价格」共用这一条数据（id 见 `@/utils/spec-effect`），
 * 字段按接口实测（2026-10-28 / 10-29）。
 */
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
  /** App 价格（小程序用 `goodsGuidePrice`） */
  effectPrice: number;
  /** 小程序官方指导价（无磁吸价） */
  goodsGuidePrice: number;
  /** 磁环附加价（有磁吸 = 指导价 + 它） */
  ringGuidePrice: number;
  /** 轮播图列表（首页轮播直接用它） */
  imgLinks: string[];
  imgNum: string;
  /** 1 = 带磁环、0 = 没有（没有再整块隐藏磁吸） */
  isRing: string;
  isShow: string;
  editAreaType: string;
  /** 机型模型（glb）列表（3D 预览取下标 1） */
  modelLinks: string[];
  gmtCreate: string;
  gmtModified: string;
}

export const productApi = {
  /**
   * 手机品牌列表（`/v1/bizBrand/findAllBySearch`）
   *
   * `pageNum / pageSize 传 0` = 后端默认返回 200 条（品牌量级远小于 200，等于全量），
   * 前端不再分页（用户 2026-10-29 指定）。
   *
   * ⚠️ 抽屉是**进首页就预取**的（见 `components/spec-drawer/catalog.ts`），失败不弹 toast
   * （否则一进页面可能连弹好几条），错误由抽屉自己表现为空列表。
   */
  getBrandList() {
    return request<BizBrand[]>({
      url: '/v1/bizBrand/findAllBySearch',
      method: 'POST',
      data: { pageNum: 0, pageSize: 0 },
      showLoading: false,
      showError: false,
    });
  },

  /**
   * 某个品牌下的型号列表（`/v1/bizModel/findAllBySearch`，`brandId` 必填）
   *
   * ⚠️ 不用 `findById/{pkId}`：那个是按**型号主键**查单条，拉不了「某品牌的型号列表」。
   * 后台管理端 / App 端拉列表也都是这个接口（口径一致）。
   */
  getModelListByBrand(brandId: string | number) {
    return request<BizModel[]>({
      url: '/v1/bizModel/findAllBySearch',
      method: 'POST',
      data: { brandId, pageNum: 0, pageSize: 0 },
      showLoading: false,
      showError: false,
    });
  },

  /**
   * 效果 / 工艺详情（`/v1/bizPrintEffect/findById/{pkId}`），抽屉的「磁吸 + 价格」用它：
   * `goodsGuidePrice` = 官方指导价（无磁吸）、`ringGuidePrice` = 磁环附加价（有磁吸要加上）、
   * `isRing` = 是否支持磁环（0 时不卖有磁吸）。
   *
   * ⚠️ 首页现在走 **`getPrintEffectList`**（按商户查列表取第一条，2026-11-05）；
   * 这个方法只剩不维护的老页面在用。
   */
  getPrintEffectById(pkId: string | number) {
    return request<BizPrintEffect>({
      url: `/v1/bizPrintEffect/findById/${pkId}`,
      showLoading: false,
      showError: false,
    });
  },

  /**
   * **效果 / 工艺列表**（`POST /v1/bizPrintEffect/findAllBySearch`，2026-11-05）
   *
   * 按**商户**维度查（`merchantId` 来自扫码 scene / 本地兜底），小程序只取**第一条**
   * —— 每个商户配一个效果。返回按后端排序，`data[0]` 就是当前商户的效果。
   *
   * ⚠️ 失败不弹 toast、不显示全局 loading（首页/抽屉多处共用，见 `utils/spec-effect.ts`）。
   */
  getPrintEffectList(merchantId: string, pageNum = 1, pageSize = 10) {
    return request<BizPrintEffect[]>({
      url: '/v1/bizPrintEffect/findAllBySearch',
      method: 'POST',
      data: { merchantId, pageNum, pageSize },
      showLoading: false,
      showError: false,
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
