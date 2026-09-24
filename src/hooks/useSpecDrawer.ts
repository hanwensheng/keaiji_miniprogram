import Taro, { useDidShow } from '@tarojs/taro';
import { useCallback, useEffect, useState } from 'react';

/** 唤起规格抽屉的事件名，payload = 目标 TabBar 页下标 */
export const SPEC_DRAWER_OPEN_EVENT = 'spec-drawer:open';

/**
 * 规格抽屉的公共接线
 *
 * 小程序没有全局浮层，抽屉只能由 TabBar 页面各自渲染一份，所以：
 * - custom-tab-bar 中间的 add 按钮广播「目标页下标」，只有对应页面打开自己的抽屉（不再切回首页）
 * - my-orders 这类子包页面先切回首页、再广播下标 0，由首页打开
 * - 抽屉打开期间隐藏 TabBar（tabbar:hide / tabbar:show）
 *
 * @param tabIndex 本页在 TabBar 里的下标（首页 0、我的 1）
 */
export function useSpecDrawer(tabIndex: number) {
  const [visible, setVisible] = useState(false);

  const showTabBar = useCallback(() => {
    Taro.eventCenter.trigger('tabbar:show');
  }, []);

  const hideTabBar = useCallback(() => {
    Taro.eventCenter.trigger('tabbar:hide');
  }, []);

  // 抽屉打开时隐藏 TabBar，关闭时恢复
  useEffect(() => {
    if (visible) {
      hideTabBar();
    } else {
      showTabBar();
    }
  }, [visible, hideTabBar, showTabBar]);

  useEffect(() => {
    const handler = (target?: number) => {
      if (target === tabIndex) setVisible(true);
    };
    Taro.eventCenter.on(SPEC_DRAWER_OPEN_EVENT, handler);
    return () => {
      Taro.eventCenter.off(SPEC_DRAWER_OPEN_EVENT, handler);
      // 组件卸载时恢复 TabBar，避免页面被切走时抽屉开着导致 TabBar 一直隐藏
      showTabBar();
    };
  }, [tabIndex, showTabBar]);

  useDidShow(() => {
    // 从后台/编辑器返回时抽屉仍打开，重新隐藏 TabBar
    if (visible) hideTabBar();
  });

  const closeSpecDrawer = useCallback(() => setVisible(false), []);

  return { specDrawerVisible: visible, closeSpecDrawer };
}
