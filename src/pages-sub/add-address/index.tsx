import { View, Text, Input, Image } from '@tarojs/components';
import BasePage from '@/components/base-page';
import RegionPicker from '@/components/region-picker';
import WxIcon from '@/assets/svgs/icon_wx.svg';
import LocationIcon from '@/assets/svgs/icon_addres.svg';
import CloseIcon from '@/assets/svgs/icon_close.svg';
import CopyIcon from '@/assets/svgs/icon_address_copy.svg';
import { useAddAddressLogic, MAX_NAME_LENGTH, MAX_DETAIL_LENGTH } from './index.logic';

function FormRow({
  label,
  required,
  children,
  onClick,
  showBorder = true,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  showBorder?: boolean;
}) {
  return (
    <View
      className={`flex h-[52px] flex-row items-center ${showBorder ? 'border-b border-black/10' : ''}`}
      onClick={onClick}
    >
      <View className='flex w-20 flex-row items-center'>
        <Text className='text-sm text-black'>{label}</Text>
        {required && <Text className='ml-1 text-sm text-[#ff4d4f]'>*</Text>}
      </View>
      <View className='ml-5 flex flex-1 flex-row items-center'>{children}</View>
    </View>
  );
}

export default function AddAddressPage() {
  const {
    form,
    isEdit,
    cascaderVisible,
    regionOptions,
    isValid,
    handleBack,
    handleNameChange,
    handlePhoneChange,
    handleRegionClick,
    handleCascaderClose,
    handleCascaderChange,
    handleDetailChange,
    handleDefaultToggle,
    handlePaste,
    handleUseWechatAddress,
    handleSubmit,
  } = useAddAddressLogic();

  const bottomBar = (
    <View className='px-[20px]'>
      {/* 底部按钮带投影（用户 2026-10-12 给的值，和预览页「提交订单」那套双阴影一致）；
          ⚠️ **置灰态（`!isValid`）不带投影** —— 所以阴影类只挂在可用态那一支上 */}
      <View
        className={`flex h-14 items-center justify-center rounded-full ${isValid ? 'bg-[#262629] shadow-[0_8px_10px_-6px_rgba(0,0,0,0.1),0_20px_25px_-5px_rgba(0,0,0,0.1)]' : 'bg-black/30'}`}
        onClick={handleSubmit}
      >
        <Text className='text-base font-bold text-white'>保存地址</Text>
      </View>
    </View>
  );

  return (
    <BasePage
      navTitle={isEdit ? '修改地址' : '创建新地址'}
      onNavLeftClick={handleBack}
      bottomBarComponent={bottomBar}
    >
      <View className='mx-3 mt-[20px] flex flex-row items-center rounded-2xl bg-white h-[47px]'>
        <View
          className='flex flex-1 flex-row items-center justify-center gap-2'
          onClick={handlePaste}
        >
          <Image className='h-[16px] w-[16px]' src={CopyIcon} mode='aspectFit' />
          <Text className='text-sm text-[#08f]'>从剪贴板识别</Text>
        </View>
        <View className='h-4 w-px bg-black/10' />
        <View
          className='flex flex-1 flex-row items-center justify-center gap-2'
          onClick={handleUseWechatAddress}
        >
          <Image className='h-[20px] w-[20px]' src={WxIcon} mode='aspectFit' />
          <Text className='text-sm text-black'>选择微信地址</Text>
        </View>
      </View>

      <View className='mx-3 mt-[10px] rounded-2xl bg-white px-5'>
        <FormRow label='收货人' required>
          <Input
            className='flex-1 text-sm text-black'
            placeholder='请输入收货人姓名'
            placeholderClass='text-black/30'
            maxlength={MAX_NAME_LENGTH}
            value={form.name}
            onInput={(e) => handleNameChange(e.detail.value)}
          />
          {form.name && (
            <Image
              className='ml-2 h-5 w-5'
              src={CloseIcon}
              mode='aspectFit'
              onClick={() => handleNameChange('')}
            />
          )}
        </FormRow>

        <FormRow label='联系电话' required>
          <Input
            className='flex-1 text-sm text-black'
            placeholder='+86 手机号'
            placeholderClass='text-black/30'
            type='number'
            maxlength={11}
            value={form.phone}
            onInput={(e) => handlePhoneChange(e.detail.value)}
          />
          {form.phone && (
            <Image
              className='ml-2 h-5 w-5'
              src={CloseIcon}
              mode='aspectFit'
              onClick={() => handlePhoneChange('')}
            />
          )}
        </FormRow>

        <FormRow label='所在地区' required onClick={handleRegionClick}>
          <Text
            className={`flex-1 text-sm ${form.region ? 'text-black' : 'text-black/30'}`}
            numberOfLines={1}
          >
            {form.region || '省、市、区、街道'}
          </Text>
          <Image className='ml-2 h-5 w-5' src={LocationIcon} mode='aspectFit' />
        </FormRow>

        <FormRow label='详细地址' required>
          <Input
            className='flex-1 text-sm text-black'
            placeholder='社区、门牌号等'
            placeholderClass='text-black/30'
            maxlength={MAX_DETAIL_LENGTH}
            value={form.detail}
            onInput={(e) => handleDetailChange(e.detail.value)}
          />
          {form.detail && (
            <Image
              className='ml-2 h-5 w-5'
              src={CloseIcon}
              mode='aspectFit'
              onClick={() => handleDetailChange('')}
            />
          )}
        </FormRow>

        <View className='flex h-[52px] flex-row items-center justify-between'>
          <Text className='text-sm text-black'>设为默认地址</Text>
          <View
            className={`relative h-6 w-10 rounded-full ${form.isDefault ? 'bg-[#FEC919]' : 'bg-[#e5e5e5]'}`}
            onClick={handleDefaultToggle}
          >
            <View
              className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${form.isDefault ? 'left-5' : 'left-1'}`}
            />
          </View>
        </View>
      </View>

      <RegionPicker
        visible={cascaderVisible}
        value={form.regionValue as string[]}
        title='选择地区'
        options={regionOptions}
        onClose={handleCascaderClose}
        onChange={handleCascaderChange}
      />
    </BasePage>
  );
}
