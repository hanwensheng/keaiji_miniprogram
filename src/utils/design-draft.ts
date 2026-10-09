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
   * ⚠️ 空串 = **开发阶段没登录时存的**（现在登录拦截是关的，`ENABLE_LOGIN_GUARD = false`）。
   * 正式接上登录后，**编辑页本身要求登录**（见 `utils/editor.ts` 那条 TODO：手机号授权 → `setToken`），
   * 草稿必然带账号，这条分支就走不到了 —— 现在按"无主草稿谁都能看到"处理，图开发方便。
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

/** 当前账号标识（没登录 = 空串） */
function currentUserId(): string {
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

/** 按 id 读一条**本人的**草稿（编辑页 `?draftId=xxx` 恢复用） */
export function readDesignDraft(id: string): DesignDraft | null {
  if (!id) return null;
  return readDesignDrafts().find((draft) => draft.id === id) ?? null;
}

/**
 * 存一条草稿：**新增**（`replacingId` 为空）或**覆盖**（从草稿箱进来再存，删掉旧那条）
 *
 * 用「新增 + 删旧」而不是原地改，是为了让 `createdAt` 跟着最新一次编辑走（列表按它倒序）。
 * 返回新草稿的 id —— 编辑页存完接着退出，用不到；留着给将来"另存为"之类。
 */
export function saveDesignDraft(design: DesignPreviewData, replacingId?: string): string {
  const now = Date.now();
  const draft: DesignDraft = {
    id: `${now}_${Math.random().toString(36).slice(2, 8)}`,
    userId: currentUserId(),
    design,
    createdAt: now,
    savedAt: formatDraftTime(now),
  };

  const rest = readRawDrafts().filter((item) => item.id !== replacingId);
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
