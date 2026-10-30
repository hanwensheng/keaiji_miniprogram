import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro, { useDidShow, useUnload } from '@tarojs/taro';
import { addressApi } from '@/api/modules/address';
import type { AddressItem } from '@/api/modules/address';
import { usePhoneCatalog } from '@/components/spec-drawer/catalog';
import { buildMagnetOptions, type MagnetType } from '@/components/spec-drawer/phone-models';
import type { BizPrintEffect } from '@/api/modules/product';
import { removeDesignDraft } from '@/utils/design-draft';
import { clearWorkingDesign } from '@/utils/design-working';
import { readDesignPreview } from '@/utils/design-preview';
import { buildSpecText } from '@/utils/product';
import { confirmSpecOnShelf, isSpecEffectOnShelf } from '@/utils/spec-effect';

/**
 * 确认订单页逻辑（用户 2026-10-09 按设计图做的这套）：地址 + 商品 + 费用明细 + 支付。
 *
 * 数据来自**编辑页写的那份设计快照**（`utils/design-preview.ts` 的 `designPreview`）。
 *
 * ⚠️ 还剩两处占位：
 *   1. 规格行的工艺文案：见 `utils/product.ts` 的 `CRAFT_TEXT_PLACEHOLDER`（接口就绪后由商品数据下发）
 *   2. 支付：**假支付**（点了直接弹「支付成功」弹窗），真正下单见 `handlePay` 的 TODO
 *
 * 💰 单价已接真数据（2026-10-29）：与规格抽屉同一份效果详情（`/v1/bizPrintEffect/findById`）——
 * 无磁吸 = `goodsGuidePrice`、有磁吸 = 再加 `ringGuidePrice`（见 `resolveMagnetPrice`）。
 */

/** 满多少元包邮 */
const FREE_SHIPPING_AMOUNT = 40;
/** 未满包邮时的运费（TODO 接口：按 `getPrice().deliveryPrice` 下发，先兜底 10） */
const DELIVERY_FEE_FALLBACK = 10;
/** 选地址用的 storage key（`pages-sub/address` 选完写它，本页 `useDidShow` 读） */
const SELECTED_ADDRESS_KEY = 'selectedAddress';
/** 地址页（带 `from=order-confirm` 才会进「选地址」模式） */
const ADDRESS_PAGE_URL = '/pages-sub/address/index?from=order-confirm';

/**
 * ⚠️ **调试用的假地址**（用户 2026-10-09："弄一个假地址我看看样式"）
 *
 * 未登录时 `addressApi.findDefault` 拿不到数据（接口返回 3005），地址卡会一直是「＋ 添加地址」空态。
 * 这里把它当**初始值**塞进去，方便看已选态的样式；接口真拿到地址（`then` 里 `setAddress`）会覆盖它。
 * 👉 想看空态：把下面 `useState` 的初始值改成 `null` 即可；登录/接口就绪后删掉这个常量。
 */
const MOCK_ADDRESS: AddressItem = {
  pkId: 'mock-address',
  province: '辽宁省',
  city: '大连市',
  district: '甘井子区',
  detailAddress: '示例街道翡翠四季 7 栋 901',
  recipient: '三金',
  recipientPhone: '158****3663',
  addressType: '',
  country: 0,
  isDefault: '1',
  userId: '',
  gmtCreate: '',
  gmtModified: '',
};

/** 本页展示的一条商品（固定 1 条 = 这份设计） */
export interface OrderConfirmItem {
  /** 商品 id（暂用机型 id；接口就绪后换成商品 pkId） */
  id: string;
  /** 商品标题 = 机型展示名 */
  name: string;
  /** 规格文案（「双层精透　有磁吸」） */
  spec: string;
  /** 单价（占位价，见文件头注释） */
  price: number;
  quantity: number;
}

/**
 * 单价：与规格抽屉同一口径（效果详情 `goodsGuidePrice`，有磁吸再加 `ringGuidePrice`）
 *
 * `isShow=0`（下架）→ 不展示后续字段，这里按"没有价格"处理（0）。
 * TODO(接口)：真下单要等「机型 × 磁吸 → 商品 id/价格」的映射
 */
function resolveMagnetPrice(effect: BizPrintEffect | null, magnet: MagnetType) {
  const usableEffect = isSpecEffectOnShelf(effect) ? effect : null;
  return buildMagnetOptions(usableEffect).find((option) => option.value === magnet)?.price ?? 0;
}

