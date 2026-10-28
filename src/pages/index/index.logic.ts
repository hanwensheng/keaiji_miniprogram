import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { useState, useEffect, useCallback } from 'react';
import HomeSwipeImg from '@/assets/images/home_swipe_img.png';
import ShareBg from '@/assets/images/share_bg.png';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import { readDesignDrafts, saveDesignDraft } from '@/utils/design-draft';
import type { DesignPreviewData } from '@/utils/design-preview';
import { clearWorkingDesign, readPendingWorkingDesign } from '@/utils/design-working';
import { navigateToEditor, navigateToResumeEditor } from '@/utils/editor';

/** 效果预览轮播图（占位：待接口下发真实预览图后替换，数量决定指示器圆点数） */
const PREVIEW_IMAGES: string[] = Array.from({ length: 5 }, () => HomeSwipeImg);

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

  /** 360° 全景预览（TODO: 接入 360° 预览能力） */
  const handle360Click = () => {
    Taro.showToast({ title: '360° 预览开发中', icon: 'none' });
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
    previewImages: PREVIEW_IMAGES,
    handlePreviewChange,
    handleDraftClick,
    handle360Click,
    handlePopupClose: closeSpecDrawer,
    handleConfirm,
  };
}
