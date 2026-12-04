import Taro from '@tarojs/taro';
import { handleAuthExpired, isAuthExpiredCode } from '@/utils/auth-expired';
import { BASE_URL, request } from '../request';
import type { ApiResponse } from '../common';
import { isMiniProgramPayParams, readPayParams, type WechatPayParams } from './order';

/**
 * 抠图权益 / 抠图上传接口
 *
 * 口径对齐 App（keaiji_app）：
 * - `GET  /v1/bizCutout/find`                权益配置（banner / setmenuList / rules）
 * - `POST /v1/bizCutoutOrder/save`           建待支付订单（{ setmenuId, orderSource: 2 }，1=App 2=小程序）
 * - `POST /v1/bizCutoutOrder/pay/{id}`       取微信 JSAPI 支付参数
 * - `POST /v1/appUserCutoutImg/saveByFile`   multipart 上传原图，返回透明抠图结果
 */

export interface CutoutPackage {
  id: string;
  price: number;
  priceLabel: string;
  count: number;
  description: string;
  badge?: string;
  iconUri?: string;
}

export type CutoutNoticeItem =
  | { kind: 'paragraph'; text: string }
  | { kind: 'ordered-item'; index: number; lead?: string; body: string }
  | { kind: 'bullet-item'; lead?: string; body: string };

export interface CutoutPurchaseContent {
  bannerUri?: string;
  packages: CutoutPackage[];
  noticeItems: CutoutNoticeItem[];
}

interface RawCutoutBean {
  banner?: string | null;
  setmenuList?: unknown;
  rules?: unknown;
}

const EMPTY_NOTICE = '暂无购买须知';

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function readNumber(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function readId(record: Record<string, unknown>, keys: string[]) {
  return readString(record, keys);
}

/** 相对路径 / 协议相对路径统一补全成可加载地址 */
export function resolveCutoutAssetUri(raw?: string | null) {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (/^(https?:|data:|file:)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) {
    const origin = BASE_URL.match(/^(https?:\/\/[^/]+)/i)?.[1] ?? '';
    return origin ? `${origin}${trimmed}` : trimmed;
  }
  return trimmed;
}

function formatPriceLabel(price: number) {
  return Number.isInteger(price) ? String(price) : String(Number(price.toFixed(2)));
}

function parseSetmenuList(rawList: unknown): unknown[] {
  if (Array.isArray(rawList)) return rawList;
  if (typeof rawList !== 'string') return [];
  try {
    const parsed = JSON.parse(rawList);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function stripHtml(raw: string) {
  return raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|tr)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim();
}

function splitLead(text: string) {
  const match = text.match(/^([^:：\n]{1,20}[：:])\s*([\s\S]+)$/);
  if (!match) return { body: text };
  const body = match[2].trim();
  return body ? { lead: match[1], body } : { body: text };
}

function parsePlainNoticeLines(lines: string[]): CutoutNoticeItem[] {
  const items: CutoutNoticeItem[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!line) continue;

    const ordered = line.match(/^(\d+)\s*[.、．]\s*(.+)$/);
    if (ordered) {
      const { lead, body } = splitLead(ordered[2].trim());
      items.push({
        kind: 'ordered-item',
        index: Number(ordered[1]),
        ...(lead ? { lead } : {}),
        body,
      });
      continue;
    }

    const bullet = line.match(/^[•·\-*]\s+(.+)$/);
    if (bullet) {
      const { lead, body } = splitLead(bullet[1].trim());
      items.push({ kind: 'bullet-item', ...(lead ? { lead } : {}), body });
      continue;
    }

    items.push({ kind: 'paragraph', text: line });
  }

  return items.length ? items : [{ kind: 'paragraph', text: EMPTY_NOTICE }];
}

function parseNoticeItems(rawRules: unknown): CutoutNoticeItem[] {
  if (Array.isArray(rawRules)) {
    const lines = rawRules
      .map((item) => (typeof item === 'string' ? stripHtml(item) : ''))
      .filter(Boolean);
    return parsePlainNoticeLines(lines);
  }

  if (typeof rawRules !== 'string') {
    return [{ kind: 'paragraph', text: EMPTY_NOTICE }];
  }

  const trimmed = rawRules.trim();
  if (!trimmed) {
    return [{ kind: 'paragraph', text: EMPTY_NOTICE }];
  }

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const lines = parsed
          .map((item) => (typeof item === 'string' ? stripHtml(item) : ''))
          .filter(Boolean);
        if (lines.length > 0) return parsePlainNoticeLines(lines);
      }
    } catch {
      // 不是 JSON 数组，继续按富文本处理
    }
  }

  const items: CutoutNoticeItem[] = [];
  const blockRegex = /<(ol|ul|p|div)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(trimmed)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';

    if (tag === 'ol' || tag === 'ul') {
      const startMatch = attrs.match(/\bstart\s*=\s*["']?(\d+)["']?/i);
      let index = startMatch ? Math.max(1, Number(startMatch[1])) : 1;
      const liRegex = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;

      while ((liMatch = liRegex.exec(inner)) !== null) {
        const text = stripHtml(liMatch[1] ?? '');
        if (!text) continue;
        const { lead, body } = splitLead(text);
        if (tag === 'ol') {
          items.push({
            kind: 'ordered-item',
            index,
            ...(lead ? { lead } : {}),
            body,
          });
          index += 1;
        } else {
          items.push({ kind: 'bullet-item', ...(lead ? { lead } : {}), body });
        }
      }
      continue;
    }

    const text = stripHtml(inner);
    if (!text) continue;
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => items.push({ kind: 'paragraph', text: line }));
  }

  if (items.length > 0) return items;

  const fallbackLines = stripHtml(trimmed)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return parsePlainNoticeLines(fallbackLines);
}

