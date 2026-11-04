import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro, { useDidShow, useUnload } from '@tarojs/taro';
import { addressApi } from '@/api/modules/address';
import type { AddressItem } from '@/api/modules/address';
import {
  orderApi,
  OrderStatus,
  getMiniProgramAppId,
  isMiniProgramPayParams,
  readOrderId,
  readPayParams,
} from '@/api/modules/order';
import type { OrdOrderSaveParams } from '@/api/modules/order';
import { findCachedPhoneModel, usePhoneCatalog } from '@/components/spec-drawer/catalog';
import { buildMagnetOptions, type MagnetType } from '@/components/spec-drawer/phone-models';
import type { BizPrintEffect } from '@/api/modules/product';
import { EMPTY_ART, getArtLayout } from '@/components/design-stage/model-art';
import { exportAndUploadDesignImages } from '@/utils/design-export';
import { saveDesignDraft } from '@/utils/design-draft';
import { clearWorkingDesign } from '@/utils/design-working';
import type { DesignPreviewData } from '@/utils/design-preview';
import { readDesignPreview, saveDesignPreview } from '@/utils/design-preview';
import { buildSpecText } from '@/utils/product';
import { SPEC_EFFECT_PK_ID, confirmSpecOnShelf, isSpecEffectOnShelf } from '@/utils/spec-effect';
import { useAppStore } from '@/store';

/**
 * 确认订单页逻辑（用户 2026-10-09 按设计图做的这套）：地址 + 商品 + 费用明细 + 下单。
 *
 * 数据来自**编辑页写的那份设计快照**（`utils/design-preview.ts` 的 `designPreview`）。
 *
 * **下单链路（2026-11-02 已打通）**：点「微信支付」→ 校验地址 / 品牌 → 合成并上传三张设计图
 * （`utils/design-export.ts`）→ `POST /v1/ordOrder/save` 建**待支付**订单 → 清工作快照 →
 * 跳「我的订单 - 待付款」。
 * ⚠️ 支付接口还没通：**下单成功等同"取消支付"**，不弹「支付成功」弹窗（那个弹窗只给真支付成功用）。
 *
 * ⚠️ 还剩一处占位：规格行的工艺文案 = `utils/product.ts` 的 `CRAFT_TEXT_PLACEHOLDER`
 * （接口就绪后由商品数据下发）。
 *
 * 💰 单价已接真数据（2026-10-29）：与规格抽屉同一份效果详情（`/v1/bizPrintEffect/findById`）——
 * 无磁吸 = `goodsGuidePrice`、有磁吸 = 再加 `ringGuidePrice`（见 `resolveMagnetPrice`）。
 * 下单时**不传价格字段**（后端自动匹配），只有 `designPrice` 传 0（DB 非空无默认）。
 */

/**
 * 运费：**目前全站包邮，固定 0**
 *
 * 用户 2026-11-03：\"目前都是包邮的，所以确认订单的邮费都是 0，而不是 10\"。
 * 之前那套"满 40 包邮、否则 10"是占位口径，已废弃（商品价低时会莫名其妙多出 10 块运费）。
 * TODO(接口)：将来要收运费时按 `getPrice().deliveryPrice` 下发，改这一处即可。
 */
const SHIPPING_FEE = 0;
/** 选地址用的 storage key（`pages-sub/address` 选完写它，本页 `useDidShow` 读） */
const SELECTED_ADDRESS_KEY = 'selectedAddress';
/** 地址页（带 `from=order-confirm` 才会进「选地址」模式） */
const ADDRESS_PAGE_URL = '/pages-sub/address/index?from=order-confirm';

/**
 * 「我的订单 - 待付款」
 *
 * 订单已落库但**没付成功**（用户取消 / 支付失败）→ 落到这里（同老项目 `?from=cancel-pay`）。
 * 支付成功走的是 `PaySuccessPopup`（不跳转），见 `handlePay`。
 */
const MY_ORDERS_URL = '/pages-sub/my-orders-new/index?from=cancel-pay&tab=pending_payment';

/** 材质 id：小程序没有"材质"概念（用户 2026-11-02 给的固定值） */
const ORDER_PHONE_CASE_ID = '287322944013144066';

