import { useMemo } from 'react';
import { ScrollView, Text, View } from '@tarojs/components';
import Taro, { ENV_TYPE } from '@tarojs/taro';
import BasePage from '@/components/base-page';
import { useMerchantIncomeLogic } from './index.logic';
import type { IncomeStatus } from './index.logic';
import './index.scss';

const STATUS_LABEL_MAP: Record<IncomeStatus, string> = {
  pending: '待结算',
  settled: '已结算',
  voided: '已作废',
};

/**
 * 收益明细（Figma node 7848:25786）
 *
 * 下拉刷新与上拉加载分页口径同「我的订单」页 `pages-sub/my-orders-new`：
 * 使用显式高度的 `ScrollView`（`windowHeight - navBarHeight`），确保小程序上拉触底事件稳定触发。
 */
export default function MerchantIncomePage() {
  const { records, loading, refreshing, loadingMore, hasMore, refresh, loadMore } =
    useMerchantIncomeLogic();

  /** 导航栏高度，用于计算 ScrollView 显式高度 */
  const navBarHeight = useMemo(() => {
    const windowInfo = Taro.getWindowInfo();
    const statusBarH = windowInfo.statusBarHeight || 0;
    const isWeapp = Taro.getEnv() === ENV_TYPE.WEAPP;

    let menuButtonInfo: { top: number; height: number };
    if (isWeapp) {
      try {
        menuButtonInfo = Taro.getMenuButtonBoundingClientRect();
      } catch {
        menuButtonInfo = { top: statusBarH + 4, height: 32 };
      }
    } else {
      menuButtonInfo = { top: statusBarH + 4, height: 32 };
    }

    const gap = menuButtonInfo.top - statusBarH;
    return statusBarH + menuButtonInfo.height + gap * 2;
  }, []);

  const scrollHeight = useMemo(() => {
    const { windowHeight } = Taro.getWindowInfo();
    return Math.max(0, windowHeight - navBarHeight);
  }, [navBarHeight]);

  return (
    <BasePage
      navTitle='收益明细'
      backgroundColor='#F7F8FA'
      navBackgroundColor='#F7F8FA'
      paddingBottomSafe={false}
    >
      <View className='mi-page'>
        <ScrollView
          className='mi-scroll'
          scrollY
          refresherEnabled
          refresherBackground='#f7f8fa'
          refresherTriggered={refreshing}
          style={{ height: `${scrollHeight}px` }}
          onRefresherRefresh={() => {
            void refresh('pull');
          }}
          onScrollToLower={() => {
            void loadMore();
          }}
          lowerThreshold={100}
        >
          <View className='mi-list-wrap'>
            {loading ? (
              <View className='mi-empty'>
                <View className='mi-spinner mi-spinner--lg' />
                <Text className='mi-empty-text'>加载中...</Text>
              </View>
            ) : records.length === 0 ? (
              <View className='mi-empty'>
                <Text className='mi-empty-text'>暂无收益明细</Text>
              </View>
            ) : (
              <View className='mi-card'>
                {records.map((item) => {
                  const isPending = item.status === 'pending';
                  const isVoided = item.status === 'voided';
                  const amountClass = isPending
                    ? 'mi-amount mi-amount--pending'
                    : isVoided
                      ? 'mi-amount mi-amount--voided'
                      : 'mi-amount';
                  const badgeClass = isPending
                    ? 'mi-badge mi-badge--pending'
                    : isVoided
                      ? 'mi-badge mi-badge--voided'
                      : 'mi-badge';
                  const badgeTextClass = isVoided
                    ? 'mi-badge-text mi-badge-text--voided'
                    : 'mi-badge-text';
                  return (
                    <View key={item.id} className='mi-item'>
                      <View className='mi-item-top'>
                        <Text className='mi-order-no'>订单：{item.orderNo}</Text>
                        <Text className={amountClass}>
                          {isVoided ? `¥${item.amount}` : `+¥${item.amount}`}
                        </Text>
                      </View>
                      <View className='mi-item-bottom'>
                        <View className='mi-meta'>
                          <Text className='mi-meta-text'>来源：{item.sourcePhone}</Text>
                          {!!item.createdAt && (
                            <Text className='mi-meta-text'>{item.createdAt}</Text>
                          )}
                        </View>
                        <View className={badgeClass}>
                          <Text className={badgeTextClass}>{STATUS_LABEL_MAP[item.status]}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* 列表底部：加载更多 / 没有更多了（口径同我的订单页） */}
            {records.length > 0 && (
              <View className='mi-more'>
                {loadingMore ? (
                  <>
                    <View className='mi-spinner' />
                    <Text className='mi-more-text'>加载中...</Text>
                  </>
                ) : (
                  <Text className='mi-more-text'>{hasMore ? '' : '没有更多了'}</Text>
                )}
              </View>
            )}

            <View className='mi-safe-bottom' />
          </View>
        </ScrollView>
      </View>
    </BasePage>
  );
}
