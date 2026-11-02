import type { AddressItem } from '@/api/modules/address';

/**
 * ⚠️ 地址的本地假数据（**接口不通期间看样式用**，只服务 `pages-sub/address` 的列表）
 *
 * 用户 2026-10-12："地址管理 mock 几条数据 我看看样式"。
 * 只短路**列表读取**（`addressApi.findAllBySearch`）——删除 / 设为默认 / 选择仍然走真实接口，
 * 所以未登录 / 接口不通时那几步会失败，这是预期的。接口通了把 `USE_MOCK_ADDRESS` 改成 `false`，
 * 或整份删掉。
 */

/**
 * 开关：true = 用本地假数据（不发请求）；**已关（2026-11-02）** —— 用户要求先把地址链路调通
 *
 * 留成 false 而不是删文件：列表 / 删除 / 设默认 / 选择都走真实接口后，这份假数据只在
 * 断网或后端未部署时临时打开看样式用。
 */
export const USE_MOCK_ADDRESS: boolean = false;

/** 固定时间戳（不参与展示逻辑，只是类型需要） */
const MOCK_TIME = '2026-10-12T10:00:00.000Z';

const MOCK_ADDRESSES: AddressItem[] = [
  {
    pkId: '1',
    recipient: '张伟',
    recipientPhone: '13800138000',
    country: 86,
    province: '广东省',
    city: '深圳市',
    district: '南山区',
    detailAddress: '科技园南路 1 号 A 座 1201 室',
    isDefault: '1',
    addressType: '1',
    userId: '1',
    gmtCreate: MOCK_TIME,
    gmtModified: MOCK_TIME,
  },
  {
    pkId: '2',
    recipient: '李娜',
    recipientPhone: '18740006374',
    country: 86,
    province: '浙江省',
    city: '杭州市',
    district: '西湖区',
    detailAddress: '文三路 100 号数字大厦 8 楼 801 室',
    isDefault: '0',
    addressType: '1',
    userId: '1',
    gmtCreate: MOCK_TIME,
    gmtModified: MOCK_TIME,
  },
  {
    pkId: '3',
    recipient: '王小明',
    recipientPhone: '15012345678',
    country: 86,
    province: '北京市',
    city: '北京市',
    district: '朝阳区',
    detailAddress: '建国路 88 号 SOHO 现代城 B 座 1808',
    isDefault: '0',
    addressType: '1',
    userId: '1',
    gmtCreate: MOCK_TIME,
    gmtModified: MOCK_TIME,
  },
];

/** 取假地址列表（返回副本，避免调用方改到源数据） */
export function getMockAddresses(): AddressItem[] {
  return MOCK_ADDRESSES.map((item) => ({ ...item }));
}
