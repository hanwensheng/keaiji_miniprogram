import { View, Text, WebView } from '@tarojs/components';
import { useModel3dLogic } from './index.logic';
import './index.scss';

/**
 * 360° 全屏 3D 预览（入口：首页右上角 360 图标）
 *
 * 渲染靠**小程序原生 xr-frame 组件**：`components/xr-model-viewer/`（页面 json 里用 `usingComponents`
 * 注册，组件 json 声明 `"renderer": "xr-frame"`）—— 与老项目产品详情页那套一致。
 * 黑色背景、整屏展示模型；**缩放与居中由模型包围盒自动算**（`glb-bounds.ts`），手势拖动 = 绕模型自身中心转。
 *
 * ⚠️ **xr-frame 尺寸双通道（微信官方规范）**：
 * - `width` / `height` 属性传给 `<xr-model-viewer>` **组件宿主标签**（不是传给内部 `<xr-scene>`）：
 *   决定底层 WebGL 画布的**物理像素分辨率**（`CSS 尺寸 × dpr`）。不传会退化成默认 `300×150`（2:1），
 *   硬拉进竖屏容器表现为「模型又窄又糊」。
 * - `style` 的 `width / height`（显式 px）决定组件在页面上的**CSS 显示尺寸**，与 `width/height` 严格同比例。
 *
 * ⚠️ 抗锯齿：组件里 `<xr-asset-post-process asset-id="fxaa" type="fxaa" />` + 相机 `post-process="fxaa"`
 * （只写相机那个属性不声明资源会静默不生效）。
 *
 * ⚠️ 这一页**用小程序原生导航栏**（`index.config.ts` 里 `navigationStyle: 'default'`、黑底白字），
 * 所以**不用 `BasePage`** —— 它内置的是全站那套自定义导航 + 状态栏占位，套上会多出一截 padding。
 */
export default function Model3dPage() {
  const { isHarmonyOS, webviewUrl, modelSrc, tip, stageSize, renderSize, transform } =
    useModel3dLogic();

  if (isHarmonyOS) {
    return <WebView src={webviewUrl} />;
  }

  const ready =
    !!modelSrc &&
    !!transform &&
    stageSize.width > 0 &&
    stageSize.height > 0 &&
    renderSize.width > 0 &&
    renderSize.height > 0;

  return (
    <View className='model-3d-page'>
      <View id='model-3d-stage' className='model-3d-stage'>
        {ready && (
          <>
            {/* @ts-ignore xr-model-viewer 是小程序原生组件（xr-frame renderer） */}
            <xr-model-viewer
              width={renderSize.width}
              height={renderSize.height}
              modelSrc={modelSrc}
              scale={transform.scale}
              position={transform.position}
              style={`width:${stageSize.width}px;height:${stageSize.height}px;display:block;`}
            />
          </>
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
