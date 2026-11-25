import { useCallback, useEffect, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { CommissionFlowStatus, merchantApi, pickCommissionPage } from '@/api/modules/merchant';
import type { OrdCommissionFlow } from '@/api/modules/merchant';

export type IncomeStatus = 'pending' | 'settled' | 'voided';

export interface IncomeRecord {
  id: string;
  orderNo: string;
  sourcePhone: string;
  createdAt: string;
  amount: string;
  status: IncomeStatus;
}

/** 每页条数（上拉加载用，与我的订单页同口径） */
const PAGE_SIZE = 10;
const PAGE_START = 1;

/** 手机号脱敏：11 位纯数字隐藏中间 4 位；已脱敏或非标准格式原样展示 */
function maskPhone(phone?: string | null): string {
  const raw = String(phone ?? '').trim();
  if (!raw) return '--';
  if (/^\d{11}$/.test(raw)) {
    return `${raw.slice(0, 3)}****${raw.slice(-4)}`;
  }
  return raw;
}

/** 金额格式化：固定两位小数 */
function formatAmount(value?: string | number | null): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.00';
  return num.toFixed(2);
}

/** 流水状态映射：0 未结算 → 待结算；1 已结算 → 已结算；2 已作废 → 已作废 */
function mapFlowStatus(flowType?: number | string): IncomeStatus {
  const code = Number(flowType);
  if (code === CommissionFlowStatus.UNSETTLED) return 'pending';
  if (code === CommissionFlowStatus.VOIDED) return 'voided';
  return 'settled';
}

function mapFlowToRecord(item: OrdCommissionFlow, pageNum: number, idx: number): IncomeRecord {
  return {
    id: String(item.pkId ?? item.orderId ?? `${pageNum}-${idx}`),
    orderNo: item.orderNo || '--',
    sourcePhone: maskPhone(item.userPhone),
    createdAt: item.gmtCreate || item.settlementDate || item.gmtModified || '',
    amount: formatAmount(item.merchantDividePrice),
    status: mapFlowStatus(item.flowType),
  };
}

export function useMerchantIncomeLogic() {
  const [records, setRecords] = useState<IncomeRecord[]>([]);
  /** 首屏整页 loading */
  const [loading, setLoading] = useState(true);
  /** 下拉刷新中（列表保留旧数据，由 ScrollView 的 refresherTriggered 受控） */
  const [refreshing, setRefreshing] = useState(false);
  /** 上拉加载下一页中 */
  const [loadingMore, setLoadingMore] = useState(false);
  /** 是否还有下一页 */
  const [hasMore, setHasMore] = useState(true);

  /** 当前已加载到的页码 */
  const pageRef = useRef(PAGE_START);
  /** 已加载条数（避免把 records 放进依赖导致重复重建回调） */
  const loadedCountRef = useRef(0);
  /** 防同一帧重复触发 onScrollToLower */
  const loadingMoreRef = useRef(false);

  /**
   * 拉取指定页（`POST /v1/ordCommissionFlow/findPageBySearch`）
   *
   * @param pageNum 页码
   * @param append true = 上拉追加，false = 刷新覆盖
   */
  const fetchPage = useCallback(async (pageNum: number, append: boolean) => {
    const result = await merchantApi.findCommissionPage({
      pageNum,
      pageSize: PAGE_SIZE,
    });
    const { list: rawList, total } = pickCommissionPage(result);
    const list = rawList.map((item, idx) => mapFlowToRecord(item, pageNum, idx));

    setRecords((prev) => (append ? [...prev, ...list] : list));
    pageRef.current = pageNum;

    const totalLoaded = (append ? loadedCountRef.current : 0) + list.length;
    loadedCountRef.current = totalLoaded;
    setHasMore(total !== null ? totalLoaded < total : list.length >= PAGE_SIZE);
  }, []);

  /** 重载第一页（下拉刷新 / 初始化） */
  const refresh = useCallback(
    async (mode: 'init' | 'pull' = 'init') => {
      if (mode === 'pull') setRefreshing(true);
      else setLoading(true);

      loadedCountRef.current = 0;
      setHasMore(true);
      try {
        await fetchPage(PAGE_START, false);
      } catch {
        if (mode === 'pull') {
          Taro.showToast({ title: '刷新失败，请重试', icon: 'none' });
        } else {
          setRecords([]);
          setHasMore(false);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchPage],
  );

  /** 首屏自动加载第一页 */
  useEffect(() => {
    void refresh('init');
  }, [refresh]);

  /** 上拉加载下一页（ScrollView 的 onScrollToLower 调用） */
  const loadMore = useCallback(async () => {
    if (loading || refreshing || loadingMore || loadingMoreRef.current || !hasMore) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      await fetchPage(pageRef.current + 1, true);
    } catch {
      setHasMore(false);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage, hasMore, loading, loadingMore, refreshing]);

  return {
    records,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  };
}
