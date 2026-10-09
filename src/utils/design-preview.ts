import Taro from '@tarojs/taro';
import type { EditorLayer } from '@/components/design-stage/layer';

/**
 * 编辑页 → 预览页的**跨页快照**
 *
 * 用户 2026-10-09 做预览页时定的做法：用 storage 传这份设计数据，同老编辑器那条先例
 * （`pages-sub/editor/index.logic.ts` 跳 `order-confirm` 前写 `orderData`）。
 * 编辑页在 `navigateTo` 之前 `saveDesignPreview`，预览页 `readDesignPreview` 读一次 ——
 * **不做实时同步**：改完设计再点一次 ✓ 就会覆盖写成最新的。
 *
 * ⚠️ 图层里的图片 `src` 是 `chooseMedia` 的**临时路径**，同一会话内有效（页面跳转不影响）。
 *
 * ⚠️ **快照不主动清理**：它就是"最近一次提交的设计"，只在编辑页点 ✓ 时被覆盖 —— 以后「提交订单」
 * / 下单流程还要读同一份数据，所以别在预览页读完就删。
 */
export interface DesignPreviewData {
  /** 机型 id（`ModelArt.id`）—— 预览页靠它取线稿图、壳型圆角与磁环素材 */
  modelId: string;
  /** 有磁吸（首页选的规格）才在画布上叠磁环线稿 */
  magnet: 'magnetic' | 'none';
  /** 背景图场景的图层（数组顺序 = 从下到上） */
  bg: EditorLayer[];
  /** 前景图场景的图层（数组顺序 = 从下到上） */
  fg: EditorLayer[];
}

/** 预览页路径（编辑页跳转、预览页自己都从这里取，避免两处手写拼错） */
export const PREVIEW_PAGE_URL = '/pages-sub/preview/index';

const STORAGE_KEY = 'designPreview';

/** 写快照（编辑页点 ✓ 时调；失败只记日志，不挡跳转） */
export function saveDesignPreview(data: DesignPreviewData) {
  try {
    Taro.setStorageSync(STORAGE_KEY, data);
  } catch (e) {
    console.error('[preview] 写设计快照失败:', e);
  }
}

/** 读快照（预览页调；读不到返回 `null`，调用方负责兜底） */
export function readDesignPreview(): DesignPreviewData | null {
  try {
    return Taro.getStorageSync(STORAGE_KEY) || null;
  } catch (e) {
    console.error('[preview] 读设计快照失败:', e);
    return null;
  }
}
