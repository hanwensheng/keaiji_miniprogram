import Taro from '@tarojs/taro';
import { ErrorCode } from '@/api/common';
import { orderApi } from '@/api/modules/order';
import type { OrdOrder } from '@/api/modules/order';
import { isAuthExpiredCode } from '@/utils/auth-expired';
import { isMiniProgramOrder, isVoucherOrder } from '@/utils/order-status';

/** 微信官方「确认收货组件」固定 AppID（用于 `App.onShow` 识别 `referrerInfo` 来源） */
export const WEAPP_ORDER_CONFIRM_APPID = 'wx1183b055aeec94d1';

/** `openBusinessView` 拉起确认收货组件的固定业务类型 */
export const WEAPP_ORDER_CONFIRM_BUSINESS_TYPE = 'weappOrderConfirm';

/** 微信支付商户号 */
export const WEAPP_ORDER_CONFIRM_MERCHANT_ID = '1701266000';

/** 同一笔订单完成确认收货后的去重窗口（避免重复触发 App.onShow 携带旧 referrerInfo 重提） */
const CONFIRM_DEDUPE_MS = 5000;

/** 微信回调后调自有后端确认收货遇网络/超时错误时的重试延迟 (ms) */
const RETRY_DELAY_MS = 500;

type OpenBusinessViewFn = (options: {
  businessType: string;
  extraData: Record<string, unknown>;
  success?: (res: unknown) => void;
  fail?: (err: { errMsg?: string }) => void;
}) => void;

declare const wx: { openBusinessView?: OpenBusinessViewFn } | undefined;

interface WeappOrderConfirmExtraData {
  status?: 'success' | 'fail' | 'cancel' | string;
  errormsg?: string;
  req_extradata?: {
    transaction_id?: string;
    merchant_id?: string;
    merchant_trade_no?: string;
  };
}

interface PendingConfirmReceipt {
  pkId: string;
  submitting: boolean;
}

let pending: PendingConfirmReceipt | null = null;
/** `showModal` 等待期或 `openBusinessView` 拉起期防连点锁 */
let interacting = false;
/** 最近刚确认成功的订单记录（短时间内防重复回调） */
let lastConfirmed: { pkId: string; at: number } | null = null;

/**
 * 解析可用的 `openBusinessView` 实现
 *
 * 微信侧 `canIUse('openBusinessView')` 在部分基础库/开发者工具中会返回 false，
 * 且 Taro 4.2.0 的 `needPromiseApis` 未收录该 API；直接探测原生 `wx.openBusinessView`
 *（兜底 `Taro.openBusinessView`）并以回调方式拉起。
 */
function resolveOpenBusinessView(): OpenBusinessViewFn | null {
  if (typeof wx !== 'undefined' && typeof wx?.openBusinessView === 'function') {
    return wx.openBusinessView.bind(wx);
  }
  if (typeof Taro.openBusinessView === 'function') {
    return (Taro.openBusinessView as unknown as OpenBusinessViewFn).bind(Taro);
  }
  return null;
}

/**
 * 拉起微信确认收货半屏组件（`weappOrderConfirm`）
 *
 * 传入微信支付商户号 `merchant_id` 与商户订单号 `merchant_trade_no`（订单主键 `pkId`）；
 * 确认结果不在此接口返回，而是在 `App.onShow`（`handleWeappConfirmReceiptShow`）里接收，
 * 回调后用订单主键 `pkId` 调自有后端确认收货接口。
 */
export async function startWeappConfirmReceipt(pkId: string | number): Promise<void> {
  const id = String(pkId ?? '').trim();
  if (!id || interacting || pending?.submitting) return;

  const openBusinessView = resolveOpenBusinessView();
  if (!openBusinessView) {
    Taro.showToast({ title: '请升级微信版本后再试', icon: 'none', duration: 2000 });
    return;
  }

  interacting = true;
  pending = { pkId: id, submitting: false };

  try {
    await new Promise<void>((resolve, reject) => {
      openBusinessView({
        businessType: WEAPP_ORDER_CONFIRM_BUSINESS_TYPE,
        extraData: {
          merchant_id: WEAPP_ORDER_CONFIRM_MERCHANT_ID,
          merchant_trade_no: id,
        },
        success: () => resolve(),
        fail: (err) => reject(err),
      });
    });
  } catch (err: unknown) {
    if (pending?.pkId === id && !pending.submitting) {
      pending = null;
    }

    const errMsg = String((err as { errMsg?: string } | null | undefined)?.errMsg || '');
    if (/cancel/i.test(errMsg)) return;

    const reason = errMsg.replace(/^openBusinessView:fail\s*/i, '').trim();
    Taro.showToast({
      title: (reason || '拉起确认收货失败，请重试').slice(0, 20),
      icon: 'none',
      duration: 2000,
    });
  } finally {
    interacting = false;
  }
}

interface ConfirmErrorShape {
  code?: string | number | null;
  msg?: string;
  message?: string;
}

/**
 * 调用自有后端确认收货；开启 `retryOnNetworkError` 时，遇网络/超时波动自动重试一次
 */
