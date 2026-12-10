import { useMemo } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import Taro, { ENV_TYPE } from '@tarojs/taro';
import BasePage from '@/components/base-page';
import CountdownText from '@/components/countdown-text';
import IconCar from '@/assets/svgs/icon_car_black.svg';
import IconEmpty from '@/assets/images/icon_order_default.png';
import IconPhone from '@/assets/svgs/icon_phone1.svg';
// 用户 2026-10-10：「查看物流」入口先注释隐藏，箭头图标一并用不上（恢复时放开）
// import IconRight from '@/assets/svgs/icon_right2.svg';
import { OrderStatus } from '@/api/modules/order';
import type { OrdOrder } from '@/api/modules/order';
import { formatShipTime } from '@/utils/format';
import { isMiniProgramOrder, isVoucherOrder } from '@/utils/order-status';
import {
  HIGHLIGHT_STATUSES,
  SHOW_CONFIRM_RECEIPT_ACTION,
  TABS,
  getStatusText,
  useMyOrdersNewLogic,
} from './index.logic';
import './index.scss';

/**
 * 我的订单（新版，用户 2026-10-10 的设计图）
 *
 * 结构：固定 tab（5 个：全部 / 待付款 / 待发货 / 待收货 / 已完成）→ 订单卡片列表（空态 = 图标 + 去制作）。
 * 逻辑照老页 `pages-sub/my-orders`（老页只留作参考、不维护）。
 */
