import Taro, { useDidShow, useLoad, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { useState, useEffect, useCallback, useRef } from 'react';
import ShareBg from '@/assets/images/share_bg.jpg';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { useSpecDrawer } from '@/hooks/useSpecDrawer';
import { readDesignDrafts, saveDesignDraft } from '@/utils/design-draft';
import type { DesignPreviewData } from '@/utils/design-preview';
import { clearWorkingDesign, readPendingWorkingDesign } from '@/utils/design-working';
import { navigateToEditor, navigateToResumeEditor } from '@/utils/editor';
import { isSpecEffectOnShelf, loadSpecEffect } from '@/utils/spec-effect';
import { applySceneMerchant } from '@/utils/merchant';

/**
 * 首页逻辑
 *
 * 规格抽屉：由 custom-tab-bar 中间的 add 按钮广播 `spec-drawer:open` 唤起（见 useSpecDrawer）
 */
export function useIndexLogic() {
  // 草稿数量
  const [draftCount, setDraftCount] = useState(0);
  // 规格抽屉（TabBar 下标 0 = 首页）
  const { specDrawerVisible, closeSpecDrawer } = useSpecDrawer(0);
  // 预览轮播当前索引
  const [previewIndex, setPreviewIndex] = useState(0);
  /** 轮播图（**完全由接口下发**，没有本地占位图） */
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  /** 同一份轮播图的 ref：每次 onShow 拿回来的图要和它比对，没变就不刷 UI */
  const previewImagesRef = useRef<string[]>([]);
  /** 商品（效果）是否已下架：下架时轮播区给一句空态文案（用户 2026-10-30 选"页面内状态、不弹窗"） */
  const [offShelf, setOffShelf] = useState(false);
  /**
   * 轮播区是否在加载（数据没回来 / 首图还没下载完）→ 盖一层转圈，别再整块空白干等（用户 2026-11-19）
   *
   * 覆盖两段空档：① 接口 `findAllBySearch` 在路上；② 图片链接已到手但图本身还在下载
   * （OSS 大图在弱网下也明显空白）。首图 `onLoad` 到了才收。
   */
  const [previewLoading, setPreviewLoading] = useState(true);
  /** 「意外退出」待处理的那份设计（非空 = 弹弹窗） */
  const [resumeDesign, setResumeDesign] = useState<DesignPreviewData | null>(null);

  /**
   * 扫码进入（`pages/index/index?scene=商户id`）→ 把商户 id 存下来
   *
   * 用户 2026-11-05：\"scene 后面就是商户 id … 存起来，除非退出登录或者清空缓存才失效；
   * 判断首页有场景码就替换保存，没有就用本地写死的 id\"。
   * 存进 store + `merchantContext` storage（退出登录会清，见 `store/index.ts` 的 `logout`），
   * 后续效果查询 / 下单 / 上传都用同一个商户 id。
   *
   * ⚠️ `useLoad` 早于 `useDidShow`，所以下面拉效果时商户 id 已经就位。
   */
  useLoad((options) => {
    applySceneMerchant(options?.scene);
  });

  /** 草稿角标：口径和草稿箱列表同一个（`readDesignDrafts` 会滤掉不可用的记录） */
  const checkDrafts = useCallback(() => {
    setDraftCount(readDesignDrafts().length);
  }, []);

  useEffect(() => {
    checkDrafts();
  }, [checkDrafts]);

  /**
   * 轮播图数据：`POST /v1/bizPrintEffect/findAllBySearch`（按商户查，取第一条）→ `imgLinks`
   *
   * 📌 历史：2026-10-29 曾改成 `findById/{pkId}` 精确查一条（怕数组错位）；
   * **2026-11-05 用户要求改回 `findAllBySearch`** —— 效果现在**按商户配置**，
   * `merchantId` 来自扫码 scene（见 `utils/merchant.ts`），取列表第一条即可。
   * 轮播 / 3D 预览 / 规格抽屉 / 确认订单页仍然是**同一个效果**（都走 `loadSpecEffect`）。
   *
   * ⚠️ 首页每次显示都会调，但**只有超过 `DATA_CACHE_MAX_AGE_MS`（5 分钟）才真的请求**——
   * 切 tab / 从编辑页返回这种高频 onShow 不会重复打接口；抽屉 / 3D / 确认订单页读同一份结果。
   *
   * ⚠️ **拿到数据要和当前比对**：图片一模一样就什么都不做（不 setState、不动指示器），
   * 只有真的换了图才替换 —— 否则每次刷新都会重渲染、还会把指示器和图片搞错位。
   *
   * ⚠️ **不需要登录**（用户 2026-10-28："当前接口不需要登录，未登录也显示，默认进入首页就得加载显示这个"）
   * → 一进首页就无条件请求，**没有本地占位图**（全部走接口）。
   */
  useDidShow(() => {
    void loadSpecEffect().then((detail) => {
      if (!detail) {
        console.error('[首页轮播] 没有拿到效果详情');
        // 拿不到就不空转：收掉 loading，保持原来的"无图"表现（下次 onShow 会重试）
        setPreviewLoading(false);
        return;
      }

      // `isShow=0`（下架）→ 不展示后续字段，轮播图按空处理（之前有图也要清掉），并给空态文案
      const onShelf = isSpecEffectOnShelf(detail);
      setOffShelf(!onShelf);
      const links = onShelf && Array.isArray(detail.imgLinks) ? detail.imgLinks : [];

      // 内容级比对：长度 + 每一项都要一致才算"没变"
      const sameLinks =
        links.length === previewImagesRef.current.length &&
        links.every((link, index) => link === previewImagesRef.current[index]);
      if (sameLinks) {
        // 图没变 = 首图早就在了（或本来就是下架 / 空的），没有等待中的 loader
        setPreviewLoading(false);
        return;
      }

      // 首图没换（列表变短、第一张还在）→ 图早就显示着了，不用等 `onLoad`（它也不会再触发）
      const firstUnchanged = links[0] === previewImagesRef.current[0];

      previewImagesRef.current = links;
      setPreviewImages(links);
      // 换了图：有图就等首图 `onLoad` 再收 loading（图片下载本身也可能慢）；没图直接收（空态文案接管）
      setPreviewLoading(links.length > 0 && !firstUnchanged);
      // ⚠️ **不要 setPreviewIndex(0)**：Swiper 没受控（不传 `current`，见首页约定），
      // 图片位置由用户手势决定，强制改下标只会让指示器与图片错位；
      // 只有新列表比当前位置短（越界）时才回到第一张，其余交给 `onChange` 同步。
      setPreviewIndex((prev) => (prev < links.length ? prev : 0));
    });
  });

  /**
   * 每次显示首页都检查两件事：
   * 1. 草稿角标
   * 2. **意外退出**（用户 2026-10-09 的弹窗）：编辑页边做边存的工作快照**还在** = 上次是意外
   *    （被杀 / 崩溃 —— 所有能识别的出口都会清掉它，见 `utils/design-working.ts`）→ 弹一次。
   *    弹窗只有「忽略（存草稿）/ 重新打开 / ✕」三个出口、必须解决才会消失，所以"一次意外只弹一次"
   *    是天然成立的；超过 7 天的残留会**静默转成草稿**、不打扰。这里先读残留（可能顺手加出一条
   *    草稿）再刷角标。
   */
  useDidShow(() => {
    const pending = readPendingWorkingDesign();
    if (pending) setResumeDesign(pending);
    checkDrafts();
  });

  /**
   * 「忽略」/ ✕：把这份没做完的定制存进草稿箱（弹窗文案承诺的行为），再关掉
   *
   * ⚠️ 按快照自己的 lineage 存（`fromDraftId`）：这份设计若是从草稿箱某条改出来的，
   * **只更新原来那条**，不新增（用户 2026-11-10）。
   */
  const handleResumeIgnore = useCallback(() => {
    const design = resumeDesign;
    setResumeDesign(null);
    if (design) {
      saveDesignDraft(design, design.fromDraftId);
      clearWorkingDesign();
    }
    checkDrafts();
  }, [resumeDesign, checkDrafts]);

  /**
   * 「重新打开」：回编辑页接着做（编辑页用 `?resume=1` 从工作快照恢复画布）
   *
   * ⚠️ 商品下架时**不再跳编辑页**（用户 2026-10-30：原来会先进页面再被 `navigateBack` 弹回来）：
   * 直接 toast + 按「忽略」处理（存成草稿、清工作快照），下次进来不会再弹。
   */
  const handleResumeReopen = useCallback(() => {
    if (offShelf) {
      Taro.showToast({ title: '商品已下架', icon: 'none' });
      handleResumeIgnore();
      return;
    }
    setResumeDesign(null);
    navigateToResumeEditor();
  }, [offShelf, handleResumeIgnore]);

  /**
   * 下架时「意外退出」弹窗没有意义（点哪个都做不了）→ 自动收掉
   *
   * 时序上 `offShelf` 是接口回来才知道的，弹窗可能先弹出来；这里在它变 true 时补一刀：
   * 按「忽略」口径存成草稿（用户以后还能找回来）+ 清工作快照。
   */
  useEffect(() => {
    if (!offShelf || !resumeDesign) return;
    handleResumeIgnore();
  }, [offShelf, resumeDesign, handleResumeIgnore]);

  /**
   * 分享给朋友 / 朋友圈
   *
   * ⚠️ **不带商户 id**（用户 2026-11-05）：分享是通用入口，对方点开走**兜底商户**
   * （`utils/merchant.ts` 的 `DEFAULT_MERCHANT_ID`），不继承分享者的扫码商户。
   *
   * ⚠️ **`path` / `query` 必须显式给「空」**（2026-11-18 用户报"分享没带参数，对方下单还是我的商户"）：
   * 不写 `path` 时微信默认用**当前页面路径 + 当前页面的参数** —— 分享者若是扫码进来的
   * （`pages/index/index?scene=<商户id>`），卡片里就带着 `scene`，对方点开 `useLoad` 又跑
   * `applySceneMerchant(scene)` 把这个商户写进本地（用户当天实测：转发卡片复制出来的链接是明文、
   * 确实带参数）。
   *
   * ⚠️ **朋友圈没有 `path` 字段**（微信限制：只能分享当前页，只给 `title` / `query` / `imageUrl`），
   * 所以只能清 `query`。`query: ''` **实测有效**（2026-11-18 用户真机验证：朋友圈链接不再带 `scene`），
   * 别再改成 `from=timeline` 那套线上清理逻辑。
   */
  useShareAppMessage(() => ({
    title: '用自己照片diy手机壳',
    imageUrl: ShareBg,
    // 裸路径：不带 scene / merchantId
    path: '/pages/index/index',
  }));

  useShareTimeline(() => ({
    title: '刻爱记 · 用自己照片diy手机壳',
    // 清掉当前页面参数（否则朋友圈卡片会继承首页的 ?scene=xxx）
    query: '',
  }));

  /** 轮播切换：同步指示器 */
  const handlePreviewChange = (e: { detail: { current: number } }) => {
    setPreviewIndex(e.detail.current);
  };

  /** 首图渲染完成（`onLoad` / `onError` 都算）→ 收掉轮播区 loading（加载失败也别一直转） */
  const handlePreviewImageReady = () => {
    setPreviewLoading(false);
  };

  /**
   * 打开草稿箱
   *
   * ⚠️ 商品下架时入口按钮**直接不渲染**（`index.tsx`），这里的 toast 只是防御
   * （草稿能绕过规格抽屉直达编辑页；草稿箱页 / 编辑页 / 支付处另有三道兜底）。
   */
  const handleDraftClick = () => {
    if (offShelf) {
      Taro.showToast({ title: '商品已下架', icon: 'none' });
      return;
    }
    Taro.navigateTo({ url: '/pages-sub/draft/index' });
  };

  /** 360° 全景预览 → 全屏 3D 模型页（`pages-sub/model-3d`，xr-frame 渲染） */
  const handle360Click = () => {
    Taro.navigateTo({ url: '/pages-sub/model-3d/index' });
  };

  /**
   * 抽屉「去制作」回调：关抽屉 → 进编辑页（带机型 + 磁吸，与「我的」页同一套，见 utils/editor）
   * 未登录时抽屉里已经走完微信手机号授权，回调到这里说明登录态 OK
   */
  const handleConfirm = (selection: SpecSelection) => {
    closeSpecDrawer();
    navigateToEditor(selection);
  };

  return {
    draftCount,
    /** 「意外退出」弹窗：有值才弹 */
    resumeDesign,
    handleResumeIgnore,
    handleResumeReopen,
    popupVisible: specDrawerVisible,
    previewIndex,
    previewImages,
    /** 轮播区加载中（数据未回 / 首图未下载完）→ 显示转圈 */
    previewLoading,
    /** 商品已下架 → 轮播区显示空态文案 */
    offShelf,
    handlePreviewChange,
    handlePreviewImageReady,
    handleDraftClick,
    handle360Click,
    handlePopupClose: closeSpecDrawer,
    handleConfirm,
  };
}