/**
 * 商户 / 业务员信息（用户 2026-11-02 给的**测试固定值**）
 *
 * 正常来源是"扫商户二维码绑定"，那套流程还没做，所以先写死跑通待支付订单。
 * ⚠️ `merchantId` 是**兜底**：store 里有扫码上下文时优先用 store（见 `buildOrderParams`），
 * 以后绑定流程做完了会自动生效，不用回来改这里。
 */
const ORDER_FIXED_CONTEXT = {
  merchantId: '370006145334046722',
  merchantName: '小程序测试',
  salesId: '369679970216796162',
  salesName: '韩建胜',
  subMchId: '123',
};

/**
 * 金额展示：**0 显示 `0`，不是 0 才带两位小数**
 *
 * 用户 2026-11-03："直接 ¥0 就行，不需要 .00" —— 运费 / 优惠目前都是 0，显示 `¥0` 更干净；
 * 非 0 金额仍保留两位（如 `¥109.00`）。
 */
export function formatMoney(value: number) {
  return value === 0 ? '0' : value.toFixed(2);
}

/** 本页展示的一条商品（固定 1 条 = 这份设计） */
export interface OrderConfirmItem {
  /** 商品 id（暂用机型 id；接口就绪后换成商品 pkId） */
  id: string;
  /** 商品标题 = 机型展示名 */
  name: string;
  /** 规格文案（「双层精透　有磁吸」） */
  spec: string;
  /** 单价（效果详情 `goodsGuidePrice` + 磁吸价，见 `resolveMagnetPrice`） */
  price: number;
  quantity: number;
}

/**
 * 单价：与规格抽屉同一口径（效果详情 `goodsGuidePrice`，有磁吸再加 `ringGuidePrice`）
 *
 * `isShow=0`（下架）→ 不展示后续字段，这里按"没有价格"处理（0）。
 * ⚠️ 这里**只影响页面展示**：下单不传价格（后端自己匹配），所以前端算的数与后端可能不同，
 * 需要跟后端核对口径。
 */
function resolveMagnetPrice(effect: BizPrintEffect | null, magnet: MagnetType) {
  const usableEffect = isSpecEffectOnShelf(effect) ? effect : null;
  return buildMagnetOptions(usableEffect).find((option) => option.value === magnet)?.price ?? 0;
}

/**
 * 收货地址 → 一串完整地址（下单字段 `address`）
 *
 * ⚠️ 分隔符是**空格**：老确认订单页（`pages-sub/order-confirm/index.logic.ts` 的 `fullAddress`）
 * 就是 `${province} ${city} ${district} ${detailAddress}`，后端按这个格式存/展示，别改成直连。
 */
function buildAddressText(address: AddressItem) {
  return [address.province, address.city, address.district, address.detailAddress]
    .filter(Boolean)
    .join(' ');
}

/**
 * 解析下单用的品牌（后端 `brandId` 必填，缺了直接报 `参数错误:brandId_不能为null`）
 *
 * 优先用设计快照里的（编辑页从抽屉 `selection` 写进去）；
 * 老快照 / 从草稿恢复的可能是空的 → **用抽屉缓存里的型号反查**
 * （`PhoneModel` 映射时已经把型号自带的 `brandId` / `brandName` 存下来了）。
 */
function resolveOrderBrand(design: DesignPreviewData): { brandId: string; brandName: string } {
  if (design.brandId) {
    return { brandId: design.brandId, brandName: design.brandName ?? '' };
  }

  // 抽屉缓存的型号里带着品牌（`toPhoneModel` 映射时就存了）
  const cached = findCachedPhoneModel(design.modelId);
  if (cached?.brandId) {
    return { brandId: cached.brandId, brandName: cached.brandName ?? '' };
  }

  return { brandId: '', brandName: '' };
}

/**
 * 组 `/v1/ordOrder/save` 的请求体
 *
 * 口径（用户 2026-11-02）：
 * - **价格字段不传** —— 后端按机型 + 磁吸自动匹配；只有 `designPrice` 必须给 0（该列 DB 非空无默认）
 * - 主键类字段按字符串传（19 位雪花，转 number 会丢精度）
 * - `printImg2` 没做前景就不传（`undefined` 会被 JSON 丢掉）
 */
