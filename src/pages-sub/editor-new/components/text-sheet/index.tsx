import { View, Text, Image, ScrollView } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import Taro from '@tarojs/taro';
import { useCallback, useEffect, useRef, useState } from 'react';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import IconColorY from '@/assets/edit/icon_color_y.svg';
import ColorPickerIcon from '@/assets/images/color-picker.png';

import {
  TEXT_COLOR_PRESETS,
  TEXT_FONT_PRESETS,
  TEXT_WEIGHT_DEFAULT,
  TEXT_WEIGHT_OPTIONS,
} from '../../index.logic';
import type { TextSheetMode } from '../../index.logic';

import './index.scss';

/** 弹层里可编辑的三项（草稿；点 ✓ 才写回图层） */
export interface TextSheetValue {
  color: string;
  fontPresetKey: string;
  fontWeight: number;
}

/**
 * 弹层内的草稿 = 可编辑的三项 + `customColor`
 *
 * `customColor` 是**草稿级**的（不写进图层，和 app 一样）：
 * - 打开时按"图层当前的色不在 6 个预设里"推导（等于当前色）；
 * - 在色板里选完色 → color 与 customColor 一起更新，所以之后点预设**这一块不会消失**；
 * - 关闭时随草稿一起丢掉 → 再打开重新推导：
 *   确认的是自定义色 → 它还在；确认的是预设色 → 它就不出现了。
 */
type TextSheetDraft = TextSheetValue & { customColor?: string };

/** 色值是否属于预设（大小写不敏感） */
const isPresetColor = (color: string) =>
  TEXT_COLOR_PRESETS.some((item) => item.toUpperCase() === color.toUpperCase());

interface TextSheetProps {
  visible: boolean;
  /** 从右侧面板打开哪个一级视图（'font' 字体 / 'style' 样式；色板是样式里的二级视图） */
  openMode: TextSheetMode;
  /** 打开时的初值（= 当前文字图层的值） */
  value: TextSheetValue;
  /** X / 点遮罩：取消，不写回 */
  onClose: () => void;
  /** ✓：写回并关闭 */
  onConfirm: (value: TextSheetValue) => void;
}

/** 三个可拖区域（触摸位置要换算成比例，所以得先量出它们的位置尺寸） */
const WEIGHT_TRACK_ID = 'text-sheet-weight-track';
const COLOR_AREA_ID = 'text-sheet-color-area';
const HUE_TRACK_ID = 'text-sheet-hue-track';

type Rect = { left: number; top: number; width: number; height: number };

/** 字重圆点尺寸（按档位递增：6 / 8 / 10 / 12 / 14） */
const WEIGHT_DOT_SIZES = [6, 8, 10, 12, 14];
/** 选中档位的圆点固定这么大（白底 + 2px #222 边框，比本体更醒目） */
const WEIGHT_DOT_ACTIVE_SIZE = 14;

/**
 * 第 index 个档位在刻度条上的百分比位置
 * 首档 0%、末档 100% —— 让首尾两个圆点正好压住那条线的两端（用户要的"堵上"）
 */
const weightStopPercent = (index: number) =>
  (index / Math.max(TEXT_WEIGHT_OPTIONS.length - 1, 1)) * 100;

export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const toHex = (value: number) => Math.round(value).toString(16).padStart(2, '0').toUpperCase();

/** #RRGGBB → { r, g, b }（只在本文件内部用：hexToHsv / needLightCheck 等） */
const parseRgb = (hex: string) => {
  const raw = hex.replace('#', '');
  return {
    r: parseInt(raw.slice(0, 2), 16) || 0,
    g: parseInt(raw.slice(2, 4), 16) || 0,
    b: parseInt(raw.slice(4, 6), 16) || 0,
  };
};

/** #RRGGBB → { hue: 0~360, saturation: 0~1, value: 0~1 } */
export const hexToHsv = (hex: string) => {
  const { r, g, b } = parseRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const diff = max - min;
  let hue = 0;
  if (diff) {
    if (max === rn) hue = ((gn - bn) / diff) % 6;
    else if (max === gn) hue = (bn - rn) / diff + 2;
    else hue = (rn - gn) / diff + 4;
  }
  return {
    hue: (hue * 60 + 360) % 360,
    saturation: max ? diff / max : 0,
    value: max,
  };
};

