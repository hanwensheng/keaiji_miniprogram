import { request } from '../request';

/**
 * DIY 编辑器字体（`bizFont`）
 *
 * 用户 2026-10-30 给的接口：`POST /v1/bizFont/findAllBySearch`，请求 `{ pageNum: 0, pageSize: 0 }`
 * = 不分页、全量返回（字体量级小，和品牌 / 型号同一套分页约定）。
 *
 * 字段口径（同 App `api/modules/catalog.ts` 的 `BizFontBeanVO`）：
 * - `fontName` = 字体简称（列表文案首选）、`fontFullName` = 全称（兜底文案）
 * - `fontImg` = 字体名缩略图（列表里直接当"字体名"显示，避免下载全部字体）
 * - `fontLink` = 字体文件（ttf / otf）地址，`wx.loadFontFace` 只吃 **https**
 * - `isSupportModify` = 是否支持改字重（弹层里的字重刻度是否可点）
 */
export interface BizFont {
  pkId: number | string;
  /** 字体简称 */
  fontName: string;
  /** 字体全称 */
  fontFullName?: string;
  /** 字体名缩略图（列表展示用） */
  fontImg?: string;
  /** 字体文件下载链接（ttf / otf） */
  fontLink: string;
  /** 排序（值越小越靠前） */
  sortNum?: number | string;
  /** 是否支持修改字体粗细（布尔 / 0|1 / "true" 都兼容） */
  isSupportModify?: boolean | number | string;
  gmtCreate?: string;
  gmtModified?: string;
}

export const fontApi = {
  /**
   * 全量字体列表（`/v1/bizFont/findAllBySearch`）
   *
   * ⚠️ 静默请求：进编辑页就预取，失败不弹 toast（字体视图里自己给"加载失败，点击重试"）。
   */
  getList() {
    return request<BizFont[]>({
      url: '/v1/bizFont/findAllBySearch',
      method: 'POST',
      data: { pageNum: 0, pageSize: 0 },
      showLoading: false,
      showError: false,
    });
  },
};