export function useOrderConfirmNewLogic() {
  // 初始值用假地址（见 `MOCK_ADDRESS`）：接口真拿到就覆盖；想看空态改成 `null`
  const [address, setAddress] = useState<AddressItem | null>(MOCK_ADDRESS);
  const [payPopupVisible, setPayPopupVisible] = useState(false);
  const mounted = useRef(false);

  /** 设计快照（编辑页点 ✓ 时写的）；读不到就是空态（理论进不来） */
  const design = useMemo(() => readDesignPreview(), []);

  /** 单价来自规格抽屉同一份效果详情（`/v1/bizPrintEffect/findById`），进页面就拉 */
  const effect = usePhoneCatalog((s) => s.effect);
  const loadEffect = usePhoneCatalog((s) => s.loadEffect);
  useEffect(() => {
    void loadEffect();
  }, [loadEffect]);

  /** 唯一的商品（单价见 `resolveMagnetPrice`） */
  const item = useMemo<OrderConfirmItem | null>(() => {
    if (!design) return null;
    return {
      id: design.modelId,
      name: design.modelName || design.modelId,
      spec: buildSpecText(design.magnet),
      price: resolveMagnetPrice(effect, design.magnet),
      quantity: 1,
    };
  }, [design, effect]);

  const items = useMemo(() => (item ? [item] : []), [item]);

  /** 商品金额（固定 1 件、也不打折，所以就是单价） */
  const goodsTotal = useMemo(
    () => items.reduce((sum, one) => sum + one.price * one.quantity, 0),
    [items],
  );

  /** 运费：满 40 包邮（占位价都 ≥ 40，所以实际是 0） */
  const shippingFee =
    items.length === 0 || goodsTotal >= FREE_SHIPPING_AMOUNT ? 0 : DELIVERY_FEE_FALLBACK;

  /** 底栏「总计」= 商品金额 + 运费（本页没有优惠，所以费用明细里的「总计」与它同值） */
  const totalAmount = Number((goodsTotal + shippingFee).toFixed(2));

  useDidShow(() => {
    if (!mounted.current) {
      mounted.current = true;
      // 首次进入：清掉上次残留的选中地址，再取默认地址
      Taro.removeStorageSync(SELECTED_ADDRESS_KEY);
      addressApi
        .findDefault(false)
        .then((data) => {
          if (data) setAddress(data);
        })
        .catch(() => {});
      return;
    }

    // 从地址页返回：读它写下的选中地址
    try {
      const stored = Taro.getStorageSync(SELECTED_ADDRESS_KEY);
      if (stored) setAddress(stored as AddressItem);
    } catch {}
  });

  useUnload(() => {
    Taro.removeStorageSync(SELECTED_ADDRESS_KEY);
  });

  const handleAddressClick = useCallback(() => {
    Taro.navigateTo({ url: ADDRESS_PAGE_URL });
  }, []);

  /**
   * **支付成功**：删掉来源草稿 + 弹「支付成功」弹窗
   *
   * - **只有真的付成功才删草稿**（用户 2026-10-09）：这单已经下成了，草稿箱里再留一条就是脏数据。
   *   判据是设计快照里的 `fromDraftId`（只有从草稿箱改出来的才有；从首页直接做的什么也不删）。
   * - TODO(下单)：真支付接上后，**这个函数由 `Taro.requestPayment` 的 success 回调调**
   *   （前置：上传图片 `orderApi.uploadImages` → 创建订单 `orderApi.saveSingle` →
   *   前置的"机型 × 磁吸 → 商品 id"接口，现在还没有 goodsId）；
   *   失败那条路是 `Taro.reLaunch('/pages-sub/my-orders-new/index?from=cancel-pay')`，**不删草稿**。
   */
  const handlePaySuccess = useCallback(() => {
    if (design?.fromDraftId) removeDesignDraft(design.fromDraftId);
    // 下单成功也是"正常出口" → 清掉工作快照，首页不会再弹「意外退出」
    clearWorkingDesign();
    setPayPopupVisible(true);
  }, [design]);

  /**
   * 「微信支付」—— **暂时是假支付**（用户 2026-10-09 选定）：点一下就当支付成功，先把 UI 流程走通
   *
   * ⚠️ 商品下架时拦住（用户 2026-10-30）：正常路径进不来这个页面（抽屉 / 草稿箱 / 编辑页都拦了），
   * 这里是最后一道兜底，避免 0 元「下单成功」。
   */
  const handlePay = useCallback(() => {
    void confirmSpecOnShelf().then((ok) => {
      if (!ok) return;
      handlePaySuccess();
    });
  }, [handlePaySuccess]);

  const closePayPopup = useCallback(() => setPayPopupVisible(false), []);

  return {
    design,
    item,
    items,
    goodsTotal,
    shippingFee,
    totalAmount,
    address,
    payPopupVisible,
    handleAddressClick,
    handlePay,
    closePayPopup,
  };
}
