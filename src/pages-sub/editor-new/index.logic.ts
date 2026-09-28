import Taro, { useReady } from '@tarojs/taro';
import { useCallback, useMemo } from 'react';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';

/** 底部工具（初始态全部禁用，等图片流程接上再放开） */
export const EDIT_TOOLS = ['缩放', '旋转', '文字', '描边'];

/**
 * 是否进页面就自动唤起选图（设计图 c1-1-1 的状态）
 * TODO: 用户 2026-09-28 要求「弹层先默认关闭，我要调样式」→ 调完样式改回 `true`
 */
const AUTO_OPEN_PICKER = false;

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

  /**
   * 选图：直接用微信原生 `chooseMedia`（同时给 album + camera，微信自己会弹
   * 「拍摄 / 从手机相册选择 / 取消」面板，即设计图 c1-1-1，不需要自定义弹层）
   *
   * 与旧编辑器 `pages-sub/editor` 的 `handleChooseImage` 一致：用 chooseMedia 而不是 chooseImage，
   * 避免 Android 系统相机拍照后多一次二次确认页。
   *
   * TODO: 拿到 tempFilePath 后跳裁剪页；裁剪工作区要按机型异形轮廓重做（旧实现见 editor-crop）
   */
  const handleChooseImage = useCallback(() => {
    Taro.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['original'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const imageUrl = res.tempFiles?.[0]?.tempFilePath;
        if (!imageUrl) return;
        console.log('[editor-new] 已选图片:', imageUrl);
        Taro.showToast({ title: '裁剪流程开发中', icon: 'none' });
      },
      // 用户取消（点空白/取消）时静默返回初始态，无需处理
      fail: () => {},
    });
  }, []);

  /** 进页面自动唤起选图（对应设计图 c1-1-1，当前被调试开关关掉） */
  useReady(() => {
    if (AUTO_OPEN_PICKER) handleChooseImage();
  });

  return { selection, handleChooseImage };
}
