import Taro, { useDidShow } from '@tarojs/taro';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CUTOUT_RECHARGE_PAGE_SIZE,
  fetchCutoutRechargeRecordsPage,
  type CutoutRechargeRecord,
} from '@/api/modules/cutout';

function dedupeRecords(list: CutoutRechargeRecord[]) {
  const seen = new Set<string>();
  return list.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function getErrorMessage(error: unknown) {
  const record = (error && typeof error === 'object' ? error : {}) as Record<string, unknown>;
  const text = record.msg ?? record.message ?? record.errMsg;
  return typeof text === 'string' && text.trim() ? text.trim() : '获取充值记录失败，请稍后重试';
}

/** 充值记录（口径同 App `cutout-recharge-records/index.logic.ts`：分页 10 条、下拉刷新、回到页面静默刷新已加载页） */
export function useCutoutRechargeRecordsLogic() {
  const [records, setRecords] = useState<CutoutRechargeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const pageRef = useRef(1);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const refreshingRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);
  const errorMessageRef = useRef('');
  errorMessageRef.current = errorMessage;

  const loadFirstPage = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setErrorMessage('');
    try {
      const page = await fetchCutoutRechargeRecordsPage(1, CUTOUT_RECHARGE_PAGE_SIZE);
      if (requestId !== requestIdRef.current) return;
      setRecords(dedupeRecords(page));
      setHasMore(page.length === CUTOUT_RECHARGE_PAGE_SIZE);
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      if (requestId === requestIdRef.current) setErrorMessage(getErrorMessage(error));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  /** 回到页面：静默重拉已加载的所有页（失败保留现有列表） */
  const reloadLoadedPagesSilently = useCallback(async () => {
    const pageCount = Math.max(1, pageRef.current);
    const requestId = ++requestIdRef.current;
    try {
      const pages: CutoutRechargeRecord[][] = [];
      for (let page = 1; page <= pageCount; page += 1) {
        const list = await fetchCutoutRechargeRecordsPage(page, CUTOUT_RECHARGE_PAGE_SIZE);
        if (requestId !== requestIdRef.current) return;
        pages.push(list);
        if (list.length < CUTOUT_RECHARGE_PAGE_SIZE) break;
      }
      setRecords(dedupeRecords(pages.flat()));
      setHasMore((pages[pages.length - 1] ?? []).length === CUTOUT_RECHARGE_PAGE_SIZE);
      pageRef.current = pages.length;
      setErrorMessage('');
    } catch {
      // 静默刷新失败保留现有列表
    }
  }, []);

  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    const requestId = ++requestIdRef.current;
    try {
      const page = await fetchCutoutRechargeRecordsPage(1, CUTOUT_RECHARGE_PAGE_SIZE);
      if (requestId !== requestIdRef.current) return;
      setRecords(dedupeRecords(page));
      setHasMore(page.length === CUTOUT_RECHARGE_PAGE_SIZE);
      setErrorMessage('');
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      Taro.showToast({ title: getErrorMessage(error), icon: 'none' });
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!hasMore || loading || refreshing || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const nextPage = pageRef.current + 1;
    const requestId = requestIdRef.current;
    try {
      const page = await fetchCutoutRechargeRecordsPage(nextPage, CUTOUT_RECHARGE_PAGE_SIZE);
      if (requestId !== requestIdRef.current) return;
      setRecords((prev) => dedupeRecords([...prev, ...page]));
      setHasMore(page.length === CUTOUT_RECHARGE_PAGE_SIZE);
      if (page.length > 0) pageRef.current = nextPage;
    } catch (error) {
      Taro.showToast({ title: getErrorMessage(error), icon: 'none' });
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, loading, refreshing]);

  useEffect(() => {
    void loadFirstPage();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadFirstPage]);

  useDidShow(() => {
    if (hasLoadedOnceRef.current) {
      void reloadLoadedPagesSilently();
      return;
    }
    if (errorMessageRef.current) {
      void loadFirstPage();
    }
  });

  return {
    records,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    reload: loadFirstPage,
    refresh,
    loadMore,
  };
}
