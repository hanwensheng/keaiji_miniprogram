import { request } from '../request';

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
  /**
   * 3D 模型文件（glb）—— 下单字段 `showModel` 的来源（2026-11-17 用户指定）
   *
   * ⚠️ 取的是 **`modelImgList[0].modelLink3d`**（不是型号上那个同名的 `modelLink3d`）。
   */
  modelLink3d?: string;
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
   * **Android 配系统内部代号**（`PLR-AL00`），**iOS 配硬件标识**（`iPhone15,4` / `iPhone19,2`，
   * 就是 `getDeviceInfo().model` 尖括号里那串）；已收录营销名的机器微信会直接给营销名，
   * 后台不配也能命中，只有微信还没收录的新机（`unknown<iPhone19,2>`）必须靠这里。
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
  /** 磁环指导价（完整磁环价 = 它 + `ringCostPrice`） */
  ringGuidePrice: number;
  /** 裸壳成本价组成字段（商户定价管理页：goodsCostPrice + goodsPlatformPrice + shareAmount） */
  goodsCostPrice?: number;
  goodsPlatformPrice?: number;
  shareAmount?: number;
  /**
   * 磁环成本价（2026-11-16 起与 `ringGuidePrice` 相加才是完整磁环价）
   *
   * ⚠️ 后端是后加的字段，可能不返回 / 返回 null → 按 0 兜底（见 `buildMagnetOptions`）
   */
  ringCostPrice?: number;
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
};
