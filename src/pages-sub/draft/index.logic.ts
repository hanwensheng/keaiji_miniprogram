import { useCallback, useState } from 'react';
import Taro, { useDidShow } from '@tarojs/taro';
import { navigateToDraftEditor } from '@/utils/editor';
import { readDesignDrafts, removeDesignDraft } from '@/utils/design-draft';
import { pruneUnreferencedImages } from '@/utils/local-image';
import type { DesignDraft } from '@/utils/design-draft';
import { buildSpecText } from '@/utils/product';
import { confirmSpecOnShelf } from '@/utils/spec-effect';

/**
 * 草稿箱逻辑（用户 2026-10-09：展示逻辑样式同老草稿箱，卡片按新设计图重排）
 *
 * 数据 = 编辑页「保存草稿并退出」写的那些草稿（`utils/design-draft.ts`）；本页只读 + 删。
 * 列表**每次显示都重读**（`useDidShow`）：从编辑页存完草稿返回时要立刻看到最新那条。
 */

/** 列表里的一条（标题 / 规格 / 时间在这里算好，渲染层直接用） */
export interface DraftCardItem {
  id: string;
  /** 缩略图用（共享组件 `DesignThumb` 要的整块设计） */
  design: DesignDraft['design'];
  /** 卡片标题 = 机型展示名 */
  title: string;
  /** 规格行（「双层精透　有磁环」） */
  spec: string;
  /** 最后编辑时间（`2026-06-27 11:41`） */
  savedAt: string;
}

export function useDraftLogic() {
  const [drafts, setDrafts] = useState<DraftCardItem[]>([]);
  /** 待删除的那条（非空 = 弹「删除」确认弹窗） */
  const [deleteTarget, setDeleteTarget] = useState<DraftCardItem | null>(null);

  const loadDrafts = useCallback(() => {
    setDrafts(
      readDesignDrafts().map((draft) => ({
        id: draft.id,
        design: draft.design,
        title: draft.design.modelName || draft.design.modelId,
        spec: buildSpecText(draft.design.magnet),
        savedAt: draft.savedAt,
      })),
    );
  }, []);

  useDidShow(() => {
    loadDrafts();
    /**
     * 顺手清理一次孤儿图片（用户 2026-11-17）
     *
     * 转存出来的图片只在被草稿 / 快照引用时才有价值；用户删草稿、或编辑到一半直接退出
     * （没存草稿）都会留下文件。放在这里跑而不是编辑页：编辑页正在用的图可能还没落进草稿，
     * 在编辑页清理会误删（`pruneUnreferencedImages` 里还有 10 分钟保护期兜底）。
     * 幂等、失败静默，不阻塞列表渲染。
     */
    void pruneUnreferencedImages();
  });

  /**
   * 点卡片 → 回编辑页接着改（只带 `draftId`，机型与图层都在草稿里）
   *
   * ⚠️ **商品下架时这条口子要封住**（用户 2026-10-30）：草稿可以绕过规格抽屉直达编辑页，
   * 不拦的话下架后还能一路做到下单。
   */
  const handleEdit = useCallback(async (draft: DraftCardItem) => {
    if (!(await confirmSpecOnShelf())) return;
    navigateToDraftEditor(draft.id);
  }, []);

  /** 点垃圾桶 → 先弹确认，不直接删（用户 2026-10-09 的设计图：二次确认） */
  const handleDeleteClick = useCallback((draft: DraftCardItem) => {
    setDeleteTarget(draft);
  }, []);

  const closeDeleteDialog = useCallback(() => setDeleteTarget(null), []);

  /**
   * 确认删除：删完**最后一条就回首页**（用户 2026-10-09："要老行为，删除完毕就跳首页"，
   * 同老草稿箱：延迟 500ms 让弹窗收完再跳，不闪）
   */
  const handleDeleteConfirm = useCallback(() => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;

    removeDesignDraft(target.id);
    const rest = drafts.filter((draft) => draft.id !== target.id);
    setDrafts(rest);

    // 这条草稿可能独占一批图片 → 删完立刻回收（其余草稿 / 快照还引用的不会被删）
    void pruneUnreferencedImages();

    if (rest.length === 0) {
      setTimeout(() => {
        Taro.switchTab({ url: '/pages/index/index' });
      }, 500);
    }
  }, [deleteTarget, drafts]);

  return {
    drafts,
    deleteTarget,
    handleEdit,
    handleDeleteClick,
    closeDeleteDialog,
    handleDeleteConfirm,
  };
}
