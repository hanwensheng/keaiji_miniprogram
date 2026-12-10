import { useMemo } from 'react';
import Taro from '@tarojs/taro';
import { Image, Text, View } from '@tarojs/components';
import BasePage from '@/components/base-page';
import CountdownText from '@/components/countdown-text';
import IconLocation from '@/assets/svgs/icon_location.svg';
import IconRight from '@/assets/svgs/icon_right2.svg';
import IconDown from '@/assets/svgs/icon_down.svg';
import IconPhone from '@/assets/svgs/icon_phone2.svg';
import { OrderStatus } from '@/api/modules/order';
import {
  SHOW_CONFIRM_RECEIPT_ACTION,
  isMiniProgramOrder,
  isVoucherOrder,
} from '@/utils/order-status';
import { formatTraceTime, maskPhone, useOrderDetailNewLogic } from './index.logic';
import './index.scss';

/** 底部固定栏的**设计总高（含安全区）**：用户 2026-10-10 给的 108 */
const BOTTOM_BAR_HEIGHT = 108;

/**
 * 订单详情（新版，用户 2026-10-10 的设计图）
 *
 * 结构：物流 + 地址卡 → 商品 + 价格明细 + 订单信息卡 → 底部按钮（按状态变）；
 * 物流轨迹**已并入本页**（老的 `pages-sub/logistics-detail` 已于 2026-11-05 删除）。
 * 数据：`GET /v1/ordOrder/findById/{pkId}`（mock 同日删除）。
 */
