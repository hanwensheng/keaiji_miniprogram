import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { useModel3dLogic } from './index.logic';
import './index.scss';

/**
 * 超采样倍数：真机 **2**（像素量 ×4，明显更清晰）、开发者工具 **1**
 *
 * 原理：外层 View 按 `stageSize × 2` 显式 px 铺开，`xr-model-viewer` 也跟着铺满
 * （它的宿主尺寸 = 2 倍），xr-frame 就按 **2 倍像素**渲染，最后用 `transform: scale(0.5)` 缩回。
 *
 * ⚠️ **模拟器不认原生组件的 `transform: scale`**（会按 2 倍尺寸直接铺开、显得特别大）
 * → 按 `platform === 'devtools'` 自动关掉，**真机要看效果请用「预览 / 真机调试」**。
 *
 * ⚠️ 2026-11-05 定位「模型又窄又糊」时曾把它固定成 1，但那次真正的病因是
 * `xr-scene` 的写法（被 `view` 包住 + 传了物理像素宽高，见 `components/xr-model-viewer/index.wxml`）。
 * 结构改对后 2 倍超采样可以正常用；**如果真机又出现「只显示一部分」**，说明该机型不认
 * `transform: scale`，把这里改回 `1` 即可（其余代码不用动）。
 */
const isDevtools = (() => {
  try {
    return Taro.getDeviceInfo().platform === 'devtools';
  } catch {
    return false;
  }
})();

const SUPERSAMPLE = isDevtools ? 1 : 2;

/**
 * 360° 全屏 3D 预览（入口：首页右上角 360 图标）
 *
 * 渲染靠**小程序原生 xr-frame 组件**：`components/xr-model-viewer/`（页面 json 里用 `usingComponents`
 * 注册，组件 json 声明 `"renderer": "xr-frame"`）—— 与老项目产品详情页那套一致。
 * 黑色背景、整屏展示模型；**缩放与居中由模型包围盒自动算**（`glb-bounds.ts`），手势拖动 = 绕模型自身中心转。
 *
 * ⚠️ 抗锯齿：组件里 `<xr-asset-post-process asset-id="fxaa" type="fxaa" />` + 相机 `post-process="fxaa"`
 * （只写相机那个属性不声明资源会静默不生效）。
 *
 * ⚠️ 这一页**用小程序原生导航栏**（`index.config.ts` 里 `navigationStyle: 'default'`、黑底白字），
 * 所以**不用 `BasePage`** —— 它内置的是全站那套自定义导航 + 状态栏占位，套上会多出一截 padding。
 */
export default function Model3dPage() {
  const { modelSrc, tip, stageSize, renderSize, transform } = useModel3dLogic();
  const ready =
    !!modelSrc &&
    !!transform &&
    stageSize.width > 0 &&
    stageSize.height > 0 &&
    renderSize.width > 0 &&
    renderSize.height > 0;

  const scaled = { width: stageSize.width * SUPERSAMPLE, height: stageSize.height * SUPERSAMPLE };

  return (
    <View className='model-3d-page'>
      <View id='model-3d-stage' className='model-3d-stage'>
        {ready && (
          <View
            className='model-3d-supersample'
            style={{
              width: `${scaled.width}px`,
              height: `${scaled.height}px`,
              transform: `scale(${1 / SUPERSAMPLE})`,
              transformOrigin: '0 0',
            }}
          >
            {/* @ts-ignore xr-model-viewer 是小程序原生组件（xr-frame renderer） */}
            <xr-model-viewer
              modelSrc={modelSrc}
              scale={transform.scale}
              position={transform.position}
              renderWidth={renderSize.width}
              renderHeight={renderSize.height}
              /**
               * ⚠️ 必须给**显式 px**，不能用 `width:100%;height:100%`（2026-11-05 踩到）：
               * 自定义组件的宿主高度靠百分比时拿不到确定高度 → `xr-scene` 按默认小尺寸渲染再被拉伸，
               * 表现就是「模型又窄又糊」。老项目 `product-details` 一直是传 px，所以那边正常。
               */
              style={`width:${scaled.width}px;height:${scaled.height}px;display:block;`}
            />
          </View>
        )}
        {/* 等接口 / 读包围盒 / 量尺寸这段空档，先给一个小白圈（组件挂上之前的 loading） */}
        {!ready && !tip && (
          <View className='model-3d-loading'>
            <View className='model-3d-loading-ring' />
          </View>
        )}
        {!!tip && <Text className='model-3d-tip'>{tip}</Text>}
      </View>
    </View>
  );
}
