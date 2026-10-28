import { View, Text, Image, ScrollView, Button } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import Taro from '@tarojs/taro';
import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/store';
import { loginByPhoneCode } from '@/utils/login';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconYellowRadio from '@/assets/svgs/icon_yellow_radio.svg';
import IconRing from '@/assets/svgs/icon_ring.svg';
import IconRingActive from '@/assets/svgs/icon_ring_active.svg';
import IconBar from '@/assets/svgs/icon_bar.svg';
import IconBarActive from '@/assets/svgs/icon_bar_active.svg';
import {
  MAGNET_OPTIONS,
  PHONE_BRANDS,
  findDeviceModel,
  getDeviceModelName,
  withPinnedModel,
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

/** 识别不出本机机型时默认展开的品牌分类 */
const DEFAULT_BRAND_ID = PHONE_BRANDS[0].id;

/**
 * 首页规格抽屉：选择磁吸 + 机型
 *
 * - 磁吸默认「无磁吸」
 * - 默认选中本机机型的品牌分类，并把本机机型置顶 + 标注「当前机型」
 * - 本机机型缺货或识别不出时：不选中任何机型、顶部提示、底部按钮置灰不可用
 */
export default function SpecDrawer({ visible, onClose, onConfirm }: SpecDrawerProps) {
  /** 未登录时「去制作」变成微信手机号授权按钮，登录成功再继续（口径同老项目 `spec-select-popup`） */
  const isLoggedIn = !!useAppStore((s) => s.token);

  /** 本机机型命中的品牌 + 机型（仅在有货时才用于默认选中、置顶、标注「当前机型」） */
  const [device] = useState(() => {
    const matched = findDeviceModel(getDeviceModelName());
    return matched && matched.model.inStock ? matched : null;
  });
  const deviceModelId = device ? device.model.id : null;
  const defaultBrandId = device ? device.brand.id : DEFAULT_BRAND_ID;

  // 磁吸类型
  const [magnet, setMagnet] = useState<MagnetType>('none');
  // 当前品牌分类
  const [activeBrandId, setActiveBrandId] = useState(defaultBrandId);
  // 选中的机型（null = 未选中，底部按钮不可用）
  const [selectedModelId, setSelectedModelId] = useState<string | null>(deviceModelId);

  /** 每次打开都重置回默认值（磁吸无磁吸、默认选中本机机型） */
  useEffect(() => {
    if (!visible) return;

    setMagnet('none');
    setActiveBrandId(defaultBrandId);
    setSelectedModelId(deviceModelId);
  }, [visible, defaultBrandId, deviceModelId]);

  /** 当前机型置顶后的品牌列表 */
  const brands = useMemo(() => withPinnedModel(PHONE_BRANDS, deviceModelId), [deviceModelId]);

  const activeBrand = brands.find((brand) => brand.id === activeBrandId) || brands[0];
  // 未选中机型 → 底部按钮不可用
  const canSubmit = !!selectedModelId;
  // 检测不到本机机型（含本机机型无货）→ 顶部提示常驻，不随用户选择消失
  const showDeviceTip = !device;
  // 底部按钮展示当前选中的磁吸价格（TODO: 价格以后按「机型 × 磁吸」由后端下发）
  const selectedPrice = MAGNET_OPTIONS.find((item) => item.value === magnet)?.price ?? 0;

  const handleSubmit = () => {
    if (!canSubmit) return;
    const model = brands
      .find((brand) => brand.id === activeBrandId)
      ?.models.find((item) => item.id === selectedModelId);
    if (!model || !activeBrand) return;

    onConfirm?.({
      brandId: activeBrand.id,
      brandName: activeBrand.name,
      modelId: model.id,
      modelName: model.name,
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
    if (await loginByPhoneCode(e.detail.code)) handleSubmit();
  };

  /** 「去制作」按钮内容：登录态是 `View`、未登录态是授权 `Button`，两态外观与文案一致 */
  const submitContent = (
    <>
      <Text className='spec-drawer-submit-price'>¥ {selectedPrice.toFixed(2)}</Text>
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
        className={`spec-drawer${visible ? ' spec-drawer-visible' : ''}`}
        style={{ backgroundColor: '#F2F2F2' }}
        zIndex={1002}
        /* ⚠️ 关掉 NutUI 自带的滑入动画（它在 `-enter-active` 的 keyframes 上，小程序里会先渲染一帧终态
           → 抽屉"闪一下、瞬间收起又展开"）；滑入动画由 .spec-drawer-visible 提供，见 index.scss */
        transition='none'
      >
        <View className='spec-drawer-header'>
          <Text className='spec-drawer-title'>选择规格</Text>
        </View>

        <View className='spec-drawer-body'>
          {/* 磁吸 */}
          <View className='spec-section'>
            <View className='spec-section-title'>磁吸</View>
            <View className='magnet-panel'>
              {MAGNET_OPTIONS.map((item) => {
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
                        ¥ {item.price.toFixed(2)}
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
                    const isActive = brand.id === activeBrand.id;
                    // 与选中项相邻的那条灰底，朝向选中项的角做 16 圆角（设计稿效果）
                    const roundTop =
                      !isActive && brands[index - 1]?.id === activeBrand.id
                        ? ' brand-item-round-top'
                        : '';
                    const roundBottom =
                      !isActive && brands[index + 1]?.id === activeBrand.id
                        ? ' brand-item-round-bottom'
                        : '';
                    return (
                      <View
                        key={brand.id}
                        className={`brand-item${isActive ? ' brand-item-active' : ''}${roundTop}${roundBottom}`}
                        onClick={() => setActiveBrandId(brand.id)}
                      >
                        <Text className='brand-name'>{brand.name}</Text>
                      </View>
                    );
                  })}
                </ScrollView>

                {/* 机型列表 */}
                <ScrollView className='model-list' scrollY showScrollbar={false}>
                  {activeBrand.models.map((model) => {
                    const selected = model.id === selectedModelId;
                    return (
                      <View
                        key={model.id}
                        className={`model-row${model.inStock ? '' : ' model-row-disabled'}`}
                        onClick={() => model.inStock && setSelectedModelId(model.id)}
                      >
                        <Text className='model-name'>{model.name}</Text>
                        {model.id === deviceModelId && (
                          <View className='model-current'>
                            <View className='model-current-dot' />
                            <Text className='model-current-text'>当前机型</Text>
                          </View>
                        )}
                        {selected && <Image className='model-check' src={IconYellowRadio} />}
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
              openType={canSubmit ? 'getPhoneNumber' : undefined}
              onGetPhoneNumber={handleLogin}
            >
              {submitContent}
            </Button>
          )}
        </View>
      </Popup>
    </>
  );
}
