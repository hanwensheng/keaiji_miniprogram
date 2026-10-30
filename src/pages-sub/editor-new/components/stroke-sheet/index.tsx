import { View, Text, Image, ScrollView } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import Taro from '@tarojs/taro';
import { useCallback, useEffect, useRef, useState } from 'react';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconEditX from '@/assets/edit/icon_edit_x.svg';
import IconEditY from '@/assets/edit/icon_edit_y.svg';
import IconColorY from '@/assets/edit/icon_color_y.svg';
import ColorPickerIcon from '@/assets/images/color-picker.png';

import type { EditorLayer } from '@/components/design-stage/layer';
import {
  STROKE_COLOR_PRESETS,
  STROKE_DEFAULT_WIDTH,
  STROKE_WIDTH_OPTIONS,
} from '../../index.logic';
import { clamp01, hexToHsv, hsvToHex, needLightCheck } from '../text-sheet';
// 样式与类名和文字弹层**共用同一份**（都叫 text-sheet-*）：改样式只改那一个文件
import '../text-sheet/index.scss';

/** 描边弹层里可编辑的两项（草稿；点 ✓ 才写回图层） */
export interface StrokeSheetValue {
  color: string;
  /** 粗细（`STROKE_WIDTH_OPTIONS` 里的档位值，0 = 关闭描边） */
  width: number;
}

interface StrokeSheetProps {
  visible: boolean;
  /** 打开时的初值（= 当前图片图层的描边；没设置过就是默认白 + 4） */
  value: StrokeSheetValue;
  /** X / 点遮罩 / 顶部 ✕：取消，不写回 */
  onClose: () => void;
  /** ✓：写回并关闭 */
  onConfirm: (value: StrokeSheetValue) => void;
  /**
   * 点选**即时预览**（用户 2026-10-30）：草稿一变就调，父组件把它套到当前图层上渲染
   *
   * 只影响画布显示、不写进图层；X / 点遮罩由父组件丢弃（`onClose`），✓ 时写回图层。
   */
  onPreview?: (patch: Partial<EditorLayer>) => void;
}

/** 可拖区域（触摸位置换算成比例，需要先量位置尺寸）—— id 前面加 stroke 前缀，别和文字弹层撞 */
const COLOR_AREA_ID = 'stroke-sheet-color-area';
const HUE_TRACK_ID = 'stroke-sheet-hue-track';
const WIDTH_TRACK_ID = 'stroke-sheet-width-track';

type Rect = { left: number; top: number; width: number; height: number };

/** 圆点尺寸按粗细递增（0 档最小 6），6 档正好 6~16，和文字弹层的字重刻度同一套视觉 */
const dotSizeOf = (width: number) => 6 + width;
/**
 * 选中档位固定这个尺寸（白底 + 2px #222 边框）
 *
 * ⚠️ **描边是 16、文字弹层是 14**（用户 2026-09-30 确认，两处不一样）。
 * 16 正好等于最大那一档的原尺寸，所以选任何档（含最后一档）都不会出现"选中反而变小"。
 */
const ACTIVE_DOT_SIZE = 16;

/**
 * 描边弹层（**图片和文字图层共用**：写回的都是 `outlineColor` / `outlineWidth`，
 * 渲染方式按类型分 —— 图片是矩形外描边，文字是跟字形走）
 *
 * 和文字弹层几乎一致，差别只有三处：
 * 1. 没有「字体」视图 → 只有「样式」（颜色 + 粗细）与二级的「色板」；
 * 2. 颜色预设是描边专用的 10 个色（横向滚动，放不下）；
 * 3. 第二行是「粗细」+ 离散档位刻度（0/2/4/6/8/10，0 = 关闭描边），没有字重那排文字标签。
 *
 * 数据全部同 app（`DIY_IMAGE_OUTLINE_COLOR_PRESETS` / `DIY_IMAGE_OUTLINE_WIDTH_PRESETS`）；
 * 样式复用文字弹层的 scss，故类名都是 text-sheet-*。
 */
