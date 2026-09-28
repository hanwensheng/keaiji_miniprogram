import Taro from '@tarojs/taro';
import { useCallback, useMemo, useState } from 'react';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';

/** 底部工具（初始态全部禁用，等图片流程接上再放开） */
export const EDIT_TOOLS = ['缩放', '旋转', '文字', '描边'];

/** 读取路由参数（发送端 encodeURIComponent，这里容错解码） */
function readRouterParam(key: string): string {
  try {
    const raw = Taro.getCurrentInstance().router?.params?.[key];
    if (!raw) return '';
    return decodeURIComponent(raw);
  } catch {
    return '';
  }
}

/** 底部安全区高度（弹层需要自己垫安全区，BasePage 的安全区只作用于页面内容） */
function getSafeAreaBottom(): number {
  try {
    const info = Taro.getSystemInfoSync();
    if (!info.safeArea) return 0;
    return Math.max(info.screenHeight - info.safeArea.bottom, 0);
  } catch {
    return 0;
  }
}

/**
 * 编辑区（设计区）逻辑
 *
 * TODO: 编辑能力待重做，可参考旧编辑器 `pages-sub/editor` + `pages-sub/editor-crop` 的
 *       图片合成（双路 Canvas）、缩放/旋转/拖拽手势、裁剪状态记忆等实现：
 *       - 工作区要按机型轮廓 + 摄像头开孔做异形裁剪，不是旧的固定矩形
 *       - 选图 → 裁剪 → 预览合成 → 下单
 */
export function useEditorNewLogic() {
  /** 抽屉「去制作」带过来的机型 + 磁吸（等裁剪尺寸模型接上后用来取壳型 / 尺寸） */
  const selection = useMemo<SpecSelection | null>(() => {
    const modelId = readRouterParam('modelId');
    if (!modelId) return null;

    return {
      brandId: readRouterParam('brandId'),
      brandName: readRouterParam('brandName'),
      modelId,
      modelName: readRouterParam('modelName'),
      magnet: readRouterParam('magnet') === 'magnetic' ? 'magnetic' : 'none',
    };
  }, []);

  const safeAreaBottom = useMemo(getSafeAreaBottom, []);

  /**
   * 相册选择弹层：点空白关闭后是初始态（设计图 c1-1）
   * TODO: 调完样式改回 `useState(true)` —— 从抽屉「去制作」进来时应默认展开（设计图 c1-1-1）
   */
  const [sheetVisible, setSheetVisible] = useState(false);

  /** 「上传图片」→ 再次弹出选择弹层 */
  const openSheet = useCallback(() => setSheetVisible(true), []);
  const closeSheet = useCallback(() => setSheetVisible(false), []);

  /** TODO: 拍摄 —— 裁剪/合成流程接上后换成 Taro.chooseMedia({ sourceType: ['camera'] }) */
  const handleCamera = useCallback(() => {
    closeSheet();
    Taro.showToast({ title: '拍摄开发中', icon: 'none' });
  }, [closeSheet]);

  /** TODO: 从手机相册选择 —— 同上，sourceType: ['album'] */
  const handleAlbum = useCallback(() => {
    closeSheet();
    Taro.showToast({ title: '相册开发中', icon: 'none' });
  }, [closeSheet]);

  return {
    selection,
    safeAreaBottom,
    sheetVisible,
    openSheet,
    closeSheet,
    handleCamera,
    handleAlbum,
  };
}
