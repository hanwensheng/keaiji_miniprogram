import Taro from '@tarojs/taro';
import { useSyncExternalStore } from 'react';
import { userApi } from '@/api/modules/user';

/**
 * 抠图剩余次数与历史充值状态（跨页共享的内存状态）
 *
 * 数据源：`GET /v1/appUser/find` 的 `remainingCount` / `rechargeCount` / `rechargeTime`
 * （与 App 的 `features/diy/cutout-session.ts` 同口径）。
 * 编辑页 / 购买页都订阅这里；购买成功后轮询刷新，抠图成功扣 1 次，退出登录时重置。
 */

let remaining = 0;
let hasRecharged = false;
let syncedToken: string | null = null;
let requestGeneration = 0;
let inFlight: Promise<number> | null = null;
const listeners = new Set<() => void>();

function currentToken() {
  return Taro.getStorageSync('token') || '';
}

function notify() {
  listeners.forEach((listener) => listener());
}

export function getCutoutCount() {
  return remaining;
}

export function getHasCutoutRecharged() {
  return hasRecharged;
}

export function isCutoutSessionSynced() {
  const token = currentToken();
  return Boolean(token && syncedToken === token);
}

export function subscribeCutoutCount(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetCutoutSession() {
  const changed = remaining !== 0 || hasRecharged || syncedToken !== null;
  requestGeneration += 1;
  inFlight = null;
  remaining = 0;
  hasRecharged = false;
  syncedToken = null;
  if (changed) notify();
}

function readRemainingCount(record: Record<string, unknown>): number | undefined {
  // 接口没给这个字段时保留内存值，别把已有次数误清成 0（同 App）
  if (!('remainingCount' in record)) return undefined;
  const raw = record.remainingCount;
  if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(0, Math.floor(parsed));
}

function readHasRecharged(record: Record<string, unknown>): boolean | undefined {
  if (!('rechargeCount' in record) && !('rechargeTime' in record)) return undefined;
  const rawCount = record.rechargeCount;
  const parsedCount =
    typeof rawCount === 'number'
      ? rawCount
      : typeof rawCount === 'string' && rawCount.trim()
        ? Number(rawCount)
        : undefined;
  const rechargeTime = typeof record.rechargeTime === 'string' ? record.rechargeTime.trim() : '';
  return (
    (parsedCount !== undefined && Number.isFinite(parsedCount) && parsedCount > 0) ||
    Boolean(rechargeTime)
  );
}

/** 同步剩余次数；`force` 忽略 token 缓存，用于支付返回后强制刷新 */
export async function syncCutoutCount(options?: { force?: boolean }): Promise<number> {
  const token = currentToken();
  if (!token) {
    resetCutoutSession();
    return 0;
  }
  if (!options?.force && syncedToken === token) return remaining;
  if (inFlight) return inFlight;

  const generation = requestGeneration;
  const task = (async () => {
    try {
      const payload = await userApi.find();
      if (generation !== requestGeneration || currentToken() !== token) return remaining;

      let changed = false;
      if (syncedToken !== token) {
        syncedToken = token;
        changed = true;
      }

      if (payload && typeof payload === 'object') {
        const record = payload as Record<string, unknown>;
        const nextCount = readRemainingCount(record);
        if (nextCount !== undefined && nextCount !== remaining) {
          remaining = nextCount;
          changed = true;
        }
        const nextRecharged = readHasRecharged(record);
        if (nextRecharged !== undefined && nextRecharged !== hasRecharged) {
          hasRecharged = nextRecharged;
          changed = true;
        }
      }

      if (changed) notify();
    } catch {
      // 查询失败保留当前内存值；登录失效由请求拦截器统一处理
    }
    return remaining;
  })().finally(() => {
    if (inFlight === task) inFlight = null;
  });

  inFlight = task;
  return task;
}

/** 抠图成功扣 1 次 */
export function consumeCutoutCount() {
  requestGeneration += 1;
  inFlight = null;
  remaining = Math.max(0, remaining - 1);
  notify();
}

/** 支付返回后等次数涨上来（后端到账有延迟，App 同款轮询） */
export async function waitForCutoutCountIncrease(
  beforeCount: number,
  maxAttempts = 5,
  delayMs = 800,
) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const next = await syncCutoutCount({ force: true });
    if (next > beforeCount) return true;
    if (attempt < maxAttempts - 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return getCutoutCount() > beforeCount;
}

/** 组件里订阅剩余次数 */
export function useCutoutCount() {
  return useSyncExternalStore(subscribeCutoutCount, getCutoutCount, getCutoutCount);
}

/** 组件里订阅是否历史充值过 */
export function useHasCutoutRecharged() {
  return useSyncExternalStore(subscribeCutoutCount, getHasCutoutRecharged, getHasCutoutRecharged);
}

/** 组件里订阅当前登录态是否已完成一次抠图次数同步 */
export function useCutoutSessionSynced() {
  return useSyncExternalStore(subscribeCutoutCount, isCutoutSessionSynced, isCutoutSessionSynced);
}
