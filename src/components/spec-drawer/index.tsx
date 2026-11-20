import { View, Text, Image, ScrollView, Button } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import Taro from '@tarojs/taro';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/store';
import { loginByPhoneCode } from '@/utils/login';
import { clearLoginReturn } from '@/utils/login-return';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconYellowRadio from '@/assets/svgs/icon_yellow_radio.svg';
import IconRing from '@/assets/svgs/icon_ring.svg';
import IconRingActive from '@/assets/svgs/icon_ring_active.svg';
import IconBar from '@/assets/svgs/icon_bar.svg';
import IconBarActive from '@/assets/svgs/icon_bar_active.svg';
import { confirmSpecOnShelf, isSpecEffectOnShelf } from '@/utils/spec-effect';
import { usePhoneCatalog } from './catalog';
import {
  buildMagnetOptions,
  findDeviceBrandId,
  findDeviceSelection,
  getDeviceIdentity,
  pinModel,
  supportsMagnet,
  type MagnetType,
  type SpecSelection,
} from './phone-models';

import './index.scss';

interface SpecDrawerProps {
  visible: boolean;
  onClose: () => void;
  /** 点击「去制作」，把选中的机型 / 磁吸交给调用方 */
  onConfirm?: (selection: SpecSelection) => void;
}

/** 抽屉顶边与导航胶囊之间的留白（px）—— 嫌贴太近/太空就调这一个值 */
const SHEET_TOP_GAP = 16;

/**
 * 抽屉的最大高度：`100vh` 减去"胶囊底部 + 留白"
 *
 * 为什么不写固定 vh：抽屉设计稿 714 在 375×812 上正好占满到胶囊下方，但矮屏（440×707、iPhone SE）
 * 上 92vh 已经顶到导航栏、和胶囊几乎贴住（用户 2026-11-19）。这里按**胶囊实际位置**算，
 * 顶边永远落在胶囊下面 `SHEET_TOP_GAP`，任何机型都不会压到导航。
 * 压缩出来的部分由型号区块内部滚动吸收（`.spec-section-model` 可 shrink）。
 */
function resolveSheetMaxHeight(): string {
  const { statusBarHeight = 0 } = Taro.getWindowInfo();
  // 兜底：拿不到胶囊信息时按"状态栏 + 胶囊 32 + 上下间距各 4"估算
  let capsuleBottom = statusBarHeight + 40;
  try {
    const menu = Taro.getMenuButtonBoundingClientRect();
    if (menu?.height) capsuleBottom = menu.top + menu.height;
  } catch (e) {
    // 非小程序环境没有胶囊，用上面的兜底值
  }
  return `calc(100vh - ${capsuleBottom + SHEET_TOP_GAP}px)`;
}

/** 抽屉外壳样式：底色 + 高度上限（模块级算一次，不随渲染变） */
const DRAWER_STYLE = {
  backgroundColor: '#F2F2F2',
  maxHeight: resolveSheetMaxHeight(),
};

/**
 * 首页规格抽屉：选择磁吸 + 机型
 *
 * - 磁吸默认「无磁吸」
 * - 品牌 / 型号数据来自 `./catalog`（品牌 `/v1/bizBrand/findAllBySearch`、型号 `/v1/bizModel/findAllBySearch`）：
 *   **进页面预取「品牌列表 + 本机品牌的型号」**（识别不到本机品牌才用第一个），切换品牌时按需拉一次并缓存
 * - 默认展开「本机机型所属品牌」（型号没命中则是本机品牌 → 再退列表第一个），本机机型置顶 + 标注「当前机型」并默认选中
 * - 识别不出本机机型时：不选中任何机型、顶部提示、底部按钮置灰不可用
 */
