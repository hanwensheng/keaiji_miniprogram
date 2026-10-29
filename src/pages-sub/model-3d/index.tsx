import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { useModel3dLogic } from './index.logic';
import './index.scss';

/**
 * 超采样倍数：1 = 关；2 = 组件按 2 倍尺寸渲染、外层 View 再缩回 1 倍显示（像素量 ×4，手机上明显更清晰）
 *
 * 背景（2026-10-29）：手机端 `post-process="fxaa"` 生效后锯齿没了，但整体偏糊 —— xr-frame 在小程序里
 * 是按**组件宿主的 CSS 尺寸**渲染的，没暴露设备像素比设置（`xr-scene` 的 width/height 被忽略）。
 * 手机实测 2 倍超采样有效（"手机也高清了"）。
 *
 * ⚠️ **但开发者工具里不行**：模拟器不认外层 View 的 `transform: scale`，原生组件会按 2 倍尺寸直接铺开
 * （表现为"模型特别大"）。所以按 `platform === 'devtools'` 自动关掉 → 电脑上保持 1 倍正常预览，
 * 真机（iOS/Android）才走 2 倍。真机要看效果请用「预览 / 真机调试」。
 */
const isDevtools = (() => {
  try {
    return Taro.getSystemInfoSync().platform === 'devtools';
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
              style='width:100%;height:100%;display:block;'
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
