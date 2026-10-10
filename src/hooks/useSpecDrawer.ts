import Taro, { useDidShow } from '@tarojs/taro';
import { useCallback, useEffect, useState } from 'react';

/** 唤起规格抽屉的事件名，payload = 目标 TabBar 页下标 */
export const SPEC_DRAWER_OPEN_EVENT = 'spec-drawer:open';

/** 跨页唤起抽屉的 storage key（子包页 → TabBar 页），值是目标 TabBar 页下标 */
const PENDING_DRAWER_KEY = 'specDrawerPendingTab';

/** TabBar 页路径（下标 → 路径），顺序与 app.config.ts 的 tabBar.list 一致 */
const TAB_BAR_PAGES = ['/pages/index/index', '/pages/mine/index'];

/**
 * 子包页面用：切回对应 TabBar 页，等它显示时再打开自己的规格抽屉。
 *
 * ⚠️ **不能直接 `trigger(SPEC_DRAWER_OPEN_EVENT)`**：目标 TabBar 页如果是**首次加载**
 * （没挂载过），它那侧的监听器要等挂载后才注册，而事件在 `switchTab` 之前就同步发出去了
 * → 直接丢掉、抽屉打不开（2026-10-10 用户实测：编译模式直接打开 `my-orders-new` 点「去制作」）。
 * 改用 storage 留一个「待打开」标记，由目标页自己的 `useDidShow` 消费 —— 两种入口都稳
 * （已验证挂载过的 TabBar 页，`switchTab` 同样会触发 `onShow`）。
 */
export function openSpecDrawerOnTabBar(tabIndex: number) {
  Taro.setStorageSync(PENDING_DRAWER_KEY, String(tabIndex));
  Taro.switchTab({ url: TAB_BAR_PAGES[tabIndex] });
}

/**
 * 规格抽屉的公共接线
 *
 * 小程序没有全局浮层，抽屉只能由 TabBar 页面各自渲染一份，所以：
 * - custom-tab-bar 中间的 add 按钮广播「目标页下标」，只有对应页面打开自己的抽屉（不再切回首页）
 * - 子包页面（如 `my-orders-new`）走 `openSpecDrawerOnTabBar(0)`：切回首页 + 留待打开标记，由首页 `useDidShow` 消费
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
    // 子包页面切回来留下的「待打开」标记（见 openSpecDrawerOnTabBar）
    const pendingTab = Taro.getStorageSync(PENDING_DRAWER_KEY);
    if (pendingTab !== '' && Number(pendingTab) === tabIndex) {
      Taro.removeStorageSync(PENDING_DRAWER_KEY);
      setVisible(true);
      return;
    }
    // 从后台/编辑器返回时抽屉仍打开，重新隐藏 TabBar
    if (visible) hideTabBar();
  });

  const closeSpecDrawer = useCallback(() => setVisible(false), []);

  return { specDrawerVisible: visible, closeSpecDrawer };
}
