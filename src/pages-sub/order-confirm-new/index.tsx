import { Image, Text, View } from '@tarojs/components';
import BasePage from '@/components/base-page';
import DesignStage from '@/components/design-stage';
import OrderTotalBar from '@/components/order-total-bar';
import PaySuccessPopup from '@/components/pay-success-popup';
import IconAddAddress from '@/assets/svgs/icon_add_addres.svg';
import IconRight from '@/assets/svgs/icon_right2.svg';
import { buildDesignStageProps } from '@/utils/design-preview';
import type { DesignPreviewData } from '@/utils/design-preview';
import { useOrderConfirmNewLogic } from './index.logic';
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

/** 缩略图的缩放比（**用户 2026-10-09 指定 0.15**；画布 209×430 → 约 31×65，居中放进方框） */
const THUMB_SCALE = 0.15;

/**
 * 设计缩略图 = **缩放后的画布**，**不带外框**（框由调用方给：商品卡是 `.oc-thumb` 80×80，
 * 支付成功弹窗是组件自带的 `.pay-success-image` 80×80 —— 两处尺寸/底色一致，所以看起来一样大）
 *
 * 用共享组件 `DesignStage` **实时渲染**（不依赖后端合成），所以和预览页所见一致。
 * 画布 209×430 乘 `scale` = 实际显示尺寸；外层的 flex 居中 + `overflow: hidden` 收边。
 */
function DesignThumb({ design, scale }: { design: DesignPreviewData; scale: number }) {
  const stage = buildDesignStageProps(design);
  return (
    <View className='oc-thumb-scale' style={{ transform: `scale(${scale})` }}>
      <DesignStage {...stage} />
    </View>
  );
}

export default function OrderConfirmNew() {
  const {
    design,
    item,
    shippingFee,
    totalAmount,
    address,
    payPopupVisible,
    handleAddressClick,
    handlePay,
    closePayPopup,
  } = useOrderConfirmNewLogic();

  const bottomBar = <OrderTotalBar totalAmount={totalAmount} onPay={handlePay} />;

  // 设计快照丢了（理论进不来：入口只有预览页的「提交订单」）：给一句话，用户从导航栏返回
  if (!design || !item) {
    return (
      <BasePage navTitle='确认订单'>
        <View className='oc-empty'>
          <Text className='oc-empty-text'>设计数据已失效，请返回编辑页重新进入预览</Text>
        </View>
      </BasePage>
    );
  }

  return (
    <BasePage navTitle='确认订单' bottomBarComponent={bottomBar}>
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
            <DesignThumb design={design} scale={THUMB_SCALE} />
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

        {/* 费用明细：总计 / 运费 / 优惠（本页无优惠，固定 0） */}
        <View className='oc-card oc-summary'>
          <View className='oc-summary-row'>
            <Text className='oc-summary-label'>总计</Text>
            <Text className='oc-summary-value oc-summary-value--total'>
              <Text className='oc-money-symbol'>¥</Text> {totalAmount.toFixed(2)}
            </Text>
          </View>
          <View className='oc-summary-row'>
            <Text className='oc-summary-label'>运费</Text>
            <Text className='oc-summary-value'>
              <Text className='oc-money-symbol'>¥</Text> {shippingFee.toFixed(2)}
            </Text>
          </View>
          <View className='oc-summary-row'>
            <Text className='oc-summary-label'>优惠</Text>
            <Text className='oc-summary-value'>
              <Text className='oc-money-symbol'>¥</Text> 0.00
            </Text>
          </View>
        </View>
      </View>

      <PaySuccessPopup
        visible={payPopupVisible}
        onClose={closePayPopup}
        address={address}
        // 商品图用「实时渲染的设计」，缩放比和商品卡一致；外框由弹窗自己的 `.pay-success-image` 给
        product={<DesignThumb design={design} scale={THUMB_SCALE} />}
      />
    </BasePage>
  );
}
