import { View } from '@tarojs/components';
import DesignStage from '@/components/design-stage';
import { buildDesignStageProps } from '@/utils/design-preview';
import type { DesignPreviewData } from '@/utils/design-preview';
import './index.scss';

/**
 * 缩略图的缩放比（**用户 2026-10-09 指定 0.15**）
 *
 * 画布（`getArtLayout`，高 430）乘它 ≈ 31×65，放进 80×80 的方框里居中不裁。
 */
const THUMB_SCALE = 0.15;

/**
 * 设计缩略图：把整块设计（背景 + 磁环 + 前景 + 线稿图）缩进方框里
 *
 * 用共享组件 `DesignStage` **实时渲染**（不依赖后端合成），所以和预览页所见一致。
 *
 * ⚠️ **只出「缩放后的画布」，不带外框** —— 框（80×80 + 圆角 + 底色）由调用方给
 * （确认订单页：商品卡 `.oc-thumb`、支付成功弹窗 `.pay-success-image`；草稿箱：`.draft-thumb`），
 * 所以三处的大小、底色天然一致。
 */
export default function DesignThumb({ design }: { design: DesignPreviewData }) {
  return (
    <View className='design-thumb-scale' style={{ transform: `scale(${THUMB_SCALE})` }}>
      <DesignStage {...buildDesignStageProps(design)} />
    </View>
  );
}
