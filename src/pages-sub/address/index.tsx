import { View, Text, Image } from '@tarojs/components';
import BasePage from '@/components/base-page';
import EmptyIcon from '@/assets/svgs/icon_empty.svg';
import IconYellowRadio from '@/assets/svgs/icon_yellow_radio.svg';
import IconRadio from '@/assets/svgs/icon_radio.svg';
import IconYes from '@/assets/svgs/icon_yes.svg';
import type { AddressItem } from '@/api/modules/address';
import { useAddressLogic } from './index.logic';

const ellipsisStyle = {
  display: 'block',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};

function AddressCard({
  address,
  isSelectable,
  isSelected,
  onSelect,
  onSetDefault,
  onDelete,
  onCopy,
  onEdit,
}: {
  address: AddressItem;
  isSelectable: boolean;
  isSelected: boolean;
  onSelect: (address: AddressItem) => void;
  onSetDefault: (pkId: string) => void;
  onDelete: (pkId: string) => void;
  onCopy: (address: AddressItem) => void;
  onEdit: (pkId: string) => void;
}) {
  const isDefault = address.isDefault === '1';

  return (
    <View
      className='relative mb-[10px] rounded-2xl bg-white px-[12px] py-[16px]'
      onClick={() => isSelectable && onSelect(address)}
    >
      {/* 「当前选中的地址」标记（用户 2026-10-12）：`icon_yes` 图标 **16×16**，绝对定位在卡片右上
          （right 12 / top 25 —— 右边距和左边 `px-[12px]` 对称） */}
      {isSelected && (
        <Image
          className='absolute right-[12px] top-[25px] h-4 w-4'
          src={IconYes}
          mode='aspectFit'
        />
      )}
      <View className='flex flex-row items-start justify-between'>
        <View className='w-[200px]'>
          <Text className='text-xs text-black/50' style={{ ...ellipsisStyle, width: '250px' }}>
            {address.province} {address.city} {address.district}
          </Text>
        </View>
      </View>
      <View
        className='mt-[4px] text-sm text-black leading-[15px]'
        style={{ ...ellipsisStyle, maxWidth: '250px' }}
      >
        {address.detailAddress}
      </View>
      <View className='mt-[10px] flex flex-row items-center overflow-hidden'>
        <Text className='text-xs text-black' style={{ ...ellipsisStyle, maxWidth: '150px' }}>
          {address.recipient}
        </Text>
        <Text
          className='ml-3 text-xs text-black/50'
          style={{ ...ellipsisStyle, maxWidth: '150px' }}
        >
          {address.recipientPhone}
        </Text>
      </View>
      <View className='mt-[10px] flex flex-row items-center justify-between'>
        <View
          className='flex flex-row items-center'
          onClick={(e) => {
            e.stopPropagation();
            onSetDefault(address.pkId);
          }}
        >
          {/* 「默认」radio 直接用图标（用户 2026-10-12）：选中 `icon_yellow_radio`（黄底 + 黑勾）、
              未选中 `icon_radio`（灰空心圆），**统一 16×16**（图标 viewBox 本来就是 16） */}
          <Image
            className='h-4 w-4'
            src={isDefault ? IconYellowRadio : IconRadio}
            mode='aspectFit'
          />
          <Text className='ml-[10px] text-xs text-black/50'>默认</Text>
        </View>
        <View className='flex flex-row items-center'>
          <Text
            className='text-xs text-black/50'
            onClick={(e) => {
              e.stopPropagation();
              onDelete(address.pkId);
            }}
          >
            删除
          </Text>
          <View className='mx-3 h-2.5 w-px bg-black/10' />
          <Text
            className='text-xs text-black/50'
            onClick={(e) => {
              e.stopPropagation();
              onCopy(address);
            }}
          >
            复制
          </Text>
          <View className='mx-3 h-2.5 w-px bg-black/10' />
          <Text
            className='text-xs text-black/50'
            onClick={(e) => {
              e.stopPropagation();
              onEdit(address.pkId);
            }}
          >
            修改
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function AddressPage() {
  const {
    addresses,
    isSelectable,
    isSelected,
    handleBack,
    handleAdd,
    handleEdit,
    handleDelete,
    handleCopy,
    handleSetDefault,
    handleSelectAddress,
  } = useAddressLogic();

  const bottomBar = (
    <View className='px-[20px]'>
      {/* 底部按钮带投影（用户 2026-10-12 给的值，和预览页「提交订单」那套双阴影一致） */}
      <View
        className='flex h-14 items-center justify-center rounded-full bg-[#262629] shadow-[0_8px_10px_-6px_rgba(0,0,0,0.1),0_20px_25px_-5px_rgba(0,0,0,0.1)]'
        onClick={handleAdd}
      >
        <Text className='text-base font-bold text-white'>添加新地址</Text>
      </View>
    </View>
  );

  return (
    <BasePage
      navTitle='地址管理'
      onNavLeftClick={handleBack}
      bottomBarComponent={bottomBar}
      safeAreaBackgroundColor='#F2F2F2'
    >
      {addresses.length === 0 ? (
        <View className='flex flex-col items-center pt-[250px]'>
          <Image className='h-[38px] w-[47px]' src={EmptyIcon} mode='aspectFit' />
          <Text className='mt-[20px] text-xs text-black/30 tracking-[3px]'>暂无数据</Text>
        </View>
      ) : (
        <View className='px-[20px] pt-[20px]'>
          {addresses.map((address) => (
            <AddressCard
              key={address.pkId}
              address={address}
              isSelectable={isSelectable}
              isSelected={isSelected(address.pkId)}
              onSelect={handleSelectAddress}
              onSetDefault={handleSetDefault}
              onDelete={handleDelete}
              onCopy={handleCopy}
              onEdit={handleEdit}
            />
          ))}
        </View>
      )}
    </BasePage>
  );
}
