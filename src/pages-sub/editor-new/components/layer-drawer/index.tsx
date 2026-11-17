import { View, Text, Image, ScrollView } from '@tarojs/components';
import { Popup } from '@nutui/nutui-react-taro';
import { useEffect, useRef, useState } from 'react';
import CloseIcon from '@/assets/svgs/icon_popup_close.svg';
import IconDrag from '@/assets/edit/icon_edit_drag.svg';
import IconDel from '@/assets/edit/icon_edit_del.svg';

import './index.scss';

/**
 * 列表项高度（px）：36 缩略图 + 上下 8 padding + 0.5 分隔线（border-box）
 * 拖拽换算（手指位移 → 目标下标）依赖它，所以行高用内联 style 由这个常量驱动，避免和 SCSS 对不上
 */
export const LAYER_ITEM_HEIGHT = 53;

/** 图层项（缩略图 + 文案；显隐等按真实图层模型再扩展） */
export interface LayerItem {
  id: string;
  /** 缩略图：**只有图片图层有**；文字图层不画缩略图（只显示文案） */
  thumb?: string;
  /**
   * 图片文件已失效（用户 2026-11-17）
   *
   * 缩略图和画布上的占位是对应的：文件被回收 / 被清理后，这里改画灰色的「失效」块，
   * 而不是留一个加载不出来的空框（否则看着像图还没加载完）。
   */
  invalid?: boolean;
  /** 图层名：文字图层就是它的文案（超长由样式省略号截断，空则由外部给默认文案） */
  label?: string;
}

interface LayerDrawerProps {
  visible: boolean;
  onClose: () => void;
  /** 图层列表，**视觉从上到下**（最上层在最前） */
  layers?: LayerItem[];
  /** 拖动排序完成后的新顺序（id 从上到下） */
  onReorder?: (ids: string[]) => void;
  /** 右侧删除 */
  onDelete?: (id: string) => void;
}

/** 拖拽状态：from = 拖起时的下标，to = 当前目标下标，offset = 手指位移（px） */
interface DragState {
  from: number;
  to: number;
  offset: number;
}

/**
 * 手柄上"按住多久才算拖动"
 *
 * 用户反馈过：手柄是"碰上就拖"，左手滚列表时蹭到手柄位置就误触发。
 * 所以手柄上给一个 ~250ms 的静止判定：按住不动到时间才拿起；
 * 期间手指滑动超过 8px 就判定为"在滚列表"，直接放弃这次拖动。
 */
const DRAG_HOLD_MS = 250;
const DRAG_MOVE_TOLERANCE = 8;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * 图层抽屉（底部弹出，列表可拖动排序）
 *
 * 尺寸（用户 2026-09-29 给的）：整宽、高 290、表头 62、整体左右内边距 20、
 * 列表项上下 padding 8、缩略图 36×36、每项底部分隔线 0.5px #E5E5E5（表头一条、最后一项不要），
 * 关闭图标复用首页规格抽屉的（`icon_popup_close`）并在表头上下居中。
 *
 * 结构与 `components/spec-drawer` 一致：自定义遮罩常驻 DOM 只切 opacity + NutUI Popup。
 *
 * 拖动排序：**按住右侧 ⠿ 手柄约 250ms 再拖** → 那行跟手浮动、其它行让位 → 松手提交顺序。
 * 为什么手柄上也要"按住"：手柄是"碰上就拖"时，滚列表蹭到就误触发（用户反馈）。
 * 纯滑过手柄（超过 8px）不算拖动，正常滚列表。
 *
 * ⚠️ 两条踩过的坑（都真机验证过，别再试）：
 * ① **拖动过程中不要动态切任何属性**（`catchMove` / `scroll-y` 都一样）：Taro 会在手势进行中
 *    重新绑定事件，导致 touchmove 收不到、拖动直接"卡住"。两次翻车都是这个：
 *    "按住整行拖动"（动态切 `scroll-y` + 10 行 catchMove）和"手柄上由 catchMove={isDragging} 切换"。
 *    手柄上的 `catchMove` 必须**静态**。
 * ② 判定不要改回"按下即拖"——手柄是"碰上就拖"时，滚列表蹭到位置就误触发（用户反馈）。
 * 现在的手感：按住手柄 ~250ms 拿起再拖；纯滑过（>8px）直接放弃。
 */
