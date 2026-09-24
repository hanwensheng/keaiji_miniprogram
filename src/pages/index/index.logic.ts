import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { useState, useEffect, useCallback } from 'react';
import HomeSwipeImg from '@/assets/images/home_swipe_img.png';
import ShareBg from '@/assets/images/share_bg.png';

/** 效果预览轮播图（占位：待接口下发真实预览图后替换，数量决定指示器圆点数） */
const PREVIEW_IMAGES: string[] = Array.from({ length: 5 }, () => HomeSwipeImg);

/**
 * 首页逻辑
 *
 * 规格抽屉由 `home:open-drawer` 事件唤起：
 * - custom-tab-bar 中间的 add 按钮
 * - my-orders 的「去制作」
 */
export function useIndexLogic() {
  // 草稿数量
  const [draftCount, setDraftCount] = useState(0);
  // 规格抽屉
  const [popupVisible, setPopupVisible] = useState(false);
  // 预览轮播当前索引
  const [previewIndex, setPreviewIndex] = useState(0);

  const showTabBar = () => {
    Taro.eventCenter.trigger('tabbar:show');
  };

  const hideTabBar = () => {
    Taro.eventCenter.trigger('tabbar:hide');
  };

  // 抽屉打开时隐藏 TabBar，关闭时恢复
  useEffect(() => {
    if (popupVisible) {
      hideTabBar();
    } else {
      showTabBar();
    }
  }, [popupVisible]);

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

  // 监听其它页面/组件发起的「打开规格抽屉」事件
  useEffect(() => {
    const handler = () => setPopupVisible(true);
    Taro.eventCenter.on('home:open-drawer', handler);
    return () => {
      Taro.eventCenter.off('home:open-drawer', handler);
    };
  }, []);

  // 组件卸载时恢复 TabBar，避免页面被切走时抽屉开着导致 TabBar 一直隐藏
  useEffect(() => {
    return () => {
      showTabBar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useDidShow(() => {
    checkDrafts();
    // 从后台/编辑器返回时抽屉仍打开，重新隐藏 TabBar
    if (popupVisible) {
      hideTabBar();
    }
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

  const handlePopupClose = () => {
    setPopupVisible(false);
  };

  /**
   * 抽屉「去制作」回调（未登录时抽屉会先走微信手机号登录，登录成功后才触发这里）
   * TODO: 抽屉内容重写后在此接入下一步，原逻辑为把选中的规格按数量展开后跳编辑器：
   *   Taro.navigateTo({ url: `/pages-sub/editor/index?specs=${encodeURIComponent(JSON.stringify(expandedSpecs))}` })
   */
  const handleConfirm = () => {
    setPopupVisible(false);
  };

  return {
    draftCount,
    popupVisible,
    previewIndex,
    previewImages: PREVIEW_IMAGES,
    handlePreviewChange,
    handleDraftClick,
    handle360Click,
    handlePopupClose,
    handleConfirm,
  };
}
