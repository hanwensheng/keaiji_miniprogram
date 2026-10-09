import Taro from '@tarojs/taro';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';

/** 编辑页路径（本项目的编辑页就是 `editor-new`） */
export const EDITOR_PAGE_PATH = '/pages-sub/editor-new/index';

/**
 * 抽屉「去制作」→ 进入编辑页，把选中的机型 + 磁吸带过去
 * （首页与「我的」页的抽屉是同一个组件、同一个行为，都走这里）
 *
 * TODO: 未登录时先走微信手机号授权（按钮换 openType='getPhoneNumber'：Taro.login 拿 code +
 *       phoneCode 调 userApi.miniProgramLogin，成功后 setToken/setUserInfo 再继续）
 * 进编辑页会**直接调起相册**（`editor-new/index.logic.ts` 的 `useReady`）；从草稿箱进来时不调。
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

/**
 * 草稿箱点一条草稿 → 回编辑页**接着改**
 *
 * 只带 `draftId`：机型 / 磁吸 / 两组图层都在草稿里（编辑页读草稿恢复，见 `index.logic.ts`
 * 的 `draft` 与 `selection` 兜底），不用在这里再拼一遍机型参数。
 */
export function navigateToDraftEditor(draftId: string) {
  Taro.navigateTo({ url: `${EDITOR_PAGE_PATH}?draftId=${encodeURIComponent(draftId)}` });
}

/**
 * 首页「意外退出」弹窗点**重新打开** → 回编辑页接着做
 *
 * 带 `?resume=1`：编辑页据此从**工作快照**（`utils/design-working.ts`）恢复画布 ——
 * 和草稿箱那条路（`draftId`）是两个来源，恢复逻辑共用。
 */
export function navigateToResumeEditor() {
  Taro.navigateTo({ url: `${EDITOR_PAGE_PATH}?resume=1` });
}
