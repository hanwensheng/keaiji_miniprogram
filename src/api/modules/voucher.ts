import { request } from '../request';

/** 每页条数 */
export const VOUCHER_PAGE_SIZE = 10;

/** 小程序暂不支持的单层图工艺名称 */
export const SINGLE_LAYER_PRINT_EFFECT_NAME = '单层图简约大气';

/**
 * 优惠券款式枚举：`0` = 裸壳款，`1` = 磁环款
 */
export const VoucherType = {
  /** 裸壳 */
  BARE: 0,
  /** 磁环 */
  MAGNETIC: 1,
} as const;

/** 后端兑换码状态枚举 */
export const VoucherStatus = {
  /** 未兑换 */
  UN_EXCHANGE: 0,
  /** 已使用 */
  USED: 1,
  /** 未使用（可用） */
  UN_USE: 2,
  /** 已退款 */
  REFUNDED: 3,
  /** 已作废 */
  IN_CANCEL: 4,
  /** 已过期 */
  EXPIRED: 5,
} as const;

export type VoucherStyleType = 'magnetic' | 'bare';

export interface RawOrdVoucherBeanVO {
  exchangeTime?: string | null;
  gmtCreate?: string | null;
  gmtModified?: string | null;
  isDelete?: number | string | null;
  merchantId?: string | number | null;
  merchantName?: string | null;
  orderId?: string | number | null;
  orderNo?: string | null;
  pkId?: string | number | null;
  printEffectId?: string | number | null;
  printEffectName?: string | null;
  useTime?: string | null;
  userId?: string | number | null;
  userImg?: string | null;
  userName?: string | null;
  validDateTo?: string | null;
  voucherDesc?: string | null;
  voucherNo?: string | null;
  voucherStatus?: number | string | null;
  voucherType?: number | string | null;
}

export interface VoucherItem {
  id: string;
  voucherNo: string;
  type: VoucherStyleType;
  usable: boolean;
  badgeText: string;
  tagText: string;
  title: string;
  dialogTitle: string;
  desc: string;
  printEffectName: string;
  expireText: string;
  statusText: string;
  validDateTo: string;
  voucherStatus?: number;
  voucherType?: number;
}

export interface FetchVoucherPageParams {
  pageNum: number;
  pageSize?: number;
  voucherNo?: string;
  voucherStatus?: number;
  printEffectId?: string;
  voucherType?: number;
}

export interface VoucherPageResult {
  list: VoucherItem[];
  rawCount: number;
  total?: number;
}

function readString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseDateTimestamp(raw?: string | null): number | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  // 纯日期（无时分秒）按当日 23:59:59 算有效期截止，避免有效期当天提前判为已过期
  const withEndOfDay = /^\d{4}[-/]\d{2}[-/]\d{2}$/.test(trimmed) ? `${trimmed} 23:59:59` : trimmed;
  // 小程序 iOS WebKit 不支持 `YYYY-MM-DD HH:mm:ss` 横杠日期，先替换为斜杠
  const normalized = withEndOfDay
    .replace(/-/g, '/')
    .replace('T', ' ')
    .replace(/\.\d+$/, '');
  const ts = Date.parse(normalized);
  return Number.isFinite(ts) ? ts : null;
}

/** 格式化有效期截止时间为 `有效期至YYYY.MM.DD` */
export function formatValidDateText(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (!match) return '';
  return `有效期至${match[1]}.${match[2]}.${match[3]}`;
}

function resolveVoucherType(raw: RawOrdVoucherBeanVO): VoucherStyleType {
  return readNumber(raw.voucherType) === VoucherType.MAGNETIC ? 'magnetic' : 'bare';
}

function resolveVoucherAvailability(raw: RawOrdVoucherBeanVO): {
  usable: boolean;
  statusText: string;
} {
  const statusNum = readNumber(raw.voucherStatus);

  switch (statusNum) {
    case VoucherStatus.UN_EXCHANGE:
      return { usable: false, statusText: '未兑换' };
    case VoucherStatus.USED:
      return { usable: false, statusText: '已使用' };
    case VoucherStatus.REFUNDED:
      return { usable: false, statusText: '已退款' };
    case VoucherStatus.IN_CANCEL:
      return { usable: false, statusText: '已作废' };
    case VoucherStatus.EXPIRED:
      return { usable: false, statusText: '已过期' };
    case VoucherStatus.UN_USE: {
      const validTs = parseDateTimestamp(raw.validDateTo);
      if (validTs !== null && validTs < Date.now()) {
        return { usable: false, statusText: '已过期' };
      }
      const useTime = readString(raw.useTime);
      const orderId = readString(raw.orderId);
      if (useTime || (orderId && orderId !== '0')) {
        return { usable: false, statusText: '已使用' };
      }
      return { usable: true, statusText: '' };
    }
    default:
      return { usable: false, statusText: '不可用' };
  }
}

