import Taro from '@tarojs/taro';
import { request, uploadImage, uploadImages } from '../request';

export interface SaveOrderParams {
  merchantId: string;
  merchantPackageId: string;
  merchantPromoterId?: string;
}

export interface WechatPayParams {
  timeStamp: string;
  nonceStr: string;
  package: string;
  signType: string;
  paySign: string;
  appId: string;
}

export interface SaveOrderResult {
  orderId: string;
  orderNo: string;
  payParams: WechatPayParams;
  [key: string]: any;
}

export interface UpdateBaseParams {
  orderId: string;
  imgList: {
    goodsId: string;
    imgLink: string;
  }[];
  merchantPromoterId?: string;
  address?: string;
  recipient?: string;
  recipientPhone?: string;
}

export interface SaveAppendParams {
  imgList: {
    goodsId: string;
    imgLink: string;
  }[];
  merchantId: string;
  merchantPackageId: string;
  merchantPromoterId?: string;
  address?: string;
  recipient?: string;
  recipientPhone?: string;
}

export interface UpdateDeliveryInfoParams {
  address: string;
  pkId: string;
  recipient: string;
  recipientPhone: string;
}

export interface SaveSingleParams {
  imgList: {
    goodsId: string;
    imgLink: string;
  }[];
  address: string;
  recipient: string;
  recipientPhone: string;
}

export interface CancelOrderParams {
  cancelReason: string;
  orderId: string;
}

/**
 * 线上订单创建参数（`/v1/ordOrder/save`，用户 2026-11-02 给的口径）
 *
 * 小程序只传自己有的字段：
 * - **价格字段一个都不传**（后端按机型 + 磁吸自动匹配价格）
 * - `merchantName` / `salesId` / `salesName` / `subMchId` 正常来自扫码绑定的商户 / 业务员，
 *   目前留空（等用户给写死值）
 * - ⚠️ 主键类（19 位雪花，如 `modelId` / `brandId` / `phoneCaseId`）必须按**字符串**传，
 *   转成 number 会丢精度
 */
export interface OrdOrderSaveParams {
  /** 品牌 id / 名称（必填） */
  brandId: string;
  brandName: string;
  /** 机型 id / 名称（必填） */
  modelId: string;
  modelName: string;
  /** 材质 id（必填；小程序没有材质概念，写死一个） */
  phoneCaseId: string;
  /** 工艺 id（必填） */
  printEffectId: string;
  /** 打印用图 = 背景素材图（必填） */
  printImg1: string;
  /** 打印用图 2 = 前景素材图（**没做前景就不传**） */
  printImg2?: string;
  /** 显示用图 = 预览图（必填） */
  showImg: string;
  /** 是否选了磁环：0 没选 / 1 选了（必填） */
  isRing: 0 | 1;
  /** 订单来源：4 = 小程序（必填） */
  orderSource: number;
  /** 订单状态（0 待支付） */
  orderStatus?: number;
  /** 支付状态（0 待支付） */
  payStatus?: number;
  /** 支付币种 */
  payCurrency?: string;
  /**
   * 设计费
   *
   * ⚠️ 价格字段本来一个都不传（后端按机型 + 磁吸自动匹配），但 `design_price` 这一列
   * **DB 非空且没有默认值** → 不传会报 `Field 'design_price' doesn't have a default value`，
   * 所以固定传 **0**（2026-11-02 实测）。
   */
  designPrice?: number;
  /** 收货地址（省市区 + 详细，拼成一行） */
  address?: string;
  recipient?: string;
  recipientPhone?: string;
  /** 商户 / 业务员 / 特约子商户（扫码绑定后才有） */
  merchantId?: string;
  merchantName?: string;
  salesId?: string;
  salesName?: string;
  subMchId?: string;
}

/** 订单状态 */
export const OrderStatus = {
  NOT_PAY: 0,
  COMPLETED: 1,
  REFUNDED: 2,
  TO_BE_SHIPPED: 3,
  TO_BE_RECEIVED: 4,
  CANCELED: 5,
  APPLY_REFUND: 6,
  CLOSED: 7,
  TO_BE_UPLOAD: 8,
} as const;