export default function SpecDrawer({ visible, onClose, onConfirm }: SpecDrawerProps) {
  /** 未登录时「去制作」变成微信手机号授权按钮，登录成功再继续（口径同老项目 `spec-select-popup`） */
  const isLoggedIn = !!useAppStore((s) => s.token);

  /** 本机设备身份（挂载时读一次，识别品牌 + 型号都靠它） */
  const [device] = useState(() => getDeviceIdentity());

  const brands = usePhoneCatalog((s) => s.brands);
  const brandsLoaded = usePhoneCatalog((s) => s.brandsLoaded);
  const modelsByBrand = usePhoneCatalog((s) => s.modelsByBrand);
  const pendingBrandIds = usePhoneCatalog((s) => s.pendingBrandIds);
  const effect = usePhoneCatalog((s) => s.effect);
  const prefetch = usePhoneCatalog((s) => s.prefetch);
  const loadBrands = usePhoneCatalog((s) => s.loadBrands);
  const ensureModels = usePhoneCatalog((s) => s.ensureModels);
  const loadEffect = usePhoneCatalog((s) => s.loadEffect);

  /** 商品已下架（`isShow=0`）：磁吸整块不显示、价格不展示、点「去制作」直接拦截（用户 2026-10-30） */
  const offShelf = !!effect && !isSpecEffectOnShelf(effect);

  /** 可用的效果数据：下架时按"没有数据"处理（价格显示 `--`） */
  const usableEffect = offShelf ? null : effect;

  /** 磁吸卡片：文案本地、价格来自效果接口（下架时无价格） */
  const magnetOptions = useMemo(() => buildMagnetOptions(usableEffect), [usableEffect]);
  /** 磁吸区块是否展示：**下架就不显示**；否则看 `isRing`（0 = 这个工艺不带磁环，也不显示） */
  const magnetEnabled = !offShelf && supportsMagnet(effect);

  // 磁吸类型
  const [magnet, setMagnet] = useState<MagnetType>('none');
  // 用户点选的品牌（null = 还没点，自动落到本机机型所属品牌 / 列表第一个）—— 只影响"当前浏览哪个品牌"
  const [pickedBrandId, setPickedBrandId] = useState<string | null>(null);
  /**
   * 选中的机型（**连同它所属的品牌**）；null = 未选中，底部按钮不可用
   *
   * ⚠️ 用户 2026-11-10：切品牌 tab 只是**浏览**，不能把已选型号丢掉 ——
   * 选了苹果机型后切到华为 tab（还没选华为机型）时，「去制作」仍然要能用、并且按**苹果**那台走。
   * 所以这里存的是 `{ brandId, modelId }`，判断/提交都不看"当前浏览的品牌"。
   */
  const [selected, setSelected] = useState<{ brandId: string; modelId: string } | null>(null);
  /** 用户手动点过机型后，不再被「本机机型」覆盖选中 */
  const pickedModelRef = useRef(false);
  /** 是否已经处理过「这次打开」（打开那一刻重置一次，之后数据晚到也不重置用户的选择） */
  const openedRef = useRef(false);

  /** 本机机型命中的品牌 + 型号（在已加载的型号里找；苹果一般直接命中，华为看代号表覆盖） */
  const deviceHit = useMemo(
    () => findDeviceSelection(brands, modelsByBrand, device),
    [brands, modelsByBrand, device],
  );
  const deviceModelId = deviceHit?.modelId ?? null;
  /** 本机品牌对应的目录品牌（型号没命中时也优先展开它，用户一眼看到自己的品牌） */
  const deviceBrandId = useMemo(() => findDeviceBrandId(brands, device), [brands, device]);

  const activeBrand =
    brands.find((brand) => brand.id === pickedBrandId) ||
    brands.find((brand) => brand.id === deviceHit?.brandId) ||
    brands.find((brand) => brand.id === deviceBrandId) ||
    brands[0] ||
    null;
  const activeBrandId = activeBrand?.id ?? null;
  const models = useMemo(
    () => (activeBrandId && modelsByBrand[activeBrandId]) || [],
    [activeBrandId, modelsByBrand],
  );
  const modelsLoaded = !!activeBrandId && !!modelsByBrand[activeBrandId];
  const modelsLoading = !!activeBrandId && pendingBrandIds.includes(activeBrandId);
  // 当前机型置顶后的型号列表
  const displayModels = useMemo(() => pinModel(models, deviceModelId), [models, deviceModelId]);
  // 已经有品牌型号加载过（决定"识别不到本机机型"什么时候判定：等型号回来再判，避免打开瞬间闪一下红条；
  // 切品牌时条件不变，也不会闪）
  const anyModelsLoaded = brands.some((brand) => !!modelsByBrand[brand.id]);

  /** 进入首页 / 「我的」页就预取品牌 + 本机品牌的型号（两个 TabBar 页共用一份，只跑一次） */
  useEffect(() => {
    prefetch();
  }, [prefetch]);

  /**
   * 抽屉每次打开都同步一次品牌 / 型号
   *
   * ⚠️ 这里**无条件调**（不再判断"有没有缓存"）：过期判断在 `catalog` 里按
   * `DATA_CACHE_MAX_AGE_MS` 做 —— 没过期是 0 请求，过期了才真的重拉。
   * 用户 2026-11-12：运营改了品牌 / 机型后，**开关一次抽屉就能看到最新**，不用切页面、不用重进小程序。
   */
  useEffect(() => {
    if (!visible) return;
    void loadBrands();
  }, [visible, loadBrands]);

  /** 当前品牌的型号同理（第一次打开是请求，之后按 TTL 过期重拉；切品牌立刻拉） */
  useEffect(() => {
    if (!visible || !activeBrandId) return;
    ensureModels(activeBrandId);
  }, [visible, activeBrandId, ensureModels]);

  /**
   * 每次打开抽屉都同步一次效果详情（磁吸价格）
   *
   * 读的是共享 loader 的"最近一次"结果：**没过期就是 0 请求**，超过 `DATA_CACHE_MAX_AGE_MS`
   * 会自动重新拉（2026-11-12 起，抽屉也按 TTL 判过期，不再"有缓存就一直用"）。
   */
  useEffect(() => {
    if (!visible) return;
    void loadEffect();
  }, [visible, loadEffect]);

  /** 效果接口说这个工艺不支持磁环（`isRing=0`）→ 把「有磁吸」的选中态退回「无磁吸」 */
  useEffect(() => {
    if (magnetEnabled || magnet !== 'magnetic') return;
    setMagnet('none');
  }, [magnetEnabled, magnet]);

  /** 每次打开都重置回默认值（磁吸无磁吸、品牌回到本机机型所属品牌、机型回到本机机型） */
  useEffect(() => {
    if (!visible) {
      openedRef.current = false;
      return;
    }
    if (openedRef.current) return;

    openedRef.current = true;
    setMagnet('none');
    setPickedBrandId(null);
    setSelected(deviceHit ? { brandId: deviceHit.brandId, modelId: deviceHit.modelId } : null);
    pickedModelRef.current = false;
  }, [visible, deviceHit]);

  /** 目录晚到（打开时还没命中本机机型）→ 补上默认选中；用户已手选过就不动 */
  useEffect(() => {
    if (!visible || !deviceHit || pickedModelRef.current) return;
    setSelected({ brandId: deviceHit.brandId, modelId: deviceHit.modelId });
  }, [visible, deviceHit]);

  /**
   * 选中型号所属的品牌 / 型号本身（**都按选中项自己的品牌去查**，不看当前浏览哪个 tab）
   *
   * 型号数据在 `modelsByBrand` 里按品牌缓存，所以浏览到别的品牌时也能查到并正常提交。
   */
  const selectedBrand = useMemo(
    () => (selected ? brands.find((brand) => brand.id === selected.brandId) || null : null),
    [brands, selected],
  );
  const selectedModel = useMemo(
    () =>
      selected
        ? (modelsByBrand[selected.brandId] || []).find((item) => item.id === selected.modelId) ||
          null
        : null,
    [modelsByBrand, selected],
  );

  /**
   * 型号缓存过期重拉后，原先选中的机型可能已经被后台删了（2026-11-12 加）
   *
   * 不清的话会留一个"悬空选中"：列表里看不到任何选中项、「去制作」却是灰的（`canSubmit` 依赖
   * `selectedModel`），用户不知道该怎么办。清掉后回到"请选择机型"的正常初始态。
   *
   * ⚠️ 只在**该品牌的型号已经加载过**时判断 —— `modelsByBrand[brandId]` 还是 `undefined`
   * 表示"还没拉回来"，不能当成"机型被删了"。
   */
  useEffect(() => {
    if (!selected) return;
    const list = modelsByBrand[selected.brandId];
    if (!list) return;
    if (list.some((item) => item.id === selected.modelId)) return;

    setSelected(null);
    // 手选的机型已经不存在了 → 不再算"用户手选过"，让「本机机型」的自动选中还能生效
    pickedModelRef.current = false;
  }, [modelsByBrand, selected]);
  // 没选型号（或型号数据没了）→ 底部按钮不可用
  const canSubmit = !!(selectedBrand && selectedModel);
  // 已加载的品牌里都没识别到本机机型 → 顶部提示，不随用户选择消失
  // （切到含本机机型的品牌会命中，提示自动消失）
  const showDeviceTip = anyModelsLoaded && !deviceHit;
  // 底部按钮展示当前选中的磁吸价格（未拿到效果详情时 undefined → 显示 `--`）
  const selectedPrice = magnetOptions.find((item) => item.value === magnet)?.price;

  const handleSelectModel = (modelId: string) => {
    if (!activeBrandId) return;
    pickedModelRef.current = true;
    setSelected({ brandId: activeBrandId, modelId });
  };

  /**
   * 切品牌 tab：**只换"浏览哪个品牌"，不动已选型号**
   *
   * 用户 2026-11-10："在苹果选了一个型号，切到华为 tab 不会清除苹果的选中，除非我在华为选了华为的手机；
   * 没选华为型号时，就算停在华为 tab 也能点「去制作」跳转"。
   * 所以这里只改 `pickedBrandId`，`selected` 原样保留（提交时按 `selected.brandId` 走）。
   */
  const handleSelectBrand = (brandId: string) => {
    if (brandId === activeBrandId) return;
    setPickedBrandId(brandId);
  };

  const handleSubmit = async () => {
    // 商品下架：直接拦在抽屉里，不进编辑页（用户 2026-10-30）
    if (offShelf) {
      Taro.showToast({ title: '商品已下架', icon: 'none' });
      return;
    }
    // 效果还没拿到（冷启动秒点）：先确认一次再跳，避免"进了编辑页又被弹回"
    if (!effect && !(await confirmSpecOnShelf())) return;
    // 按**选中型号自己的品牌**提交（当前停在哪个品牌 tab 都不影响）
    if (!canSubmit || !selectedBrand || !selectedModel) return;

    onConfirm?.({
      brandId: selectedBrand.id,
      brandName: selectedBrand.name,
      modelId: selectedModel.id,
      modelName: selectedModel.name,
      magnet,
    });
  };

  /**
   * 未登录时点「去制作」= 微信手机号授权（原生弹窗）：
   * 授权成功 → 登录态写入 store → **接着走 handleSubmit**，用户的选规格流程不被打断。
   */
  const handleLogin = async (e: any) => {
    if (process.env.TARO_ENV !== 'weapp') {
      Taro.showToast({ title: '请使用微信小程序登录', icon: 'none' });
      return;
    }
    if (e.detail.errMsg !== 'getPhoneNumber:ok') {
      Taro.showToast({ title: '您已拒绝授权', icon: 'none' });
      return;
    }
    if (!canSubmit) return;
    if (await loginByPhoneCode(e.detail.code)) {
      // 这里是"授权后继续去制作"，不吃上次登录态失效留下的回跳记录（那个只在「我的」登录后消费）
      clearLoginReturn();
      handleSubmit();
    }
  };

  /** 价格文案：效果详情还没回来时显示 `--`（不假装 0 元） */
  const priceText = typeof selectedPrice === 'number' ? selectedPrice.toFixed(2) : '--';

  /** 「去制作」按钮内容：登录态是 `View`、未登录态是授权 `Button`，两态外观与文案一致 */
  const submitContent = (
    <>
      <Text className='spec-drawer-submit-price'>¥ {priceText}</Text>
      <Text className='spec-drawer-submit-text'>去制作</Text>
    </>
  );

  return (
    <>
      {/* 自定义遮罩：铺满全屏、常驻 DOM（只切 display，不增删节点）
          ⚠️ **不能写 Tailwind 的 `inset-0`** —— 小程序 wxss 不认 `inset` 简写，遮罩会退化成 0×0、
          挡不住任何点击（会让"点遮罩关闭"失效、也能点到背后的东西）。
          用 display 显隐（比 pointerEvents 稳），`top/right/bottom/left` 四个工具类都要写。 */}
      <View
        className='fixed top-0 right-0 bottom-0 left-0'
        style={{
          zIndex: 1001,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: visible ? 'block' : 'none',
        }}
        onClick={onClose}
      />
      <Popup
        visible={visible}
        position='bottom'
        onClose={onClose}
        round
        closeable
        overlay={false}
        closeIcon={<Image src={CloseIcon} className='w-[16PX] h-[16PX]' />}
        className={`spec-drawer${visible ? ' spec-drawer-visible' : ''}${magnetEnabled ? '' : ' spec-drawer-no-magnet'}`}
        style={DRAWER_STYLE}
        zIndex={1002}
        /* ⚠️ 关掉 NutUI 自带的滑入动画（它在 `-enter-active` 的 keyframes 上，小程序里会先渲染一帧终态
           → 抽屉"闪一下、瞬间收起又展开"）；滑入动画由 .spec-drawer-visible 提供，见 index.scss */
        transition='none'
      >
        <View className='spec-drawer-header'>
          <Text className='spec-drawer-title'>选择规格</Text>
        </View>

        <View className='spec-drawer-body'>
          {/* 磁吸：效果不支持磁环（`isRing=0`）时整块隐藏，只留型号 */}
          {magnetEnabled && (
            <View className='spec-section'>
              <View className='spec-section-title'>磁吸</View>
              <View className='magnet-panel'>
                {magnetOptions.map((item) => {
                  const active = magnet === item.value;
                  return (
                    <View
                      key={item.value}
                      className={`magnet-card${active ? ' magnet-card-active' : ''}`}
                      onClick={() => setMagnet(item.value)}
                    >
                      {/* 机型示意图：无磁吸 = 手机描边，有磁吸 = 描边 + 磁环/磁条图标 */}
                      <View className={`magnet-icon${active ? ' magnet-icon-active' : ''}`}>
                        {item.value === 'magnetic' && (
                          <>
                            <Image
                              className='magnet-icon-ring'
                              src={active ? IconRingActive : IconRing}
                            />
                            <Image
                              className='magnet-icon-bar'
                              src={active ? IconBarActive : IconBar}
                            />
                          </>
                        )}
                      </View>
                      <View className='magnet-text'>
                        <Text className={`magnet-label${active ? ' magnet-label-active' : ''}`}>
                          {item.label}
                        </Text>
                        <Text className={`magnet-desc${active ? ' magnet-desc-active' : ''}`}>
                          {item.desc}
                        </Text>
                        <Text className={`magnet-price${active ? ' magnet-price-active' : ''}`}>
                          ¥ {typeof item.price === 'number' ? item.price.toFixed(2) : '--'}
                        </Text>
                      </View>
                      {active && <Image className='magnet-check' src={IconYellowRadio} />}
                      {item.tag && (
                        <View className='magnet-tag'>
                          <Text className='magnet-tag-text'>{item.tag}</Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* 型号 */}
          <View className='spec-section spec-section-model'>
            <View className='spec-section-title'>型号</View>
            <View className='model-panel'>
              {showDeviceTip && (
                <View className='model-tip'>
                  <Text className='model-tip-text'>您的手机机型缺货或暂未识别，请选择其他型号</Text>
                </View>
              )}
              <View className='model-columns'>
                {/* 品牌分类 */}
                <ScrollView className='brand-column' scrollY showScrollbar={false}>
                  {brands.map((brand, index) => {
                    const isActive = brand.id === activeBrandId;
                    // 与选中项相邻的那条灰底，朝向选中项的角做 16 圆角（设计稿效果）
                    const roundTop =
                      !isActive && brands[index - 1]?.id === activeBrandId
                        ? ' brand-item-round-top'
                        : '';
                    const roundBottom =
                      !isActive && brands[index + 1]?.id === activeBrandId
                        ? ' brand-item-round-bottom'
                        : '';
                    return (
                      <View
                        key={brand.id}
                        className={`brand-item${isActive ? ' brand-item-active' : ''}${roundTop}${roundBottom}`}
                        onClick={() => handleSelectBrand(brand.id)}
                      >
                        <Text className='brand-name'>{brand.name}</Text>
                      </View>
                    );
                  })}
                </ScrollView>

                {/* 机型列表 */}
                <ScrollView className='model-list' scrollY showScrollbar={false}>
                  {/* 加载中：品牌列表还没回来，或**这个品牌第一次被点开**（已有缓存就不显示 ——
                      ⚠️ 2026-11-12 起缓存会过期重拉，重拉时旧列表还在，不能再盖一条"加载中…"上去） */}
                  {(!brandsLoaded || (modelsLoading && !modelsLoaded)) && (
                    <View className='model-empty'>
                      <Text className='model-empty-text'>加载中…</Text>
                    </View>
                  )}
                  {/* 空态：品牌加载完但一个品牌都没有（接口失败 / 后台没配），或某品牌确实没有型号 */}
                  {brandsLoaded &&
                    !modelsLoading &&
                    (modelsLoaded || !brands.length) &&
                    !displayModels.length && (
                      <View className='model-empty'>
                        <Text className='model-empty-text'>
                          {brands.length ? '暂无型号' : '暂无数据'}
                        </Text>
                      </View>
                    )}
                  {displayModels.map((model) => {
                    // 勾选只打给「选中的就是当前浏览品牌的这个型号」——切到别的 tab 时不会误标
                    const isSelected =
                      !!selected &&
                      selected.brandId === activeBrandId &&
                      selected.modelId === model.id;
                    return (
                      <View
                        key={model.id}
                        className='model-row'
                        onClick={() => handleSelectModel(model.id)}
                      >
                        <Text className='model-name'>{model.name}</Text>
                        {model.id === deviceModelId && (
                          <View className='model-current'>
                            <View className='model-current-dot' />
                            <Text className='model-current-text'>当前机型</Text>
                          </View>
                        )}
                        {isSelected && <Image className='model-check' src={IconYellowRadio} />}
                      </View>
                    );
                  })}
                  <View className='model-list-end' />
                </ScrollView>
              </View>
            </View>
          </View>
        </View>

        {/* 去制作：未选中机型时置灰不可用；未登录时换成微信手机号授权按钮，登录成功直接继续 */}
        <View className='spec-drawer-footer'>
          {isLoggedIn ? (
            <View
              className={`spec-drawer-submit${canSubmit ? '' : ' spec-drawer-submit-disabled'}`}
              onClick={handleSubmit}
            >
              {submitContent}
            </View>
          ) : (
            <Button
              className={`spec-drawer-submit spec-drawer-submit-btn${canSubmit ? '' : ' spec-drawer-submit-disabled'}`}
              /* 下架时不挂授权（否则先弹手机号授权再提示下架），点一下直接提示 */
              openType={!offShelf && canSubmit ? 'getPhoneNumber' : undefined}
              onGetPhoneNumber={handleLogin}
              onClick={offShelf ? handleSubmit : undefined}
            >
              {submitContent}
            </Button>
          )}
        </View>
      </Popup>
    </>
  );
}
