import { View, Text, Image, Button } from '@tarojs/components';
import BasePage from '@/components/base-page';
import SpecDrawer from '@/components/spec-drawer';
import RedeemDialog from '@/components/redeem-dialog';
import { useTabBar } from '@/hooks/useTabBar';
import AddressIcon from '@/assets/svgs/icon_addres.svg';
import CouponIcon from '@/assets/svgs/icon_coupon.svg';
import RedeemGiftIcon from '@/assets/svgs/icon_redeem_gift.svg';
import ServiceIcon from '@/assets/svgs/icon_customer_service.svg';
import MerchantIcon from '@/assets/svgs/icon_shanghu.svg';
import AvatarIcon from '@/assets/svgs/icon_avatar.svg';
import MoreRightIcon from '@/assets/svgs/icon_more_right.svg';
import PayIcon from '@/assets/svgs/icon_daizhif.svg';
import ShipIcon from '@/assets/svgs/icon_daifah.svg';
import ReceiveIcon from '@/assets/svgs/icon_daishouh.svg';
import DoneIcon from '@/assets/svgs/icon_yiwancheng.svg';
import CutoutVipIcon from '@/assets/edit/icon_cutout_vip.svg';
import CutoutArrowIcon from '@/assets/edit/icon_cutout_arrow.svg';
// 「取消」入口 2026-11-04 随订单页「交易取消」tab 一起下线，`icon_quxiao.svg` 暂时不引用
import { useMineLogic } from './index.logic';
import './index.scss';

/**
 * 我的（用户 2026-10-12 的设计图；逻辑照老项目 `fridgemagnet_new/src/pages/mine`）
 *
 * 结构：头像 + 昵称 + ID → 「我的订单」卡片（右上角「全部 >」+ 5 个状态入口）→ 功能卡片（地址管理 / 联系客服）
 * → 退出登录。底部是 `custom-tab-bar`。
 *
 * ⚠️ 尺寸是量用户设计图（图形宽 511 ↔ 设计宽 375 → 缩放 ≈ 1.27）得来的：
 * 头像 64（正好是 `icon_avatar.svg` 的原尺寸）、卡片左右外边距 20 / 内边距 12 / 圆角 16、
 * 功能行高 60、图标圆 36（浅黄底 + 20px 图标）。
 */

/**
 * 订单状态入口：`key` 就是订单列表页的 tab key（点进去直接选中该 tab）
 *
 * ⚠️ **4 个**（用户 2026-11-04）：订单列表页去掉了「交易取消」tab，这格的「取消」入口
 * 也就没有对应 tab 了（点进去只会落到「全部」），一并删掉。布局是 `flex: 1` 等分，自动变 4 格。
 */
const ORDER_ENTRIES = [
  { key: 'pending_payment', label: '待支付', icon: PayIcon },
  { key: 'pending_shipment', label: '待发货', icon: ShipIcon },
  { key: 'pending_receipt', label: '待收货', icon: ReceiveIcon },
  { key: 'completed', label: '已完成', icon: DoneIcon },
];

interface FnEntry {
  key: string;
  label: string;
  icon: string;
  compactIcon?: boolean;
}

/** 功能卡片常驻项 */
const FN_ENTRIES: FnEntry[] = [
  { key: 'address', label: '地址管理', icon: AddressIcon },
  { key: 'coupons', label: '我的优惠券', icon: CouponIcon, compactIcon: true },
  { key: 'service', label: '联系客服', icon: ServiceIcon },
];

/** 仅推广商户可见（由 `/isPromoter` 接口判定） */
const MERCHANT_ENTRY: FnEntry = { key: 'merchant', label: '商户中心', icon: MerchantIcon };