export function normalizeCutoutPurchaseContent(raw?: RawCutoutBean | null): CutoutPurchaseContent {
  if (!raw || typeof raw !== 'object') {
    return {
      packages: [],
      noticeItems: [{ kind: 'paragraph', text: EMPTY_NOTICE }],
    };
  }

  const packages: CutoutPackage[] = [];
  parseSetmenuList(raw.setmenuList).forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const record = item as Record<string, unknown>;
    const price = readNumber(record, ['setmenuPrice', 'price']);
    const count = readNumber(record, ['setmenuCount', 'count']);
    if (price === undefined || price < 0 || count === undefined || count <= 0) return;

    packages.push({
      id: readId(record, ['pkId', 'id']) || `pkg-${index}`,
      price,
      priceLabel: formatPriceLabel(price),
      count: Math.floor(count),
      description: readString(record, ['setmenuName', 'description', 'name']),
      badge: readString(record, ['setmenuTag', 'tag', 'badge']) || undefined,
      iconUri: resolveCutoutAssetUri(readString(record, ['setmenuIcon', 'icon'])),
    });
  });

  return {
    bannerUri: resolveCutoutAssetUri(readString(raw as Record<string, unknown>, ['banner'])),
    packages,
    noticeItems: parseNoticeItems(raw.rules),
  };
}

export async function fetchCutoutPurchaseContent() {
  const raw = await request<RawCutoutBean | null>({
    url: '/v1/bizCutout/find',
    method: 'GET',
    showLoading: false,
    showError: false,
  });
  return normalizeCutoutPurchaseContent(raw);
}

function extractOrderId(payload: unknown): string {
  if (typeof payload === 'string' || typeof payload === 'number') {
    return String(payload).trim();
  }
  if (!payload || typeof payload !== 'object') return '';
  const record = payload as Record<string, unknown>;
  const direct = readId(record, ['pkId', 'id', 'orderId', 'bizCutoutOrderId', 'cutoutOrderId']);
  if (direct) return direct;
  for (const key of ['data', 'order']) {
    if (record[key] !== undefined) {
      const nested = extractOrderId(record[key]);
      if (nested) return nested;
    }
  }
  return '';
}

export interface CutoutPurchaseResult {
  orderId: string;
  payParams: WechatPayParams;
}

/** 建单 + 取支付参数；不在这里拉起支付，页面自己控制 loading / 取消 */
export async function createCutoutOrder(setmenuId: string): Promise<CutoutPurchaseResult> {
  const normalizedId = setmenuId.trim();
  if (!normalizedId) throw new Error('套餐参数异常，请刷新重试。');

  const saved = await request<unknown>({
    url: '/v1/bizCutoutOrder/save',
    method: 'POST',
    data: { setmenuId: normalizedId, orderSource: 2 },
    showLoading: false,
    showError: false,
  });
  const orderId = extractOrderId(saved);
  if (!orderId) throw new Error('创建订单失败：缺少订单主键。');

  const payResult = await request<{ payParams?: WechatPayParams } | null>({
    url: `/v1/bizCutoutOrder/pay/${orderId}`,
    method: 'POST',
    showLoading: false,
    showError: false,
  });
  const payParams = readPayParams(payResult);
  if (!payParams) throw new Error('后端未返回微信支付参数，无法拉起支付。');
  if (!isMiniProgramPayParams(payParams)) {
    throw new Error('支付参数不匹配，请联系客服');
  }

  return { orderId, payParams };
}

export interface UploadedCutout {
  remoteId?: string;
  remoteUri: string;
  fileName?: string;
  width?: number;
  height?: number;
}