export type OrderStatusValue = (typeof OrderStatus)[keyof typeof OrderStatus];

/** 订单商品图片 */
export interface OrderImgItem {
  gmtCreate: string;
  gmtModified: string;
  goodsId: string;
  height?: string;
  imgLink: string;
  pkId: number;
  /** 下单时的商品原价（用于优惠明细展示） */
  price?: number;
  width?: string;
}

/** 商户订单 */
export interface MerchantOrder {
  address: string;
  cancelReason: string;
  cancelTime: string;
  closeTime: string;
  courier: string;
  deliveryPrice: number;
  deliveryTime: string;
  deliveryPromiseTime: string;
  finishTime: string;
  gmtCreate: string;
  gmtModified: string;
  goodsNum: number;
  goodsPrice: number;
  imgList?: OrderImgItem[];
  isDelete: number;
  isReview: number;
  merchantId: string;
  merchantName: string;
  merchantPackageId: string;
  merchantPackageName: string;
  orderImg: string;
  orderNo: string;
  orderTitle?: string;
  orderPrice: number;
  orderSource: string;
  orderStatus: OrderStatusValue | string;
  orderType: number;
  payPrice: number;
  payStatus: number;
  payTime: string;
  pkId: number;
  recipient: string;
  recipientPhone: string;
  refundTime: string;
  trackingNumber: string;
  uploadTime: string;
  userId: string;
  userPhone: string;
}

/** 物流轨迹项 */
export interface TraceItem {
  category: number;
  categoryName: string;
  operationRemark: string;
  operationTime: string;
  operationTitle: string;
  operatorName: string;
  state: string;
  waybillCode: string;
}

export interface PriceInfo {
  /** 第一件价格 */
  firstPrice: string;
  /** 第二件价格 */
  secondPrice: string;
  /** 第三件起价格 */
  otherPrice: string;
  /** 邮费 */
  deliveryPrice: string;
}

/** 佣金明细项 */
export interface ShareDetailItem {
  gmtCreate: string;
  orderNo: string;
  phone: string;
  shareAmount: number;
  /** 1=商户佣金 2=推广员佣金 3=两者都有 */
  type: string;
}

/**
 * 创建订单的返回（`/v1/ordOrder/save`）
 *
 * 📌 实测字段是 **`pkId`**（与后端实体一致）；`orderId` 只是兜底 —— 后端在不同环境下
 * 两个名字都出现过，取 id 一律走 `readOrderId`，调用方不用关心用哪个。
 */
export interface OrdOrderCreated {
  pkId?: string | number;
  orderId?: string | number;
  orderNo?: string;
}

/**
 * 发起支付的返回（`/v1/ordOrder/pay/{id}`）
 *
 * 📌 2026-11-03 实测：`{ payParams: { appId, timeStamp, nonceStr, package, signType, paySign } }`
 * —— 标准 JSAPI 参数，直接喂 `Taro.requestPayment`。
 */
export interface OrdOrderPayResult {
  payParams?: WechatPayParams;
  orderNo?: string;
}

/**
 * 取订单 id（`pkId` 优先 —— 后端实体的主键名；`orderId` 兜底；`0` / 空视为无效）
 *
 * ⚠️ 拿不到有效 id 就不能调 `pay/{id}`（后端会报订单不存在），调用方必须中止流程。
 */
export function readOrderId(created: OrdOrderCreated | null | undefined): string {
  const raw = created?.pkId ?? created?.orderId;
  if (raw == null || raw === '') return '';

  const value = String(raw);
  return value === '0' ? '' : value;
}

/** 小程序自己的 appid（运行时取，不硬编码；取不到返回空串） */
export function getMiniProgramAppId(): string {
  try {
    return Taro.getAccountInfoSync?.()?.miniProgram?.appId || '';
  } catch {
    return '';
  }
}

