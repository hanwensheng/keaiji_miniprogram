import { Fragment, useEffect, useState } from 'react';
import { Image, ScrollView, Text, View } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import BasePage from '@/components/base-page';
import IconClose from '@/assets/svgs/icon_popup_close.svg';
import IconInfo from '@/assets/edit/icon_cutout_info.svg';
import IconQuality from '@/assets/edit/icon_cutout_quality.svg';
import IconCutoutRecords from '@/assets/edit/icon_cutout_records.svg';
import IconSafe from '@/assets/edit/icon_cutout_safe.svg';
import IconSelected from '@/assets/edit/icon_cutout_selected.svg';
import IconSpeed from '@/assets/edit/icon_cutout_speed.svg';
import IconUnselected from '@/assets/edit/icon_cutout_unselected.svg';
import IconCutoutVip from '@/assets/edit/icon_cutout_vip.svg';
import { toDevicePx } from '@/utils/ui-scale';
import type { CutoutNoticeItem, CutoutPackage } from '@/api/modules/cutout';
import { useCutoutPurchaseLogic } from './index.logic';
import './index.scss';

const FEATURES = [
  { key: 'speed', label: '快速抠图', icon: IconSpeed },
  { key: 'quality', label: '高清输出', icon: IconQuality },
  { key: 'safe', label: '安全可靠', icon: IconSafe },
];

const BOTTOM_BAR_HEIGHT = 117;
const MAX_BANNER_HEIGHT = 155;

