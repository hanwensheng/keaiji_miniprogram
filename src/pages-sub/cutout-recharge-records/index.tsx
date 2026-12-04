import { useMemo } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import Taro, { ENV_TYPE } from '@tarojs/taro';
import BasePage from '@/components/base-page';
import IconCrown from '@/assets/edit/icon_cutout_crown.svg';
import { useCutoutRechargeRecordsLogic } from './index.logic';
import './index.scss';

/**
 * 抠图充值记录（Figma「我的 抠图权益 充值记录e2-1」，接口逻辑同 App）
 *
 * 列表行：40 白底圆 + 21 金边小圆里的 16 皇冠；标题（12 / 500）+ 时间（12 / 50%）+ 右侧金额（16 / 700）。
 */
export default function CutoutRechargeRecords() {
  const {
    records,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    errorMessage,
    reload,
    refresh,
    loadMore,
  } = useCutoutRechargeRecordsLogic();

  /** ScrollView 显式高度 = 窗口高 - 自定义导航栏高（原因见 my-orders-new：flex:1 在小程序下算不出高度） */
  const scrollHeight = useMemo(() => {
    const windowInfo = Taro.getWindowInfo();
    const statusBarH = windowInfo.statusBarHeight || 0;
    let menu = { top: statusBarH + 4, height: 32 };
    if (Taro.getEnv() === ENV_TYPE.WEAPP) {
      try {
        menu = Taro.getMenuButtonBoundingClientRect();
      } catch {
        // 取不到胶囊就用默认值
      }
    }
    const navBarHeight = statusBarH + menu.height + (menu.top - statusBarH) * 2;
    return Math.max(0, windowInfo.windowHeight - navBarHeight);
  }, []);

  return (
    <BasePage
      navTitle='充值记录'
      backgroundColor='#F7F8FA'
      navBackgroundColor='#F7F8FA'
      paddingBottomSafe={false}
    >
      <ScrollView
        className='cr-scroll'
        scrollY
        refresherEnabled
        refresherBackground='#f7f8fa'
        refresherTriggered={refreshing}
        style={{ height: `${scrollHeight}px` }}
        onRefresherRefresh={() => {
          void refresh();
        }}
        onScrollToLower={() => {
          void loadMore();
        }}
        lowerThreshold={100}
      >
        <View className='cr-list'>
          {loading && records.length === 0 ? (
            <View className='cr-state'>
              <View className='cr-spinner' />
            </View>
          ) : records.length === 0 && errorMessage ? (
            <View className='cr-state'>
              <Text className='cr-state-text'>{errorMessage}</Text>
              <View className='cr-retry' onClick={() => void reload()}>
                <Text className='cr-retry-text'>重新加载</Text>
              </View>
            </View>
          ) : records.length === 0 ? (
            <View className='cr-state'>
              <Text className='cr-state-text'>暂无充值记录</Text>
            </View>
          ) : (
            <>
              {records.map((item) => (
                <View key={item.id} className='cr-item'>
                  <View className='cr-badge'>
                    <View className='cr-badge-ring'>
                      <Image className='cr-badge-icon' src={IconCrown} />
                    </View>
                  </View>
                  <View className='cr-info'>
                    <Text className='cr-title'>{item.title}</Text>
                    {item.timeText ? <Text className='cr-time'>{item.timeText}</Text> : null}
                  </View>
                  <Text className='cr-amount'>{item.amountLabel}</Text>
                </View>
              ))}
              <View className='cr-more'>
                {loadingMore ? (
                  <>
                    <View className='cr-spinner' />
                    <Text className='cr-more-text'>加载中...</Text>
                  </>
                ) : (
                  <Text className='cr-more-text'>{hasMore ? '' : '没有更多了'}</Text>
                )}
              </View>
            </>
          )}
          <View className='cr-safe-bottom' />
        </View>
      </ScrollView>
    </BasePage>
  );
}
