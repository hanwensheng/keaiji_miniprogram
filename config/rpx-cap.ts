/**
 * 小程序尺寸"按屏幕自适应"插件（weapp 专用，注册在 `config/index.ts` 的 `mini.webpackChain`）
 *
 * ## 为什么需要
 *
 * 小程序的 `rpx` = `windowWidth / 750`，**只跟屏宽走**（微信没给开关，Taro 的 `postcss-pxtransform`
 * 也只有 `designWidth` / `deviceRatio`）。于是：
 * 1. 宽 600 的折叠屏展开态 / 平板：375 设计稿被整体放大 1.6 倍 —— 字、按钮、行高全变"傻大"；
 * 2. **屏高相同、屏宽不同**：所有尺寸（含高度、字号、行高）都跟着宽度变，同一个屏高能装下的内容就不同；
 * 3. 宽而矮的机器（440×707）：占屏高 88% 的浮层被放大到比屏幕还高。
 *
 * ## 做法
 *
 * 产物里每一条带 `rpx` 的声明，**追加一条"三选一"的同属性声明**（原声明保留在前面当兜底）：
 *
 * ```css
 * height: 1428rpx;                                                        // 原样（窄屏 / 老引擎走这条）
 * height: min(1428rpx, 818.72px, calc(100vh * 714 / 812));                 // 取最受限的那个
 * ```
 *
 * 三个候选 = 三条约束，取最小（负值取最大，见 `scaleRpxValue`）：
 * - `N rpx`：现状（按屏宽等比）；
 * - `N×430/750 px`：**宽度封顶**，屏宽 > 430 不再放大；
 * - `calc(100vh × N / 812)`：**高度等比**，等于把设计稿当成 375×812 的画布做 contain。
 *
 * 结果：
 * - 375×812 / 390×844 / 402×874 / 430×932 这些手机：仍取 rpx，**和现在逐像素一致**（零回归）；
 * - 440×707、iPhone SE(375×667)：按屏高缩到 0.87 / 0.82，内容不再溢出，**同高不同宽渲染一致**；
 * - 600+ 宽 / 平板：宽度封顶 + 高度等比，不再"傻大"。
 * - `min()` / `max()` 或其中的 `rpx` 万一不被支持（老 iOS），第二条被丢弃、自动退回第一条（= 现在的行为），
 *   **不会出现"尺寸丢失"** —— 这是保留原声明的唯一目的，别删。
 *
 * 构建层做的好处：一处生效，Tailwind 产物（`app-origin.wxss`）、NutUI、以后新写的页面/组件全覆盖，
 * 业务代码不用写任何特殊单位（照常写设计稿 px）。
 *
 * ⚠️ 唯一覆盖不到的是 **JS 里手写的 `xxrpx` 内联样式**（不走 wxss 产物）：目前只有
 * `components/base-nav-bar` 的标题字号一处，已在那里按同一口径自己封顶。
 */

/** 设计基准宽度，与 `config/index.ts` 的 `designWidth` 一致 */
const DESIGN_WIDTH = 375;
/**
 * 封顶宽度（CSS px）：屏宽 ≤ 这个值时保持 rpx 原样缩放；更宽（折叠屏展开 / 平板）就不再放大。
 * 取 430 = 目前在售最宽的手机（iPhone Pro Max 一类），也就是"手机范围内保持原设计观感"。
 */
const MAX_DESIGN_WIDTH = 430;
/** 1rpx 最多允许换算成多少 CSS px（750 = 1rpx 的基准分母） */
const PX_PER_RPX_CAP = MAX_DESIGN_WIDTH / 750;
/**
 * 设计稿高度：和 `DESIGN_WIDTH` 一起构成"设计画布 375×812"。
 *
 * 用它做**高度方向**的约束：每个尺寸最多只能按 `屏高 / 812` 放大/缩小。
 * 这样"屏高相同、屏宽不同"的两台机器渲染完全一致（多出来的宽度只是横向留白），
 * 宽而矮的机器（440×707、iPhone SE）也不会因为按宽度放大而把内容顶出屏幕。
 *
 * ⚠️ 调它 = 调"多矮的屏开始整体缩小"：812 = 严格按设计画布等比（667 高的 SE 会缩到 0.82）；
 * 想少缩一点就调小（750 → SE 0.89），但调太小小屏又会开始溢出。
 */
