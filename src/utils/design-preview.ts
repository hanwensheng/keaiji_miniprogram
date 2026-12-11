import Taro from '@tarojs/taro';
import type { EditorLayer } from '@/components/design-stage/layer';
import type { ModelArt } from '@/components/design-stage/model-art';
import { EMPTY_ART, getArtLayout } from '@/components/design-stage/model-art';

/**
 * 编辑页 → 预览页的**跨页快照**
 *
 * 设计数据用 **storage 跨页传**：编辑页在 `navigateTo` 之前 `saveDesignPreview`，
 * 预览页 / 确认订单页 `readDesignPreview` 各读一次 —— **不做实时同步**：
 * 改完设计再点一次 ✓ 就会覆盖写成最新的。
 *
 * ⚠️ 图层里的图片 `src` 是 `chooseMedia` 的**临时路径**，同一会话内有效（页面跳转不影响）。
 *
 * ⚠️ **快照不主动清理**：它就是"最近一次提交的设计"，只在编辑页点 ✓ 时被覆盖 —— 以后「提交订单」
 * / 下单流程还要读同一份数据，所以别在预览页读完就删。**唯一清它的地方是退出登录**
 * （`store` 的 `logout()`：这是带用户数据的跨页缓存，换账号不该看到上一个人的设计）。
 */
export interface DesignPreviewData {
  /** 机型 id（= 后端 `bizModel.pkId`；老草稿里可能还是本地 slug，如 `apple-17-pro`） */
  modelId: string;
  /**
   * 品牌 id / 名称（= `bizBrand.pkId` / `brandName`，下单必填，用户 2026-11-02）
   *
   * 老快照没有这两个字段 → 确认订单页会按机型从抽屉缓存反查兜底
   * （`order-confirm-new` 的 `resolveOrderBrand`）。
   */
  brandId?: string;
  brandName?: string;
  /**
   * 机型素材快照（线稿图 URL / 空态底图 / 宽高 / 圆角 / 磁环图）
   *
   * 用户在编辑页点 ✓ 时解析好一起写进来（用户 2026-10-30 接口化后加的），用途：
   * - 预览页 / 确认订单缩略图 / 草稿箱缩略图**直接渲染**，不用再按 `modelId` 请求一次接口；
   * - 草稿恢复时画布尺寸能**同步**拿到，不会"先按兜底图排好版、接口回来再换尺寸"导致图层错位。
   *
   * 老草稿没有这个字段 → 各处退回 `EMPTY_ART`（画布不渲染），**没有本地兜底图**（用户 2026-10-30）。
   */
  art?: ModelArt;
  /**
   * 机型展示名（如「iPhone 18 Pro Max」）—— 确认订单页的商品标题用
   *
   * 编辑页从路由参数带过来（`utils/editor.ts` 的 `navigateToEditor` 会传 `modelName`）；
   * 拿不到时允许是空串，由页面按 `modelId` 去兜底查。
   */
  modelName: string;
  /** 有磁环（首页选的规格）才在画布上叠磁环线稿 */
  magnet: 'magnetic' | 'none';
  /**
   * 这份设计是**从草稿箱哪一条**改出来的（`utils/design-draft.ts` 的 id）—— 也就是它的 lineage
   *
   * 从首页 / 抽屉直接进编辑页时没有。**所有保存路径都按它原地更新那条草稿**
   * （编辑页保存/卸载、预览快照、确认订单页下单、意外退出忽略、7 天过期落草稿），
   * 所以"从草稿改出来的设计"永远只有一条草稿（用户 2026-11-10）。
   * 早期还打算用它在下单成功后删来源草稿（现在不删，草稿只由用户手动删）。
   */
  fromDraftId?: string;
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

/**
 * 把快照拼成 `DesignStage` 的入参 —— **组装口径只留这一份**
 *
 * 预览页（整块画布）和确认订单页（商品缩略图）都用它，省得两个页面各写一遍
 * 「背景组 + 磁环 + 前景组」的组装（错一处两边渲染出来的图就不一样了）。
 */
export function buildDesignStageProps(data: DesignPreviewData) {
  // 素材快照由编辑页写进来（URL / 宽高 / 圆角都在里面）；老草稿没有就是空素材、画布不渲染
  const art = data.art ?? EMPTY_ART;
  const layout = getArtLayout(art);
  return {
    artSrc: art.src,
    layout,
    groups: [
      { layers: data.bg, readonly: true },
      { layers: data.fg, readonly: true },
    ],
    ringSrc: data.magnet === 'magnetic' ? art.ringSrc : undefined,
  };
}
