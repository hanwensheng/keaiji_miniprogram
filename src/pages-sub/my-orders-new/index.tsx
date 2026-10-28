import { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import Taro, { ENV_TYPE } from '@tarojs/taro';
import BasePage from '@/components/base-page';
import CountdownText from '@/components/countdown-text';
import IconCar from '@/assets/svgs/icon_car_black.svg';
import IconEmpty from '@/assets/svgs/icon_order_default.svg';
// 用户 2026-10-10：「查看物流」入口先注释隐藏，箭头图标一并用不上（恢复时放开）
// import IconRight from '@/assets/svgs/icon_right2.svg';
import { OrderStatus } from '@/api/modules/order';
import type { MerchantOrder } from '@/api/modules/order';
import { formatDeliveryPromise } from '@/utils/format';
import { HIGHLIGHT_STATUSES, STATUS_TEXT_MAP, TABS, useMyOrdersNewLogic } from './index.logic';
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
    handleTabChange,
    handleGoMake,
    handleCancel,
    handleRefund,
    handleDelete,
    handleConfirmReceipt,
    // 用户 2026-10-10：「查看物流」入口先注释隐藏，这里也先不接（恢复时放开）
    // handleViewLogistics,
    handlePayOrder,
    getOrderImage,
    getSpecParts,
    getDisplayPrice,
    getOriginPrice,
    getOrderCountdown,
    getRefundCountdown,
  } = useMyOrdersNewLogic();

  /** 横向 tab 栏要滚到的元素 id（让选中的 tab 可见；空串 = 不动） */
  const [scrollIntoViewId, setScrollIntoViewId] = useState('');

  useEffect(() => {
    /**
     * 让选中的 tab 滚进可视区（从「我的」页点「已完成 / 取消」进来的那两种最需要，
     * 不然落在第 5、6 个 tab 上却看不见选中态 —— 用户 2026-10-12）。
     *
     * ⚠️ 不能首次渲染就带值：那一刻 ScrollView 还没量到子元素，小程序会忽略这次滚动；
     * 所以先清空、下一拍再赋值（值变化 → 必定滚一次）。
     */
    setScrollIntoViewId('');
    const timer = setTimeout(() => setScrollIntoViewId(`mo-tab-${activeTab}`), 50);
    return () => clearTimeout(timer);
  }, [activeTab]);

  /** 计算导航栏高度，用于 tab 固定定位 */
  const navBarHeight = useMemo(() => {
    const systemInfo = Taro.getSystemInfoSync();
    const statusBarH = systemInfo.statusBarHeight || 0;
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

  const handleGoOrderDetail = (order: MerchantOrder) => {
    Taro.navigateTo({ url: `/pages-sub/order-detail-new/index?pkId=${order.pkId}` });
  };

  /** 渲染操作按钮（设计图口径） */
  const renderOrderActions = (order: MerchantOrder) => {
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

    if (
      status === OrderStatus.COMPLETED ||
      status === OrderStatus.CANCELED ||
      status === OrderStatus.REFUNDED ||
      status === OrderStatus.CLOSED
    ) {
      // 下单按钮的文案分两种（用户 2026-10-10：没有「再次下单」这个说法）
      const buyAgainText = status === OrderStatus.COMPLETED ? '再买一单' : '重新下单';
      return (
        <>
          <View
            className='mo-btn mo-btn--plain'
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(order.pkId);
            }}
          >
            <Text className='mo-btn-text'>删除订单</Text>
          </View>
          <View
            className='mo-btn mo-btn--dark'
            onClick={(e) => {
              e.stopPropagation();
              handleGoMake();
            }}
          >
            <Text className='mo-btn-text mo-btn-text--light'>{buyAgainText}</Text>
          </View>
        </>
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
          tab 栏：6 个放不下一屏 → 横向滚动（默认第 5 个只露一半，提示右边还有）
          `scrollIntoView` 让**选中的 tab 自动滚到看得见的位置**：从「我的」页点「已完成 / 取消」
          进到第 5、6 个 tab 时不会"进去了但看不见选中的是哪个"（用户 2026-10-12）。
          ⚠️ 靠的是"值变化才重新下发"，所以别再给它加额外的 setState 循环。
        */}
        <ScrollView
          className='mo-tabs'
          scrollX
          scrollWithAnimation
          scrollIntoView={scrollIntoViewId}
          style={{ top: `${navBarHeight}px` }}
        >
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

        {/* 订单列表 */}
        <View className='mo-list'>
          {loading ? (
            <View className='mo-empty'>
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
              const statusText = STATUS_TEXT_MAP[status] || '未知';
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
                        <Text className='mo-card-title'>{order.orderTitle || ''}</Text>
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
                  {/* 与 fridgemagnet 的我的订单一致：接口没给预计送达时间时，整行（含「运输中」）都不显示 */}
                  {status === OrderStatus.TO_BE_RECEIVED && order.deliveryPromiseTime && (
                    <View className='mo-shipping'>
                      <Image className='mo-shipping-icon' src={IconCar} />
                      <Text className='mo-shipping-label'>运输中</Text>
                      <Text className='mo-shipping-text'>
                        {formatDeliveryPromise(order.deliveryPromiseTime)}
                      </Text>
                      {/* 用户 2026-10-10：「查看物流」入口 + 箭头图标先注释隐藏（要恢复就把这段放开） */}
                      {/* <View
                        className='mo-shipping-link'
                        onClick={(e) => {
                          e.stopPropagation();
                          handleViewLogistics(order);
                        }}
                      >
                        <Text className='mo-shipping-link-text'>查看物流</Text>
                        <Image className='mo-shipping-link-icon' src={IconRight} />
                      </View> */}
                    </View>
                  )}

                  {/* 操作按钮 */}
                  {actions && <View className='mo-card-actions'>{actions}</View>}
                </View>
              );
            })
          )}
          <View className='mo-safe-bottom' />
        </View>
      </View>
    </BasePage>
  );
}