const DESIGN_HEIGHT = 812;
/** 375 设计稿下 1 设计 px = 2rpx（`designWidth` / `deviceRatio` 决定的，别改） */
const RPX_PER_DESIGN_PX = 2;

const RPX_UNIT_RE = /(-?\d*\.?\d+)rpx/g;
const ALREADY_CAPPED_RE = /(?:min|max)\([^()]*rpx/i;

/**
 * 把一条声明值里的每个 `N rpx` 换成三选一的表达式；没有 rpx 返回 null
 *
 * 三个候选（取"最受限"的那个）：
 * ① `N rpx` —— 现在的行为（按屏宽等比放大）
 * ② `N×封顶系数 px` —— 宽度封顶（屏宽 > 430 不再放大）
 * ③ `calc(100vh × 设计px / 812)` —— 高度方向（矮屏整体缩小，同高不同宽渲染一致）
 *
 * ⚠️ 负值（负 margin / 偏移）必须用 `max()`：我们要的是"缩放系数最小"的那份，
 * 对负数来说那是**绝对值最小**的，用 `min()` 会取到绝对值最大的、方向直接反掉。
 */
function scaleRpxValue(value: string): string | null {
  let changed = false;
  const next = value.replace(RPX_UNIT_RE, (raw: string, num: string) => {
    const n = Number(num);
    if (!n) return raw;
    changed = true;
    const widthCap = `${Number((n * PX_PER_RPX_CAP).toFixed(2))}px`;
    // 1px 级的细线（设计稿 < 1px，即 2rpx 以下）不参与高度缩放：缩到 0.8px 在 iOS 上会明显变淡/断线，
    // 这类值本来就只影响观感不影响布局
    const fn = n < 0 ? 'max' : 'min';
    // 2rpx = 设计稿 1px（细线的最小常用值）：不参与高度缩放，只做宽度封顶
    if (Math.abs(n) <= 2) {
      return `${fn}(${raw}, ${widthCap})`;
    }
    const heightCap = `calc(100vh * ${n / RPX_PER_DESIGN_PX} / ${DESIGN_HEIGHT})`;
    return `${fn}(${raw}, ${widthCap}, ${heightCap})`;
  });
  return changed ? next : null;
}

export class WeappRpxCapPlugin {
  // webpack 的 compiler 类型在 config 里是 any（不引 webpack 类型依赖）
  apply(compiler: any) {
    const { Compilation, sources } = compiler.webpack;
    // 懒加载：只在编译期用到
    const postcss = require('postcss');

    compiler.hooks.compilation.tap('WeappRpxCapPlugin', (compilation: any) => {
      compilation.hooks.processAssets.tapPromise(
        {
          name: 'WeappRpxCapPlugin',
          // ⚠️ 必须晚于 `weapp-tailwindcss`（它用 SUMMARIZE 阶段改写 wxss 里的类名 / rem→rpx），
          // REPORT 是最后一个阶段，拿到的是最终文本
          stage: Compilation.PROCESS_ASSETS_STAGE_REPORT,
        },
        async (assets: Record<string, any>) => {
          for (const name of Object.keys(assets)) {
            if (!name.endsWith('.wxss')) continue;
            const raw: string = assets[name].source().toString();
            if (!raw.includes('rpx')) continue;

            const result = await postcss([
              {
                postcssPlugin: 'weapp-rpx-cap',
                Declaration(decl: any) {
                  // 已经包过就不再套（watch 重叠重建 / 二次进入时防叠加）
                  if (ALREADY_CAPPED_RE.test(decl.value)) return;
                  const capped = scaleRpxValue(decl.value);
                  if (!capped) return;
                  decl.cloneAfter({ value: capped });
                },
              },
            ]).process(raw, { from: undefined });

            compilation.updateAsset(name, new sources.RawSource(result.css));
          }
        },
      );
    });
  }
}

export default WeappRpxCapPlugin;
