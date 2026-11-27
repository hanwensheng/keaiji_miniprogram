import { View, Text, Image } from '@tarojs/components';
import Taro from '@tarojs/taro';
import BasePage from '@/components/base-page';
import MerchantIcon from '@/assets/svgs/icon_shanghu.svg';
import IncomeIcon from '@/assets/svgs/icon_sh_sy.svg';
import OrderIcon from '@/assets/svgs/icon_sh_dd.svg';
import DetailIcon from '@/assets/svgs/icon_sh_mx.svg';
import PricingIcon from '@/assets/svgs/icon_sh_dj.svg';
import { useMerchantCenterLogic } from './index.logic';
import './index.scss';

const ACTION_ENTRIES = [
  {
    key: 'commission',
    title: '收益明细',
    subtitle: '实时对账',
    icon: DetailIcon,
    url: '/pages-sub/merchant-income/index',
  },
  {
    key: 'pricing',
    title: '定价管理',
    subtitle: '商品调价',
    icon: PricingIcon,
    url: '/pages-sub/merchant-pricing/index',
  },
];

export default function MerchantCenterPage() {
  const {
    merchantName,
    merchantPhone,
    merchantId,
    minCount,
    monthIncomeText,
    monthSettledText,
    monthUnsettledText,
    totalIncomeText,
    orderCountText,
  } = useMerchantCenterLogic();

  const handleEntryClick = (item: (typeof ACTION_ENTRIES)[number]) => {
    if (item.key === 'pricing') {
      const query: string[] = [];
      if (merchantId) query.push(`merchantId=${encodeURIComponent(merchantId)}`);
      if (minCount !== '') query.push(`minCount=${encodeURIComponent(minCount)}`);
      const url = query.length > 0 ? `${item.url}?${query.join('&')}` : item.url;
      Taro.navigateTo({ url });
      return;
    }
    Taro.navigateTo({ url: item.url });
  };

  return (
    <BasePage navTitle='商户中心' backgroundColor='#F7F8FA' navBackgroundColor='#F7F8FA'>
      <View className='merchant-page'>
        {/* 商户头部信息（名称 / 手机号来自统计接口） */}
        <View className='merchant-header'>
          <View className='merchant-avatar'>
            <View className='merchant-avatar__inner'>
              <Image className='merchant-avatar__icon' src={MerchantIcon} mode='aspectFit' />
            </View>
          </View>
          <View className='merchant-info'>
            <Text className='merchant-name'>{merchantName}</Text>
            <View className='merchant-code-row'>
              <Text className='merchant-code-value'>{merchantPhone}</Text>
            </View>
          </View>
        </View>

        {/* 本月收益卡片 */}
        <View className='merchant-commission-card'>
          <View className='merchant-commission-glow' />
          <View className='merchant-commission-head'>
            <View className='merchant-commission-dot' />
            <Text className='merchant-commission-label'>本月收益 (元)</Text>
          </View>
          <View className='merchant-commission-amount'>
            <Text className='merchant-commission-currency'>¥</Text>
            <Text className='merchant-commission-value'>{monthIncomeText}</Text>
          </View>
          <View className='merchant-commission-footer'>
            <Text className='merchant-commission-sub-label'>已结算</Text>
            <Text className='merchant-commission-sub-value'>{monthSettledText}</Text>
            <Text className='merchant-commission-divider'>|</Text>
            <Text className='merchant-commission-sub-label'>待结算</Text>
            <Text className='merchant-commission-sub-value merchant-commission-sub-value--pending'>
              {monthUnsettledText}
            </Text>
          </View>
        </View>

        {/* 累计收益 / 成交订单 */}
        <View className='merchant-stats-row'>
          <View className='merchant-stat-card'>
            <View className='merchant-stat-head'>
              <Text className='merchant-stat-label'>累计收益</Text>
              <View className='merchant-stat-badge merchant-stat-badge--income'>
                <Image className='merchant-stat-icon' src={IncomeIcon} mode='aspectFit' />
              </View>
            </View>
            <View className='merchant-stat-value-row'>
              <Text className='merchant-stat-value'>{totalIncomeText}</Text>
            </View>
          </View>

          <View className='merchant-stat-card'>
            <View className='merchant-stat-head'>
              <Text className='merchant-stat-label'>成交订单</Text>
              <View className='merchant-stat-badge merchant-stat-badge--order'>
                <Image className='merchant-stat-icon' src={OrderIcon} mode='aspectFit' />
              </View>
            </View>
            <View className='merchant-stat-value-row'>
              <Text className='merchant-stat-value'>{orderCountText}</Text>
              <Text className='merchant-stat-unit'>单</Text>
            </View>
          </View>
        </View>

        {/* 商户功能 */}
        <View className='merchant-action-card'>
          <Text className='merchant-action-title'>商户功能</Text>
          <View className='merchant-action-grid'>
            {ACTION_ENTRIES.map((item) => (
              <View
                key={item.key}
                className='merchant-action-item'
                onClick={() => handleEntryClick(item)}
              >
                <View className='merchant-action-icon-wrap'>
                  <Image className='merchant-action-icon' src={item.icon} mode='aspectFit' />
                </View>
                <Text className='merchant-action-label'>{item.title}</Text>
                <Text className='merchant-action-sub'>{item.subtitle}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </BasePage>
  );
}
