import Taro from '@tarojs/taro';
import { currentUserId, saveDesignDraft } from '@/utils/design-draft';
import type { DesignPreviewData } from '@/utils/design-preview';

/**
 * 「意外退出」用的**工作快照**（用户 2026-10-09 的弹窗设计）
 *
 * ⚠️ 为什么是"边做边存"而不是"退出时存"：小程序**拿不到被杀掉的回调** —— 上滑杀进程、iOS 侧滑杀、
 * 系统回收内存，这些进程直接没了，`onHide` / `onUnload` 都不会执行。能可靠的只有一件事：
 * **编辑页里设计一变就（防抖）写进 storage**（storage 是持久化的，被杀也还在），
 * 下次进首页发现残留就弹「意外退出」。
 *
 * ⚠️ **"残留 = 意外"这个判断为什么成立**（用户 2026-10-09）：所有能识别的离开方式都会把它清掉 ——
 * 「保存草稿并退出」/「直接退出」（编辑页）、**系统返回（侧滑 / Android 物理返回键）走 `useUnload`
 * 静默存草稿**、**下单支付成功**（确认订单页）；画布被删空也会清。所以还剩着快照的，就只可能是
 * 被杀 / 崩溃 / 系统回收 —— 也就是**真的意外**。
 *
 * 于是不再需要"问过没问过 / 内容变没变"这套去重（曾经有过 `asked` 字段）：有快照就弹，而弹窗
 * 只有「忽略（存草稿 + 清掉）」「重新打开（进编辑页接着做）」「✕（= 忽略）」三个出口，**必须解决掉
 * 才会消失** → 所以"一次意外只会弹一次"是天然成立的（这也正合用户最初的要求）。
 */
export const WORKING_STORAGE_KEY = 'designWorking';

/**
 * 超过这个时间的工作快照**不再打扰**，改成**静默转成草稿**
 *
 * 用户 2026-10-09 让我定："没考虑过这个时间限制，你决定吧" —— 取 **7 天**：
 * 一周内还问一句（正常人的"意外退出-明天再弄"都在这个范围内），再久就别弹了（早忘光了，
 * 弹出来只会莫名其妙），但也**不丢**（静默落成草稿，用户去草稿箱能找到）。
 */
const WORKING_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 这份设计有没有内容（背景 / 前景任一场景有图层）
 *
 * 空设计既**不值得弹窗**、也**不值得存草稿**（用户 2026-10-09）。编辑页、本模块三处都用它。
 */
export function hasDesignContent(design: DesignPreviewData): boolean {
  return design.bg.length > 0 || design.fg.length > 0;
}

export interface WorkingDesign {
  /** 设计快照（和草稿、预览页 / 确认订单页读的同一份结构） */
  design: DesignPreviewData;
  /** 最后一次写入时间（毫秒）—— 也是"超没超 7 天"的判据 */
  updatedAt: number;
  /**
   * 归属账号（`userInfo.pkId`，同草稿的 `userId`）
   *
   * ⚠️ 2026-11-10：之前不按账号隔离 —— A 编辑到一半被杀、退出登录后 B 进来，首页会弹
   * 「意外退出」并看到 **A 的设计**（图层里还带着 A 的图片）。现在写入时带账号，读取时过滤。
   * 老数据没有这个字段 → 当"无主"照旧可见（只为兼容本地旧快照）。
   */
  userId?: string;
}

/** 写工作快照（编辑页设计一变就调，防抖 ~1s + `useDidHide` 补一次） */
export function saveWorkingDesign(design: DesignPreviewData) {
  // 空设计不写（调用方也拦了，这里兜一层）：**存下的快照一定有内容** —— 后面所有"转草稿"的地方
  // 就可以放心用，不会生出"没有任何图层的草稿"（用户 2026-10-09："没有任何图层的侧滑返回也不需要保存草稿"）
  if (!hasDesignContent(design)) return;
  try {
    const payload: WorkingDesign = { design, updatedAt: Date.now(), userId: currentUserId() };
    Taro.setStorageSync(WORKING_STORAGE_KEY, payload);
  } catch {
    // 存不下就算了，不能影响编辑
  }
}

/** 清掉工作快照（正常出口：保存草稿并退出 / 直接退出 / 系统返回 / 下单成功 / 画布删空） */
export function clearWorkingDesign() {
  try {
    Taro.removeStorageSync(WORKING_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * 原样读（不管超没超期）—— 编辑页「重新打开」恢复画布、`useUnload` 判断"是不是走正常出口"都用它
 *
 * ⚠️ **按账号过滤**：别人留下的快照当不存在（不弹窗、不恢复）。不清掉它 —— 那个账号重新登录后
 * 还能接着用（老数据没有 `userId`，当无主照旧返回）。
 */
export function readWorkingDesign(): WorkingDesign | null {
  try {
    const raw = Taro.getStorageSync(WORKING_STORAGE_KEY) as WorkingDesign | '';
    if (!raw || typeof raw !== 'object' || !raw.design) return null;
    if (raw.userId && raw.userId !== currentUserId()) return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * 原样读**任意账号**的工作快照（不做账号过滤）—— **只给"本地图片清理"用**
 *
 * `readWorkingDesign()` 会把别人的快照当成不存在（界面口径），但清理孤儿图片时必须算上它
 * （快照里的图片文件同样是"被引用的"，见 `utils/local-image.ts`）。
 */
export function readAnyWorkingDesign(): WorkingDesign | null {
  try {
    const raw = Taro.getStorageSync(WORKING_STORAGE_KEY) as WorkingDesign | '';
    if (!raw || typeof raw !== 'object' || !raw.design) return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * 把残留**落成草稿**（不弹窗）—— 给"打开全新设计"时兜底用
 *
 * 极端路径：冷启动直接落在编辑页（首页那次弹窗没机会出现），用户随手开始新设计 →
 * 快照被覆盖前先把它存成草稿，保证"什么都不丢"。
 */
export function rescuePendingWorkingDesign() {
  const working = readWorkingDesign();
  if (!working) return;
  // 存下来的快照一定有内容（`saveWorkingDesign` 拦了空设计）；真碰到空的老数据就只清、不存草稿。
  // 带上快照自己的 lineage：从草稿箱改出来的设计**只更新原来那条**（用户 2026-11-10）
  if (hasDesignContent(working.design)) saveDesignDraft(working.design, working.design.fromDraftId);
  clearWorkingDesign();
}

/**
 * 首页进入时用：**有"没过期"的工作快照就返回它的设计**（该弹弹窗）
 *
 * 超过 `WORKING_EXPIRE_MS` → **静默转成草稿** + 清掉 + 返回 `null`（不打扰，但也不丢）。
 */
export function readPendingWorkingDesign(): DesignPreviewData | null {
  const working = readWorkingDesign();
  if (!working) return null;

  // 空设计（只可能来自手改 storage 的老数据）：既不值得打扰、也不值得存草稿
  if (!hasDesignContent(working.design)) {
    clearWorkingDesign();
    return null;
  }

  if (Date.now() - (working.updatedAt || 0) > WORKING_EXPIRE_MS) {
    // 同样按 lineage 落草稿：从草稿箱改出来的只更新原来那条
    saveDesignDraft(working.design, working.design.fromDraftId);
    clearWorkingDesign();
    return null;
  }

  return working.design;
}
