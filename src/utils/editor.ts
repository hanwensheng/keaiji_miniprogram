import Taro from '@tarojs/taro';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';

/** 编辑页路径（暂时指向新编辑器占位页，等它做完、旧 editor 删掉后会改回 `/pages-sub/editor/index`） */
export const EDITOR_PAGE_PATH = '/pages-sub/editor-new/index';

/**
 * 抽屉「去制作」→ 进入编辑页，把选中的机型 + 磁吸带过去
 * （首页与「我的」页的抽屉是同一个组件、同一个行为，都走这里）
 *
 * TODO: 未登录时先走微信手机号授权（按钮换 openType='getPhoneNumber'：Taro.login 拿 code +
 *       phoneCode 调 userApi.miniProgramLogin，成功后 setToken/setUserInfo 再继续）
 * TODO: 新编辑器做好后，进页面直接调起相册选择图片
 */
export function navigateToEditor(selection: SpecSelection) {
  // 名字类字段要编码：机型名可能带空格、加号
  const params = [
    `brandId=${encodeURIComponent(selection.brandId)}`,
    `brandName=${encodeURIComponent(selection.brandName)}`,
    `modelId=${encodeURIComponent(selection.modelId)}`,
    `modelName=${encodeURIComponent(selection.modelName)}`,
    `magnet=${selection.magnet}`,
  ].join('&');

  Taro.navigateTo({ url: `${EDITOR_PAGE_PATH}?${params}` });
}