export function normalizeVoucherItem(
  raw: RawOrdVoucherBeanVO,
  fallbackId = '',
): VoucherItem | null {
  if (!raw || typeof raw !== 'object') return null;
  if (readNumber(raw.isDelete) === 1) return null;

  const type = resolveVoucherType(raw);
  const { usable, statusText } = resolveVoucherAvailability(raw);
  const isMagnetic = type === 'magnetic';
  const badgeText = isMagnetic ? '磁环' : '裸壳';
  const styleName = isMagnetic ? '磁环款' : '裸壳款';
  const printEffectName = readString(raw.printEffectName);
  const voucherNo = readString(raw.voucherNo);
  const id = readString(raw.pkId) || voucherNo || fallbackId;
  if (!id) return null;

  const validDateTo = readString(raw.validDateTo);

  return {
    id,
    voucherNo,
    type,
    usable,
    badgeText,
    tagText: '0元兑换券',
    title: `DIY手机壳兑换券(${styleName})`,
    dialogTitle: `手机壳兑换券(${styleName})`,
    desc: [printEffectName, badgeText].filter(Boolean).join(' '),
    printEffectName,
    expireText: formatValidDateText(validDateTo),
    statusText,
    validDateTo,
    voucherStatus: readNumber(raw.voucherStatus),
    voucherType: readNumber(raw.voucherType),
  };
}

function extractVoucherArray(payload: unknown): RawOrdVoucherBeanVO[] {
  if (Array.isArray(payload)) return payload as RawOrdVoucherBeanVO[];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  for (const key of ['list', 'records', 'rows', 'data']) {
    if (Array.isArray(record[key])) return record[key] as RawOrdVoucherBeanVO[];
  }
  return [];
}

export function normalizeVoucherPage(payload: unknown, pageNum = 1): VoucherPageResult {
  const rawList = extractVoucherArray(payload);
  const total =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? readNumber((payload as Record<string, unknown>).total)
      : undefined;

  const list: VoucherItem[] = [];
  rawList.forEach((raw, index) => {
    const item = normalizeVoucherItem(raw, `voucher-${pageNum}-${index}`);
    if (item) list.push(item);
  });
  return { list, rawCount: rawList.length, total };
}

/** 分页查询用户兑换券（`POST /v1/ordVoucher/findPageBySearch`） */
export async function fetchVoucherPage({
  pageNum,
  pageSize = VOUCHER_PAGE_SIZE,
  voucherNo,
  voucherStatus,
  printEffectId,
  voucherType,
}: FetchVoucherPageParams): Promise<VoucherPageResult> {
  const data: Record<string, unknown> = { pageNum, pageSize };
  if (voucherNo) data.voucherNo = voucherNo;
  if (voucherStatus !== undefined) data.voucherStatus = voucherStatus;
  if (printEffectId) data.printEffectId = printEffectId;
  if (voucherType !== undefined) data.voucherType = voucherType;

  const payload = await request<unknown>({
    url: '/v1/ordVoucher/findPageBySearch',
    method: 'POST',
    data,
    showLoading: false,
    showError: false,
  });
  return normalizeVoucherPage(payload, pageNum);
}

/**
 * 兑换码兑换（`POST /v1/ordVoucher/exchange/{voucherNo}`）
 *
 * 后端返回 `data: OrdVoucherBeanVO`，直接规范化后用于成功弹窗展示；
 * 若极端情况返回为空，静默反查列表兜底。
 */
export async function exchangeVoucher(voucherNo: string): Promise<VoucherItem | null> {
  const trimmedNo = voucherNo.trim();
  const payload = await request<unknown>({
    url: `/v1/ordVoucher/exchange/${encodeURIComponent(trimmedNo)}`,
    method: 'POST',
    showLoading: false,
    showError: false,
  });

  if (Array.isArray(payload) && payload.length > 0) {
    const first = normalizeVoucherItem(payload[0] as RawOrdVoucherBeanVO);
    if (first) return first;
  } else if (payload && typeof payload === 'object') {
    const direct = normalizeVoucherItem(payload as RawOrdVoucherBeanVO);
    if (direct) return direct;
  }

  try {
    const res = await fetchVoucherPage({
      pageNum: 1,
      pageSize: 1,
      voucherNo: trimmedNo,
    });
    return res.list[0] ?? null;
  } catch {
    return null;
  }
}