function buildOrderParams(
  design: DesignPreviewData,
  address: AddressItem,
  images: { printImg1: string; printImg2: string; showImg: string },
  merchantId: string | null,
  brand: { brandId: string; brandName: string },
): OrdOrderSaveParams {
  return {
    brandId: brand.brandId,
    brandName: brand.brandName,
    modelId: design.modelId,
    modelName: design.modelName,
    phoneCaseId: ORDER_PHONE_CASE_ID,
    printEffectId: SPEC_EFFECT_PK_ID,
    printImg1: images.printImg1,
    printImg2: images.printImg2 || undefined,
    showImg: images.showImg,
    isRing: design.magnet === 'magnetic' ? 1 : 0,
    orderSource: 4,
    orderStatus: OrderStatus.NOT_PAY,
    payStatus: 0,
    payCurrency: 'CNY',
    // 价格字段都不传（后端自动匹配），唯独设计费这列 DB 非空无默认 → 必须给 0
    designPrice: 0,
    address: buildAddressText(address),
    recipient: address.recipient,
    recipientPhone: address.recipientPhone,
    // 商户上下文：store 里（扫码绑定）优先，没有就用测试固定值
    merchantId: merchantId || ORDER_FIXED_CONTEXT.merchantId,
    merchantName: ORDER_FIXED_CONTEXT.merchantName,
    salesId: ORDER_FIXED_CONTEXT.salesId,
    salesName: ORDER_FIXED_CONTEXT.salesName,
    subMchId: ORDER_FIXED_CONTEXT.subMchId,
  };
}