/**
 * 支付参数是不是**小程序**这一侧的（两道校验，都是 2026-11-03 实际踩过的坑）
 *
 * 1. **`package` 必须是 `prepay_id=xxx`**：App 那套给的是 `Sign=WXPay`，小程序拿去调会被微信
 *    报「调用支付JSAPI缺少参数: total_fee」；
 * 2. **`appId` 要与小程序 appid 一致**：不一致说明后端还在用 App 的微信应用 / 商户号下单
 *    （会报 `APPID_MCHID_NOT_MATCH`）。
 *
 * 不合格时页面直接提示「支付参数不匹配，请联系客服」，不让用户看微信的天书错误。
 */
export function isMiniProgramPayParams(params: WechatPayParams | null | undefined): boolean {
  if (!params) return false;
  if (!params.package?.startsWith('prepay_id=')) return false;

  const appId = getMiniProgramAppId();
  // 后端没下发 appId 时只查 package 格式，避免误伤
  return !params.appId || !appId || params.appId === appId;
}

/**
 * 取小程序微信支付参数
 *
 * 结构已定（2026-11-03 实测通过、与后端确认）：参数就在 `payParams` 里
 * （`request` 已解包外层 `data`）—— **不做多层嵌套 / 字段名兼容**，
 * 四个必要字段（timeStamp / nonceStr / package / paySign）缺一返回 null。
 *
 * `signType` 缺失时按微信默认 `MD5`；`timeStamp` 兼容数字（后端现在是 string，防御用）。
 */
export function readPayParams(
  result: OrdOrderPayResult | null | undefined,
): WechatPayParams | null {
  const params = result?.payParams;
  if (!params) return null;

  const timeStamp = params.timeStamp != null ? String(params.timeStamp) : '';
  if (!timeStamp || !params.nonceStr || !params.package || !params.paySign) return null;

  return {
    timeStamp,
    nonceStr: params.nonceStr,
    package: params.package,
    signType: params.signType || 'MD5',
    paySign: params.paySign,
    appId: params.appId || '',
  };
}

