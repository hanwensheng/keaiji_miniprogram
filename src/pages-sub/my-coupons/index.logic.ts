import { useCallback, useEffect, useRef, useState } from 'react';
import Taro, { useDidShow } from '@tarojs/taro';
import {
  VOUCHER_PAGE_SIZE,
  VoucherStatus,
  fetchVoucherPage,
  type VoucherItem,
} from '@/api/modules/voucher';
import { openSpecDrawerOnTabBar } from '@/hooks/useSpecDrawer';

export type CouponTabKey = 'unused' | 'used' | 'expired';

export const COUPON_TABS: { key: CouponTabKey; label: string; voucherStatus: number }[] = [
  { key: 'unused', label: '待使用', voucherStatus: VoucherStatus.UN_USE },
  { key: 'used', label: '已使用', voucherStatus: VoucherStatus.USED },
  { key: 'expired', label: '已过期', voucherStatus: VoucherStatus.EXPIRED },
];

function dedupeVouchers(list: VoucherItem[]) {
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
  return typeof text === 'string' && text.trim() ? text.trim() : '获取优惠券失败，请稍后重试';
}

function resolveHasMore(loadedRawCount: number, rawCount: number, total?: number): boolean {
  if (rawCount <= 0) return false;
  if (total !== undefined) return loadedRawCount < total;
  return rawCount >= VOUCHER_PAGE_SIZE;
}

export function useMyCouponsLogic() {
  const [activeTab, setActiveTab] = useState<CouponTabKey>('unused');
  const [coupons, setCoupons] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const activeVoucherStatus =
    COUPON_TABS.find((tab) => tab.key === activeTab)?.voucherStatus ?? VoucherStatus.UN_USE;

  const pageRef = useRef(1);
  const loadedRawCountRef = useRef(0);
  const couponsRef = useRef<VoucherItem[]>([]);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const refreshingRef = useRef(false);
  const hasLoadedOnceRef = useRef(false);
  const errorMessageRef = useRef('');
  const activeVoucherStatusRef = useRef<number>(activeVoucherStatus);
  couponsRef.current = coupons;
  errorMessageRef.current = errorMessage;
  activeVoucherStatusRef.current = activeVoucherStatus;

  const loadFirstPage = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    refreshingRef.current = false;
    setRefreshing(false);
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    setErrorMessage('');
    try {
      const page = await fetchVoucherPage({
        pageNum: 1,
        pageSize: VOUCHER_PAGE_SIZE,
        voucherStatus: activeVoucherStatus,
      });
      if (requestId !== requestIdRef.current) return;
      const nextList = dedupeVouchers(page.list);
      loadedRawCountRef.current = page.rawCount;
      setCoupons(nextList);
      setHasMore(resolveHasMore(page.rawCount, page.rawCount, page.total));
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      if (requestId === requestIdRef.current) setErrorMessage(getErrorMessage(error));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [activeVoucherStatus]);

  /** 回到页面：静默重拉当前 Tab 已加载的所有页（失败保留现有列表） */
  const reloadLoadedPagesSilently = useCallback(async () => {
    const pageCount = Math.max(1, pageRef.current);
    const requestId = ++requestIdRef.current;
    refreshingRef.current = false;
    setRefreshing(false);
    loadingMoreRef.current = false;
    setLoadingMore(false);
    const status = activeVoucherStatusRef.current;
    try {
      const pages: VoucherItem[][] = [];
      let loadedRawCount = 0;
      let lastRawCount = 0;
      let latestTotal: number | undefined;
      for (let page = 1; page <= pageCount; page += 1) {
        const res = await fetchVoucherPage({
          pageNum: page,
          pageSize: VOUCHER_PAGE_SIZE,
          voucherStatus: status,
        });
        if (requestId !== requestIdRef.current) return;
        pages.push(res.list);
        loadedRawCount += res.rawCount;
        lastRawCount = res.rawCount;
        if (res.total !== undefined) latestTotal = res.total;
        if (res.rawCount < VOUCHER_PAGE_SIZE) break;
      }
      if (requestId !== requestIdRef.current) return;
      const nextList = dedupeVouchers(pages.flat());
      loadedRawCountRef.current = loadedRawCount;
      setCoupons(nextList);
      setHasMore(resolveHasMore(loadedRawCount, lastRawCount, latestTotal));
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
    setLoading(false);
    loadingMoreRef.current = false;
    setLoadingMore(false);
    try {
      const page = await fetchVoucherPage({
        pageNum: 1,
        pageSize: VOUCHER_PAGE_SIZE,
        voucherStatus: activeVoucherStatus,
      });
      if (requestId !== requestIdRef.current) return;
      const nextList = dedupeVouchers(page.list);
      loadedRawCountRef.current = page.rawCount;
      setCoupons(nextList);
      setHasMore(resolveHasMore(page.rawCount, page.rawCount, page.total));
      setErrorMessage('');
      pageRef.current = 1;
      hasLoadedOnceRef.current = true;
    } catch (error) {
      if (requestId === requestIdRef.current) {
        Taro.showToast({ title: getErrorMessage(error), icon: 'none' });
      }
    } finally {
      if (requestId === requestIdRef.current) {
        refreshingRef.current = false;
        setRefreshing(false);
      }
    }
  }, [activeVoucherStatus]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loading || refreshing || loadingMoreRef.current || refreshingRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const nextPage = pageRef.current + 1;
    const requestId = requestIdRef.current;
    try {
      const page = await fetchVoucherPage({
        pageNum: nextPage,
        pageSize: VOUCHER_PAGE_SIZE,
        voucherStatus: activeVoucherStatus,
      });
      if (requestId !== requestIdRef.current) return;
      const nextList = dedupeVouchers([...couponsRef.current, ...page.list]);
      const nextRawCount = loadedRawCountRef.current + page.rawCount;
      loadedRawCountRef.current = nextRawCount;
      setCoupons(nextList);
      setHasMore(resolveHasMore(nextRawCount, page.rawCount, page.total));
      if (page.rawCount > 0) pageRef.current = nextPage;
    } catch (error) {
      if (requestId === requestIdRef.current) {
        Taro.showToast({ title: getErrorMessage(error), icon: 'none' });
      }
    } finally {
      if (requestId === requestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [activeVoucherStatus, hasMore, loading, refreshing]);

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

  const handleTabChange = useCallback(
    (nextTab: CouponTabKey) => {
      if (nextTab === activeTab) return;
      requestIdRef.current += 1;
      refreshingRef.current = false;
      setRefreshing(false);
      loadingMoreRef.current = false;
      setLoadingMore(false);
      setCoupons([]);
      setHasMore(false);
      setErrorMessage('');
      setLoading(true);
      pageRef.current = 1;
      loadedRawCountRef.current = 0;
      hasLoadedOnceRef.current = false;
      setActiveTab(nextTab);
    },
    [activeTab],
  );

  /** 点击可用券「去使用」：切回首页并打开规格抽屉 */
  const handleUseCoupon = useCallback(() => {
    openSpecDrawerOnTabBar(0);
  }, []);

  return {
    activeTab,
    coupons,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    handleTabChange,
    reload: loadFirstPage,
    refresh,
    loadMore,
    handleUseCoupon,
  };
}
