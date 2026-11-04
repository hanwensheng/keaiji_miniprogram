import Taro, { useDidShow, useRouter } from '@tarojs/taro';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addressApi } from '@/api/modules/address';
import { orderApi } from '@/api/modules/order';
import type { AddressItem } from '@/api/modules/address';
import { getMockAddresses, USE_MOCK_ADDRESS } from '@/mocks/address';

function getStoredSelectedAddress(): AddressItem | null {
  try {
    const stored = Taro.getStorageSync('selectedAddress');
    return stored || null;
  } catch {
    return null;
  }
}

export function useAddressLogic() {
  const router = useRouter();
  const [addresses, setAddresses] = useState<AddressItem[]>([]);
  /**
   * 「当前选中的地址」= storage 里那条（从确认订单页 / 订单详情页选地址时写进去的）。
   * ⚠️ 2026-10-12 为了看卡右上角那个标记，曾经在这里临时兜底成"假装某条被选中"；
   * 用户看过后明确 **逻辑保持原样**（只在真选过时才显示），那三行已删 —— 别再为了"看样式"加回来。
   */
  const [selectedAddress, setSelectedAddress] = useState<AddressItem | null>(() =>
    getStoredSelectedAddress(),
  );
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const isSelectable = useMemo(() => {
    return (
      router.params.from === 'order-confirm' ||
      router.params.from === 'order-detail' ||
      router.params.selectable === '1'
    );
  }, [router.params]);

  const orderId = useMemo(() => {
    return router.params.orderId || '';
  }, [router.params]);

  const fetchAddresses = useCallback(async (showLoading = true) => {
    // ⚠️ 接口不通期间走本地假数据（见 `@/mocks/address.ts` 的 `USE_MOCK_ADDRESS`，改 false 即恢复真实请求）
    if (USE_MOCK_ADDRESS) {
      setAddresses(getMockAddresses());
      return;
    }

    try {
      const data = await addressApi.findAllBySearch(showLoading);
      setAddresses(data || []);
    } catch (error) {
      console.error('获取地址列表失败:', error);
    }
  }, []);

  const handleBack = useCallback(() => {
    Taro.navigateBack().catch(() => {});
  }, []);

  const handleSelectAddress = useCallback(
    async (address: AddressItem) => {
      if (!isSelectable) return;

      // 订单详情场景：直接调接口更新收货信息
      if (router.params.from === 'order-detail' && orderId) {
        const fullAddress = `${address.province}${address.city}${address.district}${address.detailAddress}`;
        try {
          await orderApi.updateDeliveryInfoOrdOrder({
            address: fullAddress,
            pkId: orderId,
            recipient: address.recipient,
            recipientPhone: address.recipientPhone,
          });
          Taro.showToast({ title: '地址修改成功', icon: 'success', duration: 2000 });
          Taro.eventCenter.trigger('order-detail:refresh');
          timerRef.current = setTimeout(() => {
            Taro.navigateBack().catch(() => {});
          }, 800);
        } catch {
          // 接口内部已展示错误
        }
        return;
      }

      // 订单确认页场景：存 storage 回传
      Taro.setStorageSync('selectedAddress', address);
      setSelectedAddress(address);
      timerRef.current = setTimeout(() => {
        Taro.navigateBack().catch(() => {});
      }, 400);
    },
    [isSelectable, orderId, router.params.from],
  );

  // 卸载时清除定时器，防止在已离开的页面触发 navigateBack
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const handleAdd = useCallback(() => {
    Taro.navigateTo({ url: '/pages-sub/add-address/index' });
  }, []);

  const handleEdit = useCallback((pkId: string) => {
    Taro.navigateTo({ url: `/pages-sub/add-address/index?id=${pkId}` });
  }, []);

  const handleDelete = useCallback(async (pkId: string) => {
    Taro.showModal({
      title: '提示',
      content: '确定删除该地址吗？',
    }).then(async (res) => {
      if (!res.confirm) return;
      try {
        await addressApi.deleteAddress(pkId);
        setAddresses((prev) => prev.filter((addr) => addr.pkId !== pkId));
        Taro.showToast({ title: '删除成功', icon: 'success', duration: 2000 });
      } catch {
        Taro.showToast({ title: '删除失败', icon: 'none' });
      }
    });
  }, []);

  const handleCopy = useCallback((address: AddressItem) => {
    const text = `${address.province} ${address.city} ${address.district} ${address.detailAddress} ${address.recipient} ${address.recipientPhone}`;
    Taro.setClipboardData({ data: text }).then(() => {
      Taro.showToast({ title: '复制成功', icon: 'none' });
    });
  }, []);

  const handleSetDefault = useCallback(
    async (pkId: string) => {
      const address = addresses.find((addr) => addr.pkId === pkId);
      if (!address || address.isDefault === '1') return;

      try {
        await addressApi.update(
          {
            pkId,
            recipient: address.recipient,
            recipientPhone: address.recipientPhone,
            country: 86,
            province: address.province,
            city: address.city,
            district: address.district,
            detailAddress: address.detailAddress,
            isDefault: '1',
            addressType: address.addressType,
          },
          false,
        );
        await fetchAddresses(false);
        Taro.showToast({ title: '设置成功', icon: 'success', duration: 2000 });
      } catch {
        Taro.showToast({ title: '设置失败', icon: 'none' });
      }
    },
    [addresses, fetchAddresses],
  );

  useDidShow(() => {
    fetchAddresses();
  });

  const isSelected = useCallback(
    (pkId: string) => selectedAddress?.pkId === pkId,
    [selectedAddress],
  );

  return {
    addresses,
    isSelectable,
    selectedAddress,
    isSelected,
    handleBack,
    handleAdd,
    handleEdit,
    handleDelete,
    handleCopy,
    handleSetDefault,
    handleSelectAddress,
  };
}