export default function LayerDrawer({
  visible,
  onClose,
  layers = [],
  onReorder,
  onDelete,
}: LayerDrawerProps) {
  /** 列表顺序（本地维护，拖动排序改的就是它；TODO: 接真实图层后由外部数据驱动） */
  const [items, setItems] = useState<LayerItem[]>(layers);
  /**
   * 外部数据同步：只在**图层集合真的变了**时才覆盖本地顺序
   * （不能无条件 setItems(layers)，父级传内联数组时会每次渲染都把拖好的顺序冲掉）
   * label / thumb 也要比：改了文字文案或换了图片（id 没变）时，列表里的文案/缩略图得跟着更新
   */
  useEffect(() => {
    setItems((prev) => {
      const same =
        prev.length === layers.length &&
        prev.every(
          (item, index) =>
            item.id === layers[index].id &&
            item.label === layers[index].label &&
            item.thumb === layers[index].thumb &&
            item.invalid === layers[index].invalid,
        );
      return same ? prev : layers;
    });
  }, [layers]);

  /** 渲染用拖拽状态；ref 里存一份用来在 touchmove 里读最新值（state 是异步的） */
  const [dragging, setDragging] = useState<DragState | null>(null);
  const drag = useRef<{ from: number; to: number; startY: number; armed: boolean } | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoldTimer = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  /** 卸载时清掉按住定时器（避免组件销毁后还 setState） */
  useEffect(() => clearHoldTimer, []);

  const handleDragStart = (e: any, index: number) => {
    const touch = e.touches?.[0];
    if (!touch) return;

    drag.current = { from: index, to: index, startY: touch.clientY || touch.y, armed: false };
    clearHoldTimer();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      if (!drag.current) return;
      drag.current.armed = true;
      setDragging({ from: index, to: index, offset: 0 });
    }, DRAG_HOLD_MS);
  };

  const handleDragMove = (e: any) => {
    const current = drag.current;
    const touch = e.touches?.[0];
    if (!current || !touch) return;

    const y = touch.clientY || touch.y;

    // 还没到按住时间就滑走了 → 当作在滚列表，放弃这次拖动
    if (!current.armed) {
      if (Math.abs(y - current.startY) > DRAG_MOVE_TOLERANCE) {
        clearHoldTimer();
        drag.current = null;
      }
      return;
    }

    const offset = y - current.startY;
    const to = clamp(current.from + Math.round(offset / LAYER_ITEM_HEIGHT), 0, items.length - 1);
    current.to = to;
    setDragging({ from: current.from, to, offset });
  };

  const handleDragEnd = () => {
    clearHoldTimer();
    const current = drag.current;
    drag.current = null;
    setDragging(null);
    if (!current?.armed || current.to === current.from) return;

    const next = [...items];
    const [moved] = next.splice(current.from, 1);
    next.splice(current.to, 0, moved);
    setItems(next);
    onReorder?.(next.map((item) => item.id));
  };

  /** 让位位移：被拖行下面的整体上移一行，上面的整体下移一行 */
  const shiftOf = (index: number) => {
    if (!dragging || index === dragging.from) return 0;
    const { from, to } = dragging;
    if (from < to && index > from && index <= to) return -LAYER_ITEM_HEIGHT;
    if (to < from && index >= to && index < from) return LAYER_ITEM_HEIGHT;
    return 0;
  };

  return (
    // 掐断冒泡：抽屉里的点击（含行内的两个小图标）不该被编辑页的「点空白失焦」接走
    <View onClick={(e) => e.stopPropagation()}>
      {/* 自定义遮罩：铺满全屏、常驻 DOM（只切 display，不增删节点）
          ⚠️ **不能写 Tailwind 的 `inset-0`** —— 小程序 wxss 不认 `inset` 简写，遮罩会退化成 0×0、
          挡不住任何点击（曾导致"浮层开着还能点底部 tab → 两个浮层叠在一起，关掉上面那个时下面那个闪一下"）。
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

      {/* 抽屉本体：⚠️ `transition='none'` 关掉 NutUI 自带的滑入动画 —— 它的动画挂在 `-enter-active`
          的 keyframes 上，而元素**没有动画类时**的静止位置就是终态，小程序里 `display: block` 会先落地一帧
          （抽屉先在最终位置画出来），下一帧动画才把它拉到屏幕外 → 看起来"闪一下、瞬间收起又展开"。
          滑入改成写在 `.layer-drawer-visible` 上（`layer-drawer-slide-in`），见 index.scss。 */}
      <Popup
        visible={visible}
        position='bottom'
        onClose={onClose}
        round
        closeable
        overlay={false}
        transition='none'
        closeIcon={<Image src={CloseIcon} className='w-[16PX] h-[16PX]' />}
        className={`layer-drawer${visible ? ' layer-drawer-visible' : ''}`}
        style={{ backgroundColor: '#ffffff' }}
        zIndex={1002}
      >
        <View className='layer-drawer-header'>
          <Text className='layer-drawer-title'>图层</Text>
        </View>

        {/* enhanced + showScrollbar=false 才隐藏滚动条（showScrollbar 只在 enhanced 下生效） */}
        <ScrollView className='layer-drawer-list' scrollY enhanced showScrollbar={false}>
          {items.map((item, index) => {
            const isDragging = dragging?.from === index;
            const shift = shiftOf(index);

            return (
              <View
                className={`layer-item${isDragging ? ' layer-item--dragging' : ''}`}
                key={item.id}
                style={{
                  height: `${LAYER_ITEM_HEIGHT}px`,
                  transform: isDragging
                    ? `translateY(${dragging.offset}px)`
                    : shift
                      ? `translateY(${shift}px)`
                      : undefined,
                }}
              >
                {/* 图片图层用图片当缩略图；**文字图层不画缩略图**，只有文案
                    （两者都取自 layerItems，thumb 只有图片图层才有）
                    ⚠️ `mode` 必须是 **aspectFit**（2026-11-11 用户报"有的图被裁掉、看不全"）：
                    aspectFill 会按 36×36 铺满再居中裁切，非正方形照片两侧/上下会被切掉；
                    aspectFit 等比缩到完整放进 36×36，空白处就是缩略图的白底（见 index.scss）。 */}
                {item.thumb ? (
                  item.invalid ? (
                    <View className='layer-item-thumb layer-item-thumb--invalid'>
                      <Text className='layer-item-thumb-invalid-text'>失效</Text>
                    </View>
                  ) : (
                    <Image className='layer-item-thumb' src={item.thumb} mode='aspectFit' />
                  )
                ) : null}

                {/* 图层名（文字图层就是它的文案）：占中间剩余宽度，超出显示省略号 */}
                {item.label ? <Text className='layer-item-name'>{item.label}</Text> : null}

                <View className='layer-item-actions'>
                  {/* 拖拽手柄：catchMove 必须是**静态**的（中途切换会让手势事件断掉、拖动卡住，试过两次），
                      握持判定靠按住 250ms，热区比图标略大一点即可 */}
                  <View
                    className='layer-item-btn'
                    catchMove
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => handleDragStart(e, index)}
                    onTouchMove={handleDragMove}
                    onTouchEnd={handleDragEnd}
                    onTouchCancel={handleDragEnd}
                  >
                    <Image className='layer-item-icon' src={IconDrag} />
                  </View>

                  <View className='layer-item-btn' onClick={() => onDelete?.(item.id)}>
                    <Image className='layer-item-icon' src={IconDel} />
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </Popup>
    </View>
  );
}
