import { Image, Text, View } from '@tarojs/components';
import BasePage from '@/components/base-page';
import ConfirmDialog from '@/components/confirm-dialog';
import DesignThumb from '@/components/design-thumb';
import OrderTotalBar from '@/components/order-total-bar';
import PaySuccessPopup from '@/components/pay-success-popup';
import IconAddAddress from '@/assets/svgs/icon_add_addres.svg';
import IconMoreRight from '@/assets/svgs/icon_more_right.svg';
import IconRight from '@/assets/svgs/icon_right2.svg';
import CouponSelectSheet from './components/coupon-select-sheet';
import { formatMoney, useOrderConfirmNewLogic } from './index.logic';
import './index.scss';

/**
 * 确认订单页（用户 2026-10-09 的设计图）
 *
 * 结构：地址卡 → 商品卡 → 费用明细卡 + 底部「总计 + 微信支付」；
 * 支付成功弹窗见 `components/pay-success-popup`。
 *
 * 入口：预览页的「提交订单」。数据：编辑页写的设计快照（`designPreview`）+ 几处占位
 * （单价 / 工艺文案 / 假支付，见 `index.logic.ts` 文件头）。
 */

export default function OrderConfirmNew() {
  const {
    design,
    item,
    goodsTotal,
    shippingFee,
    totalAmount,
    coupons,
    couponsLoading,
    couponsLoadingMore,
    couponsRefreshing,
    couponsHasMore,
    couponsError,
    loadMoreCoupons,
    refreshCoupons,
    reloadCoupons,
    selectedCouponId,
    selectedCoupon,
    couponDiscount,
    // platformDiscount, // 接口没有平台优惠字段（写死 0），先不展示
    couponSheetVisible,
    openCouponSheet,
    closeCouponSheet,
    handleConfirmCoupon,
    address,
    payPopupVisible,
    priceChange,
    closePriceChange,
    handlePriceChangeCancel,
    submitting,
    handleAddressClick,
    handlePay,
    closePayPopup,
    navLeftClick,
  } = useOrderConfirmNewLogic();

  // `submitting` = 正在合成 / 上传设计图：按钮变淡并停止响应，避免重复提交
  const bottomBar = (
    <OrderTotalBar
      totalAmount={totalAmount}
      payText={selectedCoupon ? '立即支付' : '微信支付'}
      onPay={handlePay}
      disabled={submitting}
    />
  );

  // 设计快照丢了（理论进不来：入口只有预览页的「提交订单」）：给一句话，用户从导航栏返回
  if (!design || !item) {
    return (
      <BasePage navTitle='确认订单' onNavLeftClick={navLeftClick}>
        <View className='oc-empty'>
          <Text className='oc-empty-text'>设计数据已失效，请返回编辑页重新进入预览</Text>
        </View>
      </BasePage>
    );
  }

  return (
    <BasePage navTitle='确认订单' bottomBarComponent={bottomBar} onNavLeftClick={navLeftClick}>
      {/* 定制商品提示条：使用兑换券时去掉「付款后30分钟内可退款。」半句 */}
      <View className='oc-notice'>
        <Text className='oc-notice-text'>
          {selectedCoupon
            ? '定制商品无质量问题不支持退换。'
            : '定制商品无质量问题不支持退换，付款后30分钟内可退款。'}
        </Text>
      </View>
      <View className='oc-page'>
        {/* 地址卡：未选 → 「＋ 添加地址」；已选 → 省市区详址 + 收件人 / 电话 + 右箭头 */}
        <View className='oc-card oc-address' onClick={handleAddressClick}>
          {address ? (
            <>
              <View className='oc-address-main'>
                <Text className='oc-address-text'>
                  {address.province}
                  {address.city}
                  {address.district}
                  {address.detailAddress}
                </Text>
                <View className='oc-address-user'>
                  <Text className='oc-address-name'>{address.recipient}</Text>
                  <Text className='oc-address-phone'>{address.recipientPhone}</Text>
                  {/* 「默认」标识：只有当前选中的是默认地址才显示（接口 `isDefault` 是字符串 '1'/'0'） */}
                  {address.isDefault === '1' && (
                    <View className='oc-address-default'>
                      <Text className='oc-address-default-text'>默认</Text>
                    </View>
                  )}
                </View>
              </View>
              <Image className='oc-address-arrow' src={IconRight} />
            </>
          ) : (
            <View className='oc-add-address'>
              <Image className='oc-add-address-icon' src={IconAddAddress} />
              <Text className='oc-add-address-text'>添加地址</Text>
            </View>
          )}
        </View>

        {/* 商品卡：缩略图（当前设计实时渲染）+ 机型名 + 规格文案 + 单价 */}
        <View className='oc-card oc-item'>
          <View className='oc-thumb'>
            <DesignThumb design={design} />
          </View>
          <View className='oc-item-info'>
            <View className='oc-item-text'>
              <Text className='oc-item-name'>{item.name}</Text>
              <Text className='oc-item-spec'>{item.spec}</Text>
            </View>
            <Text className='oc-item-price'>
              <Text className='oc-money-symbol'>¥</Text>
              {item.price.toFixed(2)}
            </Text>
          </View>
        </View>

        {/* 费用明细：总计 / 运费 / 优惠券 / 平台优惠（Figma 9645:31450） */}
        <View className='oc-card oc-summary'>
          <View className='oc-summary-row'>
            <Text className='oc-summary-label'>总计</Text>
            <Text className='oc-summary-value oc-summary-value--total'>
              <Text className='oc-money-symbol'>¥</Text> {formatMoney(goodsTotal)}
            </Text>
          </View>
          <View className='oc-summary-row'>
            <Text className='oc-summary-label'>运费</Text>
            <Text className='oc-summary-value oc-summary-value--shipping'>
              <Text className='oc-money-symbol'>¥</Text> {shippingFee.toFixed(2)}
            </Text>
          </View>
          <View className='oc-summary-row oc-summary-row--clickable' onClick={openCouponSheet}>
            <Text className='oc-summary-label'>优惠券</Text>
            <View className='oc-coupon-entry'>
              {selectedCoupon && (
                <View className='oc-coupon-tag'>
                  <Text className='oc-coupon-tag-text'>{selectedCoupon.shortTag}</Text>
                </View>
              )}
              <Text className='oc-coupon-discount'>-¥ {couponDiscount.toFixed(2)}</Text>
              <Image className='oc-coupon-arrow' src={IconMoreRight} />
            </View>
          </View>
          {/* 平台优惠：接口没有该字段（写死 0），先注释掉不展示（2026-12-09） */}
          {/* <View className='oc-summary-row'>
            <Text className='oc-summary-label'>平台优惠</Text>
            <Text className='oc-summary-value oc-summary-value--platform'>
              -¥ {formatMoney(platformDiscount)}
            </Text>
          </View> */}
        </View>
      </View>

      <CouponSelectSheet
        visible={couponSheetVisible}
        coupons={coupons}
        selectedId={selectedCouponId}
        loading={couponsLoading}
        loadingMore={couponsLoadingMore}
        refreshing={couponsRefreshing}
        hasMore={couponsHasMore}
        errorMessage={couponsError}
        onClose={closeCouponSheet}
        onConfirm={handleConfirmCoupon}
        onRefresh={() => {
          void refreshCoupons();
        }}
        onLoadMore={() => {
          void loadMoreCoupons();
        }}
        onRetry={() => {
          void reloadCoupons();
        }}
      />

      <PaySuccessPopup
        visible={payPopupVisible}
        onClose={closePayPopup}
        address={address}
        // 商品图用「实时渲染的设计」，缩放比和商品卡一致（见 components/design-thumb）；
        // 外框由弹窗自己的 `.pay-success-image` 给
        product={<DesignThumb design={design} />}
      />

      {/* 「价格变更」提醒（用户 2026-11-12）：进页面强制拉一次效果接口，价格跟进来时不一样才弹。
          「取消」= 回上一页；「继续支付」和右上角 ✕ 都只是关弹窗（价格已同步成新的） */}
      <ConfirmDialog
        visible={priceChange !== null}
        title='价格变更'
        content={`商品价格更新：¥${formatMoney(priceChange ?? 0)}`}
        cancelText='取消'
        confirmText='继续支付'
        onClose={handlePriceChangeCancel}
        onCloseIcon={closePriceChange}
        onConfirm={closePriceChange}
      />
    </BasePage>
  );
}