/** { hue, saturation, value } → #RRGGBB */
export const hsvToHex = ({
  hue,
  saturation,
  value,
}: {
  hue: number;
  saturation: number;
  value: number;
}) => {
  const c = value * saturation;
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const m = value - c;
  const rgb =
    h < 1
      ? [c, x, 0]
      : h < 2
        ? [x, c, 0]
        : h < 3
          ? [0, c, x]
          : h < 4
            ? [0, x, c]
            : h < 5
              ? [x, 0, c]
              : [c, 0, x];
  return `#${rgb.map((item) => toHex((item + m) * 255)).join('')}`;
};

/** 相对亮度（和 app 的 `getTextCheckmarkColor` 同一套加权：299 / 587 / 114） */
const luminanceOf = (hex: string) => {
  const { r, g, b } = parseRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000;
};

/**
 * 对勾要不要反成白色
 * 对勾图片本身是黑的（`icon_color_y.svg`，fill=black），底色太暗时黑勾看不见 ——
 * app 也是同一条规则（亮度 < 96 用白勾），这里静态 SVG 改不了色，用 filter: invert 达到同样效果
 */
export const needLightCheck = (hex: string) => luminanceOf(hex) < 96;

/**
 * 文字弹层：字体 / 样式 / 色板
 *
 * 三个视图共用一套壳（标题 + 底部 X / ✓）：
 * - **字体**：字体名图片横向滚动选择 + 字重刻度（5 档）
 * - **样式**：颜色（自定义色板 + 6 个预设色）
 * - **色板**：亮度饱和度方块 + 色相条（点样式里的「自定义」进来）
 * 点 X 丢弃草稿、点 ✓ 写回图层；色板里的 ✓ 只是并回样式草稿并返回，不关闭整个弹层。
 *
 * 尺寸与交互参考设计图 + app 的 `text-font-editor-sheet` / `text-color-editor-sheet`；
 * 字号按用户要求**不做**（文字靠缩放手柄调大小）。
 */
