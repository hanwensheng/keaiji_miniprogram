import { useCallback, useRef, useState } from 'react';
import { useDidShow } from '@tarojs/taro';
import { merchantApi } from '@/api/modules/merchant';
import type { CommissionCountResult } from '@/api/modules/merchant';

/** 金额格式化：固定两位小数 + 千分位（不依赖 Intl / toLocaleString，确保各端小程序一致） */
function formatMoney(value: string | number | null | undefined): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.00';
  const [intPart, decPart] = num.toFixed(2).split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${withCommas}.${decPart}`;
}

/** 整数数量格式化 */
function formatOrderCount(value: string | number | null | undefined): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return String(Math.trunc(num));
}

export function useMerchantCenterLogic() {
  const [stats, setStats] = useState<CommissionCountResult | null>(null);
  const [loaded, setLoaded] = useState(false);
  const fetchingRef = useRef(false);

  const fetchStats = useCallback(async () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const data = await merchantApi.findCommissionCount();
      setStats(data ?? {});
    } catch {
      // 错误提示由 request 拦截器统一处理
    } finally {
      fetchingRef.current = false;
      setLoaded(true);
    }
  }, []);

  /** 进入页面及从子页返回时刷新最新统计数据 */
  useDidShow(() => {
    void fetchStats();
  });

  const monthIncomeText = loaded ? formatMoney(stats?.dividePriceMonth) : '--';
  const monthSettledText = loaded ? `¥${formatMoney(stats?.dividePriceMonthSettled)}` : '--';
  const monthUnsettledText = loaded ? `¥${formatMoney(stats?.dividePriceMonthUnsettled)}` : '--';
  const totalIncomeText = loaded ? `¥${formatMoney(stats?.dividePriceSum)}` : '--';
  const orderCountText = loaded ? formatOrderCount(stats?.orderNum) : '--';

  const merchantName = stats?.merchantName || '';
  const merchantPhone = stats?.merchantPhone || '';
  const merchantId = stats?.merchantId != null ? String(stats.merchantId) : '';
  const minCount = stats?.minCount != null ? String(stats.minCount) : '';

  return {
    loaded,
    merchantName,
    merchantPhone,
    merchantId,
    minCount,
    monthIncomeText,
    monthSettledText,
    monthUnsettledText,
    totalIncomeText,
    orderCountText,
    refreshStats: fetchStats,
  };
}
