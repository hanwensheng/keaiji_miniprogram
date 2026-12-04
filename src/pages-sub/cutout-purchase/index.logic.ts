import Taro, { useDidShow, useRouter } from '@tarojs/taro';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createCutoutOrder,
  fetchCutoutPurchaseContent,
  type CutoutNoticeItem,
  type CutoutPackage,
  type CutoutPurchaseContent,
} from '@/api/modules/cutout';
import {
  getCutoutCount,
  syncCutoutCount,
  useCutoutCount,
  useCutoutSessionSynced,
  useHasCutoutRecharged,
  waitForCutoutCountIncrease,
} from '@/utils/cutout-session';
import { rememberLoginReturn } from '@/utils/login-return';
import { goBackOrTab, LOGIN_PAGE_URL } from '@/utils/navigation';

type LoadStatus = 'loading' | 'ready' | 'error';

const EMPTY_CONTENT: CutoutPurchaseContent = {
  packages: [],
  noticeItems: [{ kind: 'paragraph', text: '暂无购买须知' }],
};

function readErrorText(error: unknown, fallback: string) {
  if (!error || typeof error !== 'object') return fallback;
  const record = error as Record<string, unknown>;
  const text = record.msg ?? record.message ?? record.errMsg;
  return typeof text === 'string' && text.trim() ? text.trim() : fallback;
}

export function useCutoutPurchaseLogic() {
  const router = useRouter();
  const isMineEntry = router.params?.source === 'mine';
  const remainingCount = useCutoutCount();
  const hasRecharged = useHasCutoutRecharged();
  const isCutoutSynced = useCutoutSessionSynced();

  const [status, setStatus] = useState<LoadStatus>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [content, setContent] = useState<CutoutPurchaseContent>(EMPTY_CONTENT);
  const [selectedId, setSelectedId] = useState('');
  const [noticesVisible, setNoticesVisible] = useState(false);
  const [paying, setPaying] = useState(false);
  const payingRef = useRef(false);
  const leavingAfterPaymentRef = useRef(false);
  const didInitialShowRef = useRef(false);
  const requestIdRef = useRef(0);
  const stateRef = useRef({ status, packagesCount: 0 });
  stateRef.current = { status, packagesCount: content.packages.length };

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setStatus('loading');
    setErrorMessage('');
    try {
      const [nextContent] = await Promise.all([
        fetchCutoutPurchaseContent(),
        Taro.getStorageSync('token') ? syncCutoutCount({ force: true }) : Promise.resolve(0),
      ]);
      if (requestId !== requestIdRef.current) return;
      setContent(nextContent);
      setSelectedId((prev) =>
        nextContent.packages.some((item) => item.id === prev)
          ? prev
          : (nextContent.packages[0]?.id ?? ''),
      );
      setStatus('ready');
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setErrorMessage(readErrorText(error, '获取抠图权益失败，请稍后重试。'));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [load]);

  useDidShow(() => {
    // 首次挂载的 onShow 跳过（useEffect 已发起 load）；后续回焦刷新次数，若此前报错则自动重拉套餐
    if (!didInitialShowRef.current) {
      didInitialShowRef.current = true;
      return;
    }
    if (!Taro.getStorageSync('token') || payingRef.current || leavingAfterPaymentRef.current)
      return;
    if (
      stateRef.current.status === 'error' ||
      (stateRef.current.status === 'ready' && stateRef.current.packagesCount === 0)
    ) {
      void load();
      return;
    }
    void syncCutoutCount({ force: true });
  });

  const selected: CutoutPackage | undefined =
    content.packages.find((item) => item.id === selectedId) ?? content.packages[0];

  const goLogin = useCallback(() => {
    rememberLoginReturn();
    Taro.switchTab({ url: LOGIN_PAGE_URL }).catch(() => {});
  }, []);

  const purchase = useCallback(async () => {
    if (!selected || payingRef.current || leavingAfterPaymentRef.current) return;
    if (!Taro.getStorageSync('token')) {
      goLogin();
      return;
    }

    const beforeCount = getCutoutCount();
    payingRef.current = true;
    setPaying(true);
    Taro.showLoading({ title: '发起支付…', mask: true });

    try {
      const { payParams } = await createCutoutOrder(selected.id);
      Taro.hideLoading();
      await Taro.requestPayment({
        timeStamp: payParams.timeStamp,
        nonceStr: payParams.nonceStr,
        package: payParams.package,
        signType: payParams.signType as 'MD5' | 'HMAC-SHA256' | 'RSA',
        paySign: payParams.paySign,
      });

      Taro.showLoading({ title: '确认支付结果…', mask: true });
      const synced = await waitForCutoutCountIncrease(beforeCount);
      Taro.hideLoading();

      if (synced) {
        Taro.showToast({ title: '购买成功', icon: 'success' });
        if (!isMineEntry) {
          leavingAfterPaymentRef.current = true;
          setTimeout(() => goBackOrTab(), 600);
        }
      } else {
        Taro.showToast({ title: '支付结果确认中，请稍后查看剩余次数', icon: 'none' });
      }
    } catch (error) {
      Taro.hideLoading();
      const errMsg = String((error as { errMsg?: string })?.errMsg || '');
      const wxReason = errMsg.replace(/^requestPayment:fail\s*/i, '').trim();
      if (errMsg.includes('cancel')) {
        Taro.showToast({ title: '已取消支付', icon: 'none' });
      } else {
        Taro.showToast({
          title: wxReason || readErrorText(error, '支付失败，请稍后重试'),
          icon: 'none',
          duration: 2500,
        });
      }
    } finally {
      if (!leavingAfterPaymentRef.current) {
        payingRef.current = false;
        setPaying(false);
      }
    }
  }, [goLogin, isMineEntry, selected]);

  const handleBack = useCallback(() => {
    if (payingRef.current || leavingAfterPaymentRef.current) return;
    goBackOrTab();
  }, []);

  const handleOpenRechargeRecords = useCallback(() => {
    if (payingRef.current || leavingAfterPaymentRef.current) return;
    Taro.navigateTo({ url: '/pages-sub/cutout-recharge-records/index' }).catch(() => {});
  }, []);

  const openNotices = useCallback(() => setNoticesVisible(true), []);
  const closeNotices = useCallback(() => setNoticesVisible(false), []);

  const hasToken = Boolean(Taro.getStorageSync('token'));
  const headerReady = !hasToken || isCutoutSynced || status !== 'loading';
  const showRemainingCard = hasRecharged;

  return {
    status,
    errorMessage,
    content,
    selected,
    selectedId: selected?.id ?? '',
    setSelectedId,
    noticesVisible,
    openNotices,
    closeNotices,
    noticeItems: content.noticeItems as CutoutNoticeItem[],
    paying,
    load,
    purchase,
    handleBack,
    handleOpenRechargeRecords,
    headerReady,
    showRemainingCard,
    remainingCount,
  };
}