async function callBackendConfirmReceipt(
  pkId: string,
  retryOnNetworkError: boolean,
): Promise<void> {
  if (!retryOnNetworkError) {
    await orderApi.confirmReceiptOrdOrder(pkId);
    return;
  }

  try {
    await orderApi.confirmReceiptOrdOrder(pkId, false);
  } catch (err: unknown) {
    const error = (err ?? {}) as ConfirmErrorShape;
    const isNetworkOrTimeout =
      error.code === ErrorCode.NETWORK_ERROR || error.code === ErrorCode.TIMEOUT;

    if (isNetworkOrTimeout) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      await orderApi.confirmReceiptOrdOrder(pkId, true);
      return;
    }

    // 非网络/超时错误（如业务错误、HTTP 错误），且非登录过期时补弹错误提示
    if (!isAuthExpiredCode(error.code) && error.code !== ErrorCode.UNAUTHORIZED) {
      const msg = String(error.msg || error.message || '').trim();
      if (msg) {
        Taro.showToast({ title: msg, icon: 'none', duration: 2000 });
      }
    }
    throw err;
  }
}

/**
 * 提交自有后端确认收货并广播刷新（微信确认收货组件成功回调与兑换码直调共用）
 */
async function submitBackendConfirmReceipt(
  pkId: string,
  options: { showSuccessToast: boolean; retryOnNetworkError?: boolean },
): Promise<void> {
  pending = { pkId, submitting: true };
  try {
    await callBackendConfirmReceipt(pkId, Boolean(options.retryOnNetworkError));
    lastConfirmed = { pkId, at: Date.now() };
    if (options.showSuccessToast) {
      Taro.showToast({ title: '已确认收货', icon: 'success', duration: 2000 });
    }
    Taro.eventCenter.trigger('orders:refresh');
    Taro.eventCenter.trigger('order-detail:refresh');
  } catch {
    // 错误提示已由 request 或 callBackendConfirmReceipt 处理
  } finally {
    pending = null;
  }
}

/**
 * 兑换码订单直接确认收货（不走微信确认收货组件，弹二次确认后直接调自有后端接口）
 */
async function confirmReceiptDirectly(pkId: string | number): Promise<void> {
  const id = String(pkId ?? '').trim();
  if (!id || interacting || pending?.submitting) return;

  interacting = true;
  try {
    const res = await Taro.showModal({ title: '提示', content: '确认已收到货吗？' });
    if (!res.confirm || pending?.submitting) return;

    await submitBackendConfirmReceipt(id, { showSuccessToast: true });
  } finally {
    interacting = false;
  }
}

/**
 * 统一确认收货入口（订单列表页 + 订单详情页共用）
 *
 * - App 订单（无 `merchantId`）：逻辑层兜底拦截（页面已隐藏按钮）
 * - 兑换码订单（`voucherId` + `voucherNo`）：未走微信支付，直接走自有后端确认收货
 * - 正常微信支付小程序订单：拉起微信确认收货组件，回调成功后再调自有后端接口
 */
export async function confirmOrderReceipt(
  order: Pick<OrdOrder, 'pkId' | 'merchantId' | 'voucherId' | 'voucherNo'>,
): Promise<void> {
  if (!isMiniProgramOrder(order)) return;

  if (isVoucherOrder(order)) {
    await confirmReceiptDirectly(order.pkId);
    return;
  }

  await startWeappConfirmReceipt(order.pkId);
}

/**
 * 在 `App.useDidShow(options)` 中处理微信确认收货组件关闭后的回调
 *
 * - 校验 `options.referrerInfo.appId === WEAPP_ORDER_CONFIRM_APPID`
 * - `status === 'success'` 时调用自有后端 `POST /v1/ordOrder/confirmReceipt/{pkId}`，
 *   成功后静默刷新列表与详情（微信组件本身已展示「已确认收货」提示，不再重复弹窗）。
 */
export async function handleWeappConfirmReceiptShow(
  options?: Taro.getLaunchOptionsSync.LaunchOptions,
): Promise<void> {
  const referrerInfo = options?.referrerInfo as
    { appId?: string; extraData?: WeappOrderConfirmExtraData } | undefined;

  if (referrerInfo?.appId !== WEAPP_ORDER_CONFIRM_APPID) {
    // 非确认收货组件回调（如用户切后台放弃半屏后返回），清理未提交的挂起态以免锁死按钮
    if (pending && !pending.submitting) {
      pending = null;
    }
    return;
  }

  if (pending?.submitting) return;

  const extraData = referrerInfo.extraData;
  const status = extraData?.status;
  const targetPkId =
    pending?.pkId || String(extraData?.req_extradata?.merchant_trade_no || '').trim();

  if (status === 'success') {
    if (!targetPkId) {
      pending = null;
      return;
    }

    if (
      lastConfirmed &&
      lastConfirmed.pkId === targetPkId &&
      Date.now() - lastConfirmed.at < CONFIRM_DEDUPE_MS
    ) {
      pending = null;
      return;
    }

    await submitBackendConfirmReceipt(targetPkId, {
      showSuccessToast: false,
      retryOnNetworkError: true,
    });
    return;
  }

  if (status === 'fail') {
    pending = null;
    const reason = String(extraData?.errormsg || '').trim();
    Taro.showToast({
      title: (reason || '确认收货失败，请重试').slice(0, 20),
      icon: 'none',
      duration: 2000,
    });
    return;
  }

  // 用户取消（'cancel'）或无有效状态，静默清理挂起态
  pending = null;
}
