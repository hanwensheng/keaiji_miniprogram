import Taro from '@tarojs/taro';
import { useAppStore } from '@/store';
import type { DesignPreviewData } from '@/utils/design-preview';

/**
 * 草稿箱的 storage key
 *
 * ⚠️ **沿用老项目的 key**（`pages/index` 的草稿角标、`store` 的退出登录清理都读这个 key），
 * 所以这里只改**存的内容**、不改 key。
 */
export const DRAFT_STORAGE_KEY = 'keaiji_editor_drafts';

/**
 * 一条草稿
 *
 * 用户 2026-10-09：编辑页点返回 → 「保存草稿并退出」写一条；草稿箱列表按 `createdAt` 倒序展示。
 *
 * 图片 = `chooseMedia` 的**本地临时路径**（存的就是图层 `src`）—— **和老项目同做法**
 * （老流程也是裁剪后的本地文件，真正上传在下单时），用户实测同会话内稳定；
 * 以后设计上传接口接上（`handlePay` 那条 TODO 的 `uploadImages`），把 `src` 换成服务器地址更稳 —— 结构不用改。
 */
export interface DesignDraft {
  /** 草稿唯一 id */
  id: string;
  /**
   * 归属账号（`userInfo.pkId` 的字符串形式）
   *
   * 用户 2026-10-09："加个用户标识不就行了吗" —— 草稿**按账号隔离**：登录后只看到自己的，
   * 同一台设备换账号互不可见（所以退出登录**不再清草稿**，见 `store` 的 `logout`）。
   *
   * ⚠️ 空串 = **早先开发阶段没登录时存的**（现在进编辑页必经抽屉的手机号授权，
   * 新存的草稿必然带账号）。这类无主草稿按"谁都能看到"处理，只为兼容本地旧数据。
   */
  userId: string;
  /** 设计快照（机型 + 磁吸 + 背景/前景两组图层），和预览页、确认订单页读的是同一份结构 */
  design: DesignPreviewData;
  /** 保存时刻（毫秒），列表按它倒序 */
  createdAt: number;
  /** 「最后编辑时间：2026-06-27 11:41」里那串 */
  savedAt: string;
}

/** `2026-06-27 11:41`（和设计图上一致，也用不着秒） */
export function formatDraftTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 当前账号标识（没登录 = 空串）—— 草稿 / 工作快照都按它做账号隔离 */
export function currentUserId(): string {
  const info = useAppStore.getState().userInfo;
  return info ? String(info.pkId) : '';
}

/** 这条草稿该不该给当前用户看：自己的，或"开发阶段没登录时存的"那种无主草稿（正式环境不会有） */
function belongsToCurrentUser(draft: DesignDraft): boolean {
  return !draft.userId || draft.userId === currentUserId();
}

/**
 * 原始读取（**不做账号过滤** + 已倒序）
 *
 * ⚠️ 写回（`saveDesignDraft` / `removeDesignDraft`）必须基于它：只按当前账号读再写回，
 * 会把**别人的草稿抹掉**。
 */
function readRawDrafts(): DesignDraft[] {
  try {
    const raw = Taro.getStorageSync(DRAFT_STORAGE_KEY);
    if (!Array.isArray(raw)) return [];
    return (raw as unknown[])
      .filter(
        (item): item is DesignDraft =>
          !!item && typeof item === 'object' && !!(item as DesignDraft).design,
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

/** 当前账号的草稿（倒序）：草稿箱列表与首页角标都用它 */
export function readDesignDrafts(): DesignDraft[] {
  return readRawDrafts().filter(belongsToCurrentUser);
}

/**
 * **整机所有账号**的草稿（倒序，不按账号过滤）—— **只给"本地图片清理"用**
 *
 * 界面展示永远走 `readDesignDrafts()`（只看自己的）；但清理孤儿图片必须看到所有草稿：
 * 退出登录不清草稿，A 的草稿仍在 storage 里，只扫当前账号会把 A 引用的图片删掉
 * （见 `utils/local-image.ts` 的 `pruneUnreferencedImages`）。
 */
export function readAllDesignDrafts(): DesignDraft[] {
  return readRawDrafts();
}

/** 按 id 读一条**本人的**草稿（编辑页 `?draftId=xxx` 恢复用） */
export function readDesignDraft(id: string): DesignDraft | null {
  if (!id) return null;
  return readDesignDrafts().find((draft) => draft.id === id) ?? null;
}

/**
 * 存一条草稿：**新增**（`replacingId` 为空）或**覆盖**（从草稿箱进来再存，原地更新那一条）
 *
 * ⚠️ **覆盖时沿用原来的 id**（用户 2026-11-10："通过草稿进去编辑的订单，再次保存草稿也好、
 * 支付成功失败也好，只会更新这条草稿而不是再新建一个"）。
 *
 * 以前是「删旧 + 用新 id 建新」，看着结果一样，但草稿 id 会被**多个地方同时记住**
 * （编辑页的 `draftId`、确认订单页的 `fromDraftId` / `orderedDraftIdRef`），
 * 换新 id 后晚一步写回的一方还拿着旧 id → 又**新增一条**（一条草稿变两条）。
 * 现在 id 稳定，任何一方回头再存都只会更新同一条。
 * `createdAt` 仍然更新为当前时间，列表倒序不受影响。
 *
 * 返回草稿 id（新增时是新生成的，覆盖时就是 `replacingId`）。
 */
export function saveDesignDraft(design: DesignPreviewData, replacingId?: string): string {
  const now = Date.now();
  const raw = readRawDrafts();
  /**
   * 覆盖目标必须是**自己的**草稿
   *
   * `replacingId` 可能来自跨账号残留（工作快照 / 预览快照里的 lineage，换账号后还留着）
   * —— 那种情况**不能原地更新**，否则会把别人的草稿顶掉，退回「新增一条」。
   */
  const target = replacingId ? raw.find((item) => item.id === replacingId) : undefined;
  const canReplace =
    !!replacingId && (!target || !target.userId || target.userId === currentUserId());
  const id = canReplace
    ? (replacingId as string)
    : `${now}_${Math.random().toString(36).slice(2, 8)}`;
  const draft: DesignDraft = {
    id,
    userId: currentUserId(),
    design,
    createdAt: now,
    savedAt: formatDraftTime(now),
  };

  const rest = raw.filter((item) => item.id !== id);
  try {
    Taro.setStorageSync(DRAFT_STORAGE_KEY, [draft, ...rest]);
  } catch {
    // 存不下（超限）就算了：退出流程不该被它拦住
  }
  return draft.id;
}

/** 删一条草稿（按 id，别人的草稿原样保留） */
export function removeDesignDraft(id: string) {
  try {
    const next = readRawDrafts().filter((draft) => draft.id !== id);
    Taro.setStorageSync(DRAFT_STORAGE_KEY, next);
  } catch {
    // ignore
  }
}