export default function StrokeSheet({
  visible,
  value,
  onClose,
  onConfirm,
  onPreview,
}: StrokeSheetProps) {
  /** 当前视图：样式 / 色板（色板是样式的二级视图） */
  const [mode, setMode] = useState<'style' | 'color'>('style');
  /** 草稿：X = 丢弃，✓ = 写回；customColor 只在草稿里（和文字弹层同一套语义） */
  const [draft, setDraft] = useState<StrokeSheetValue & { customColor?: string }>(value);
  /** 色板的 hsv（拖动中独立维护，✓ 时才并回草稿） */
  const [picker, setPicker] = useState(() => hexToHsv(value.color));

  /**
   * 打开那一瞬间重置视图 + 草稿
   *
   * ⚠️ **必须写在渲染期**（同 text-sheet）：放 `useEffect` 里会晚一帧 —— 弹层打开的首帧先按
   * **上一次**的 `mode` / `draft` 渲染，下一帧才跳回来，表现就是"切换弹层时前一个抽屉闪一下"。
   * ⚠️ 只在 `visible` 由 false 变 true 那一次重置（不能每次 render 都重置，否则拖到一半会被冲掉）。
   */
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setMode('style');
      setDraft({
        ...value,
        customColor: STROKE_COLOR_PRESETS.some(
          (item) => item.toUpperCase() === value.color.toUpperCase(),
        )
          ? undefined
          : value.color,
      });
      setPicker(hexToHsv(value.color));
    }
  }

  /**
   * 量三个可拖区域的位置尺寸（量两次：DOM 出来时 + 弹层滑上来的动画结束之后，
   * 因为动画途中量到的 top 是中途值，会让色板落点算歪）
   */
  const rectRef = useRef<Record<string, Rect | null>>({});
  useEffect(() => {
    if (!visible) return;
    const measure = () => {
      const query = Taro.createSelectorQuery();
      [COLOR_AREA_ID, HUE_TRACK_ID, WIDTH_TRACK_ID].forEach((id) => {
        query.select(`#${id}`).boundingClientRect();
      });
      query.exec((res: any[]) => {
        rectRef.current = {
          [COLOR_AREA_ID]: res?.[0] || null,
          [HUE_TRACK_ID]: res?.[1] || null,
          [WIDTH_TRACK_ID]: res?.[2] || null,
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

  /** 当前粗细对应的档位下标（值不在档位里时回落到默认档 4） */
  const matchWidthIndex = STROKE_WIDTH_OPTIONS.findIndex((item) => item === draft.width);
  const activeWidthIndex =
    matchWidthIndex >= 0
      ? matchWidthIndex
      : STROKE_WIDTH_OPTIONS.findIndex((item) => item === STROKE_DEFAULT_WIDTH);

  /** 粗细：点/拖刻度条 → 最近的那一档 */
  const handleWidthTouch = useCallback((e: any) => {
    const rect = rectRef.current[WIDTH_TRACK_ID];
    const touch = e.touches?.[0];
    if (!rect?.width || !touch) return;
    const ratio = clamp01(((touch.clientX || touch.x) - rect.left) / rect.width);
    const index = Math.round(ratio * (STROKE_WIDTH_OPTIONS.length - 1));
    setDraft((prev) => ({ ...prev, width: STROKE_WIDTH_OPTIONS[index] }));
  }, []);

  /** 色板：饱和度（横轴）+ 亮度（纵轴反向） */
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
      setDraft((prev) => ({ ...prev, color: picked, customColor: picked }));
      setMode('style');
      return;
    }
    onConfirm({ color: draft.color, width: draft.width });
  }, [mode, picker, draft, onConfirm]);

  const pickerColor = hsvToHex(picker);

  /**
   * **实时预览**（用户 2026-10-30）：颜色 / 粗细一变就把值交给父组件套到画布上
   *
   * 只影响显示、不写图层；X / 点遮罩由父组件的 `onClose` 丢弃预览、✓ 时写回。
   * 色板里拖动时预览的是拖动中的颜色（`pickerColor`）。
   */
  useEffect(() => {
    if (!visible) return;

    onPreview?.({
      outlineColor: mode === 'color' ? pickerColor : draft.color,
      outlineWidth: draft.width,
    });
  }, [visible, mode, pickerColor, draft.color, draft.width, onPreview]);

  const styleView = (
    <>
      {/* 颜色：色盘（只打开色板、不参与选中）+ 10 个描边预设色（横向滚动） */}
      <View className='text-sheet-row'>
        <View
          className='text-sheet-color text-sheet-color--custom'
          onClick={() => {
            setPicker(hexToHsv(draft.color));
            setMode('color');
          }}
        >
          <Image className='text-sheet-color-img' src={ColorPickerIcon} mode='aspectFill' />
        </View>

        <ScrollView
          className='text-sheet-colors-scroll'
          scrollX
          enhanced
          showScrollbar={false}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 色板里选出的自定义色：额外插一个色块在最前面（同 app） */}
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

          {STROKE_COLOR_PRESETS.map((color) => {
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
                    className={`text-sheet-color-check${
                      needLightCheck(color) ? ' text-sheet-color-check--light' : ''
                    }`}
                    src={IconColorY}
                    mode='aspectFit'
                  />
                )}
              </View>
            );
          })}
        </ScrollView>
      </View>

      {/* 粗细：左边「粗细」二字 + 刻度（0/2/4/6/8/10，点越大越粗），没有下面的档位文字 */}
      <View className='text-sheet-width'>
        <Text className='text-sheet-width-label'>粗细</Text>
        <View
          className='text-sheet-weight-track text-sheet-weight-track--inline'
          id={WIDTH_TRACK_ID}
          catchMove
          onTouchStart={handleWidthTouch}
          onTouchMove={handleWidthTouch}
        >
          <View className='text-sheet-weight-line' />
          {STROKE_WIDTH_OPTIONS.map((width, index) => {
            const active = activeWidthIndex === index;
            const size = active ? ACTIVE_DOT_SIZE : dotSizeOf(width);
            return (
              <View
                key={width}
                className={`text-sheet-weight-dot${active ? ' text-sheet-weight-dot--active' : ''}`}
                style={{
                  left: `${(index / Math.max(STROKE_WIDTH_OPTIONS.length - 1, 1)) * 100}%`,
                  width: `${size}px`,
                  height: `${size}px`,
                }}
              />
            );
          })}
        </View>
      </View>
    </>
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
            // 往内收 7px（= 指示点 14 的一半）：否则贴边会被方块那层 overflow:hidden 裁掉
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
    // 掐断冒泡：弹层里的点击不该被编辑页的「点空白失焦」接走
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

      {/* 弹层本体：⚠️ `transition='none'` 关掉 NutUI 自带的滑入动画（原因见 text-sheet/index.tsx 的注释：
          它的动画挂在 `-enter-active` 的 keyframes 上，小程序里 `display: block` 会先落地一帧 →
          抽屉"闪一下、瞬间收起又展开"）。滑入动画由共用的 `.text-sheet-visible` 提供，见 text-sheet/index.scss。 */}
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
          <Text className='text-sheet-title'>描边 – 样式</Text>
          {/* 顶部 ✕ 自绘，和底部 X 同一个 handleCancel */}
          <Image className='text-sheet-close' src={CloseIcon} onClick={handleCancel} />
        </View>

        <View className='text-sheet-body'>{mode === 'style' ? styleView : colorView}</View>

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