export function useOrderConfirmNewLogic() {
  /**
   * 收货地址：进页面取默认地址（`findDefault`），从地址页回来时读 storage（见 `useDidShow`）
   *
   * ⚠️ 2026-11-02 去掉了"调试用假地址"（用户要求先把地址链路调通）——
   * 没有地址就是「＋ 添加地址」空态，点它进地址页选/新增。
   */
  const [address, setAddress] = useState<AddressItem | null>(null);
  /**
   * 「支付成功」弹窗（`components/pay-success-popup`）
   *
   * 只有 `Taro.requestPayment` **成功**才置 true（弹窗里倒计时回首页 / 「查看订单」）；
   * 取消 / 失败不弹，走 toast + 跳「我的订单 - 待付款」。
   */
  const [payPopupVisible, setPayPopupVisible] = useState(false);
  /** 下单中（生成 / 上传设计图 + 提交订单，防重复点击） */
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(false);
  const merchantId = useAppStore((s) => s.merchantId);

  /** 设计快照（编辑页点 ✓ 时写的）；读不到就是空态（理论进不来） */
  const design = useMemo(() => readDesignPreview(), []);

  /**
   * 本次下单在草稿箱里对应的那条 id
   *
   * 用户 2026-11-02：**下单时不管成功失败都存一份草稿**（目的是"再来一单"—— 草稿里永远留着
   * 最近一次的编辑状态），只有用户手动在草稿箱删除才会消失。
   * - 从草稿箱改出来的（`design.fromDraftId` 有值）→ **替换那一条**
   * - 从首页 / 抽屉直接做的 → 新增一条
   *
   * ⚠️ 必须用 ref 记住新 id：下单失败后用户会重试，重试要替换上一次存的那条，
   * 否则每点一次就多一条草稿。
   */
  const orderedDraftIdRef = useRef<string | undefined>(design?.fromDraftId);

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

  /** 运费（目前全站包邮，固定 0，见文件头 `SHIPPING_FEE`） */
  const shippingFee = SHIPPING_FEE;

  /**
   * 优惠金额：**目前没有优惠活动，固定 0**
   *
   * 用户 2026-11-03：\"目前也是没有优惠的也显示 0\" —— 所以费用明细里保留「优惠」这一行、
   * 金额显示 `0.00`（不是隐藏）。将来接优惠券时改这一处。
   */
  const totalDiscount = 0;

  /** 底栏「总计」= 商品金额 + 运费 − 优惠（优惠为 0，所以当前就是商品金额） */
  const totalAmount = Number((goodsTotal + shippingFee - totalDiscount).toFixed(2));

  useDidShow(() => {
    if (!mounted.current) {
      mounted.current = true;
      // 首次进入：清掉上次残留的选中地址，再取默认地址
      // （`GET /v1/appUserAddress/findDefault`，后端 2026-11-02 已补上；没有就是「＋ 添加地址」空态）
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
   * 「微信支付」按钮 —— **下单 + 拉起微信支付**（2026-11-03 接通）
   *
   * 流程：
   * 1. 校验：商品未下架 → 设计快照在 → 有收货地址 → 有品牌（后端 `brandId` 必填）
   * 2. 存一份草稿（成功失败都存，见 `orderedDraftIdRef`）
   * 3. 合成并上传三张设计图（`utils/design-export.ts`）
   *    - `printImg1` = 背景素材图（尺寸 = 磁环图原始宽高，内容坐标与磁环图一致）
   *    - `printImg2` = 前景素材图（**没做前景就不传**，为空串）
   *    - `showImg` = 预览图（含磁环 + 线稿图，尺寸与预览页一致）
   * 4. `POST /v1/ordOrder/save` 建**待支付**订单 → 拿 `orderId` → `clearWorkingDesign()`
   * 5. `POST /v1/ordOrder/pay/{id}` 拿 `payParams` → `Taro.requestPayment`
   *    - **成功** → 弹 `PaySuccessPopup`（倒计时回首页 / 「查看订单」），**不跳转**
   *    - **取消 / 失败** → toast + 1.1s 后跳「我的订单 - 待付款」（订单已落库，只是没付）
   * ⚠️ 草稿**不删**（用户 2026-11-02 改成"只手动删"）。
   *
   * ⚠️ 商品下架时拦住（用户 2026-10-30）：正常路径进不来这个页面（抽屉 / 草稿箱 / 编辑页都拦了），
   * 这里是最后一道兜底，避免对下架商品出图 / 下单。
   */
  const handlePay = useCallback(() => {
    if (submitting) return;

    void confirmSpecOnShelf().then(async (ok) => {
      if (!ok) return;

      if (!design) {
        Taro.showToast({ title: '设计数据已丢失', icon: 'none' });
        return;
      }

      // 下单必须有收货地址（后端 `address` / `recipient` / `recipientPhone` 都从这里来）
      if (!address) {
        Taro.showToast({ title: '请先选择收货地址', icon: 'none' });
        return;
      }

      // 后端 `brandId` 必填：老快照可能没有 → 先按机型从抽屉缓存反查，仍没有就让用户重来
      const brand = resolveOrderBrand(design);
      if (!brand.brandId) {
        Taro.showToast({ title: '缺少品牌信息，请回编辑页重新提交', icon: 'none' });
        return;
      }

      setSubmitting(true);

      // 下单一开始就把这份设计存进草稿箱（用户 2026-11-02：成功失败都存，方便"再来一单"）。
      // 从草稿箱来的替换那一条，从首页来的新增；重试时替换上一次存的那条（见 `orderedDraftIdRef`）。
      const nextDraftId = saveDesignDraft(design, orderedDraftIdRef.current);
      orderedDraftIdRef.current = nextDraftId;
      // 把新 id 写回设计快照：失败后离开本页再进来下单时，仍然替换这一条而不是再多一条
      saveDesignPreview({ ...design, fromDraftId: nextDraftId });

      Taro.showLoading({ title: '生成设计中…', mask: true });

      /** 订单 id：拿到就说明**订单已落库**（待支付），后面无论支付成功 / 取消都去我的订单 */
      let orderId = '';

      try {
        // ① 合成 + 上传三张设计图（`printImg2` 没前景时是空串，不上传）
        const art = design.art ?? EMPTY_ART;
        const images = await exportAndUploadDesignImages(
          design,
          art,
          getArtLayout(art),
          // 上传路径前缀按商户分目录（`app/merchant/<id>`），与订单里的 merchantId 保持一致
          (filePath) =>
            orderApi.uploadImage(filePath, merchantId || ORDER_FIXED_CONTEXT.merchantId),
        );

        // ② 创建**待支付**订单
        Taro.showLoading({ title: '提交订单…', mask: true });
        const created = await orderApi.saveOnline(
          buildOrderParams(design, address, images, merchantId, brand),
        );
        orderId = readOrderId(created);
        if (!orderId) throw new Error('订单创建失败');

        // 订单已经落库 → 工作快照没用了（草稿**不删**：用户 2026-11-02 改成"只手动删"）
        clearWorkingDesign();

        // ③ 发起微信支付（`POST /v1/ordOrder/pay/{id}` → `payParams`）
        //    接口是两步的（建单不返回支付参数），所以这里直接调 pay
        Taro.showLoading({ title: '发起支付…', mask: true });
        const payParams = readPayParams(await orderApi.payOnline(orderId));
        /**
         * 参数类错误（后端没给参数 / 给的是 App 的参数）→ **留在本页让用户重试**
         *
         * 这两条都不是"用户取消支付"，不该把人踢到我的订单页：
         * 订单已经建好了，后端修好配置后用户在本页直接再点一次就能付。
         * （`return` 会走到 `finally`，loading 和 `submitting` 都正常收尾。）
         */
        if (!payParams) {
          Taro.hideLoading();
          Taro.showToast({ title: '支付参数缺失，请稍后重试', icon: 'none' });
          return;
        }

        // 排查用：后端下发的 appid 与小程序自己的 appid
        // （不一致 = 后端还在用 App 的微信应用 / 商户号下单，必然 APPID_MCHID_NOT_MATCH 这类错误）
        // eslint-disable-next-line no-console
        console.log('[order-pay] appid =', payParams.appId, '/ 小程序 =', getMiniProgramAppId());

        // ⚠️ 后端若返回的是 **App 支付**参数（appid 不是小程序的 / package=Sign=WXPay），
        // 小程序根本用不了 —— 提前报人话，不要等微信抛「缺少参数: total_fee」那种天书
        if (!isMiniProgramPayParams(payParams)) {
          Taro.hideLoading();
          Taro.showToast({ title: '支付参数不匹配，请联系客服', icon: 'none' });
          return;
        }

        // ⚠️ 拉起微信支付前必须关掉 loading：否则遮罩会压在原生支付页上
        Taro.hideLoading();
        await Taro.requestPayment({
          timeStamp: payParams.timeStamp,
          nonceStr: payParams.nonceStr,
          package: payParams.package,
          signType: payParams.signType as 'MD5' | 'HMAC-SHA256' | 'RSA',
          paySign: payParams.paySign,
        });

        // ④ 支付成功 → 弹「支付成功」（倒计时回首页 / 查看订单），**不跳转、不删草稿**
        setPayPopupVisible(true);
      } catch (err) {
        Taro.hideLoading();
        // eslint-disable-next-line no-console
        console.log('[order-pay] failed', err);

        // 取消支付要单独说话（同老项目：`errMsg` 里含 cancel）
        const canceled = String((err as { errMsg?: string })?.errMsg || '').includes('cancel');
        // 合成阶段的错误（`缺少背景图` / `画布尺寸未就绪`）比笼统的"下单失败"更好排查；
        // 接口错误 `request` 那边已经 toast 过一次，这里最多重复一句短提示
        const message = canceled
          ? '支付已取消'
          : err instanceof Error && err.message
            ? err.message
            : '支付失败';
        Taro.showToast({ title: message.slice(0, 20), icon: 'none', duration: 1000 });

        // **订单已生成**（只是没付）→ 1.1s 后进「我的订单 - 待付款」（等 toast 显示完，同老项目）
        if (orderId) {
          setTimeout(() => {
            Taro.reLaunch({ url: MY_ORDERS_URL }).catch(() => {});
          }, 1100);
        }
      } finally {
        setSubmitting(false);
      }
    });
  }, [address, design, merchantId, submitting]);

  const closePayPopup = useCallback(() => setPayPopupVisible(false), []);

  return {
    design,
    item,
    items,
    goodsTotal,
    shippingFee,
    /** 优惠金额（目前固定 0） */
    totalDiscount,
    totalAmount,
    address,
    payPopupVisible,
    /** 下单中（合成/上传设计图）：用来禁用底栏按钮、防重复提交 */
    submitting,
    handleAddressClick,
    handlePay,
    closePayPopup,
  };
}