export default function TextSheet({
  visible,
  openMode,
  value,
  onClose,
  onConfirm,
}: TextSheetProps) {
  /** 当前视图：字体 / 样式 / 色板 */
  const [mode, setMode] = useState<TextSheetMode | 'color'>(openMode);
  /** 草稿：X = 丢弃，✓ = 写回（customColor 只活在草稿里，见 TextSheetDraft 注释） */
  const [draft, setDraft] = useState<TextSheetDraft>(value);
  /** 色板的 hsv（拖动中独立维护，✓ 时才并回草稿） */
  const [picker, setPicker] = useState(() => hexToHsv(value.color));

  /**
   * 打开那一瞬间重置视图 + 草稿
   *
   * ⚠️ **必须写在渲染期（"props 变化时就地调整 state"，React 官方模式），不能放进 `useEffect`**：
   * effect 在 paint 之后才跑，弹层打开的首帧会先按**上一次**的 `mode` / `draft` / `picker` 渲染出来，
   * 下一帧才跳到该显示的视图 —— 表现就是"在字体/样式/描边之间切换时，前一个抽屉的内容闪一下"
   * （2026-10-08 用户报的）。渲染期 setState 会让 React 立刻用新值重渲染，**中间态不会提交到屏幕**。
   * ⚠️ 只在 `visible` 由 false 变 true 那一次重置（不能每次 render 都重置，否则拖到一半会被冲掉）。
   */
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setMode(openMode);
      // 打开时按"图层当前的色不在预设里"推导自定义色（和 app 的 openColor 一致）
      setDraft({ ...value, customColor: isPresetColor(value.color) ? undefined : value.color });
      setPicker(hexToHsv(value.color));
    }
  }

  /**
   * 量三个可拖区域的位置尺寸（视图切换后要重新量）
   *
   * 量两次：30ms（DOM 已经出来）+ 400ms。**第二次是必须的** —— 弹层是带动画滑上来的，
   * 30ms 时量到的 top 还在动画途中，色板/色相条按它换算会把落点算歪。
   * 宽高不受动画影响，只有 left/top 需要等动画结束。
   */
  const rectRef = useRef<Record<string, Rect | null>>({});
  useEffect(() => {
    if (!visible) return;
    const measure = () => {
      const query = Taro.createSelectorQuery();
      [WEIGHT_TRACK_ID, COLOR_AREA_ID, HUE_TRACK_ID].forEach((id) => {
        query.select(`#${id}`).boundingClientRect();
      });
      query.exec((res: any[]) => {
        rectRef.current = {
          [WEIGHT_TRACK_ID]: res?.[0] || null,
          [COLOR_AREA_ID]: res?.[1] || null,
          [HUE_TRACK_ID]: res?.[2] || null,
        };
      });
    };
    const early = setTimeout(measure, 30);
    const settled = setTimeout(measure, 400);
    return () => {
      clearTimeout(early);
      clearTimeout(settled);
    };
  }, [visible, mode]);

  /** 当前字重对应的档位下标（值不在档位里时回落到默认档「正常」） */
  const matchWeightIndex = TEXT_WEIGHT_OPTIONS.findIndex(
    (item) => item.weight === draft.fontWeight,
  );
  const activeWeightIndex =
    matchWeightIndex >= 0
      ? matchWeightIndex
      : TEXT_WEIGHT_OPTIONS.findIndex((item) => item.weight === TEXT_WEIGHT_DEFAULT);

  /** 字重：点/拖刻度条 → 最近的那一档 */
  const handleWeightTouch = useCallback((e: any) => {
    const rect = rectRef.current[WEIGHT_TRACK_ID];
    const touch = e.touches?.[0];
    if (!rect?.width || !touch) return;
    const ratio = clamp01(((touch.clientX || touch.x) - rect.left) / rect.width);
    const index = Math.round(ratio * (TEXT_WEIGHT_OPTIONS.length - 1));
    setDraft((prev) => ({ ...prev, fontWeight: TEXT_WEIGHT_OPTIONS[index].weight }));
  }, []);

  /** 色板：亮度 + 饱和度（横轴 = 饱和度，纵轴 = 亮度反向） */
  const handleColorTouch = useCallback((e: any) => {
    const rect = rectRef.current[COLOR_AREA_ID];
    const touch = e.touches?.[0];
    if (!rect?.width || !rect?.height || !touch) return;
    const saturation = clamp01(((touch.clientX || touch.x) - rect.left) / rect.width);
    const valueAxis = 1 - clamp01(((touch.clientY || touch.y) - rect.top) / rect.height);
    setPicker((prev) => ({ ...prev, saturation, value: valueAxis }));
  }, []);

  /** 色相条 */
  const handleHueTouch = useCallback((e: any) => {
    const rect = rectRef.current[HUE_TRACK_ID];
    const touch = e.touches?.[0];
    if (!rect?.width || !touch) return;
    const hue = clamp01(((touch.clientX || touch.x) - rect.left) / rect.width) * 360;
    setPicker((prev) => ({ ...prev, hue }));
  }, []);

  /** X / 遮罩 / 顶部 ✕：色板里是「返回样式」，其余是「取消关闭」 */
  const handleCancel = useCallback(() => {
    if (mode === 'color') {
      setMode('style');
      return;
    }
    onClose();
  }, [mode, onClose]);

  /** ✓：色板里是「并回草稿并返回」，其余是「写回图层并关闭」 */
  const handleConfirm = useCallback(() => {
    if (mode === 'color') {
      const picked = hsvToHex(picker);
      // 取到的色同时记进 customColor：之后即使用户点预设，这一块也不会消失（同 app）
      setDraft((prev) => ({ ...prev, color: picked, customColor: picked }));
      setMode('style');
      return;
    }
    onConfirm({
      color: draft.color,
      fontPresetKey: draft.fontPresetKey,
      fontWeight: draft.fontWeight,
    });
  }, [mode, picker, draft, onConfirm]);

  const title = mode === 'font' ? '文字 – 字体' : '文字 – 样式';
  const pickerColor = hsvToHex(picker);

  const fontView = (
    <>
      <ScrollView
        className='text-sheet-fonts'
        scrollX
        enhanced
        showScrollbar={false}
        onClick={(e) => e.stopPropagation()}
      >
        {TEXT_FONT_PRESETS.map((preset) => {
          const active = draft.fontPresetKey === preset.key;
          return (
            <View
              key={preset.key}
              className={`text-sheet-font-item${active ? ' text-sheet-font-item--active' : ''}`}
              onClick={() => setDraft((prev) => ({ ...prev, fontPresetKey: preset.key }))}
            >
              {/* ⚠️ 必须 heightFix：字体名图片**高度都是 16、宽度各不相同**（37~92），
                  用 widthFix 会「宽度不变」→ 拿不到宽度就用 weapp 默认的 320px，图会被拉巨大 */}
              <Image className='text-sheet-font-img' src={preset.src} mode='heightFix' />
            </View>
          );
        })}
      </ScrollView>

      <View className='text-sheet-weight'>
        <View
          className='text-sheet-weight-track'
          id={WEIGHT_TRACK_ID}
          catchMove
          onTouchStart={handleWeightTouch}
          onTouchMove={handleWeightTouch}
        >
          <View className='text-sheet-weight-line' />
          {TEXT_WEIGHT_OPTIONS.map((item, index) => {
            const active = activeWeightIndex === index;
            const size = active ? WEIGHT_DOT_ACTIVE_SIZE : WEIGHT_DOT_SIZES[index];
            return (
              <View
                key={item.label}
                className={`text-sheet-weight-dot${active ? ' text-sheet-weight-dot--active' : ''}`}
                style={{
                  left: `${weightStopPercent(index)}%`,
                  width: `${size}px`,
                  height: `${size}px`,
                }}
              />
            );
          })}
        </View>
        <View className='text-sheet-weight-labels'>
          {TEXT_WEIGHT_OPTIONS.map((item, index) => (
            <Text
              key={item.label}
              className='text-sheet-weight-label'
              style={{ left: `${weightStopPercent(index)}%` }}
            >
              {item.label}
            </Text>
          ))}
        </View>
      </View>
    </>
  );

  const styleView = (
    <View className='text-sheet-row'>
      <Text className='text-sheet-row-label'>颜色</Text>
      <View className='text-sheet-colors'>
        {/* 色盘：**只能点击（打开色板），不参与选中**，所以它永远不显示对勾 */}
        <View
          className='text-sheet-color text-sheet-color--custom'
          onClick={() => {
            setPicker(hexToHsv(draft.color));
            setMode('color');
          }}
        >
          <Image className='text-sheet-color-img' src={ColorPickerIcon} mode='aspectFill' />
        </View>

        {/* 草稿里的自定义色（色板里选出来的）：额外插一个色块在预设前面（同 app）；
            可以点回来重新选中它；当前的色等于它时才带对勾 */}
        {draft.customColor && (
          <View
            className='text-sheet-color'
            style={{ background: draft.customColor }}
            onClick={() =>
              setDraft((prev) => (prev.customColor ? { ...prev, color: prev.customColor } : prev))
            }
          >
            {draft.color.toUpperCase() === draft.customColor.toUpperCase() && (
              <Image
                className={`text-sheet-color-check${
                  needLightCheck(draft.customColor) ? ' text-sheet-color-check--light' : ''
                }`}
                src={IconColorY}
                mode='aspectFit'
              />
            )}
          </View>
        )}

        {TEXT_COLOR_PRESETS.map((color) => {
          const active = draft.color.toUpperCase() === color.toUpperCase();
          return (
            <View
              key={color}
              className='text-sheet-color'
              style={{ background: color }}
              onClick={() => setDraft((prev) => ({ ...prev, color }))}
            >
              {active && (
                <Image
                  className={`text-sheet-color-check${needLightCheck(color) ? ' text-sheet-color-check--light' : ''}`}
                  src={IconColorY}
                  mode='aspectFit'
                />
              )}
            </View>
          );
        })}
      </View>
    </View>
  );

  const colorView = (
    <>
      <View
        className='text-sheet-picker'
        id={COLOR_AREA_ID}
        catchMove
        onTouchStart={handleColorTouch}
        onTouchMove={handleColorTouch}
        style={{ background: hsvToHex({ hue: picker.hue, saturation: 1, value: 1 }) }}
      >
        <View className='text-sheet-picker-white' />
        <View className='text-sheet-picker-black' />
        <View
          className='text-sheet-picker-dot'
          style={{
            // 往内收 7px（= 指示点 14 的一半）：否则贴在边上时中心正好压住边缘，
            // 会被方块那层 overflow:hidden（为了圆角）裁得只剩一小块
            left: `calc((100% - 14px) * ${picker.saturation.toFixed(4)} + 7px)`,
            top: `calc((100% - 14px) * ${(1 - picker.value).toFixed(4)} + 7px)`,
          }}
        />
      </View>

      <View
        className='text-sheet-hue'
        id={HUE_TRACK_ID}
        catchMove
        onTouchStart={handleHueTouch}
        onTouchMove={handleHueTouch}
      >
        <View className='text-sheet-hue-track' />
        <View
          className='text-sheet-hue-dot'
          style={{ left: `${(picker.hue / 360) * 100}%`, background: pickerColor }}
        />
      </View>
    </>
  );

  return (
    // 掐断冒泡：弹层里的点击不该被编辑页的「点空白失焦」接走（否则选中的图层会掉）
    <View onClick={(e) => e.stopPropagation()}>
      {/* 自定义遮罩：铺满全屏、常驻 DOM（只切 display，不增删节点）
          ⚠️ **不能写 Tailwind 的 `inset-0`** —— 小程序 wxss 不认 `inset` 简写，遮罩会退化成 0×0、
          挡不住任何点击（曾导致"弹层开着还能点底部 tab → 两个弹层叠在一起，关掉上面那个时下面那个闪一下"）。
          用 display 显隐（比 pointerEvents 稳），`top/right/bottom/left` 四个工具类都要写。 */}
      <View
        className='fixed top-0 right-0 bottom-0 left-0'
        style={{
          zIndex: 1001,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: visible ? 'block' : 'none',
        }}
        onClick={onClose}
      />

      {/* 弹层本体：⚠️ `transition='none'` 关掉 NutUI 自带的滑入动画 —— 它的动画挂在 `-enter-active`
          的 keyframes 上，而元素**没有动画类时**的静止位置就是终态，小程序里 `display: block` 会先落地一帧
          （抽屉先在最终位置画出来），下一帧动画才把它拉到屏幕外 → 看起来"闪一下、瞬间收起又展开"
          （2026-10-08 用户报的）。滑入动画改成写在 `.text-sheet-visible` 上（`text-sheet-slide-in`），见 index.scss。 */}
      <Popup
        visible={visible}
        position='bottom'
        onClose={handleCancel}
        round
        overlay={false}
        transition='none'
        className={`text-sheet${visible ? ' text-sheet-visible' : ''}`}
        style={{ backgroundColor: '#ffffff' }}
        zIndex={1002}
      >
        <View className='text-sheet-header'>
          <Text className='text-sheet-title'>{title}</Text>
          {/* 顶部 ✕ 用自己画的，和底部 X 走同一个 handleCancel（色板里 = 返回样式，其余 = 取消关闭） */}
          <Image className='text-sheet-close' src={CloseIcon} onClick={handleCancel} />
        </View>

        <View className='text-sheet-body'>
          {mode === 'font' && fontView}
          {mode === 'style' && styleView}
          {mode === 'color' && colorView}
        </View>

        <View className='text-sheet-footer'>
          <View className='text-sheet-round' onClick={handleCancel}>
            <View className='text-sheet-round-border'>
              <Image className='text-sheet-round-img' src={IconEditX} />
            </View>
          </View>

          <View className='text-sheet-round' onClick={handleConfirm}>
            <View className='text-sheet-round-border'>
              <Image className='text-sheet-round-img' src={IconEditY} />
            </View>
          </View>
        </View>
      </Popup>
    </View>
  );
}
