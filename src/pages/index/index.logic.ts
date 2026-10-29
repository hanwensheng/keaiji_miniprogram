import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { useState, useEffect, useCallback } from 'react';
import ShareBg from '@/assets/images/share_bg.png';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { productApi } from '@/api/modules/product';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import { readDesignDrafts, saveDesignDraft } from '@/utils/design-draft';
import type { DesignPreviewData } from '@/utils/design-preview';
import { clearWorkingDesign, readPendingWorkingDesign } from '@/utils/design-working';
import { navigateToEditor, navigateToResumeEditor } from '@/utils/editor';

/**
 * 首页逻辑
 *
 * 规格抽屉：由 custom-tab-bar 中间的 add 按钮广播 `spec-drawer:open` 唤起（见 useSpecDrawer）
 */
export function useIndexLogic() {
  // 草稿数量
  const [draftCount, setDraftCount] = useState(0);
  // 规格抽屉（TabBar 下标 0 = 首页）
  const { specDrawerVisible, closeSpecDrawer } = useSpecDrawer(0);
  // 预览轮播当前索引
  const [previewIndex, setPreviewIndex] = useState(0);
  /** 轮播图（**完全由接口下发**，没有本地占位图） */
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  /** 「意外退出」待处理的那份设计（非空 = 弹弹窗） */
  const [resumeDesign, setResumeDesign] = useState<DesignPreviewData | null>(null);

  /** 草稿角标：口径和草稿箱列表同一个（`readDesignDrafts` 会滤掉不可用的记录） */
  const checkDrafts = useCallback(() => {
    setDraftCount(readDesignDrafts().length);
  }, []);

  useEffect(() => {
    checkDrafts();
  }, [checkDrafts]);

  /**
   * 轮播图数据：`/v1/bizPrintEffect/findAllBySearch` → **取 `data[0].imgLinks`**
   * （用户 2026-10-28："轮播数据用 data 数组下第一个对象元素里面的 imgLinks"）。
   *
   * ⚠️ **不需要登录**（用户 2026-10-28："当前接口不需要登录，未登录也显示，默认进入首页就得加载显示这个"）
   * → 一进首页就无条件请求，**没有本地占位图**（全部走接口）。
   */
  useEffect(() => {
    productApi
      .getPrintEffects()
      .then((list) => {
        const links = list?.[0]?.imgLinks;
        if (!Array.isArray(links) || links.length === 0) return;
        setPreviewImages(links);
        setPreviewIndex(0);
      })
      .catch((err) => {
        console.error('[首页轮播] 获取轮播图失败：', err);
      });
  }, []);

  /**
   * 每次显示首页都检查两件事：
   * 1. 草稿角标
   * 2. **意外退出**（用户 2026-10-09 的弹窗）：编辑页边做边存的工作快照**还在** = 上次是意外
   *    （被杀 / 崩溃 —— 所有能识别的出口都会清掉它，见 `utils/design-working.ts`）→ 弹一次。
   *    弹窗只有「忽略（存草稿）/ 重新打开 / ✕」三个出口、必须解决才会消失，所以"一次意外只弹一次"
   *    是天然成立的；超过 7 天的残留会**静默转成草稿**、不打扰。这里先读残留（可能顺手加出一条
   *    草稿）再刷角标。
   */
  useDidShow(() => {
    const pending = readPendingWorkingDesign();
    if (pending) setResumeDesign(pending);
    checkDrafts();
  });

  /** 「忽略」/ ✕：把这份没做完的定制存进草稿箱（弹窗文案承诺的行为），再关掉 */
  const handleResumeIgnore = useCallback(() => {
    const design = resumeDesign;
    setResumeDesign(null);
    if (design) {
      saveDesignDraft(design);
      clearWorkingDesign();
    }
    checkDrafts();
  }, [resumeDesign, checkDrafts]);

  /** 「重新打开」：回编辑页接着做（编辑页用 `?resume=1` 从工作快照恢复画布） */
  const handleResumeReopen = useCallback(() => {
    setResumeDesign(null);
    navigateToResumeEditor();
  }, []);

  // 分享给朋友
  useShareAppMessage(() => ({
    title: '把自己的照片做成手机壳',
    imageUrl: ShareBg,
  }));

  // 分享到朋友圈
  useShareTimeline(() => ({
    title: '把自己的照片做成手机壳',
  }));

  /** 轮播切换：同步指示器 */
  const handlePreviewChange = (e: { detail: { current: number } }) => {
    setPreviewIndex(e.detail.current);
  };

  /** 打开草稿箱 */
  const handleDraftClick = () => {
    Taro.navigateTo({ url: '/pages-sub/draft/index' });
  };

  /** 360° 全景预览 → 全屏 3D 模型页（`pages-sub/model-3d`，xr-frame 渲染） */
  const handle360Click = () => {
    Taro.navigateTo({ url: '/pages-sub/model-3d/index' });
  };

  /**
   * 抽屉「去制作」回调：关抽屉 → 进编辑页（带机型 + 磁吸，与「我的」页同一套，见 utils/editor）
   * 未登录时抽屉里已经走完微信手机号授权，回调到这里说明登录态 OK
   */
  const handleConfirm = (selection: SpecSelection) => {
    closeSpecDrawer();
    navigateToEditor(selection);
  };

  return {
    draftCount,
    /** 「意外退出」弹窗：有值才弹 */
    resumeDesign,
    handleResumeIgnore,
    handleResumeReopen,
    popupVisible: specDrawerVisible,
    previewIndex,
    previewImages,
    handlePreviewChange,
    handleDraftClick,
    handle360Click,
    handlePopupClose: closeSpecDrawer,
    handleConfirm,
  };
}
