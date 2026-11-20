import { useCallback, useState } from 'react';
import { Image, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import BasePage from '@/components/base-page';
import ConfirmDialog from '@/components/confirm-dialog';
import DesignStage from '@/components/design-stage';
import IconBlackHint from '@/assets/svgs/icon_black_hint.svg';
import { EMPTY_ART, getArtLayout } from '@/components/design-stage/model-art';
import { buildDesignStageProps, readDesignPreview } from '@/utils/design-preview';
import { UI_SCALE } from '@/utils/ui-scale';
import './index.scss';

/**
 * 预览页（用户 2026-10-09，2026-10-30 调整画布高度）
 *
 * - 展示内容 = **背景 + 磁环 + 前景**（按最终效果：背景**不淡化**，编辑时那个 50% 只是参照），
 *   线稿图照旧盖在最上层（透明=可印区、摄像头不透明）
 * - 画布**显示高 520**、上边距 24：内部仍按编辑区那套（`getArtLayout`，高 430）渲染，外面套一层
 *   `transform: scale()` —— 图层变换的 px 全是按 430 算的，重排要逐个换算（位置 / 字号 /
 *   描边宽度都得乘系数，漏一个就偏），等比缩放才是"和编辑区一致"的所见即所得
 * - 底部固定「提交订单」；数据来自编辑页写的跨页快照（`utils/design-preview.ts`），本页只读
 */

/** 画布显示高（设计稿 px，用户 2026-10-30 从 540 改成 520）；内部渲染高是 `layout.height`（= 430） */
const PREVIEW_HEIGHT = 520;
/** 确认订单页路径（点「提交订单」跳过去；那边自己去读同一份 `designPreview` 快照） */
const ORDER_CONFIRM_PAGE_URL = '/pages-sub/order-confirm-new/index';

export default function Preview() {
  /**
   * 跨页快照（编辑页点 ✓ 时写的）。
   * 只在挂载时读一次就够：本页是 `navigateTo` **新开**的实例（从编辑页每次进来都是新实例）。
   */
  const [data] = useState(() => readDesignPreview());

  /** 「图片版权免责声明」弹窗（点画布下方那行提示弹出） */
  const [hintVisible, setHintVisible] = useState(false);

  /** 机型素材 + 画布尺寸（高 430，宽/圆角按线稿图比例）：编辑页写进快照的那份 */
  const art = data?.art ?? EMPTY_ART;
  const layout = getArtLayout(art);
  /**
   * 画布缩放 = `520/430`（编辑区 430 → 预览 520）× **整页缩放比 `UI_SCALE`**
   *
   * 第一性原理（用户 2026-11-20）：画布内部是固定的 430 设计 px，而页面其它元素都按 rpx 缩放。
   * 让画布乘上同一个 `UI_SCALE` 后，画布与页面严格同比例 ——
   * - 首帧就是最终尺寸：**零测量、零跳变**（之前靠量可用高度，必然"先大后小"或"先小后大"）；
   * - 整页高度 = `(520 + 底栏 96) × UI_SCALE + 导航栏`，而 `UI_SCALE` 已含 `屏高/812` 封顶
   *   → 任何机型都装得下，剩下的空间由 `.preview-stage` 的 auto margin 上下均分。
   */
  const stageScale = layout.height > 0 ? (PREVIEW_HEIGHT / layout.height) * UI_SCALE : 1;

  const handleSubmit = useCallback(() => {
    // 设计快照（`designPreview`）是编辑页点 ✓ 时就写好的，确认订单页自己再去读，这里不用带参数
    Taro.navigateTo({ url: ORDER_CONFIRM_PAGE_URL });
  }, []);

  /**
   * 底部固定区 = 版权提示 + 24px + 「提交订单」按钮
   *
   * ⚠️ 提示行**放在底栏里**（用户 2026-10-30）：原来是画布下方的普通流元素
   * （`margin-top: 28px`），长屏手机上会离画布很远、看着怪；放进底栏后它永远在按钮上方 24px，
   * 也不会在小屏上被固定底栏盖住。
   */
  const bottomBar = (
    <View className='preview-bottom'>
      <View className='preview-hint' onClick={() => setHintVisible(true)}>
        <Image className='preview-hint-icon' src={IconBlackHint} />
        <Text className='preview-hint-text'>图片版权免责声明</Text>
      </View>
      <View className='preview-submit' onClick={handleSubmit}>
        <Text>提交订单</Text>
      </View>
    </View>
  );

  // 快照丢了（理论上进不来：入口只有编辑页的 ✓）：给一句话，用户从导航栏返回即可
  if (!data) {
    return (
      <BasePage navTitle='预览'>
        <View className='preview-empty'>
          <Text className='preview-empty-text'>设计数据已失效，请返回编辑页重新进入预览</Text>
        </View>
      </BasePage>
    );
  }

  return (
    // ⚠️ 不传 `bottomBarHeight`：底栏内部尺寸走 scss 的设计稿 px（会被转成 rpx、随屏宽缩放），
    // 而 `bottomBarHeight` 是内联 px（不缩放），传死值在宽屏上会少留几像素 → 交给 `BasePage` 自动测量
    <BasePage navTitle='预览' bottomBarComponent={bottomBar} safeAreaBackgroundColor='#F2F2F2'>
      {/* 展示区：盒子高度 = 画布高度（`520 × UI_SCALE`，内联给，与画布缩放同一口径）。
          外层是**缩放后的布局盒**，内层才是 430 的画布坐标系 + `transform: scale()` —— 两层尺寸一致，
          所以不会溢出到导航栏或底栏，也不需要任何运行时测量；剩余空间由 `margin: auto 0` 上下均分。 */}
      <View className='preview-stage' style={{ height: `${PREVIEW_HEIGHT * UI_SCALE}px` }}>
        <View
          style={{
            width: `${layout.width * stageScale}px`,
            height: `${layout.height * stageScale}px`,
          }}
        >
          <View
            className='preview-stage-scale'
            style={{
              width: `${layout.width}px`,
              height: `${layout.height}px`,
              transform: `scale(${stageScale})`,
            }}
          >
            {/* 组装口径（背景组 → 磁环 → 前景组）见 `buildDesignStageProps`，确认订单页的商品缩略图共用 */}
            <DesignStage {...buildDesignStageProps(data)} />
          </View>
        </View>
      </View>

      {/* 只读告知型（用户 2026-10-10）：没有左按钮、也没有右上角 ✕ → 唯一出口是右侧那个黑色按钮 */}
      <ConfirmDialog
        visible={hintVisible}
        title='图片版权免责声明'
        content='您上传的图片需拥有版权/肖像授权，不得上传侵权图片、IP素材、他人肖像，因图片侵权产生的全部责任由上传人承担。'
        showCancel={false}
        showClose={false}
        confirmText='我知道了'
        onClose={() => setHintVisible(false)}
        onConfirm={() => setHintVisible(false)}
      />
    </BasePage>
  );
}