export const orderApi = {
  /** 获取阶梯价格信息 */
  getPrice() {
    return request<PriceInfo>({
      url: '/v1/bizOrder/getPrice',
      showLoading: false,
    });
  },

  /** 创建套餐订单 */
  saveBease(data: SaveOrderParams) {
    return request<SaveOrderResult>({
      url: '/v1/bizMerchantOrder/saveBease',
      method: 'POST',
      data,
    });
  },

  /** 取消订单 */
  cancel(data: CancelOrderParams) {
    return request({
      url: '/v1/bizMerchantOrder/cancel',
      method: 'POST',
      data,
    });
  },

  /** 删除订单 */
  deleteById(pkId: string | number) {
    return request({
      url: `/v1/bizMerchantOrder/deleteById/${pkId}`,
      method: 'POST',
    });
  },

  /** 确认收货 */
  confirmReceipt(pkId: string | number) {
    return request({
      url: `/v1/bizMerchantOrder/confirmReceipt/${pkId}`,
      method: 'POST',
    });
  },

  /** 套餐支付 */
  payOrder(orderPkId: string | number) {
    return request<SaveOrderResult>({
      url: `/v1/bizMerchantOrder/payOrder/${orderPkId}`,
      method: 'POST',
    });
  },

  /** 更新基础订单图片 */
  updateBase(data: UpdateBaseParams) {
    return request<any>({
      url: '/v1/bizMerchantOrder/updateBase',
      method: 'POST',
      data,
      showLoading: false,
    });
  },

  /** 追加订单保存，返回支付信息 */
  saveAppend(data: SaveAppendParams) {
    return request<SaveOrderResult>({
      url: '/v1/bizMerchantOrder/saveAppend',
      method: 'POST',
      data,
      showLoading: false,
    });
  },

  /** 单商品支付 */
  saveSingle(data: SaveSingleParams) {
    return request<SaveOrderResult>({
      url: '/v1/bizOrder/saveAppend',
      method: 'POST',
      data,
    });
  },

  /**
   * **创建线上订单**（`/v1/ordOrder/save`，2026-11-02）
   *
   * 生成的就是**待支付**订单（`orderStatus` / `payStatus` = 0）；支付走 `payOnline`。
   */
  saveOnline(data: OrdOrderSaveParams) {
    return request<OrdOrderCreated | null>({
      url: '/v1/ordOrder/save',
      method: 'POST',
      data,
    });
  },

  /**
   * **发起微信支付**（`POST /v1/ordOrder/pay/{id}`，2026-11-03）
   *
   * 返回的 `payParams` 直接给 `Taro.requestPayment`（同老项目 `bizOrder/saveAppend` 的口径）。
   */
  payOnline(orderId: string | number) {
    return request<OrdOrderPayResult>({
      url: `/v1/ordOrder/pay/${orderId}`,
      method: 'POST',
    });
  },

  /** 查询商户订单列表 */
  findAllBySearch(data?: { pageNum?: number; pageSize?: number }) {
    return request<MerchantOrder[]>({
      url: '/v1/bizMerchantOrder/findAllBySearch',
      method: 'POST',
      data: data ?? {},
    });
  },

  /** 查询线上订单列表 */
  findAllBySearchOnline(data?: { pageNum?: number; pageSize?: number; orderStatus?: number }) {
    return request<MerchantOrder[]>({
      url: '/v1/bizOrder/findAllBySearch',
      method: 'POST',
      data: data ?? {},
    });
  },

  /** 取消线上订单 */
  cancelOnline(data: CancelOrderParams) {
    return request({
      url: '/v1/bizOrder/cancel',
      method: 'POST',
      data,
    });
  },

  /** 删除线上订单 */
  deleteByIdOnline(pkId: string | number) {
    return request({
      url: `/v1/bizOrder/deleteById/${pkId}`,
      method: 'POST',
    });
  },

  /** 线上订单确认收货 */
  confirmReceiptOnline(pkId: string | number) {
    return request({
      url: `/v1/bizOrder/confirmReceipt/${pkId}`,
      method: 'POST',
    });
  },

  /** 线上订单支付 */
  payOrderOnline(orderPkId: string | number) {
    return request<SaveOrderResult>({
      url: `/v1/bizOrder/payOrder/${orderPkId}`,
      method: 'POST',
    });
  },

  /** 申请退款 */
  refundOnline(pkId: string | number) {
    return request({
      url: `/v1/bizOrder/refund/${pkId}`,
      method: 'POST',
    });
  },

  /** 更新收货信息 */
  updateDeliveryInfo(data: UpdateDeliveryInfoParams) {
    return request({
      url: '/v1/bizOrder/updateDeliveryInfo',
      method: 'POST',
      data,
    });
  },

  /** 订单详情（线上） */
  findById(pkId: string | number) {
    return request<MerchantOrder>({
      url: `/v1/bizOrder/findById/${pkId}`,
    });
  },

  /** 查询物流轨迹 */
  getOrderTrace(jdWayBillCode: string) {
    return request<TraceItem[]>({
      url: `/v1/bizOrder/getOrderTrace/${jdWayBillCode}`,
    });
  },

  /** 查询累计佣金统计 */
  findShareTotal() {
    return request<{ shareAmount: string; shareCount: string }>({
      url: '/v1/bizMerchantOrderShare/findShareTotal',
      method: 'POST',
      showLoading: false,
    });
  },

  /** 查询佣金明细 */
  findShareDetail(data: { pageNum: number; pageSize: number }) {
    return request<{ list: ShareDetailItem[]; total: string }>({
      url: '/v1/bizMerchantOrderShare/findShareDetail',
      method: 'POST',
      data,
      showLoading: false,
    });
  },

  /** 上传图片 */
  uploadImage,

  /** 批量上传图片 */
  uploadImages,
};
