import { useCallback, useEffect, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { merchantApi } from '@/api/modules/merchant';
import type { BizPrintEffect } from '@/api/modules/product';
import { isAuthExpiredCode } from '@/utils/auth-expired';

export interface PricingProduct {
  printEffectId: string;
  name: string;
  image: string;
  supportMagSafe: boolean;
  caseCost: string;
  ringCost: string;
  /** 建议最低售价数值（裸壳成本价 + minCount） */
  minSuggestedPrice: number;
  /** 建议最低售价展示文本 */
  minSuggestedPriceText: string;
}

const MAX_PRICE = 999999.99;

/**
 * 清洗售价输入：仅允许数字与小数点，最多 2 位小数，整数部分最多 6 位（对应 0–999,999.99）
 */
function sanitizePriceInput(value: string): string {
  let cleaned = value.replace(/[^\d.]/g, '');
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx !== -1) {
    const intPart = cleaned.slice(0, dotIdx);
    const decPart = cleaned
      .slice(dotIdx + 1)
      .replace(/\./g, '')
      .slice(0, 2);
    cleaned = `${intPart}.${decPart}`;
  }
  if (cleaned.startsWith('.')) {
    cleaned = `0${cleaned}`;
  }
  const [rawInt, rawDec] = cleaned.split('.');
  const intTrimmed = rawInt.replace(/^0+(?=\d)/, '').slice(0, 6);
  return rawDec !== undefined ? `${intTrimmed}.${rawDec}` : intTrimmed;
}

/** 精确小数相加（按最大小数位转整数计算，避免 0.1 + 0.2 浮点误差） */
function sumDecimals(...values: Array<string | number | null | undefined>): number {
  const nums = values.map((v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  });
  const maxDecimals = nums.reduce((max, n) => {
    const str = String(n);
    const dot = str.indexOf('.');
    return Math.max(max, dot === -1 ? 0 : str.length - dot - 1);
  }, 0);
  const scale = 10 ** Math.min(maxDecimals, 6);
  const totalInt = nums.reduce((acc, n) => acc + Math.round(n * scale), 0);
  return totalInt / scale;
}

/** 成本价 / 最低价展示格式化：去掉无意义尾零 */
function formatDisplayNumber(value?: string | number | null): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return String(num);
}

function mapEffectToProduct(
  effect: BizPrintEffect,
  minCount?: string | number | null,
): PricingProduct {
  const caseCostTotal = sumDecimals(
    effect.goodsCostPrice,
    effect.goodsPlatformPrice,
    effect.shareAmount,
  );
  const ringCostTotal = sumDecimals(effect.ringCostPrice, effect.ringGuidePrice);
  const minSuggestedPrice = sumDecimals(caseCostTotal, minCount);

  return {
    printEffectId: String(effect.pkId ?? ''),
    name: effect.effectName || '',
    image: effect.imgLinks?.[0] || '',
    supportMagSafe: String(effect.isRing) === '1',
    caseCost: formatDisplayNumber(caseCostTotal),
    ringCost: formatDisplayNumber(ringCostTotal),
    minSuggestedPrice,
    minSuggestedPriceText: formatDisplayNumber(minSuggestedPrice),
  };
}

function readRouterParam(key: string): string {
  try {
    const raw = Taro.getCurrentInstance()?.router?.params?.[key];
    return raw ? decodeURIComponent(raw) : '';
  } catch {
    return '';
  }
}

export function useMerchantPricingLogic() {
  const [merchantId, setMerchantId] = useState(() => readRouterParam('merchantId'));
  const [product, setProduct] = useState<PricingProduct | null>(null);
  const [price, setPrice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      try {
        const routerMinCount = readRouterParam('minCount');
        const needFallbackStats = !merchantId || routerMinCount === '';
        const [effects, stats] = await Promise.all([
          merchantApi.findMerchantPrintEffects(),
          needFallbackStats ? merchantApi.findCommissionCount().catch(() => null) : null,
        ]);

        if (!active) return;

        if (!merchantId && stats?.merchantId != null) {
          setMerchantId(String(stats.merchantId));
        }

        const resolvedMinCount =
          routerMinCount !== ''
            ? routerMinCount
            : stats?.minCount != null
              ? String(stats.minCount)
              : 0;

        const first = Array.isArray(effects) ? effects[0] : null;
        if (first) {
          setProduct(mapEffectToProduct(first, resolvedMinCount));
          const initialPrice =
            first.goodsGuidePrice != null && Number.isFinite(Number(first.goodsGuidePrice))
              ? sanitizePriceInput(String(first.goodsGuidePrice))
              : '';
          setPrice(initialPrice);
        } else {
          setProduct(null);
        }
      } catch {
        if (active) setProduct(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
    // 仅首屏加载一次，merchantId / minCount 初始值来自路由参数
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePriceChange = useCallback((value: string) => {
    const cleaned = sanitizePriceInput(value);
    setPrice(cleaned);
    return cleaned;
  }, []);

  const handleSave = useCallback(async () => {
    if (savingRef.current || loading || !product) return;

    if (!merchantId) {
      Taro.showToast({ title: '未获取到商户信息，请返回重试', icon: 'none' });
      return;
    }

    const trimmed = price.trim().replace(/\.$/, '');
    const num = Number(trimmed);
    if (!trimmed || !Number.isFinite(num) || num < 0 || num > MAX_PRICE) {
      Taro.showToast({ title: '请输入 0–999,999.99 的有效售价', icon: 'none' });
      return;
    }

    if (num < product.minSuggestedPrice) {
      Taro.showToast({ title: `售价不能低于 ¥${product.minSuggestedPriceText}`, icon: 'none' });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    Taro.showLoading({ title: '保存中...', mask: true });
    try {
      await merchantApi.saveMerchantPrintEffect({
        merchantId,
        printEffectId: product.printEffectId,
        printEffectPrice: trimmed,
      });
      setPrice(trimmed);
      Taro.hideLoading();
      Taro.showToast({ title: '保存成功', icon: 'success' });
    } catch (err: any) {
      Taro.hideLoading();
      if (!isAuthExpiredCode(err?.code)) {
        const msg = err?.msg || err?.message || '保存失败，请重试';
        Taro.showToast({ title: msg, icon: 'none' });
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [loading, merchantId, price, product]);

  return {
    product,
    price,
    loading,
    saving,
    handlePriceChange,
    handleSave,
  };
}
