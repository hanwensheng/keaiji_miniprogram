import { useCallback, useState } from 'react';
import { Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import BasePage from '@/components/base-page';
import DesignStage from '@/components/design-stage';
import { getArtLayout, getModelArt } from '@/components/design-stage/model-art';
import { readDesignPreview } from '@/utils/design-preview';
import './index.scss';

/**
 * 预览页（用户 2026-10-09）
 *
 * - 展示内容 = **背景 + 磁环 + 前景**（按最终效果：背景**不淡化**，编辑时那个 50% 只是参照），
 *   线稿图照旧盖在最上层（透明=可印区、摄像头不透明）
 * - 画布**显示高 540**、上边距 24：内部仍按编辑区那套（`getArtLayout`，高 430）渲染，外面套一层
 *   `transform: scale(540 / 430)` —— 图层变换的 px 全是按 430 算的，重排要逐个换算（位置 / 字号 /
 *   描边宽度都得乘系数，漏一个就偏），等比缩放才是"和编辑区一致"的所见即所得
 * - 底部固定「提交订单」；数据来自编辑页写的跨页快照（`utils/design-preview.ts`），本页只读
 */

/** 画布显示高（用户 2026-10-09 定的规格）；内部渲染高是 `layout.height`（= 430） */
const PREVIEW_HEIGHT = 540;
/** 画布上边距（用户 2026-10-09：margin-top 24） */
const PREVIEW_MARGIN_TOP = 24;

export default function Preview() {
  /**
   * 跨页快照（编辑页点 ✓ 时写的）。
   * 只在挂载时读一次就够：本页是 `navigateTo` **新开**的实例（从编辑页每次进来都是新实例）。
   */
  const [data] = useState(() => readDesignPreview());

  /** 机型线稿图 + 画布尺寸（高 430，宽/圆角按线稿图比例） */
  const art = getModelArt(data?.modelId);
  const layout = getArtLayout(art);
  /** 等比放大比：编辑区的 430 → 预览的 540 */
  const stageScale = PREVIEW_HEIGHT / layout.height;

  const handleSubmit = useCallback(() => {
    // TODO(下单)：提交订单还没接（要先把设计数据上传 / 后端合成），先占位提示
    Taro.showToast({ title: '提交订单开发中', icon: 'none' });
  }, []);

  const bottomBar = (
    <View className='preview-bottom'>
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
    <BasePage navTitle='预览' bottomBarComponent={bottomBar} safeAreaBackgroundColor='#F2F2F2'>
      {/* 展示区：固定显示高 540 + 上边距 24；里面是「编辑区原尺寸」再整体等比放大 */}
      <View
        className='preview-stage'
        style={{ height: `${PREVIEW_HEIGHT}px`, marginTop: `${PREVIEW_MARGIN_TOP}px` }}
      >
        <View className='preview-stage-scale' style={{ transform: `scale(${stageScale})` }}>
          <DesignStage
            artSrc={art.src}
            layout={layout}
            groups={[
              // 背景层：**不淡化**（编辑时的 50% 参照只服务编辑）
              { layers: data.bg, readonly: true },
              { layers: data.fg, readonly: true },
            ]}
            // 有磁吸就叠磁环线稿（夹在两组之间，组件内部按"第 1、2 组之间"处理）
            ringSrc={data.magnet === 'magnetic' ? art.ringSrc : undefined}
          />
        </View>
      </View>
    </BasePage>
  );
}
