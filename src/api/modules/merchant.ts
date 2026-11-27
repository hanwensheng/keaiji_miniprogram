import { request } from '../request';
import type { BizPrintEffect } from './product';

/** 佣金流水状态：0 未结算 / 1 已结算 */
export const CommissionFlowStatus = {
  UNSETTLED: 0,
  SETTLED: 1,
} as const;

/** 商户中心首页统计返回（`POST /v1/ordCommissionFlow/findCountBySearch`） */
export interface CommissionCountResult {
  /** 当月佣金 */
  dividePriceMonth?: string | number | null;
  /** 当月已结算佣金 */
  dividePriceMonthSettled?: string | number | null;
  /** 当月待结算（未结算）佣金 */
  dividePriceMonthUnsettled?: string | number | null;
  /** 累计佣金 */
  dividePriceSum?: string | number | null;
  /** 订单数量 */
  orderNum?: string | number | null;
  /** 商户名称 */
  merchantName?: string | null;
  /** 商户手机号 */
  merchantPhone?: string | null;
  /** 商户 ID */
  merchantId?: string | number | null;
  /** 最低加价（与裸壳成本价相加得出最低售价） */
  minCount?: string | number | null;
}

/** 保存商户工艺定价参数（`POST /v1/bizMerchantPrintEffect/save`，不传 pkId） */
export interface SaveMerchantPrintEffectParams {
  merchantId: string;
  printEffectId: string;
  printEffectPrice: string;
}

/** 收益明细单条流水（`POST /v1/ordCommissionFlow/findPageBySearch`） */
export interface OrdCommissionFlow {
  /** 主键 ID（雪花 ID，可能为字符串或数字） */
  pkId?: string | number;
  /** 流水状态：0 未结算 / 1 已结算 */
  flowType?: number | string;
  /** 创建时间 */
  gmtCreate?: string;
  /** 修改时间 */
  gmtModified?: string;
  /** 工厂成本价 */
  goodsCostPrice?: string | number;
  /** 商户分成 */
  merchantDividePrice?: string | number;
  /** 商户 ID */
  merchantId?: string | number;
  /** 商户名称 */
  merchantName?: string;
  /** 官方分成 */
  officialDividePrice?: string | number;
  /** 操作人 ID */
  operatorId?: string | number;
  /** 操作人姓名 */
  operatorName?: string;
  /** 订单 ID */
  orderId?: string | number;
  /** 订单流水号 */
  orderNo?: string;
  /** 订单总价 */
  orderPrice?: string | number;
  /** 磁环成本价 */
  ringCostPrice?: string | number;
  /** 磁环分成 */
  ringDividePrice?: string | number;
  /** 销售员分成 */
  salesDividePrice?: string | number;
  /** 业务员 ID */
  salesId?: string | number;
  /** 业务员名称 */
  salesName?: string;
  /** 结算时间（yyyy-MM-dd HH:mm:ss） */
  settlementDate?: string;
  /** 用户 ID */
  userId?: string | number;
  /** 用户手机号 */
  userPhone?: string;
}

/** 分页接口可能返回的包装形态 */
export interface OrdCommissionFlowPage {
  list?: OrdCommissionFlow[];
  records?: OrdCommissionFlow[];
  rows?: OrdCommissionFlow[];
  data?: OrdCommissionFlow[];
  total?: number;
  totalCount?: number;
}

export interface FindCommissionPageParams {
  pageNum: number;
  pageSize: number;
}

/**
 * 分页返回 → 列表 + 总数
 *
 * 兼容三种常见形态：① `data` 直接为数组；② `{ list / records / rows, total }`；③ `{ data: [...], total }`。
 * 拿不到 `total` 时返回 `null`，调用方按「本页满 pageSize = 可能还有下一页」判断。
 */
export function pickCommissionPage(
  result: OrdCommissionFlow[] | OrdCommissionFlowPage | null | undefined,
): {
  list: OrdCommissionFlow[];
  total: number | null;
} {
  if (!result) return { list: [], total: null };
  if (Array.isArray(result)) return { list: result, total: null };

  const source = result as OrdCommissionFlowPage;
  const list = source.list ?? source.records ?? source.rows ?? source.data ?? [];
  const totalRaw = Number(source.total ?? source.totalCount ?? NaN);

  return {
    list: Array.isArray(list) ? list : [],
    total: Number.isFinite(totalRaw) ? totalRaw : null,
  };
}

export const merchantApi = {
  /** 商户中心首页查询统计（当月佣金 / 累计佣金 / 订单数量） */
  findCommissionCount() {
    return request<CommissionCountResult | null>({
      url: '/v1/ordCommissionFlow/findCountBySearch',
      method: 'POST',
      data: {},
      showLoading: false,
    });
  },

  /** 商户收益明细分页查询 */
  findCommissionPage(data: FindCommissionPageParams) {
    return request<OrdCommissionFlow[] | OrdCommissionFlowPage | null>({
      url: '/v1/ordCommissionFlow/findPageBySearch',
      method: 'POST',
      data,
      // 列表页自己管理首屏/下拉/上拉 loading 状态，避免全局 loading 遮罩闪动
      showLoading: false,
    });
  },

  /** 商户定价管理：查询商户工艺列表（取下标 0） */
  findMerchantPrintEffects() {
    return request<BizPrintEffect[] | null>({
      url: '/v1/bizPrintEffect/findMerchantAllBySearch',
      method: 'POST',
      data: {},
      showLoading: false,
    });
  },

  /** 保存商户工艺售价（不传 pkId） */
  saveMerchantPrintEffect(data: SaveMerchantPrintEffectParams) {
    return request({
      url: '/v1/bizMerchantPrintEffect/save',
      method: 'POST',
      data,
      showLoading: false,
      showError: false,
    });
  },
};