function PackageCard({
  item,
  selected,
  disabled,
  onClick,
}: {
  item: CutoutPackage;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const [iconFailed, setIconFailed] = useState(false);

  useEffect(() => {
    setIconFailed(false);
  }, [item.iconUri]);

  return (
    <View
      className={`cp-package${selected ? ' cp-package--selected' : ''}`}
      onClick={disabled ? undefined : onClick}
    >
      {item.badge ? (
        <View className='cp-package-badge'>
          {item.iconUri && !iconFailed ? (
            <Image
              className='cp-package-badge-icon'
              src={item.iconUri}
              mode='aspectFit'
              onError={() => setIconFailed(true)}
            />
          ) : null}
          <Text className='cp-package-badge-text'>{item.badge}</Text>
        </View>
      ) : null}

      <View className='cp-package-price'>
        <View className='cp-package-price-row'>
          <Text className='cp-package-yen'>¥</Text>
          <Text className='cp-package-amount'>{item.priceLabel}</Text>
        </View>
        <Text className='cp-package-count'>{item.count}次</Text>
      </View>

      <View className='cp-package-divider' />

      <Text className='cp-package-desc'>{item.description}</Text>

      <Image className='cp-package-radio' src={selected ? IconSelected : IconUnselected} />
    </View>
  );
}

function NoticeSheet({
  visible,
  items,
  onClose,
}: {
  visible: boolean;
  items: CutoutNoticeItem[];
  onClose: () => void;
}) {
  return (
    <View onClick={(e) => e.stopPropagation()}>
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
        overlay={false}
        transition='none'
        className={`cp-notice-sheet${visible ? ' cp-notice-sheet--visible' : ''}`}
        style={{ backgroundColor: '#ffffff' }}
        zIndex={1002}
      >
        <View className='cp-notice-header'>
          <Text className='cp-notice-title'>购买须知</Text>
          <Image className='cp-notice-close' src={IconClose} onClick={onClose} />
        </View>

        <ScrollView className='cp-notice-scroll' scrollY enhanced showScrollbar={false}>
          {items.map((item, index) => {
            if (item.kind === 'paragraph') {
              return (
                <Text key={index} className='cp-notice-paragraph'>
                  {item.text}
                </Text>
              );
            }
            return (
              <View key={index} className='cp-notice-item'>
                <Text className='cp-notice-marker'>
                  {item.kind === 'ordered-item' ? `${item.index}.` : '•'}
                </Text>
                <View className='cp-notice-body'>
                  {item.lead ? <Text className='cp-notice-lead'>{item.lead}</Text> : null}
                  <Text className='cp-notice-text'>{item.body}</Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        <View className='cp-notice-confirm' onClick={onClose}>
          <Text className='cp-notice-confirm-text'>我知道了</Text>
        </View>
      </Popup>
    </View>
  );
}

export default function CutoutPurchase() {
  const {
    status,
    errorMessage,
    content,
    selected,
    selectedId,
    setSelectedId,
    noticesVisible,
    openNotices,
    closeNotices,
    noticeItems,
    paying,
    load,
    purchase,
    handleBack,
    handleOpenRechargeRecords,
    headerReady,
    showRemainingCard,
    remainingCount,
  } = useCutoutPurchaseLogic();

  const [bannerLoadFailed, setBannerLoadFailed] = useState(false);
  const [bannerHeightDesignPx, setBannerHeightDesignPx] = useState<number>();
  const [bannerLoaded, setBannerLoaded] = useState(false);

  useEffect(() => {
    setBannerLoadFailed(false);
    setBannerHeightDesignPx(undefined);
    setBannerLoaded(false);
  }, [content.bannerUri]);

  const canBuy = Boolean(selected) && !paying;

  const bottomBar = (
    <View className='cp-bottom'>
      <View className='cp-tip'>
        <Image className='cp-tip-icon' src={IconInfo} />
        <Text className='cp-tip-text'>虚拟权益一经购买并到账，原则上不支持退款。</Text>
      </View>

      <View
        className={`cp-buy${canBuy ? '' : ' cp-buy--disabled'}`}
        onClick={canBuy ? purchase : undefined}
      >
        <Text className='cp-buy-text'>
          {paying
            ? '支付中...'
            : selected
              ? `立即购买 ¥${selected.priceLabel} （${selected.count}次）`
              : '立即购买'}
        </Text>
      </View>

      <View className='cp-notice-link' onClick={openNotices}>
        <Text className='cp-notice-link-text'>购买须知 &gt;</Text>
      </View>
    </View>
  );

  return (
    <BasePage
      navTitle='抠图权益'
      backgroundColor='#F7F8FA'
      navBackgroundColor='#F7F8FA'
      navTextColor='#000000'
      bottomBarComponent={bottomBar}
      bottomBarHeight={toDevicePx(BOTTOM_BAR_HEIGHT)}
      safeAreaBackgroundColor='#F7F8FA'
      onNavLeftClick={handleBack}
    >
      <View className='cp-page'>
        {headerReady ? (
          showRemainingCard ? (
            <View className='cp-remaining-card'>
              <View className='cp-remaining-glow' />
              <View className='cp-remaining-icon'>
                <Image className='cp-remaining-vip' src={IconCutoutVip} />
              </View>
              <View className='cp-remaining-count'>
                <Text className='cp-remaining-label'>剩余抠图次数</Text>
                <Text className='cp-remaining-num'>{remainingCount}</Text>
                <Text className='cp-remaining-unit'>次</Text>
              </View>
              <View className='cp-remaining-divider' />
              <View className='cp-remaining-records' onClick={handleOpenRechargeRecords}>
                <Image className='cp-remaining-records-icon' src={IconCutoutRecords} />
                <Text className='cp-remaining-records-text'>充值记录</Text>
              </View>
            </View>
          ) : content.bannerUri && !bannerLoadFailed ? (
            <View
              className='cp-banner-wrap'
              style={{
                height: `${toDevicePx(bannerHeightDesignPx ?? MAX_BANNER_HEIGHT)}px`,
                backgroundColor: bannerLoaded ? '#f2f3f5' : 'transparent',
              }}
            >
              <Image
                className='cp-banner'
                src={content.bannerUri}
                mode='aspectFill'
                style={{ opacity: bannerLoaded ? 1 : 0 }}
                onLoad={(e) => {
                  const detail = (e as { detail?: { width?: number; height?: number } }).detail;
                  if (detail?.width && detail?.height) {
                    setBannerHeightDesignPx(
                      Math.min(MAX_BANNER_HEIGHT, (375 * detail.height) / detail.width),
                    );
                  }
                  setBannerLoaded(true);
                }}
                onError={() => setBannerLoadFailed(true)}
              />
            </View>
          ) : null
        ) : null}

        {status === 'loading' ? (
          <View className='cp-state'>
            <Text className='cp-state-text'>加载中...</Text>
          </View>
        ) : status === 'error' || content.packages.length === 0 ? (
          <View className='cp-state'>
            <Text className='cp-state-text'>{errorMessage || '暂无可用抠图套餐'}</Text>
            <View className='cp-retry' onClick={load}>
              <Text className='cp-retry-text'>重新加载</Text>
            </View>
          </View>
        ) : (
          <>
            <View className={`cp-packages${showRemainingCard ? ' cp-packages--recharged' : ''}`}>
              {content.packages.map((item) => (
                <PackageCard
                  key={item.id}
                  item={item}
                  selected={selectedId === item.id}
                  disabled={paying}
                  onClick={() => setSelectedId(item.id)}
                />
              ))}
            </View>

            <View className='cp-features'>
              {FEATURES.map((feature, index) => (
                <Fragment key={feature.key}>
                  {index > 0 ? <View className='cp-feature-divider' /> : null}
                  <View className='cp-feature'>
                    <Image className='cp-feature-icon' src={feature.icon} />
                    <Text className='cp-feature-label'>{feature.label}</Text>
                  </View>
                </Fragment>
              ))}
            </View>
          </>
        )}
      </View>

      <NoticeSheet visible={noticesVisible} items={noticeItems} onClose={closeNotices} />
    </BasePage>
  );
}
