import { useCallback, useRef, useState } from 'react';
import Taro from '@tarojs/taro';

export interface IncomeRecord {
  id: string;
  orderNo: string;
  sourcePhone: string;
  createdAt: string;
  amount: string;
  status: 'pending' | 'settled';
}

/** 每页条数（上拉加载用，与我的订单页同口径） */
const PAGE_SIZE = 10;
const PAGE_START = 1;

/** 静态调试数据（共 25 条 / 3 页，后续接入真实接口时直接替换 fetchPage 即可） */
const MOCK_TOTAL = 25;
const MOCK_RECORDS: IncomeRecord[] = Array.from({ length: MOCK_TOTAL }, (_, idx) => {
  const isFirst = idx === 0;
  return {
    id: `income-${idx + 1}`,
    orderNo: `20260816${String(idx + 1).padStart(4, '0')}`,
    sourcePhone: '186****8783',
    createdAt: isFirst ? '2026-08-16 10:00:00' : '2026-08-15 10:00:00',
    amount: '3.00',
    status: isFirst ? 'pending' : 'settled',
  };
});

/** 模拟分页查询（接接口时替换为真实 API 调用） */
function queryMockPage(
  pageNum: number,
  pageSize: number,
): Promise<{ list: IncomeRecord[]; total: number }> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const start = (pageNum - 1) * pageSize;
      resolve({
        list: MOCK_RECORDS.slice(start, start + pageSize),
        total: MOCK_RECORDS.length,
      });
    }, 300);
  });
}

export function useMerchantIncomeLogic() {
  const [records, setRecords] = useState<IncomeRecord[]>(() => MOCK_RECORDS.slice(0, PAGE_SIZE));
  /** 首屏整页 loading（接真实接口后置初始 loading 为 true 即可） */
  const [loading, setLoading] = useState(false);
  /** 下拉刷新中（列表保留旧数据，由 ScrollView 的 refresherTriggered 受控） */
  const [refreshing, setRefreshing] = useState(false);
  /** 上拉加载下一页中 */
  const [loadingMore, setLoadingMore] = useState(false);
  /** 是否还有下一页 */
  const [hasMore, setHasMore] = useState(MOCK_RECORDS.length > PAGE_SIZE);

  /** 当前已加载到的页码 */
  const pageRef = useRef(PAGE_START);
  /** 已加载条数（避免把 records 放进依赖导致重复重建回调） */
  const loadedCountRef = useRef(Math.min(PAGE_SIZE, MOCK_RECORDS.length));
  /** 防同一帧重复触发 onScrollToLower */
  const loadingMoreRef = useRef(false);

  /**
   * 拉取指定页
   *
   * @param pageNum 页码
   * @param append true = 上拉追加，false = 刷新覆盖
   */
  const fetchPage = useCallback(async (pageNum: number, append: boolean) => {
    const { list, total } = await queryMockPage(pageNum, PAGE_SIZE);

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