export default function MyOrdersNew() {
  const {
    isFromCancelPay,
    activeTab,
    orders,
    loading,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
    handleTabChange,
    handleGoMake,
    handleCancel,
    handleRefund,
    handleDelete,
    handleConfirmReceipt,
    handlePayOrder,
    getOrderImage,
    getSpecParts,
    getDisplayPrice,
    getOriginPrice,
    getOrderCountdown,
    getRefundCountdown,
  } = useMyOrdersNewLogic();

  /** 计算导航栏高度，用于 tab 固定定位 */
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

  /**
   * 列表滚动容器的**显式高度**
   *
   * ⚠️ 小程序的 `ScrollView` 不能只靠 `flex: 1`（Taro 编译后的内部结构下常常算不出高度）——
   * 高度没撑开时容器自己不滚，表现为：上拉到底事件永不触发（加载更多失效）、
   * 列表中间下滑也被判成"下拉刷新"、刷新后卡住滚不回去（2026-11-04 真机踩到）。
   * 所以按 `windowHeight - 导航栏高度` 显式下发。
   */
  const scrollHeight = useMemo(() => {
    const { windowHeight } = Taro.getWindowInfo();
    return Math.max(0, windowHeight - navBarHeight);
  }, [navBarHeight]);

  const handleGoOrderDetail = (order: OrdOrder) => {
    Taro.navigateTo({ url: `/pages-sub/order-detail-new/index?pkId=${order.pkId}` });
  };

  /** 渲染操作按钮（设计图口径） */
  const renderOrderActions = (order: OrdOrder) => {
    // App 订单（订单没有 `merchantId`）：操作按钮**全部隐藏**，只能回 App 操作（用户 2026-11-16）
    if (!isMiniProgramOrder(order)) return null;

    const status = Number(order.orderStatus);

    if (status === OrderStatus.NOT_PAY) {
      const { isExpired, text: countdownText } = getOrderCountdown(order);
      return (
        <>
          <View
            className='mo-btn mo-btn--plain'
            onClick={(e) => {
              e.stopPropagation();
              handleCancel(order.pkId);
            }}
          >
            <Text className='mo-btn-text'>取消订单</Text>
          </View>
          {!isExpired && (
            <View
              className='mo-btn mo-btn--dark'
              onClick={(e) => {
                e.stopPropagation();
                handlePayOrder(order);
              }}
            >
              <Text className='mo-btn-text mo-btn-text--light'>
                去支付 <CountdownText text={countdownText} className='mo-btn-time' />
              </Text>
            </View>
          )}
        </>
      );
    }

    if (status === OrderStatus.TO_BE_SHIPPED) {
      if (isVoucherOrder(order)) return null;
      const refundCountdown = getRefundCountdown(order);
      if (refundCountdown.isExpired) return null;
      return (
        <View
          className='mo-btn mo-btn--plain'
          onClick={(e) => {
            e.stopPropagation();
            handleRefund(order.pkId);
          }}
        >
          <Text className='mo-btn-text'>
            申请退款 <CountdownText text={refundCountdown.text} className='mo-btn-time' />
          </Text>
        </View>
      );
    }

    if (status === OrderStatus.TO_BE_RECEIVED) {
      // 用户 2026-11-11：确认收货先隐藏（开关在 `@/utils/order-status`，改 true 恢复）
      if (!SHOW_CONFIRM_RECEIPT_ACTION) return null;

      return (
        <View
          className='mo-btn mo-btn--dark'
          onClick={(e) => {
            e.stopPropagation();
            handleConfirmReceipt(order.pkId);
          }}
        >
          <Text className='mo-btn-text mo-btn-text--light'>确认收货</Text>
        </View>
      );
    }

    /**
     * 已完成 / 已取消 / 已退款 / 交易关闭 / 退款中 → **只剩「删除订单」**
     *
     * ⚠️ 用户 2026-11-04：「再买一单」「重新下单」两个按钮及功能**都删掉**
     * （它们原来只是回首页开一个空白规格抽屉，带不回这单的设计，容易误导）。
     * 与订单详情页底部按钮口径一致。
     */
    if (
      status === OrderStatus.COMPLETED ||
      status === OrderStatus.CANCELED ||
      status === OrderStatus.REFUNDED ||
      status === OrderStatus.CLOSED ||
      status === OrderStatus.APPLY_REFUND
    ) {
      return (
        <View
          className='mo-btn mo-btn--plain'
          onClick={(e) => {
            e.stopPropagation();
            handleDelete(order.pkId);
          }}
        >
          <Text className='mo-btn-text'>删除订单</Text>
        </View>
      );
    }

    return null;
  };

  return (
    <BasePage
      navTitle='我的订单'
      // `?from=cancel-pay` 是 reLaunch 过来的（栈里只有本页）→ 左键回首页，而不是 navigateBack（同老页口径）
      onNavLeftClick={
        isFromCancelPay ? () => Taro.switchTab({ url: '/pages/index/index' }) : undefined
      }
    >
      <View className='mo-page'>
        {/*
          tab 栏：**5 个等分一屏**（用户 2026-11-04 去掉「交易取消」）
          —— 原来 6 个放不下才做横向滚动 + `scrollIntoView` 自动定位，现在都不需要了。
        */}
        <ScrollView className='mo-tabs' scrollX style={{ top: `${navBarHeight}px` }}>
          <View className='mo-tabs-inner'>
            {TABS.map((tab) => (
              <View
                id={`mo-tab-${tab.key}`}
                key={tab.key}
                className={`mo-tab ${activeTab === tab.key ? 'mo-tab--active' : ''}`}
                onClick={() => handleTabChange(tab.key)}
              >
                <Text className='mo-tab-text'>{tab.label}</Text>
                {activeTab === tab.key && <View className='mo-tab-line' />}
              </View>
            ))}
          </View>
        </ScrollView>

        {/*
          列表滚动容器（**页面级不再滚动**）
          ⚠️ 用户 2026-11-04 真机反馈：页面级 `enablePullDownRefresh` 的下拉三个点固定在
          **最顶部（状态栏位置）**，被自定义导航栏压住、下面只露一条缝 → 改成 `ScrollView`
          自带的下拉刷新（`refresher-*`），指示器就出现在**这个容器顶部**（tab 栏下方），
          位置正确、也还是原生样式，不用自绘。
          ⚠️ `refresherTriggered` 受控：`refreshing` 为 true 时保持展开，刷新完置 false 自动收起。
          ⚠️ 上拉加载也从页面 `onReachBottom` 换成 `onScrollToLower`（滚动容器变了）。
        */}
        <ScrollView
          className='mo-scroll'
          scrollY
          refresherEnabled
          refresherBackground='#f2f2f2'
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
          {/* 订单列表 */}
          <View className='mo-list'>
            {loading ? (
              <View className='mo-empty'>
                <View className='mo-spinner mo-spinner--lg' />
                <Text className='mo-empty-text'>加载中...</Text>
              </View>
            ) : orders.length === 0 ? (
              <View className='mo-empty'>
                <Image className='mo-empty-icon' src={IconEmpty} />
                <Text className='mo-empty-text'>暂无订单</Text>
                <View className='mo-empty-btn' onClick={handleGoMake}>
                  <Text className='mo-empty-btn-text'>去制作</Text>
                </View>
              </View>
            ) : (
              orders.map((order) => {
                const status = Number(order.orderStatus);
                // 走 `getStatusText`（未知状态兜底 `-`）：后端状态枚举还没定稿，别直接读映射
                const statusText = getStatusText(status);
                /** 发货时间（只到分钟；没发货时为空串） */
                const shipTime = formatShipTime(order.deliveryTime);
                const isHighlight = HIGHLIGHT_STATUSES.has(status);
                const specParts = getSpecParts(order);
                const originPrice = getOriginPrice(order);
                const actions = renderOrderActions(order);

                return (
                  <View
                    key={order.pkId}
                    className='mo-card'
                    onClick={() => handleGoOrderDetail(order)}
                  >
                    {/* App 订单标识（无 `merchantId` = App 下单，用户 2026-11-16） */}
                    {!isMiniProgramOrder(order) && (
                      <View className='mo-card-app-tag'>
                        <Image className='mo-card-app-tag-icon' src={IconPhone} />
                        <Text className='mo-card-app-tag-text'>APP订单</Text>
                      </View>
                    )}
                    <View className='mo-card-main'>
                      {/* 商品图：80×80 灰底外框（#E8EAEB）+ 完整展示（contain），口径同确认订单页的缩略图 */}
                      <View className='mo-card-thumb'>
                        <Image
                          className='mo-card-thumb-img'
                          src={getOrderImage(order)}
                          mode='aspectFit'
                        />
                      </View>
                      <View className='mo-card-info'>
                        <View className='mo-card-title-row'>
                          {/* 标题 = 机型名（新接口没有 `orderTitle`） */}
                          <Text className='mo-card-title'>{order.modelName || ''}</Text>
                          <Text
                            className={`mo-card-status ${isHighlight ? 'mo-card-status--highlight' : ''}`}
                          >
                            {statusText}
                          </Text>
                        </View>
                        {/* 规格行 = 工艺 + 磁吸两段，中间 10px 间距 */}
                        {specParts.length > 0 && (
                          <View className='mo-card-spec-row'>
                            {specParts.map((part) => (
                              <Text key={part} className='mo-card-spec'>
                                {part}
                              </Text>
                            ))}
                          </View>
                        )}
                        <View className='mo-card-price-row'>
                          <Text className='mo-card-origin'>
                            {originPrice > 0 ? `¥${originPrice.toFixed(2)}` : ''}
                          </Text>
                          <View className='mo-card-pay'>
                            <Text className='mo-card-pay-label'>实付</Text>
                            <Text className='mo-card-pay-value'>
                              {/* 人民币符号单独一档样式（12px / 600），同确认订单页与 OrderTotalBar 的口径 */}
                              <Text className='mo-card-pay-symbol'>¥</Text>
                              {getDisplayPrice(order).toFixed(2)}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* 物流信息 */}
                    {status === OrderStatus.TO_BE_SHIPPED && (
                      <View className='mo-shipping'>
                        <Image className='mo-shipping-icon' src={IconCar} />
                        <Text className='mo-shipping-label'>发货信息</Text>
                        {/* 用户 2026-10-10：文案固定「预计2个工作日内发货」（原来拼 order.deliveryTime） */}
                        <Text className='mo-shipping-text'>预计2个工作日内发货</Text>
                      </View>
                    )}
                    {/* 待收货：**「发货信息」+ 发货时间**（用户 2026-11-04：不再用「运输中」和预计送达字段，
                      后端 `deliveryTime` 是 `yyyy-MM-dd HH:mm:ss`，只展示到分钟；没给时间就退化成「已发货」） */}
                    {status === OrderStatus.TO_BE_RECEIVED && (
                      <View className='mo-shipping'>
                        <Image className='mo-shipping-icon' src={IconCar} />
                        <Text className='mo-shipping-label'>发货信息</Text>
                        {/* 用户 2026-11-04：文案 = 「已发货 + 发货时间」（只到分钟），没给时间就只显示「已发货」 */}
                        <Text className='mo-shipping-text'>
                          {shipTime ? `已发货 ${shipTime}` : '已发货'}
                        </Text>
                      </View>
                    )}

                    {/* 操作按钮 */}
                    {actions && <View className='mo-card-actions'>{actions}</View>}
                  </View>
                );
              })
            )}
            {/* 列表底部：加载中（带转圈）/ 没有更多（有订单时才显示，空态不需要） */}
            {orders.length > 0 && (
              <View className='mo-more'>
                {loadingMore ? (
                  <>
                    <View className='mo-spinner' />
                    <Text className='mo-more-text'>加载中...</Text>
                  </>
                ) : (
                  <Text className='mo-more-text'>{hasMore ? '' : '没有更多了'}</Text>
                )}
              </View>
            )}

            <View className='mo-safe-bottom' />
          </View>
        </ScrollView>
      </View>
    </BasePage>
  );
}
