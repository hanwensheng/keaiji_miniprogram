import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { useState, useEffect, useCallback } from 'react';
import HomeSwipeImg from '@/assets/images/home_swipe_img.png';
import ShareBg from '@/assets/images/share_bg.png';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';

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

  const checkDrafts = useCallback(() => {
    try {
      const raw = Taro.getStorageSync('keaiji_editor_drafts');
      setDraftCount(Array.isArray(raw) ? raw.length : 0);
    } catch {
      setDraftCount(0);
    }
  }, []);

  useEffect(() => {
    checkDrafts();
  }, [checkDrafts]);

  useDidShow(() => {
    checkDrafts();
  });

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
   * 抽屉「去制作」回调：关闭抽屉，拿到选中的机型 + 磁吸
   * TODO: 编辑器机型模型重做后在此跳编辑器并直接调起相册选择图片：
   *   Taro.navigateTo({ url: `/pages-sub/editor/index?model=${...}&magnet=${...}` })
   * TODO: 未登录时先走微信手机号授权（按钮换 openType='getPhoneNumber'：Taro.login 拿 code +
   *       phoneCode 调 userApi.miniProgramLogin，成功后 setToken/setUserInfo 再继续）
   */
  const handleConfirm = (selection: SpecSelection) => {
    closeSpecDrawer();
    console.log('[index] 抽屉选择结果:', selection);
  };

  return {
    draftCount,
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
