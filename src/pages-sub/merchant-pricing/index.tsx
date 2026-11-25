import { Image, Input, Text, View } from '@tarojs/components';
import BasePage from '@/components/base-page';
import HintIcon from '@/assets/svgs/icon_sh_hint.svg';
import PencilIcon from '@/assets/svgs/icon_sh_qb.svg';
import { useMerchantPricingLogic } from './index.logic';
import './index.scss';

/** 定价管理（Figma node 8132:27654） */
export default function MerchantPricingPage() {
  const { product, price, minCountText, loading, saving, handlePriceChange, handleSave } =
    useMerchantPricingLogic();

  const saveDisabled = loading || saving || !product;

  const bottomBar = (
    <View className='mp-bottom-bar'>
      <View
        className={`mp-save-btn ${saveDisabled ? 'mp-save-btn--disabled' : ''}`}
        onClick={() => {
          void handleSave();
        }}
      >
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

        {loading ? (
          <View className='mp-empty'>
            <Text className='mp-empty-text'>加载中...</Text>
          </View>
        ) : !product ? (
          <View className='mp-empty'>
            <Text className='mp-empty-text'>暂无可定价商品</Text>
          </View>
        ) : (
          <View className='mp-card'>
            <View className='mp-card-top'>
              <View className='mp-thumb'>
                {!!product.image && (
                  <Image className='mp-thumb-img' src={product.image} mode='aspectFit' />
                )}
              </View>
              <View className='mp-info'>
                <Text className='mp-name'>{product.name}</Text>
                <Text className='mp-spec'>支持磁吸：{product.supportMagSafe ? '是' : '否'}</Text>
                <View className='mp-costs'>
                  <View className='mp-cost-row'>
                    <Text className='mp-cost-label'>裸壳成本价：</Text>
                    <Text className='mp-cost-value'>¥{product.caseCost}</Text>
                  </View>
                  <View className='mp-cost-row'>
                    <Text className='mp-cost-label'>磁环成本价：</Text>
                    <Text className='mp-cost-value'>¥{product.ringCost}</Text>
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
                value={price}
                placeholder='请输入售价'
                placeholderClass='mp-price-placeholder'
                onInput={(e) => handlePriceChange(e.detail.value)}
              />
              <Image className='mp-price-edit-icon' src={PencilIcon} mode='aspectFit' />
            </View>

            {!!minCountText && (
              <View className='mp-suggest-row'>
                <Text className='mp-suggest-label'>建议售价不低于：</Text>
                <Text className='mp-suggest-value'>¥{minCountText}</Text>
              </View>
            )}
          </View>
        )}
      </View>
    </BasePage>
  );
}
