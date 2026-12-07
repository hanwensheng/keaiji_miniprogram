import { useCallback } from 'react';
import { useRouter } from '@tarojs/taro';
import { openSpecDrawerOnTabBar } from '@/hooks/useSpecDrawer';

export interface CouponItem {
  id: string;
  type: 'magnetic' | 'bare';
  badgeText: string;
  tagText: string;
  title: string;
  desc: string;
  expireText: string;
}

/** 静态优惠券列表数据（对照 Figma「我的 我的优惠券e2」9645:30476） */
const STATIC_COUPONS: CouponItem[] = [
  {
    id: '1',
    type: 'magnetic',
    badgeText: '磁吸',
    tagText: '0元兑换券',
    title: 'DIY手机壳兑换券(磁吸款)',
    desc: '可用于兑换1个磁吸款DIY手机壳',
    expireText: '有效期至2026.12.31',
  },
  {
    id: '2',
    type: 'bare',
    badgeText: '裸壳',
    tagText: '0元兑换券',
    title: 'DIY手机壳兑换券(裸壳款)',
    desc: '可用于兑换1个裸壳款DIY手机壳',
    expireText: '有效期至2026.12.31',
  },
  {
    id: '3',
    type: 'bare',
    badgeText: '裸壳',
    tagText: '0元兑换券',
    title: 'DIY手机壳兑换券(裸壳款)',
    desc: '可用于兑换1个裸壳款DIY手机壳',
    expireText: '有效期至2026.12.31',
  },
];

export function useMyCouponsLogic() {
  const router = useRouter();
  /** 默认展示静态列表；传入 `?empty=1` 可预览缺省态；接真实接口后替换为接口返回列表 */
  const coupons = router.params.empty === '1' ? [] : STATIC_COUPONS;

  /** 点击「去使用」：切回首页并打开规格抽屉 */
  const handleUseCoupon = useCallback(() => {
    openSpecDrawerOnTabBar(0);
  }, []);

  return {
    coupons,
    handleUseCoupon,
  };
}