export default function MinePage() {
  useTabBar(1);
  const {
    isLoggedIn,
    isPromoter,
    displayName,
    userIdText,
    cutoutCount,
    hasCutoutCredits,
    handleOpenCutoutPurchase,
    handleMenuClick,
    handleOrderEntry,
    handleLogin,
    handleLogout,
    specDrawerVisible,
    closeSpecDrawer,
    handleSpecConfirm,
    redeemDialogVisible,
    openRedeemDialog,
    closeRedeemDialog,
    handleViewCoupons,
    handleUseRedeemedCoupon,
  } = useMineLogic();

  const fnEntries = isLoggedIn && isPromoter ? [...FN_ENTRIES, MERCHANT_ENTRY] : FN_ENTRIES;

  return (
    <BasePage navTitle='我的' navShowBack={false}>
      {isLoggedIn ? (
        <View className='mine-user'>
          {/* 头像固定用默认图，不取接口的 `userImg`（后端返回的是 `/app/user_img/logo.png` 这种相对路径，小程序直接加载不出来） */}
          <Image className='mine-avatar' src={AvatarIcon} mode='aspectFill' />
          <Text className='mine-name'>{displayName}</Text>
          {!!userIdText && <Text className='mine-id'>{userIdText}</Text>}
        </View>
      ) : (
        <View className='mine-guest'>
          <Text className='mine-guest-title'>欢迎体验刻爱记</Text>
          <Text className='mine-guest-sub'>打造专属手机壳</Text>
          <Button
            className='mine-guest-btn'
            openType='getPhoneNumber'
            onGetPhoneNumber={handleLogin}
          >
            立即登录
          </Button>
        </View>
      )}

      {/*
        抠图权益卡（Figma「我的」8257:27008 / 8142:30595；逻辑同 App `mine-screen`，仅登录后显示）
        - 次数 = 0：「轻松抠图 更便捷」+ 黑色「立即充值」
        - 次数 > 0：按钮变「详情」，下方分割线 + 「剩余抠图次数 N 次」
      */}
      {isLoggedIn && (
        <View className='mine-cutout' onClick={handleOpenCutoutPurchase}>
          <View className='mine-cutout-glow' />
          <View className='mine-cutout-head'>
            <View className='mine-cutout-icon'>
              <Image className='mine-cutout-vip' src={CutoutVipIcon} />
            </View>
            <View className='mine-cutout-text'>
              <Text className='mine-cutout-title'>轻松抠图 更便捷</Text>
              <Text className='mine-cutout-sub'>开通即享-智能抠图权益</Text>
            </View>
            <View className='mine-cutout-btn'>
              <Text className='mine-cutout-btn-text'>{hasCutoutCredits ? '详情' : '立即充值'}</Text>
              <Image className='mine-cutout-btn-arrow' src={CutoutArrowIcon} />
            </View>
          </View>
          {hasCutoutCredits && (
            <>
              <View className='mine-cutout-divider' />
              <View className='mine-cutout-foot'>
                <Text className='mine-cutout-foot-label'>剩余抠图次数</Text>
                <View className='mine-cutout-foot-count'>
                  <Text className='mine-cutout-foot-num'>{cutoutCount}</Text>
                  <Text className='mine-cutout-foot-unit'>次</Text>
                </View>
              </View>
            </>
          )}
        </View>
      )}

      {/* 我的订单卡片（登录后上面多了抠图卡，间距回到卡片间的 16） */}
      <View
        className={`mine-card mine-order-card${isLoggedIn ? ' mine-order-card--after-cutout' : ''}`}
      >
        <View className='mine-order-head' onClick={() => handleMenuClick('order')}>
          <Text className='mine-order-title'>我的订单</Text>
          <View className='mine-order-all'>
            <Text className='mine-order-all-text'>全部</Text>
            <Image className='mine-order-all-icon' src={MoreRightIcon} />
          </View>
        </View>
        <View className='mine-order-items'>
          {ORDER_ENTRIES.map((entry) => (
            <View
              key={entry.key}
              className='mine-order-item'
              onClick={() => handleOrderEntry(entry.key)}
            >
              <Image className='mine-order-item-icon' src={entry.icon} mode='aspectFit' />
              <Text className='mine-order-item-label'>{entry.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 兑换码兑换卡片（Figma 9645:32049；静态页阶段点击直接打开兑换弹窗） */}
      <View className='mine-redeem-card' onClick={openRedeemDialog}>
        <Image className='mine-redeem-icon' src={RedeemGiftIcon} mode='aspectFit' />
        <View className='mine-redeem-text'>
          <Text className='mine-redeem-title'>兑换码兑换</Text>
          <Text className='mine-redeem-sub'>输入兑换码，领取免费福利</Text>
        </View>
        <Image className='mine-redeem-arrow' src={MoreRightIcon} />
      </View>

      {/* 功能卡片（行之间的分割线由 scss 的 `+` 伪元素画，左侧缩进与文字对齐） */}
      <View className='mine-card mine-fn-card'>
        {fnEntries.map((item) => (
          <View key={item.key} className='mine-fn-row' onClick={() => handleMenuClick(item.key)}>
            <View className='mine-fn-icon-wrap'>
              <Image
                className={`mine-fn-icon${item.compactIcon ? ' mine-fn-icon--compact' : ''}`}
                src={item.icon}
                mode='aspectFit'
              />
            </View>
            <Text className='mine-fn-label'>{item.label}</Text>
            <Image className='mine-fn-arrow' src={MoreRightIcon} />
          </View>
        ))}
      </View>

      {isLoggedIn && (
        <View className='mine-logout' onClick={handleLogout}>
          <Text className='mine-logout-text'>退出登录</Text>
        </View>
      )}

      <SpecDrawer
        visible={specDrawerVisible}
        onClose={closeSpecDrawer}
        onConfirm={handleSpecConfirm}
      />

      <RedeemDialog
        visible={redeemDialogVisible}
        onClose={closeRedeemDialog}
        onViewCoupons={handleViewCoupons}
        onUseCoupon={handleUseRedeemedCoupon}
      />
    </BasePage>
  );
}
