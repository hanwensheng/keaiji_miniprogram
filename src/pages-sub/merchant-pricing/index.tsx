import { useState } from 'react';
import { Image, Input, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import BasePage from '@/components/base-page';
import HintIcon from '@/assets/svgs/icon_sh_hint.svg';
import PencilIcon from '@/assets/svgs/icon_sh_qb.svg';
// 商品占位图（后续接入定价接口后替换为真实商品图 URL）
import PlaceholderProductImg from '@/assets/images/share_bg.jpg';
import './index.scss';

interface PricingProduct {
  id: string;
  name: string;
  image: string;
  supportMagSafe: boolean;
  caseCost: string;
  ringCost: string;
  suggestedMin: string;
  suggestedMax: string;
  price: string;
}

const INITIAL_PRODUCTS: PricingProduct[] = [
  {
    id: 'product-1',
    name: '双层精透·DIY手机壳',
    image: PlaceholderProductImg,
    supportMagSafe: true,
    caseCost: '25',
    ringCost: '15',
    suggestedMin: '69',
    suggestedMax: '129',
    price: '69',
  },
  {
    id: 'product-2',
    name: '双层精透·DIY手机壳',
    image: PlaceholderProductImg,
    supportMagSafe: true,
    caseCost: '25',
    ringCost: '15',
    suggestedMin: '89',
    suggestedMax: '129',
    price: '190.10',
  },
];

/** 定价管理（静态页，Figma node 8132:27654） */
export default function MerchantPricingPage() {
  const [products, setProducts] = useState<PricingProduct[]>(INITIAL_PRODUCTS);

  const handlePriceChange = (id: string, value: string) => {
    // 仅允许数字与至多两位小数
    const cleaned = value.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1');
    setProducts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, price: cleaned } : item)),
    );
    return cleaned;
  };

  const handleSave = () => {
    const invalid = products.some((item) => !(Number(item.price) > 0));
    if (invalid) {
      Taro.showToast({ title: '请输入有效的商品售价', icon: 'none' });
      return;
    }
    Taro.showToast({ title: '保存成功', icon: 'success' });
  };

  const bottomBar = (
    <View className='mp-bottom-bar'>
      <View className='mp-save-btn' onClick={handleSave}>
        <Text className='mp-save-btn-text'>保 存</Text>
      </View>
    </View>
  );

  return (
    <BasePage
      navTitle='定价管理'
      backgroundColor='#F7F8FA'
      navBackgroundColor='#F7F8FA'
      bottomBarComponent={bottomBar}
      safeAreaBackgroundColor='transparent'
    >
      <View className='mp-page'>
        {/* 顶部定价说明提示条 */}
        <View className='mp-tip'>
          <Image className='mp-tip-icon' src={HintIcon} mode='aspectFit' />
          <Text className='mp-tip-text'>
            支持自由定价，建议参考市场价格设置合理区间，除成本外，利润均归属商户。
          </Text>
        </View>

        {/* 商品定价卡片列表 */}
        {products.map((item) => (
          <View key={item.id} className='mp-card'>
            <View className='mp-card-top'>
              <View className='mp-thumb'>
                <Image className='mp-thumb-img' src={item.image} mode='aspectFit' />
              </View>
              <View className='mp-info'>
                <Text className='mp-name'>{item.name}</Text>
                <Text className='mp-spec'>支持磁吸：{item.supportMagSafe ? '是' : '否'}</Text>
                <View className='mp-costs'>
                  <View className='mp-cost-row'>
                    <Text className='mp-cost-label'>裸壳成本价：</Text>
                    <Text className='mp-cost-value'>¥{item.caseCost}</Text>
                  </View>
                  <View className='mp-cost-row'>
                    <Text className='mp-cost-label'>磁环成本价：</Text>
                    <Text className='mp-cost-value'>¥{item.ringCost}</Text>
                  </View>
                </View>
              </View>
            </View>

            <Text className='mp-price-label'>我的售价</Text>
            <View className='mp-price-input-box'>
              <Text className='mp-price-symbol'>¥</Text>
              <Input
                className='mp-price-input'
                type='digit'
                value={item.price}
                placeholder='请输入售价'
                placeholderClass='mp-price-placeholder'
                onInput={(e) => handlePriceChange(item.id, e.detail.value)}
              />
              <Image className='mp-price-edit-icon' src={PencilIcon} mode='aspectFit' />
            </View>

            <View className='mp-suggest-row'>
              <Text className='mp-suggest-label'>建议售价：</Text>
              <Text className='mp-suggest-value'>¥{item.suggestedMin}</Text>
              <Text className='mp-suggest-sep'>–</Text>
              <Text className='mp-suggest-value'>¥{item.suggestedMax}</Text>
            </View>
          </View>
        ))}
      </View>
    </BasePage>
  );
}
