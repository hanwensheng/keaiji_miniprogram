import { useState, useEffect, useCallback } from 'react';
import Taro from '@tarojs/taro';
import { View, Text, Image } from '@tarojs/components';
import HomeIcon from '@/assets/tabbar/home.svg';
import HomeActiveIcon from '@/assets/tabbar/home_active.svg';
import MineIcon from '@/assets/tabbar/mine.svg';
import MineActiveIcon from '@/assets/tabbar/mine_active.svg';
import AddIcon from '@/assets/tabbar/add_img.svg';
import { SPEC_DRAWER_OPEN_EVENT } from '@/hooks/useSpecDrawer';
import './index.scss';

const TABS = [
  {
    pagePath: '/pages/index/index',
    text: '首页',
    icon: HomeIcon,
    activeIcon: HomeActiveIcon,
  },
  {
    pagePath: '/pages/mine/index',
    text: '我的',
    icon: MineIcon,
    activeIcon: MineActiveIcon,
  },
];

interface CustomTabBarProps {
  /** 小程序端：微信框架自动注入当前选中 Tab 索引 */
  selected?: number;
}

export default function CustomTabBar(props: CustomTabBarProps) {
  // H5 端：由各页面 useTabBar 的 tabbar:change 事件驱动选中态
  const [selected, setSelected] = useState(0);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const handler = (index: number) => setSelected(index);
    Taro.eventCenter.on('tabbar:change', handler);
    return () => {
      Taro.eventCenter.off('tabbar:change', handler);
    };
  }, []);

  // H5 端：根据当前路由自动控制 tabbar 显隐，仅 tab 页面显示
  useEffect(() => {
    if (process.env.TARO_ENV !== 'h5') return;

    /**
     * 优先从 hash 取路由：hashchange 触发时 Taro 的页面栈可能尚未切换，
     * 只依赖 getCurrentPages 会导致首屏/返回 Tab 页时判断错误。
     */
    const getCurrentRoute = () => {
      const hashRoute = window.location.hash.replace(/^#\/?/, '').split('?')[0];
      if (hashRoute) return hashRoute;
      const pages = Taro.getCurrentPages();
      return pages.length > 0 ? pages[pages.length - 1].route : '';
    };

    const checkRoute = () => {
      const route = getCurrentRoute();
      const isTabPage = TABS.some((t) => t.pagePath === `/${route}`);
      setHidden(!isTabPage);
    };

    checkRoute();
    // 首屏渲染时 hash 可能还没写入，延迟再纠正一次
    const timers = [setTimeout(checkRoute, 100), setTimeout(checkRoute, 500)];
    window.addEventListener('hashchange', checkRoute);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('hashchange', checkRoute);
    };
  }, []);

  useEffect(() => {
    const handleShow = () => setHidden(false);
    const handleHide = () => setHidden(true);
    Taro.eventCenter.on('tabbar:show', handleShow);
    Taro.eventCenter.on('tabbar:hide', handleHide);
    return () => {
      Taro.eventCenter.off('tabbar:show', handleShow);
      Taro.eventCenter.off('tabbar:hide', handleHide);
    };
  }, []);

  // 小程序端：优先使用微信框架注入的 selected，否则用 getCurrentPages 兜底
  // H5 端：selected 来自 state（tabbar:change 事件驱动）
  const currentIndex =
    process.env.TARO_ENV === 'weapp'
      ? (props.selected ??
        Math.max(
          TABS.findIndex((t) => t.pagePath === `/${Taro.getCurrentPages().slice(-1)[0]?.route}`),
          0,
        ))
      : selected;

  const switchTab = useCallback(
    (index: number) => {
      if (index === currentIndex) return;
      Taro.switchTab({ url: TABS[index].pagePath });
    },
    [currentIndex],
  );

  // 中间创作按钮：广播给当前 TabBar 页打开它自己的规格抽屉（不再切回首页）
  const handleCreateClick = useCallback(() => {
    Taro.eventCenter.trigger(SPEC_DRAWER_OPEN_EVENT, currentIndex);
  }, [currentIndex]);

  if (hidden) return null;

  return (
    <View className='custom-tab-bar'>
      <View className='custom-tab-bar__bar'>
        {TABS.map((tab, index) => (
          <View
            key={tab.pagePath}
            className='custom-tab-bar__item'
            onClick={() => switchTab(index)}
          >
            <Image
              className='custom-tab-bar__icon'
              src={currentIndex === index ? tab.activeIcon : tab.icon}
              mode='aspectFit'
            />
            <Text
              className={`custom-tab-bar__label${
                currentIndex === index ? ' custom-tab-bar__label--active' : ''
              }`}
            >
              {tab.text}
            </Text>
          </View>
        ))}

        <View className='custom-tab-bar__add' onClick={handleCreateClick}>
          <Image className='custom-tab-bar__add-img' src={AddIcon} mode='aspectFit' />
        </View>
      </View>
    </View>
  );
}
