import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro, { useDidShow, useUnload } from '@tarojs/taro';
import { addressApi } from '@/api/modules/address';
import type { AddressItem } from '@/api/modules/address';
import {
  orderApi,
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
import {
  DesignExportImageMissingError,
  countMissingLayerImages,
  exportAndUploadDesignImages,
} from '@/utils/design-export';
import { saveDesignDraft } from '@/utils/design-draft';
import { clearWorkingDesign } from '@/utils/design-working';
import type { DesignPreviewData } from '@/utils/design-preview';
import { readDesignPreview, saveDesignPreview } from '@/utils/design-preview';
import { buildSpecText } from '@/utils/product';
import { goBackOrTab } from '@/utils/navigation';
import { confirmSpecOnShelf, isSpecEffectOnShelf, loadSpecEffect } from '@/utils/spec-effect';
import { confirmPayResult } from '@/utils/order-pay-confirm';
import { resolveMerchantId } from '@/utils/merchant';
import {
  VOUCHER_PAGE_SIZE,
  VoucherStatus,
  fetchVoucherPage,
  type VoucherItem,
} from '@/api/modules/voucher';
import { useAppStore } from '@/store';
import type { OrderCouponItem } from './components/coupon-select-sheet';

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
 * 💰 单价已接真数据（2026-10-29）：与规格抽屉同一份效果详情（`/v1/bizPrintEffect/findAllBySearch` 取第一条）——
 * 无磁吸 = `goodsGuidePrice`、有磁吸 = 再加完整磁环价 `ringGuidePrice + ringCostPrice`
 * （见 `resolveMagnetPrice`，两个磁环价字段缺省都按 0 兜底）。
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

/** 首屏/下拉刷新在前面页被过滤光时最多连续翻取的页数 */
const MAX_FIRST_FETCH_PAGES = 10;
/** 单次上拉加载在当前页被过滤光时最多连续翻取的页数 */
const MAX_LOAD_MORE_PAGES = 5;
/** 首屏/下拉刷新尽量凑足的最少未使用券数（保证列表能触发上拉滚动） */
const MIN_INITIAL_UNUSED_COUNT = 5;

function dedupeVouchers(list: VoucherItem[]) {
  const seen = new Set<string>();
  return list.filter((one) => {
    if (seen.has(one.id)) return false;
    seen.add(one.id);
    return true;
  });
}

function filterUnusedVouchers(list: VoucherItem[]): VoucherItem[] {
  return list.filter((item) => item.voucherStatus === VoucherStatus.UN_USE && item.usable);
}

function resolveVoucherHasMore(loadedRawCount: number, rawCount: number, total?: number): boolean {
  if (rawCount <= 0) return false;
  if (total !== undefined) return loadedRawCount < total;
  return rawCount >= VOUCHER_PAGE_SIZE;
}

function mapVoucherToOrderCoupon(
  voucher: VoucherItem,
  orderCouponType: 'magnetic' | 'bare',
): OrderCouponItem {
  const styleMatched = voucher.type === orderCouponType;
  const usable = voucher.usable && styleMatched;
  return {
    id: voucher.id,
    voucherNo: voucher.voucherNo,
    type: voucher.type,
    badgeText: voucher.badgeText,
    tagText: voucher.tagText,
    title: voucher.title,
    shortTag: '手机壳兑换券',
    desc: voucher.desc,
    expireText: voucher.expireText,
    statusText: voucher.usable ? '' : voucher.statusText,
    expireAt: voucher.validDateTo,
    usable,
  };
}

function sortOrderCoupons(list: OrderCouponItem[]): OrderCouponItem[] {
  return [...list].sort((a, b) => {
    if (a.usable !== b.usable) return a.usable ? -1 : 1;
    return b.expireAt.localeCompare(a.expireAt);
  });
}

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
 * 单价：与规格抽屉同一口径（效果详情 `goodsGuidePrice`，有磁吸再加 `ringGuidePrice + ringCostPrice`）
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
 * ⚠️ **省市县直接相连、不加分隔符**（用户 2026-11-04："不需要空格分割，跟当前确认订单一样就行"）——
 * 与改地址接口（`updateDeliveryInfo`，app 也是直连）保持同一种格式。
 */
function buildAddressText(address: AddressItem) {
  return `${address.province ?? ''}${address.city ?? ''}${address.district ?? ''}${
    address.detailAddress ?? ''
  }`;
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
 * 下单要传的 3D 模型文件（字段 `showModel`）
 *
 * 口径（用户 2026-11-17）：抽屉型号接口 `modelImgList[0].modelLink3d` —— 编辑页映射素材时
 * 已经存进 `art.link3d`，草稿 / 快照都跟着走；老快照没有 → 按机型去抽屉缓存反查。
 * 仍然拿不到就返回空串（不传该字段）。
 */
function resolveShowModel(design: DesignPreviewData): string {
  const fromArt = design.art?.link3d;
  if (fromArt) return fromArt;

  return findCachedPhoneModel(design.modelId)?.art?.link3d ?? '';
}

/**
 * 组 `/v1/ordOrder/save` 的请求体（当前 **17 个字段**）
 *
 * 口径：
 * - **价格字段不传** —— 后端按机型 + 磁吸自动匹配；只有 `designPrice` 必须给 0（该列 DB 非空无默认）
 * - 主键类字段按字符串传（19 位雪花，转 number 会丢精度）
 * - `printImg2` 没做前景就不传（`undefined` 会被 JSON 丢掉）
 * - **2026-11-05 用户要求不传**：`orderStatus` / `payStatus` / `payCurrency` /
 *   `merchantName` / `salesId` / `salesName` / `subMchId`（后端按 `orderSource` 定初始状态、
 *   按 `merchantId` 反查商户与业务员）
 */
function buildOrderParams(
  design: DesignPreviewData,
  address: AddressItem,
  images: { printImg1: string; printImg2: string; showImg: string },
  merchantId: string | null,
  brand: { brandId: string; brandName: string },
  printEffectId: string,
  voucher?: OrderCouponItem | null,
): OrdOrderSaveParams {
  return {
    brandId: brand.brandId,
    brandName: brand.brandName,
    modelId: design.modelId,
    modelName: design.modelName,
    phoneCaseId: ORDER_PHONE_CASE_ID,
    printEffectId,
    printImg1: images.printImg1,
    printImg2: images.printImg2 || undefined,
    showImg: images.showImg,
    // 3D 模型（型号接口 `modelImgList[0].modelLink3d`）：没有就不传
    showModel: resolveShowModel(design) || undefined,
    isRing: design.magnet === 'magnetic' ? 1 : 0,
    orderSource: 4,
    // 价格字段都不传（后端自动匹配），唯独设计费这列 DB 非空无默认 → 必须给 0
    designPrice: 0,
    address: buildAddressText(address),
    recipient: address.recipient,
    recipientPhone: address.recipientPhone,
    // 商户 id：扫码 scene 存的优先，没有就用兜底常量
    merchantId: merchantId || resolveMerchantId(),
    ...(voucher
      ? {
          voucherId: voucher.id,
          voucherNo: voucher.voucherNo,
        }
      : {}),
  };
}

/**
 * 从接口 / 运行时错误里取可展示的文案
 *
 * `request` 的 reject 形态并不统一（见 `api/request.ts`）：
 * - 业务错误：后端原样 `{ code, data, msg, status }` → 文案在 **`msg`**
 * - HTTP / 网络错误：`{ code, message }` → 文案在 `message`
 * - 本地抛的 `Error`：`message`
 *
 * ⚠️ 别只判 `err instanceof Error`（2026-11-18 踩过）：接口错误是普通对象，会被判成
 * "没有文案"，掉到「支付失败」这种兜底提示，把后端真实原因（如 8007 商户不存在）盖掉。
 */
function readErrorText(err: unknown): string {
  const error = (err ?? {}) as { msg?: unknown; message?: unknown };
  if (typeof error.msg === 'string' && error.msg.trim()) return error.msg.trim();
  if (typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  return '';
}

export function useOrderConfirmNewLogic() {
  /**
   * 收货地址：进页面取默认地址（`findDefault`），从地址页回来时按 storage 的选中地址
   * 到最新列表里核对（见 `syncPickedAddress`）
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
  /**
   * 是否刚从地址页返回（`handleAddressClick` 置位）
   *
   * 只有从地址页回来才需要重新核对地址；其它时机的 `useDidShow`（如从后台切回前台）
   * 不该白拉一次地址列表。
   */
  const addressPageOpenedRef = useRef(false);
  const merchantId = useAppStore((s) => s.merchantId);

  /** 设计快照（编辑页点 ✓ 时写的）；读不到就是空态（理论进不来） */
  const design = useMemo(() => readDesignPreview(), []);

  /**
   * 是不是「登录态失效 → 登录后回跳」回来的（`?from=relogin`，见 `utils/login-return.ts`）
   *
   * 这种实例下面是「我的」页（原页面栈被 `switchTab` 清了），返回没有上一页可回 →
   * 导航栏返回改成**回首页**（用户 2026-11-17），首页有草稿入口能接着改设计。
   */
  const isReLoginRestore = useMemo(
    () => Taro.getCurrentInstance().router?.params?.from === 'relogin',
    [],
  );
  const handleNavLeftClick = useCallback(() => {
    Taro.switchTab({ url: '/pages/index/index' }).catch(() => {});
  }, []);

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

  /** 单价来自规格抽屉同一份效果（按商户查列表取第一条），进页面就拉 */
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
   * 优惠券分页拉取、匹配与默认选中：
   * 1. 仅展示「未使用」（`voucherStatus === 2` 且未过期）的兑换券，其余状态隐藏；支持下拉刷新与上拉过滤后追加
   * 2. 未使用券中与当前订单款式一致的排在前面，组内按有效期倒序；类型不匹配的置灰禁用
   * 3. 首次加载有适配可用券时默认选中排序第一张；用户手动在弹层取消/改选后不再自动覆盖
   */
  const orderCouponType: 'magnetic' | 'bare' = design?.magnet === 'magnetic' ? 'magnetic' : 'bare';

  const [unusedVouchers, setUnusedVouchers] = useState<VoucherItem[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponsLoadingMore, setCouponsLoadingMore] = useState(false);
  const [couponsRefreshing, setCouponsRefreshing] = useState(false);
  const [couponsHasMore, setCouponsHasMore] = useState(false);
  const [couponsError, setCouponsError] = useState('');
  const [selectedCouponId, setSelectedCouponId] = useState<string | null>(null);
  const [couponSheetVisible, setCouponSheetVisible] = useState(false);

  const unusedVouchersRef = useRef<VoucherItem[]>([]);
  const couponPageRef = useRef(1);
  const loadedRawCountRef = useRef(0);
  const couponRequestIdRef = useRef(0);
  const loadingMoreCouponRef = useRef(false);
  const refreshingCouponRef = useRef(false);
  const hasManualCouponChoiceRef = useRef(false);
  unusedVouchersRef.current = unusedVouchers;

  const coupons = useMemo<OrderCouponItem[]>(() => {
    return sortOrderCoupons(
      unusedVouchers.map((one) => mapVoucherToOrderCoupon(one, orderCouponType)),
    );
  }, [unusedVouchers, orderCouponType]);

  const fetchFilteredFromFirstPage = useCallback(
    async (requestId: number, styleType: 'magnetic' | 'bare') => {
      let pageNum = 1;
      let lastPage = 1;
      let pagesFetched = 0;
      let loadedRawCount = 0;
      let hasMore = false;
      let accumulated: VoucherItem[] = [];

      while (pagesFetched < MAX_FIRST_FETCH_PAGES) {
        const page = await fetchVoucherPage({
          pageNum,
          pageSize: VOUCHER_PAGE_SIZE,
          voucherStatus: VoucherStatus.UN_USE,
        });
        if (requestId !== couponRequestIdRef.current) return null;

        loadedRawCount += page.rawCount;
        const filtered = filterUnusedVouchers(page.list);
        accumulated = dedupeVouchers([...accumulated, ...filtered]);
        hasMore = resolveVoucherHasMore(loadedRawCount, page.rawCount, page.total);
        if (page.rawCount > 0) lastPage = pageNum;
        pagesFetched += 1;

        const hasMatchedStyle = accumulated.some((one) => one.type === styleType);
        if (!hasMore || (accumulated.length >= MIN_INITIAL_UNUSED_COUNT && hasMatchedStyle)) {
          break;
        }
        pageNum += 1;
      }

      return {
        list: accumulated,
        lastPage: Math.max(1, lastPage),
        loadedRawCount,
        hasMore,
      };
    },
    [],
  );

  const loadFirstCouponPage = useCallback(async () => {
    const requestId = ++couponRequestIdRef.current;
    refreshingCouponRef.current = false;
    setCouponsRefreshing(false);
    loadingMoreCouponRef.current = false;
    setCouponsLoadingMore(false);
    setCouponsLoading(true);
    setCouponsError('');
    try {
      const result = await fetchFilteredFromFirstPage(requestId, orderCouponType);
      if (!result || requestId !== couponRequestIdRef.current) return;

      unusedVouchersRef.current = result.list;
      loadedRawCountRef.current = result.loadedRawCount;
      couponPageRef.current = result.lastPage;
      setUnusedVouchers(result.list);
      setCouponsHasMore(result.hasMore);

      if (!hasManualCouponChoiceRef.current) {
        const sorted = sortOrderCoupons(
          result.list.map((one) => mapVoucherToOrderCoupon(one, orderCouponType)),
        );
        setSelectedCouponId(sorted.find((one) => one.usable)?.id ?? null);
      }
    } catch (err) {
      if (requestId === couponRequestIdRef.current) {
        setCouponsError(readErrorText(err) || '获取优惠券失败，请稍后重试');
      }
    } finally {
      if (requestId === couponRequestIdRef.current) {
        setCouponsLoading(false);
      }
    }
  }, [fetchFilteredFromFirstPage, orderCouponType]);

  const refreshCoupons = useCallback(async () => {
    if (refreshingCouponRef.current) return;
    refreshingCouponRef.current = true;
    setCouponsRefreshing(true);
    const requestId = ++couponRequestIdRef.current;
    setCouponsLoading(false);
    loadingMoreCouponRef.current = false;
    setCouponsLoadingMore(false);
    try {
      const result = await fetchFilteredFromFirstPage(requestId, orderCouponType);
      if (!result || requestId !== couponRequestIdRef.current) return;

      unusedVouchersRef.current = result.list;
      loadedRawCountRef.current = result.loadedRawCount;
      couponPageRef.current = result.lastPage;
      setUnusedVouchers(result.list);
      setCouponsHasMore(result.hasMore);
      setCouponsError('');

      const sorted = sortOrderCoupons(
        result.list.map((one) => mapVoucherToOrderCoupon(one, orderCouponType)),
      );
      if (!hasManualCouponChoiceRef.current) {
        setSelectedCouponId(sorted.find((one) => one.usable)?.id ?? null);
      } else {
        setSelectedCouponId((prev) =>
          prev && sorted.some((one) => one.usable && one.id === prev) ? prev : null,
        );
      }
    } catch (err) {
      if (requestId === couponRequestIdRef.current) {
        Taro.showToast({
          title: readErrorText(err) || '刷新优惠券失败，请稍后重试',
          icon: 'none',
        });
      }
    } finally {
      if (requestId === couponRequestIdRef.current) {
        refreshingCouponRef.current = false;
        setCouponsRefreshing(false);
      }
    }
  }, [fetchFilteredFromFirstPage, orderCouponType]);

  const loadMoreCoupons = useCallback(async () => {
    if (
      !couponsHasMore ||
      couponsLoading ||
      couponsRefreshing ||
      loadingMoreCouponRef.current ||
      refreshingCouponRef.current
    ) {
      return;
    }
    loadingMoreCouponRef.current = true;
    setCouponsLoadingMore(true);

    const requestId = couponRequestIdRef.current;
    let currentPage = couponPageRef.current;
    let loadedRawCount = loadedRawCountRef.current;
    let currentList = unusedVouchersRef.current;
    let hasMore: boolean = couponsHasMore;
    let appendedCount = 0;
    let pagesFetched = 0;

    try {
      while (hasMore && appendedCount === 0 && pagesFetched < MAX_LOAD_MORE_PAGES) {
        const nextPage = currentPage + 1;
        const page = await fetchVoucherPage({
          pageNum: nextPage,
          pageSize: VOUCHER_PAGE_SIZE,
          voucherStatus: VoucherStatus.UN_USE,
        });
        if (requestId !== couponRequestIdRef.current) return;

        loadedRawCount += page.rawCount;
        // 先过滤出未使用券，再去重追加到已有列表
        const filtered = filterUnusedVouchers(page.list);
        const merged = dedupeVouchers([...currentList, ...filtered]);
        appendedCount += merged.length - currentList.length;
        currentList = merged;
        hasMore = resolveVoucherHasMore(loadedRawCount, page.rawCount, page.total);
        if (page.rawCount > 0) currentPage = nextPage;

        unusedVouchersRef.current = currentList;
        loadedRawCountRef.current = loadedRawCount;
        couponPageRef.current = currentPage;
        pagesFetched += 1;
      }

      if (requestId !== couponRequestIdRef.current) return;
      setUnusedVouchers(currentList);
      setCouponsHasMore(hasMore);
    } catch (err) {
      if (requestId === couponRequestIdRef.current) {
        setUnusedVouchers(currentList);
        setCouponsHasMore(hasMore);
        Taro.showToast({
          title: readErrorText(err) || '加载更多优惠券失败，请重试',
          icon: 'none',
        });
      }
    } finally {
      if (requestId === couponRequestIdRef.current) {
        loadingMoreCouponRef.current = false;
        setCouponsLoadingMore(false);
      }
    }
  }, [couponsHasMore, couponsLoading, couponsRefreshing]);

  useEffect(() => {
    if (!design) return;
    void loadFirstCouponPage();
    return () => {
      couponRequestIdRef.current += 1;
    };
  }, [design, loadFirstCouponPage]);

  const openCouponSheet = useCallback(() => {
    setCouponSheetVisible(true);
    if (couponsError && unusedVouchersRef.current.length === 0 && !couponsLoading) {
      void loadFirstCouponPage();
    }
  }, [couponsError, couponsLoading, loadFirstCouponPage]);
  const closeCouponSheet = useCallback(() => setCouponSheetVisible(false), []);
  const handleConfirmCoupon = useCallback((nextId: string | null) => {
    hasManualCouponChoiceRef.current = true;
    setSelectedCouponId(nextId);
    setCouponSheetVisible(false);
  }, []);

  const selectedCoupon = useMemo(
    () => coupons.find((one) => one.usable && one.id === selectedCouponId) ?? null,
    [coupons, selectedCouponId],
  );

  /** 优惠券抵扣（0元兑换券抵扣全额商品价）与平台优惠 */
  const couponDiscount = selectedCoupon ? goodsTotal : 0;
  const platformDiscount = 0;
  const totalDiscount = Number((couponDiscount + platformDiscount).toFixed(2));

  /** 底栏「总计」= 商品金额 + 运费 − 优惠券抵扣 − 平台优惠 */
  const totalAmount = Math.max(0, Number((goodsTotal + shippingFee - totalDiscount).toFixed(2)));

  /**
   * 「价格变更」提醒（用户 2026-11-12）
   *
   * 后台可能**临时改价**，所以进页面时**强制**拉一次抽屉那个效果接口（`loadSpecEffect(0)` =
   * 不吃 TTL 缓存），拿"页面此刻展示的价格"当基线比对：
   * - 价格没变 → 什么都不做（不弹窗、也不额外 setState）
   * - 价格变了 → 弹窗告知新价；页面两处金额（商品单价 / 明细·底栏的总计）都是从这里派生的
   *   （`item` / `totalAmount` ← `effect`），把最新数据同步进抽屉 store 就一起更新了，
   *   **磁吸的附加价由 `resolveMagnetPrice` 一并算上**（有磁吸 = 商品价 + 磁环价）
   *
   * ⚠️ 比的是**这单实际要付的单价**（`resolveMagnetPrice`，无磁吸 = `goodsGuidePrice`、
   * 有磁吸 = `goodsGuidePrice + ringGuidePrice + ringCostPrice`）：三个价格字段的变化都会体现到它上面，
   * 而"**没选磁吸 + 后台只改了磁环价**"这种用户应付价没变的情况**不弹**（用户 2026-11-12 明确：
   * "没选磁吸肯定不能弹"）。绝对不要改成"任一价格字段变化就弹"。
   * ⚠️ 只在页面挂载时比对一次：从地址页返回（`useDidShow`）不再重复弹窗。
   */
  const [priceChange, setPriceChange] = useState<number | null>(null);
  const priceCheckedRef = useRef(false);

  useEffect(() => {
    if (priceCheckedRef.current || !design) return;
    priceCheckedRef.current = true;

    const magnet = design.magnet;
    // 基线 = 页面进来时正在展示的单价（还没有任何效果数据就记 null：无从比较，不弹窗）
    const baselineEffect = usePhoneCatalog.getState().effect;
    const baseline = baselineEffect ? resolveMagnetPrice(baselineEffect, magnet) : null;

    // 拿不到最新详情（网络失败等）就静默按原价展示，不打扰用户
    void loadSpecEffect(0).then((detail) => {
      if (!detail) return;
      // 同步进抽屉 store：`isSameEffect` 会拦住"没变"的情况，所以这一步本身是幂等的
      void loadEffect();

      const latest = resolveMagnetPrice(detail, magnet);
      if (baseline === null || latest === baseline) return;
      setPriceChange(latest);
    });
  }, [design, loadEffect]);

  /** 弹窗「继续支付」/ ✕：只关弹窗（价格已经是新的了，继续走正常流程） */
  const closePriceChange = useCallback(() => setPriceChange(null), []);

  /** 弹窗「取消」：不买了，回上一页（页面栈只剩本页时回首页，见 utils/navigation） */
  const handlePriceChangeCancel = useCallback(() => {
    setPriceChange(null);
    goBackOrTab();
  }, []);

  /**
   * 从地址页返回后核对收货地址（用户 2026-11-18）
   *
   * 旧实现是「storage 里有选中地址就 setAddress、没有就什么都不做」，导致
   * **在地址页把当前这条地址删掉后，确认订单页仍然显示它**：
   * - 选过这条 → storage 里还是它 → 被原样塞回来；
   * - 没选过（首屏取的是默认地址）→ storage 是空的 → 连 set 都不 set。
   *
   * 现在按 App 的口径（`keaiji_app/components/screens/order/order-confirm-screen.tsx` 的
   * `activeAddress`）重新拉一次列表核对：
   * - 选中的那条还在 → 用它（顺带拿到编辑后的最新数据）
   * - 已被删除 → 回落默认地址（`isDefault` 那条，没有就第一条）；一条都不剩 → 空态
   *
   * ⚠️ 静默请求：失败时**保持现有地址不动**，不能因为一次网络失败就让用户重选地址。
   */
  const syncPickedAddress = useCallback(() => {
    let stored: AddressItem | null = null;
    try {
      stored = (Taro.getStorageSync(SELECTED_ADDRESS_KEY) as AddressItem) || null;
    } catch {}
    const storedId = stored?.pkId;

    addressApi
      .findAllBySearch(false, false)
      .then((list) => {
        const all = list || [];
        const picked = storedId ? all.find((one) => one.pkId === storedId) : undefined;
        if (picked) {
          setAddress(picked);
          return;
        }
        // 选中的那条已被删除（或压根没选过）：清掉残留的选择，回落默认地址
        if (storedId) Taro.removeStorageSync(SELECTED_ADDRESS_KEY);
        setAddress(all.find((one) => one.isDefault === '1') ?? all[0] ?? null);
      })
      .catch(() => {});
  }, []);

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

    // 从地址页返回：核对当前地址还在不在（见 syncPickedAddress）
    if (!addressPageOpenedRef.current) return;
    addressPageOpenedRef.current = false;
    syncPickedAddress();
  });

  useUnload(() => {
    Taro.removeStorageSync(SELECTED_ADDRESS_KEY);
  });

  const handleAddressClick = useCallback(() => {
    addressPageOpenedRef.current = true;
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
    const activeVoucher = selectedCoupon;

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

      /**
       * 后端 `printEffectId` 也必填，值 = **当前商户效果的 pkId**
       *
       * ⚠️ 不能只依赖 catalog 里的 `effect`（异步加载，冷启动直达本页时可能还是 null，
       * 那样会传个空串给后端）。这里直接问共享 loader —— 上面 `confirmSpecOnShelf` 刚调过，
       * 缓存命中、0 请求。
       */
      const currentEffect = await loadSpecEffect();
      if (!currentEffect?.pkId) {
        Taro.showToast({ title: '商品信息加载失败，请重试', icon: 'none' });
        return;
      }

      /**
       * 用户图层的图片还在不在（用户 2026-11-17）
       *
       * 必须在 `saveDesignDraft` **之前**：图片失效时如果先存草稿，会往草稿箱塞一条
       * "看着正常、其实没图"的脏草稿；这里直接拦住，让用户回编辑页重新添加。
       */
      const missing = await countMissingLayerImages(design);
      if (missing > 0) {
        Taro.showToast({
          title: `有 ${missing} 张图片已失效，请回编辑页重新添加`,
          icon: 'none',
          duration: 2500,
        });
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
      /**
       * 当前进行到哪一步（只用来决定出错时的兜底文案）
       *
       * 三步是串行的：出图 → **建单** → 支付。建单失败根本不会走到支付（`saveOnline` reject
       * 直接跳 catch），所以文案要按阶段说，别一律「支付失败」（2026-11-18 用户报）。
       */
      let stage: 'design' | 'save' | 'pay' = 'design';

      try {
        // ① 合成 + 上传三张设计图（`printImg2` 没前景时是空串，不上传）
        const art = design.art ?? EMPTY_ART;
        const images = await exportAndUploadDesignImages(
          design,
          art,
          getArtLayout(art),
          // 上传路径前缀按商户分目录（`app/merchant/<id>`），与订单里的 merchantId 保持一致
          (filePath) => orderApi.uploadImage(filePath, merchantId || resolveMerchantId()),
        );

        // ② 创建订单（优惠券支付传 voucherId / voucherNo；正常支付不传）
        stage = 'save';
        Taro.showLoading({ title: '提交订单…', mask: true });
        const created = await orderApi.saveOnline(
          buildOrderParams(
            design,
            address,
            images,
            merchantId,
            brand,
            String(currentEffect.pkId),
            activeVoucher,
          ),
        );
        orderId = readOrderId(created);
        if (!orderId) throw new Error('订单创建失败');

        // 订单已经落库 → 工作快照没用了（草稿**不删**：用户 2026-11-02 改成"只手动删"）
        clearWorkingDesign();

        // 分支 A：使用兑换券支付 → 不走后续微信 pay 接口，直接弹支付成功弹窗
        if (activeVoucher) {
          Taro.hideLoading();
          setPayPopupVisible(true);
          return;
        }

        // 分支 B：正常微信支付（`POST /v1/ordOrder/pay/{id}` → `payParams`）
        stage = 'pay';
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

        /**
         * ④ 支付面板回了 success **再跟后端确认一遍**（`confirmPayResult`，见 utils/order-pay-confirm）：
         * 确认已支付才弹「支付成功」（倒计时回首页 / 查看订单，不跳转、不删草稿）；
         * 没确认到就按「没付成功」处理 —— 否则会出现「微信提示支付被限制、前端却弹支付成功」
         * 而订单还是待付款的错位（用户 2026-11-10 真机踩到）。
         */
        // 查单最多等 1.6s：给个遮罩，别让用户以为卡住
        Taro.showLoading({ title: '确认支付结果…', mask: true });
        const paid = await confirmPayResult(orderId);
        Taro.hideLoading();
        if (paid) {
          setPayPopupVisible(true);
          return;
        }

        Taro.showToast({ title: '支付结果确认中，请稍后查看订单', icon: 'none', duration: 2000 });
        setTimeout(() => {
          Taro.reLaunch({ url: MY_ORDERS_URL }).catch(() => {});
        }, 2000);
      } catch (err) {
        Taro.hideLoading();
        // eslint-disable-next-line no-console
        console.log('[order-pay] failed', err);

        /**
         * 用户图层的图片在合成时取不到（前置预检之后、导出之前的那一小段窗口，或校验被跳过）
         *
         * 单独提示"回编辑页重新添加"，不要走下面那套"支付失败 / 支付已取消"的话术 ——
         * 这跟支付没关系，订单也还没建。
         */
        if (err instanceof DesignExportImageMissingError) {
          Taro.showToast({ title: err.message, icon: 'none', duration: 2500 });
          return;
        }

        // 取消支付要单独说话（同老项目：`errMsg` 里含 cancel）
        const errMsg = String((err as { errMsg?: string })?.errMsg || '');
        const canceled = errMsg.includes('cancel');
        /**
         * 微信支付 `fail` 只给 `errMsg`，真正的拒绝原因就在里面
         * （例：`requestPayment:fail 小程序对应支付能力已被限制`）。
         *
         * ⚠️ 2026-11-10 真机踩到支付能力被限制：原来这里只显示笼统的「支付失败」，
         * 用户（和联调的人）根本看不到原因 → 剥掉 `requestPayment:fail ` 前缀后直接提示。
         * 非支付类错误（合成 / 上传 / 接口）没有 `errMsg`，仍走下面原来的 `message`。
         */
        const wxReason = errMsg.replace(/^requestPayment:fail\s*/i, '').trim();
        /**
         * 接口错误的真实文案（后端 `msg`，如「商户不存在」）
         *
         * ⚠️ 2026-11-18 用户报：建单接口 8007 失败时提示的是「支付失败」。`request` reject 的是
         * 普通对象（`{ code, data, msg, status }`），旧代码只认 `err instanceof Error` → 拿不到
         * 文案 → 掉到兜底「支付失败」，而后端那句原因被这条 toast 盖掉了。
         */
        const apiMessage = readErrorText(err);
        // 合成阶段的错误（`缺少背景图` / `画布尺寸未就绪`）比笼统的"下单失败"更好排查
        const fallback =
          stage === 'save'
            ? '下单失败，请重试'
            : stage === 'design'
              ? '设计图生成失败，请重试'
              : '支付失败';
        const message = canceled ? '支付已取消' : wxReason || apiMessage || fallback;
        // 订单没建出来时不会跳转，多留一会儿（接口的 msg 可能就是唯一线索）
        Taro.showToast({
          title: message.slice(0, 20),
          icon: 'none',
          duration: orderId ? 1000 : 2000,
        });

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
  }, [address, design, merchantId, selectedCoupon, submitting]);

  const closePayPopup = useCallback(() => setPayPopupVisible(false), []);

  return {
    design,
    item,
    items,
    goodsTotal,
    shippingFee,
    /** 优惠金额 */
    totalDiscount,
    totalAmount,
    coupons,
    couponsLoading,
    couponsLoadingMore,
    couponsRefreshing,
    couponsHasMore,
    couponsError,
    loadMoreCoupons,
    refreshCoupons,
    reloadCoupons: loadFirstCouponPage,
    selectedCouponId,
    selectedCoupon,
    couponDiscount,
    platformDiscount,
    couponSheetVisible,
    openCouponSheet,
    closeCouponSheet,
    handleConfirmCoupon,
    address,
    payPopupVisible,
    /** 「价格变更」弹窗的新单价（null = 不弹） */
    priceChange,
    closePriceChange,
    handlePriceChangeCancel,
    /** 下单中（合成/上传设计图）：用来禁用底栏按钮、防重复提交 */
    submitting,
    handleAddressClick,
    handlePay,
    closePayPopup,
    /** 登录后回跳进来的实例：导航栏返回 = 回首页；普通流程是 `undefined`（走默认 navigateBack） */
    navLeftClick: isReLoginRestore ? handleNavLeftClick : undefined,
  };
}