function extractCutoutItem(payload: unknown): UploadedCutout | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const remoteUri = resolveCutoutAssetUri(
    readString(record, ['cutoutImg', 'img', 'url', 'fileUrl']),
  );
  if (!remoteUri) return null;
  return {
    remoteId: readString(record, ['pkId', 'id']) || undefined,
    remoteUri,
    fileName: readString(record, ['fileName', 'name']) || undefined,
    width: readNumber(record, ['width', 'imgWidth']),
    height: readNumber(record, ['height', 'imgHeight']),
  };
}

/** multipart 上传原图，返回透明图地址；不写图层 */
export async function uploadCutoutImage(filePath: string): Promise<UploadedCutout> {
  const token = Taro.getStorageSync('token') || '';
  if (!token) {
    handleAuthExpired('请先登录');
    throw new Error('请先登录后再使用抠图。');
  }

  const res = await Taro.uploadFile({
    url: `${BASE_URL}/v1/appUserCutoutImg/saveByFile`,
    filePath,
    name: 'file',
    header: { Authorization: token },
    timeout: 60000,
  });

  let payload: ApiResponse<unknown>;
  if (res.statusCode === 401) {
    handleAuthExpired('登录已过期，请重新登录');
    throw new Error('登录已过期，请重新登录');
  }
  try {
    payload = JSON.parse(res.data) as ApiResponse<unknown>;
  } catch {
    throw new Error('抠图上传失败，请稍后重试。');
  }

  if (isAuthExpiredCode(String(payload.code))) {
    handleAuthExpired(String(payload.code) === '3005' ? '请先登录' : '登录已过期，请重新登录');
    throw new Error('登录已过期，请重新登录');
  }
  if (!payload.status) {
    throw new Error(payload.msg || '抠图失败，请稍后重试。');
  }

  const data = Array.isArray(payload.data) ? payload.data[0] : payload.data;
  const item = extractCutoutItem(data);
  if (!item) throw new Error('抠图失败，请稍后重试。');
  return item;
}

/* ---------------- 充值记录（对齐 App `cutout-recharge-records/index.api.ts`） ---------------- */

/** 每页条数（同 App；「本页满 10 条 = 还有更多」） */
export const CUTOUT_RECHARGE_PAGE_SIZE = 10;

export interface CutoutRechargeRecord {
  id: string;
  title: string;
  timeText: string;
  amountLabel: string;
}

/** `2026-11-15T10:00:00.000+08:00` → `2026-11-15 10:00:00`；其它格式原样返回 */
export function formatRechargeTime(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '';
  const iso = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i,
  );
  return iso ? `${iso[1]} ${iso[2]}` : trimmed;
}

function extractRecordArray(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  for (const key of ['records', 'list', 'rows']) {
    if (Array.isArray(record[key])) return record[key] as Record<string, unknown>[];
  }
  return [];
}

export function normalizeCutoutRechargeRecords(
  payload: unknown,
  pageNum = 1,
): CutoutRechargeRecord[] {
  const records: CutoutRechargeRecord[] = [];

  extractRecordArray(payload).forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    if (readNumber(item, ['isDelete']) === 1) return;

    const rawCount = readNumber(item, ['setmenuCount']);
    const count = rawCount !== undefined && rawCount >= 0 ? Math.floor(rawCount) : undefined;
    const title =
      count !== undefined && count > 0
        ? `抠图权益包（${count}次）`
        : readString(item, ['setmenuName']) || '抠图权益包';

    const rawAmount = readNumber(item, ['payPrice', 'orderPrice', 'setmenuPrice']) ?? 0;
    const amount = Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0;

    records.push({
      id: readId(item, ['pkId', 'orderNo']) || `cutout-order-${pageNum}-${index}`,
      title,
      timeText: formatRechargeTime(
        readString(item, ['payTime', 'finishTime', 'gmtCreate', 'gmtModified']),
      ),
      amountLabel: `¥${amount.toFixed(2)}`,
    });
  });

  return records;
}

/** 分页取充值记录（`POST /v1/bizCutoutOrder/findPageBySearch`，pageNum 从 1 起） */
export async function fetchCutoutRechargeRecordsPage(
  pageNum: number,
  pageSize = CUTOUT_RECHARGE_PAGE_SIZE,
): Promise<CutoutRechargeRecord[]> {
  const payload = await request<unknown>({
    url: '/v1/bizCutoutOrder/findPageBySearch',
    method: 'POST',
    data: { pageNum, pageSize },
    showLoading: false,
    showError: false,
  });
  return normalizeCutoutRechargeRecords(payload, pageNum);
}
