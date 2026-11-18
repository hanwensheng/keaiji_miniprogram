import { request } from '../request';

export interface AddressParseResult {
  name: string;
  phone: string | number;
  province: string;
  city: string;
  district: string;
  detail: string;
  address: string;
  raw_address: string;
  street: string;
}

export interface AddressItem {
  addressType: string;
  city: string;
  country: number;
  detailAddress: string;
  district: string;
  gmtCreate: string;
  gmtModified: string;
  isDefault: string;
  pkId: string;
  province: string;
  recipient: string;
  recipientPhone: string;
  userId: string;
}

export interface SaveAddressParams {
  addressType?: string;
  city?: string;
  country?: number;
  detailAddress?: string;
  district?: string;
  isDefault?: string;
  province?: string;
  recipient?: string;
  recipientPhone?: string;
  userId?: string;
  pkId?: string;
}

export const addressApi = {
  save(data: SaveAddressParams) {
    return request({
      url: '/v1/appUserAddress/save',
      method: 'POST',
      data,
    });
  },

  findAllBySearch(showLoading = true, showError = true) {
    return request<AddressItem[]>({
      url: '/v1/appUserAddress/findAllBySearch',
      method: 'POST',
      data: {},
      showLoading,
      showError,
    });
  },

  /**
   * 默认收货地址（没有返回 null）
   *
   * `GET /v1/appUserAddress/findDefault` —— 2026-11-02 后端补上了这个接口（之前 404，
   * 期间临时改成拉列表挑 `isDefault`，已换回一次请求）。
   *
   * ⚠️ `showError: false`：还没添加过地址时后端可能返回业务错误码（3005 之类），
   * 那是**正常空态**，不该弹全局错误提示 —— 页面自己显示「＋ 添加地址」。
   */
  findDefault(showLoading = true) {
    return request<AddressItem | null>({
      url: '/v1/appUserAddress/findDefault',
      method: 'GET',
      showLoading,
      showError: false,
    });
  },

  deleteAddress(pkId: string) {
    return request({
      url: `/v1/appUserAddress/deleteById/${pkId}`,
      method: 'POST',
    });
  },

  update(data: SaveAddressParams, showLoading = true) {
    return request({
      url: '/v1/appUserAddress/update',
      method: 'POST',
      data,
      showLoading,
    });
  },

  addressParse(addressText: string) {
    return request<AddressParseResult>({
      url: '/v1/appUserAddress/addressParse',
      method: 'POST',
      data: { addressText },
    });
  },
};