export default function OrderDetailNew() {
  const {
    order,
    navTitle,
    status,
    hasLogistics,
    traceList,
    traceExpanded,
    toggleTrace,
    payCountdown,
    refundCountdown,
    priceInfo,
    specParts,
    isDefaultAddress,
    handleCopy,
    handleCancel,
    handlePay,
    handleRefund,
    handleConfirmReceipt,
    handleDelete,
    handleEditAddress,
  } = useOrderDetailNewLogic();

  /** 安全区高度（口径与 BasePage 一致：算不出时按 34 兜底 —— BasePage 对有底栏的页面也这么兜） */
  const safeAreaBottom = useMemo(() => {
    const info = Taro.getWindowInfo();
    const bottom = info.safeArea ? info.screenHeight - info.safeArea.bottom : 0;
    return bottom > 0 ? bottom : 34;
  }, []);

  if (!order || !priceInfo) {
    return (
      <BasePage navTitle='订单详情'>
        <View className='od-empty'>
          <Text className='od-empty-text'>订单数据加载失败</Text>
        </View>
      </BasePage>
    );
  }

  const isCanceled =
    status === OrderStatus.CANCELED ||
    status === OrderStatus.REFUNDED ||
    status === OrderStatus.CLOSED;

  /**
   * App 订单（订单没有 `merchantId`）：**底部操作按钮全部隐藏**（用户 2026-11-16）
   *
   * 取消 / 支付 / 退款 / 确认收货 / 删除都不给（回 App 操作）；按钮全没了，底栏也不渲染（否则只剩一条空灰条）。
   * ⚠️ **「修改」收货地址不隐藏、不置灰**（用户 2026-11-16："改地址不需要隐藏禁用"）。
   */
  const isAppOrder = !isMiniProgramOrder(order);
  const isVoucher = isVoucherOrder(order);

  /** 价格明细最后一行 label：待付款 = 「待支付」（用户 2026-10-10）、取消类 = 「订单金额」、其余 = 「实付款」 */
  const amountLabel =
    status === OrderStatus.NOT_PAY ? '待支付' : isCanceled ? '订单金额' : '实付款';

  /** 金额文本：人民币符号单独一档（12px / 600 / #000，同订单列表页与确认订单页的口径） */
  const renderAmount = (value: number, options?: { sign?: string; strong?: boolean }) => (
    <Text className={`od-price-value ${options?.strong ? 'od-price-value--strong' : ''}`}>
      {options?.sign}
      <Text className='od-price-symbol'>¥</Text>
      {value.toFixed(2)}
    </Text>
  );

  /** 可见的轨迹节点（默认前 2 条，"展开更多物流明细"后全展示） */
  const visibleTrace = traceExpanded ? traceList : traceList.slice(0, 2);
  const canEditAddress = status === OrderStatus.NOT_PAY || status === OrderStatus.TO_BE_SHIPPED;

  /** 底部栏里的按钮（按状态；取消类 / 已完成 / 退款中都只剩「删除订单」，见下面注释） */
  const bottomActions = (() => {
    // App 订单：一个操作按钮都不给（用户 2026-11-16）
    if (isAppOrder) return null;

    if (status === OrderStatus.NOT_PAY) {
      return (
        <>
          <View className='od-btn od-btn--plain' onClick={handleCancel}>
            <Text className='od-btn-text'>取消订单</Text>
          </View>
          {payCountdown && !payCountdown.isExpired && (
            <View className='od-btn od-btn--dark' onClick={handlePay}>
              <Text className='od-btn-text od-btn-text--light'>
                去支付 <CountdownText text={payCountdown.text} className='od-btn-time' />
              </Text>
            </View>
          )}
        </>
      );
    }

    if (status === OrderStatus.TO_BE_SHIPPED) {
      // 兑换码订单或退款倒计时过期 → **真的返回 null**（不能返回只包了 `false` 的空 Fragment，
      // 那玩意儿是 truthy，会让底栏照画、只留一条空灰条 + 上边那条 1PX 分割线；返回 null 后 showBottomBar=false，
      // 底部按钮区与上方 1PX 分割线会一并隐藏）
      if (isVoucher || !refundCountdown || refundCountdown.isExpired) return null;

      return (
        <View className='od-btn od-btn--plain' onClick={handleRefund}>
          <Text className='od-btn-text'>
            申请退款 <CountdownText text={refundCountdown.text} className='od-btn-time' />
          </Text>
        </View>
      );
    }

    if (status === OrderStatus.TO_BE_RECEIVED) {
      // 用户 2026-11-11：确认收货先隐藏（开关在 `@/utils/order-status`，改 true 恢复）
      if (!SHOW_CONFIRM_RECEIPT_ACTION) return null;

      return (
        <View className='od-btn od-btn--dark' onClick={handleConfirmReceipt}>
          <Text className='od-btn-text od-btn-text--light'>确认收货</Text>
        </View>
      );
    }

    /**
     * 已完成 / 已取消 / 已退款 / 交易关闭 / 退款中 → **只剩「删除订单」**
     *
     * ⚠️ 用户 2026-11-04：「再买一单」「重新下单」两个按钮及功能**都删掉**
     * （它们原来只是回首页开一个空白规格抽屉，带不回这单的设计，容易误导）。
     * 订单详情页与列表页口径保持一致。
     */
    if (status === OrderStatus.COMPLETED || isCanceled || status === OrderStatus.APPLY_REFUND) {
      return (
        <View className='od-btn od-btn--plain' onClick={handleDelete}>
          <Text className='od-btn-text'>删除订单</Text>
        </View>
      );
    }

    return null;
  })();

  /**
   * 底部固定栏（用户 2026-10-10）：整条 **108px 含安全区**、底色 #F6F6F6、上边一条 1px 描边，
   * 按钮距顶 28px（按钮本身 34px 高）；待付款时左侧还有「¥ 应付金额」。
   *
   * ⚠️ 给 BasePage 的 `bottomBarHeight` 要传 **108 − 安全区**：BasePage 会在这条下面再垫一条
   * 同色（`safeAreaBackgroundColor`）的安全区，两条加起来才是设计稿的 108。
   */
  const bottomBar = (
    <View className='od-bottom' style={{ height: `${BOTTOM_BAR_HEIGHT - safeAreaBottom}px` }}>
      {status === OrderStatus.NOT_PAY && (
        <View className='od-bottom-total'>
          <Text className='od-bottom-total-label'>总计</Text>
          <Text className='od-bottom-total-symbol'>¥</Text>
          <Text className='od-bottom-total-value'>{priceInfo.payPrice.toFixed(2)}</Text>
        </View>
      )}
      <View className='od-bottom-actions'>{bottomActions}</View>
    </View>
  );

  /**
   * 底栏是否渲染：**有按钮才画**（`bottomActions` 为 null 就整条不渲染）
   *
   * 没有按钮时若还画底栏，会留一条 108px 的空灰条**加上边那条 1PX 分割线**，看着像少加载了东西。
   * 会落到"没按钮"的情况：App 订单（按钮全隐藏）、待收货（`SHOW_CONFIRM_RECEIPT_ACTION` 关着）、
   * **待发货且退款倒计时已过期**（用户 2026-11-16 报："待发货订单详情其实底部是没有按钮的，
   * 但是那条分割线还在展示"）。
   */
  const showBottomBar = bottomActions != null;

  return (
    <BasePage
      navTitle={navTitle}
      bottomBarHeight={showBottomBar ? BOTTOM_BAR_HEIGHT - safeAreaBottom : 0}
      bottomBarComponent={showBottomBar ? bottomBar : null}
      safeAreaBackgroundColor='#F6F6F6'
    >
      {/* App 订单顶部提示（用户 2026-11-16）：通栏条，紧贴导航栏下方 */}
      {isAppOrder && (
        <View className='od-app-tip'>
          <Image className='od-app-tip-icon' src={IconPhone} />
          <Text className='od-app-tip-text'>APP订单，请移步APP对该订单进行其他操作</Text>
        </View>
      )}

      <View className={`od-page ${isAppOrder ? 'od-page--with-tip' : ''}`}>
        {/* 卡 1：物流（已发货才显示）+ 收货地址 */}
        <View className='od-card'>
          {hasLogistics && (
            <>
              <View className='od-logi'>
                <View className='od-logi-head'>
                  {/* 原来这里写死过一个京东快递的 logo（`icon_jdl_logo.svg`），用户 2026-11-04 要求删掉 */}
                  <Text className='od-logi-courier'>
                    {order.courier || '京东快递'} {order.trackingNumber}
                  </Text>
                  <View
                    className='od-logi-copy'
                    onClick={() => handleCopy(order.trackingNumber || '', '运单号已复制')}
                  >
                    <Text className='od-logi-copy-text'>复制</Text>
                  </View>
                </View>

                {visibleTrace.map((item, index) => (
                  <View key={`${item.operationTime}-${index}`} className='od-trace'>
                    <View className='od-trace-rail'>
                      <View
                        className={`od-trace-dot ${index === 0 ? 'od-trace-dot--active' : ''}`}
                      />
                      {index < visibleTrace.length - 1 && <View className='od-trace-line' />}
                    </View>
                    <View className='od-trace-body'>
                      <View className='od-trace-head'>
                        {index === 0 && !!item.categoryName && (
                          <Text className='od-trace-status'>{item.categoryName}</Text>
                        )}
                        <Text className='od-trace-time'>{formatTraceTime(item.operationTime)}</Text>
                      </View>
                      <Text className='od-trace-text'>{item.operationRemark}</Text>
                    </View>
                  </View>
                ))}

                {traceList.length > 2 && (
                  <View className='od-logi-more' onClick={toggleTrace}>
                    <Text className='od-logi-more-text'>
                      {traceExpanded ? '收起物流明细' : '展开更多物流明细'}
                    </Text>
                    <Image
                      className={`od-logi-more-icon ${traceExpanded ? 'od-logi-more-icon--up' : ''}`}
                      src={IconDown}
                    />
                  </View>
                )}
              </View>
              <View className='od-divider' />
            </>
          )}

          <View className='od-address'>
            <View className='od-address-main'>
              {hasLogistics ? (
                <View className='od-address-line'>
                  <Image className='od-address-icon' src={IconLocation} />
                  <Text className='od-address-text'>送至 {order.address}</Text>
                </View>
              ) : (
                <Text className='od-address-text'>{order.address}</Text>
              )}
              <View className='od-address-user'>
                <Text className='od-address-name'>{order.recipient}</Text>
                <Text className='od-address-phone'>{maskPhone(order.recipientPhone || '')}</Text>
                {/* 「默认」标识：只有**没有物流卡**的两种状态（待付款 / 待发货）才显示，
                    待收货 / 已完成 不显示（用户 2026-10-10） */}
                {isDefaultAddress && !hasLogistics && (
                  <View className='od-address-default'>
                    <Text className='od-address-default-text'>默认</Text>
                  </View>
                )}
              </View>
            </View>
            {/* 修改入口：贴右、相对整个地址块上下垂直居中（用户 2026-10-10） */}
            {canEditAddress && (
              <View className='od-address-edit' onClick={handleEditAddress}>
                <Text className='od-address-edit-text'>修改</Text>
                <Image className='od-address-edit-icon' src={IconRight} />
              </View>
            )}
          </View>
        </View>

        {/* 卡 2：商品 + 价格明细 + 订单信息 */}
        <View className='od-card'>
          <View className='od-goods'>
            <View className='od-goods-thumb'>
              <Image
                className='od-goods-thumb-img'
                src={order.showImg || order.printImg1 || ''}
                mode='aspectFit'
              />
            </View>
            <View className='od-goods-info'>
              {/* 标题 = 机型名（新接口没有 `orderTitle`） */}
              <Text className='od-goods-name'>{order.modelName || ''}</Text>
              {specParts.length > 0 && (
                <View className='od-goods-spec-row'>
                  {specParts.map((part) => (
                    <Text key={part} className='od-goods-spec'>
                      {part}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          </View>

          <View className='od-divider' />

          <View className='od-price'>
            <View className='od-price-row'>
              <Text className='od-price-label'>总价</Text>
              {renderAmount(priceInfo.totalPrice)}
            </View>
            <View className='od-price-row'>
              <Text className='od-price-label'>运费</Text>
              {renderAmount(priceInfo.freight)}
            </View>
            {isVoucher && (
              <View className='od-price-row'>
                <Text className='od-price-label'>优惠券</Text>
                <View className='od-coupon-value'>
                  <View className='od-coupon-tag'>
                    <Text className='od-coupon-tag-text'>手机壳兑换券</Text>
                  </View>
                  <Text className='od-coupon-discount'>
                    -<Text className='od-coupon-symbol'>¥</Text>
                    {priceInfo.couponPrice.toFixed(2)}
                  </Text>
                </View>
              </View>
            )}
            {/* 优惠：接口没有该字段（目前是按 总价+运费−实付 推的），先注释掉不展示（2026-12-09） */}
            {/* <View className='od-price-row'>
              <Text className='od-price-label'>优惠</Text>
              {renderAmount(priceInfo.discount, { sign: '-' })}
            </View> */}
            <View className='od-price-row od-price-row--strong'>
              <Text className='od-price-label'>{amountLabel}</Text>
              <View className='od-price-amount'>
                {/* 「(已原路退回)」**只有「已退款」显示**（用户 2026-11-10）——
                    已取消 / 交易关闭 不是退款流程，不应出现这句 */}
                {status === OrderStatus.REFUNDED && priceInfo.payPrice > 0 && (
                  <Text className='od-price-refund'>(已原路退回)</Text>
                )}
                {renderAmount(priceInfo.payPrice, { strong: true })}
              </View>
            </View>
          </View>

          <View className='od-divider' />

          <View className='od-info'>
            <View className='od-info-row'>
              <Text className='od-info-label'>订单编号</Text>
              {/* 「复制」和编号放**同一个 Text**里：同一个行盒 → 基线天然对齐，
                  不再靠两个 flex 盒子互相居中（用户 2026-10-10 反馈"差点"就是因为那种写法对不齐） */}
              <Text className='od-info-value'>
                {order.orderNo}
                <Text
                  className='od-info-copy-text'
                  onClick={() => handleCopy(order.orderNo || '', '订单编号已复制')}
                >
                  复制
                </Text>
              </Text>
            </View>
            <View className='od-info-row'>
              <Text className='od-info-label'>下单时间</Text>
              <Text className='od-info-value'>{order.gmtCreate}</Text>
            </View>
            {!!order.payTime && (
              <View className='od-info-row'>
                <Text className='od-info-label'>支付时间</Text>
                <Text className='od-info-value'>{order.payTime}</Text>
              </View>
            )}
          </View>
        </View>
      </View>
    </BasePage>
  );
}
