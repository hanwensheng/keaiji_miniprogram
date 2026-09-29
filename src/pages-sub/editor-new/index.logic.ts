import Taro, { useReady } from '@tarojs/taro';
import { useCallback, useMemo, useRef, useState } from 'react';
import IconCopy from '@/assets/edit/icon_edit_copy.svg';
import IconColor from '@/assets/edit/icon_edit_color.svg';
import IconFont from '@/assets/edit/icon_edit_font.svg';
import IconHorizontal from '@/assets/edit/icon_edit_horizontal.svg';
import IconTop from '@/assets/edit/icon_edit_top.svg';
import IconVertical from '@/assets/edit/icon_edit_vertical.svg';
import type { SpecSelection } from '@/components/spec-drawer/phone-models';
import { getArtLayout, getModelArt } from './model-art';

export type EditorTab = 'bg' | 'fg';
export type EditTool = 'zoom' | 'rotate' | 'text' | 'stroke';

/** 底部工具（未传图时全部禁用） */
export const EDIT_TOOLS: { id: EditTool; label: string }[] = [
  { id: 'zoom', label: '缩放' },
  { id: 'rotate', label: '旋转' },
  { id: 'text', label: '文字' },
  { id: 'stroke', label: '描边' },
];

export interface PanelItem {
  id: string;
  label: string;
  icon: string;
}

/** 右侧操作区：按当前工具联动（用户 2026-09-28 给的对应关系） */
const PANEL_BY_TOOL: Record<EditTool, PanelItem[]> = {
  zoom: [
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
  ],
  rotate: [
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
    { id: 'horizontal', label: '水平', icon: IconHorizontal },
    { id: 'vertical', label: '垂直', icon: IconVertical },
  ],
  text: [
    { id: 'font', label: '字体', icon: IconFont },
    { id: 'style', label: '样式', icon: IconColor },
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
  ],
  stroke: [
    { id: 'style', label: '样式', icon: IconColor },
    { id: 'copy', label: '复制', icon: IconCopy },
    { id: 'top', label: '置顶', icon: IconTop },
  ],
};

/**
 * 刻度尺参数（与 editor-crop 同一套）
 * 刻度总量要比「最大偏移 + 尺宽一半」更长，否则拖到两端会露白：
 * 401 根 × (1px + 4px) ≈ 2001px，偏移上限 400px，任何位置都铺得满
 */
export const MARK_COUNT = 401;
export const MARK_GAP = 4;
const HALF_WIDTH = ((MARK_COUNT - 1) * MARK_GAP) / 2;
const ZOOM_PX_PER_OCTAVE = 100;
const ROTATE_PX_PER_DEG = 1.25;
/** 缩放范围与裁剪页一致（默认 1 = 图片原始基准大小，不强制铺满壳面） */
const MIN_SCALE = 0.1;
const MAX_SCALE = 10;
/** 拖动吸附回中的阈值（px） */
const SNAP = 6;
/**
 * 默认摆放时工作区两侧各留的余量（px，合计 24 → 每侧 12）
 * 手柄压在虚线框角上、向外探出 12px，留这么多正好让框和手柄都落在工作区内
 */
const FIT_INSET = 24;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const normalizeRotate = (r: number) => ((r % 360) + 360) % 360;
const angleOf = (cx: number, cy: number, c: { x: number; y: number }) =>
  (Math.atan2(cy - c.y, cx - c.x) * 180) / Math.PI;

interface Transform {
  scale: number;
  x: number;
  y: number;
  rotate: number;
  /** 水平镜像（右侧面板的「水平」）；app 里也是 flip，不是转 180° */
  flipX?: boolean;
  /** 垂直镜像（右侧面板的「垂直」） */
  flipY?: boolean;
}

/** 读取路由参数（发送端 encodeURIComponent，这里容错解码） */
function readRouterParam(key: string): string {
  const raw = Taro.getCurrentInstance().router?.params?.[key];
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    // 值不是编码态（或含裸 %，如「50%」）：按原值用，别丢成空串
    return raw;
  }
}

/**
 * 编辑区里的一个图层
 *
 * 用户 2026-09-29 明确了最终形态：**每一次上传图片 / 加文字都追加一个图层**，
 * 每个图层被选中时各自带虚线工作区 + 操作图标（不是只有唯一那张照片才有）。
 */
export interface EditorLayer {
  id: string;
  /** 文字图层（type: 'text'）先占位，等文字工具做出来再接 */
  type: 'image' | 'text';
  /** 图片图层的图片地址 */
  src?: string;
  /** 文字图层的文案（TODO） */
  text?: string;
  /** 基准尺寸：`transform.scale = 1` 时占的宽高（虚线框、缩略图、铺满换算都用它） */
  base: { w: number; h: number };
  transform: Transform;
}

/** 默认变换（scale=1 = 默认适配尺寸，整图放进壳内且手柄点得到） */
const DEFAULT_TRANSFORM: Transform = { scale: 1, x: 0, y: 0, rotate: 0 };
const EMPTY_SIZE = { w: 0, h: 0 };
/** 复制图层时的偏移（px，和 app 一致） */
const COPY_OFFSET = 12;

let layerSeq = 0;
const createLayerId = () => `layer-${Date.now()}-${(layerSeq += 1)}`;

/**
 * 编辑区（设计区）逻辑
 *
 * 图层（从下到上）：壳底色 → 当前场景的图层数组（靠后的盖在上面）→ **线稿图**（透明=可印区、
 * 摄像头不透明，天然挡住下面所有图层）。手势绑在**工作区外层容器**上，线稿图 pointer-events:none，
 * 所以隔着线稿图也能拖拽/缩放当前选中的图层；每个图层被选中时各自显示虚线框 + 三个操作图标。
 *
 * TODO: 文字图层、描边、复制/置顶、导出下单（Canvas 合成 + 摄像头区镂空）待做
 */
export function useEditorNewLogic() {
  /** 抽屉「去制作」带过来的机型 + 磁吸 */
  const selection = useMemo<SpecSelection | null>(() => {
    const modelId = readRouterParam('modelId');
    if (!modelId) return null;

    return {
      brandId: readRouterParam('brandId'),
      brandName: readRouterParam('brandName'),
      modelId,
      modelName: readRouterParam('modelName'),
      magnet: readRouterParam('magnet') === 'magnetic' ? 'magnetic' : 'none',
    };
  }, []);

  /** 当前机型线稿图 + 工作区展示尺寸（高固定 430，宽/圆角按线稿图比例） */
  const art = useMemo(() => getModelArt(selection?.modelId), [selection]);
  const layout = useMemo(() => getArtLayout(art), [art]);

  /**
   * 图层数据：**每个场景（背景图 / 前景图）各自一组图层**，数组顺序 = 层级（靠后的盖在上面）
   * 一次「上传图片」= 往当前场景 push 一个图片图层；加文字同理（TODO）
   */
  const [layersByScene, setLayersByScene] = useState<Record<EditorTab, EditorLayer[]>>({
    bg: [],
    fg: [],
  });
  /** 当前选中的图层 id（null = 没选中 → 虚线框/操作图标隐藏、操作禁用） */
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);

  // 背景图 / 前景图（背景图场景为空时前景图不可用；背景图点确认后自动切前景图）
  const [tab, setTab] = useState<EditorTab>('bg');

  /** 当前场景的图层（数组顺序 = 从下到上） */
  const layers = layersByScene[tab];
  /** 当前场景有没有图层（原单图层版本的 hasImage 就是这个语义） */
  const hasLayers = layers.length > 0;
  /** 前景图能不能用：必须先有背景图（app 的流程也是先做背景图再做前景图） */
  const canUseForeground = layersByScene.bg.length > 0;
  /** 当前选中的图层 */
  const activeLayer = useMemo(
    () => layers.find((layer) => layer.id === activeLayerId) || null,
    [layers, activeLayerId],
  );
  /**
   * 焦点：**有选中图层就是聚焦**（显示虚线框 + 三个操作图标 + 壳外半透明部分，操作可用）；
   * 点空白 → 取消选中（这些都隐藏）。多图层就是靠它：选哪个图层，框和图标就跟到哪个。
   */
  const focused = !!activeLayer;
  /** 选中图层的变换 / 基准尺寸：手势、刻度尺、虚线框、铺满换算全部作用于它 */
  const transform = activeLayer?.transform ?? DEFAULT_TRANSFORM;
  const baseSize = activeLayer?.base ?? EMPTY_SIZE;

  /** 图层的增删改（都在当前场景上操作） */
  const updateLayers = useCallback(
    (updater: (prev: EditorLayer[]) => EditorLayer[]) => {
      setLayersByScene((prev) => ({ ...prev, [tab]: updater(prev[tab]) }));
    },
    [tab],
  );

  /** 更新**当前选中图层**的变换（手势 / 刻度尺都走它，用法和以前的 setTransform 一致） */
  const setTransform = useCallback(
    (updater: (prev: Transform) => Transform) => {
      if (!activeLayerId) return;
      updateLayers((prev) =>
        prev.map((layer) =>
          layer.id === activeLayerId ? { ...layer, transform: updater(layer.transform) } : layer,
        ),
      );
    },
    [activeLayerId, updateLayers],
  );

  /** 图层抽屉（底部弹出）的显隐 */
  const [layerDrawerVisible, setLayerDrawerVisible] = useState(false);

  /**
   * 切场景：背景图/前景图各自独立。
   * 前景图场景自身可以为空（能进去先选图），但背景图场景为空时不允许进前景图。
   * 切过去后自动选中该场景最上面那个图层（和 app 的行为一致）。
   */
  const handleTabClick = useCallback(
    (next: EditorTab) => {
      if (next === 'fg' && layersByScene.bg.length === 0) return;
      setTab(next);
      const nextLayers = layersByScene[next];
      setActiveLayerId(nextLayers.length ? nextLayers[nextLayers.length - 1].id : null);
    },
    [layersByScene],
  );

  // 底部工具（当前场景没有图层 / 没选中图层时全部禁用）
  const [tool, setTool] = useState<EditTool>('zoom');
  const handleToolClick = useCallback(
    (next: EditTool) => {
      if (!focused) return;
      setTool(next);
    },
    [focused],
  );
  const panelItems = PANEL_BY_TOOL[tool];

  /**
   * 右侧操作区的四个真实现（其余如「字体 / 样式」还是占位 toast）
   * - 复制：新 id + 偏移 +12/+12（与 app 一致），放到最上层并选中它
   * - 置顶：移到数组末尾（= 视觉最上层，数组顺序从下到上）
   * - 水平/垂直：flipX / flipY **镜像**（app 里也是镜像，不是转 180°）
   */
  const handleDuplicateLayer = useCallback(() => {
    if (!activeLayer) return;
    const clone: EditorLayer = {
      ...activeLayer,
      id: createLayerId(),
      base: { ...activeLayer.base },
      transform: {
        ...activeLayer.transform,
        x: activeLayer.transform.x + COPY_OFFSET,
        y: activeLayer.transform.y + COPY_OFFSET,
      },
    };
    updateLayers((prev) => [...prev, clone]);
    setActiveLayerId(clone.id);
  }, [activeLayer, updateLayers]);

  const handleBringToFront = useCallback(() => {
    if (!activeLayer) return;
    updateLayers((prev) => {
      const rest = prev.filter((layer) => layer.id !== activeLayer.id);
      if (rest.length === prev.length) return prev; // 已经是最上层
      return [...rest, activeLayer];
    });
  }, [activeLayer, updateLayers]);

  const handleFlip = useCallback(
    (axis: 'x' | 'y') => {
      if (!activeLayerId) return;
      const key = axis === 'x' ? 'flipX' : 'flipY';
      updateLayers((prev) =>
        prev.map((layer) =>
          layer.id === activeLayerId
            ? { ...layer, transform: { ...layer.transform, [key]: !layer.transform[key] } }
            : layer,
        ),
      );
    },
    [activeLayerId, updateLayers],
  );

  /** 右侧操作项：能吃到的走真实现，没做的（字体 / 样式）继续 toast 占位 */
  const handlePanelItem = useCallback(
    (id: string, label: string) => {
      switch (id) {
        case 'copy':
          handleDuplicateLayer();
          return;
        case 'top':
          handleBringToFront();
          return;
        case 'horizontal':
          handleFlip('x');
          return;
        case 'vertical':
          handleFlip('y');
          return;
        default:
          Taro.showToast({ title: `${label}开发中`, icon: 'none' });
      }
    },
    [handleDuplicateLayer, handleBringToFront, handleFlip],
  );

  /**
   * 上传图片 → **追加一个图片图层**（不是替换原来那张），并自动选中新图层
   *
   * 默认摆放：按比例缩放到工作区**可视范围内**并居中（`scale = 1` 就是这个尺寸）。
   * contain + 两侧留出 12px，保证「虚线框 + 手柄」始终落在工作区内；小图不放大。
   */
  const applyImage = useCallback(
    (filePath: string) => {
      const addLayer = (w: number, h: number) => {
        const layer: EditorLayer = {
          id: createLayerId(),
          type: 'image',
          src: filePath,
          base: { w, h },
          transform: DEFAULT_TRANSFORM,
        };
        updateLayers((prev) => [...prev, layer]); // 追加到最上层
        setActiveLayerId(layer.id);
      };

      Taro.getImageInfo({ src: filePath })
        .then((info) => {
          const maxW = Math.max(layout.width - FIT_INSET, 40);
          const maxH = Math.max(layout.height - FIT_INSET, 40);
          const fit = Math.min(1, maxW / info.width, maxH / info.height);
          addLayer(Math.round(info.width * fit), Math.round(info.height * fit));
        })
        .catch(() => addLayer(layout.width, layout.height));
    },
    [layout, updateLayers],
  );

  /**
   * 选图：微信原生 `chooseMedia`（原生面板 = 设计图的「拍摄 / 从手机相册选择 / 取消」，不自己画弹层）
   * 与旧编辑器一致：用 chooseMedia 而不是 chooseImage，避免 Android 相机拍照后二次确认
   */
  const handleChooseImage = useCallback(() => {
    Taro.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['original'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const filePath = res.tempFiles?.[0]?.tempFilePath;
        if (filePath) applyImage(filePath);
      },
      fail: (err) => {
        // 用户取消是正常路径（进页面自动唤起 → 取消 → 停在图一），不要弹提示；
        // 只有权限/其它失败才提示，否则「上传图片」点了会像没反应
        if (/cancel/i.test(String(err?.errMsg || ''))) return;
        Taro.showToast({ title: '打开相册失败，请检查相册权限', icon: 'none' });
      },
    });
  }, [applyImage]);

  /** 进页面（从抽屉「去制作」过来）直接调起相册并把图片带入 */
  useReady(() => {
    handleChooseImage();
  });

  // ========== 手势：单指拖拽 / 双指缩放（手势绑在工作区容器上） ==========

  /** 本次触摸是否是「操作手势」（拖动 / 双指）：是的话松手后那次 click 不算点空白 */
  const gestureRef = useRef(false);

  const g = useRef({
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
    startDist: 0,
    baseScale: 1,
    baseRotate: 0,
    startAngle: 0,
    center: null as { x: number; y: number } | null,
    pinching: false,
  });

  /** 工作区在屏幕上的位置（旋转轴心用），进页面量一次 */
  const measureWorkspace = useCallback(() => {
    Taro.createSelectorQuery()
      .select('.edit-workspace-canvas')
      .boundingClientRect((rect: any) => {
        if (!rect) return;
        g.current.center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })
      .exec();
  }, []);

  useReady(() => {
    measureWorkspace();
  });

  const onTouchStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      gestureRef.current = false;
      const touches = e.touches;
      if (touches.length === 1) {
        // 起点无论如何都要记：未聚焦时也要靠它判断「这是点击（不是拖动）」
        g.current.startX = touches[0].clientX || touches[0].x;
        g.current.startY = touches[0].clientY || touches[0].y;
        g.current.baseX = transform.x;
        g.current.baseY = transform.y;
        g.current.pinching = false;
      } else if (touches.length === 2) {
        const dx = (touches[0].clientX || touches[0].x) - (touches[1].clientX || touches[1].x);
        const dy = (touches[0].clientY || touches[0].y) - (touches[1].clientY || touches[1].y);
        g.current.startDist = Math.sqrt(dx * dx + dy * dy);
        g.current.baseScale = transform.scale;
        g.current.pinching = true;
        gestureRef.current = true; // 双指算操作手势，结束后那次 click 不算「点空白」
      }
    },
    [hasLayers, transform.x, transform.y, transform.scale],
  );

  const onTouchMove = useCallback(
    (e: any) => {
      // 失焦时不能操作（要先点图片获取焦点），拖动/缩放一律不生效
      if (!hasLayers || !focused) return;
      gestureRef.current = true;
      const touches = e.touches;
      if (touches.length === 1 && !g.current.pinching) {
        let nx = g.current.baseX + ((touches[0].clientX || touches[0].x) - g.current.startX);
        let ny = g.current.baseY + ((touches[0].clientY || touches[0].y) - g.current.startY);
        // 吸附回中（照片居中）
        if (Math.abs(nx) < SNAP) nx = 0;
        if (Math.abs(ny) < SNAP) ny = 0;
        setTransform((prev) => ({ ...prev, x: nx, y: ny }));
      } else if (touches.length === 2) {
        const dx = (touches[0].clientX || touches[0].x) - (touches[1].clientX || touches[1].x);
        const dy = (touches[0].clientY || touches[0].y) - (touches[1].clientY || touches[1].y);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const scale = clamp(
          g.current.baseScale * (dist / (g.current.startDist || 1)),
          MIN_SCALE,
          MAX_SCALE,
        );
        setTransform((prev) => ({ ...prev, scale }));
      }
    },
    [hasLayers, focused, setTransform],
  );

  /** 铺满壳面所需的缩放（双击切全铺用） */
  const coverScale = useMemo(() => {
    if (!baseSize.w || !baseSize.h) return 1;
    return Math.min(Math.max(layout.width / baseSize.w, layout.height / baseSize.h), MAX_SCALE);
  }, [baseSize, layout]);

  /** 双击：在「默认大小居中」和「100% 铺满壳面」之间来回切（位移归零、保留旋转） */
  const toggleFit = useCallback(() => {
    setTransform((prev) => {
      const isCover = Math.abs(prev.scale - coverScale) < 0.01;
      // 位移归零、保留旋转与镜像
      return { ...prev, scale: isCover ? 1 : coverScale, x: 0, y: 0 };
    });
  }, [coverScale, setTransform]);

  const tapRef = useRef({ lastTime: 0, lastX: 0, lastY: 0 });

  const onTouchEnd = useCallback(
    (e: any) => {
      const wasPinching = g.current.pinching;
      g.current.pinching = false;
      if (!hasLayers || wasPinching) return;

      const t = e.changedTouches?.[0] || e.touches?.[0];
      if (!t) return;
      const x = t.clientX ?? t.x;
      const y = t.clientY ?? t.y;
      const moved = Math.abs(x - g.current.startX) + Math.abs(y - g.current.startY);

      // 拖动过就不算点击
      if (moved >= 10) {
        tapRef.current.lastTime = 0;
        return;
      }

      // 点在某个图层上 → 选中它；点在壳面空白处 → 取消选中（隐藏虚线框/操作图标/壳外半透明部分）
      const layerId = e.target?.dataset?.layerId as string | undefined;
      if (!layerId || layerId !== activeLayerId) {
        tapRef.current.lastTime = 0;
        // 这次点击只负责「换选中」（不顺手做双击全铺）
        setActiveLayerId(layerId || null);
        return;
      }

      // 已选中的图层再点一下：双击 → 在「默认大小」和「100% 铺满」之间切（图片图层才有意义）
      const now = Date.now();
      const isDouble =
        now - tapRef.current.lastTime < 300 &&
        Math.abs(x - tapRef.current.lastX) < 40 &&
        Math.abs(y - tapRef.current.lastY) < 40;

      tapRef.current = { lastTime: isDouble ? 0 : now, lastX: x, lastY: y };
      if (isDouble && activeLayer?.type === 'image') toggleFit();
    },
    [hasLayers, activeLayerId, activeLayer, toggleFit],
  );

  /**
   * 点空白取消选中：作用范围是**整个页面**（不只是线稿图里）
   * - 图层（`layer`）、操作手柄（`handle`）、可点控件（`ui`）不算空白
   * - 刚做过拖动/双指手势时那一下 click 不算（否则缩放着就取消选中了）
   */
  const handleStageTap = useCallback((e: any) => {
    if (gestureRef.current) {
      gestureRef.current = false;
      return;
    }
    const role = e.target?.dataset?.role;
    if (role === 'layer' || role === 'handle' || role === 'ui') return;
    setActiveLayerId(null);
  }, []);

  /**
   * 角上的缩放手柄（拖动即等比缩放，与 editor-crop 的拉伸按钮同一套算法）
   * 反向联动：一上手就把底部工具切回「缩放」（只有缩放/旋转两个手柄有这条联动，
   * 这样右侧操作面板和刻度尺会跟着切到对应工具）
   */
  const onScaleHandleStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      setTool('zoom');
      g.current.startX = e.touches[0].clientX || e.touches[0].x;
      g.current.startY = e.touches[0].clientY || e.touches[0].y;
      g.current.baseScale = transform.scale;
    },
    [hasLayers, transform.scale],
  );

  const onScaleHandleMove = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      const delta = cx - g.current.startX - (cy - g.current.startY);
      const scale = clamp(g.current.baseScale * (1 + delta * 0.005), MIN_SCALE, MAX_SCALE);
      setTransform((prev) => ({ ...prev, scale }));
    },
    [hasLayers, setTransform],
  );

  /** 右下角旋转手柄：以工作区中心为轴心，绕圈连续旋转；一上手把底部工具切回「旋转」（反向联动） */
  const onRotateHandleStart = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      setTool('rotate');
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      g.current.baseRotate = transform.rotate;
      g.current.startAngle = g.current.center ? angleOf(cx, cy, g.current.center) : 0;
      measureWorkspace();
    },
    [hasLayers, transform.rotate, measureWorkspace],
  );

  const onRotateHandleMove = useCallback(
    (e: any) => {
      if (!hasLayers) return;
      e.stopPropagation();
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      if (g.current.center) {
        // 环形手势：累加角度增量，跨 ±180° 折算，方向始终跟手
        const angle = angleOf(cx, cy, g.current.center);
        let delta = angle - g.current.startAngle;
        if (delta > 180) delta -= 360;
        else if (delta < -180) delta += 360;
        g.current.startAngle = angle;
        g.current.baseRotate += delta;
        setTransform((prev) => ({ ...prev, rotate: g.current.baseRotate }));
      } else {
        // 兜底：拿不到轴心时用水平位移驱动
        setTransform((prev) => ({
          ...prev,
          rotate: g.current.baseRotate - (cx - g.current.startX) * 0.5,
        }));
      }
    },
    [hasLayers, setTransform],
  );

  // ========== 刻度尺：拖动控制当前工具的数值（缩放倍数 / 旋转角度） ==========

  const rulerDrag = useRef({ startX: 0, startVal: 1, dragging: false });

  const rulerOffset = useMemo(() => {
    const raw =
      tool === 'rotate'
        ? -transform.rotate * ROTATE_PX_PER_DEG
        : -Math.log2(transform.scale) * ZOOM_PX_PER_OCTAVE;
    return clamp(raw, -HALF_WIDTH, HALF_WIDTH);
  }, [tool, transform.rotate, transform.scale]);

  const rulerValue =
    tool === 'rotate'
      ? `${normalizeRotate(transform.rotate).toFixed(1)}°`
      : transform.scale.toFixed(1);

  const handleRulerTouchStart = useCallback(
    (e: any) => {
      // 阻止冒泡：否则拖刻度尺时照片会同时被单指平移
      e.stopPropagation();
      rulerDrag.current = {
        startX: e.touches[0].clientX || e.touches[0].x,
        startVal: tool === 'rotate' ? transform.rotate : transform.scale,
        dragging: true,
      };
    },
    [tool, transform.rotate, transform.scale],
  );

  const handleRulerTouchMove = useCallback(
    (e: any) => {
      e.stopPropagation();
      if (!rulerDrag.current.dragging || !hasLayers || !focused) return;
      const drag = rulerDrag.current;
      const dx = (e.touches[0].clientX || e.touches[0].x) - drag.startX;
      if (tool === 'rotate') {
        setTransform((prev) => ({
          ...prev,
          rotate: normalizeRotate(drag.startVal - dx / ROTATE_PX_PER_DEG),
        }));
      } else {
        const raw = drag.startVal * Math.pow(2, -dx / ZOOM_PX_PER_OCTAVE);
        const scale = clamp(raw, MIN_SCALE, MAX_SCALE);
        // 撞到上下限时把锚点挪到边界，避免「手往回走数值不动」的空拖
        if (scale !== raw) {
          drag.startVal = scale;
          drag.startX = e.touches[0].clientX || e.touches[0].x;
        }
        setTransform((prev) => ({ ...prev, scale }));
      }
    },
    [tool, hasLayers, focused, setTransform],
  );

  const handleRulerTouchEnd = useCallback((e: any) => {
    e.stopPropagation();
    rulerDrag.current.dragging = false;
  }, []);

  // ========== 底部按钮 ==========

  /** ✓：背景图点确认 → 切到前景图；失焦也能点，当前场景没图层才拦 */
  const handleConfirm = useCallback(() => {
    if (!hasLayers) return;
    if (tab === 'bg') {
      handleTabClick('fg');
      return;
    }
    Taro.showToast({ title: '前景图保存开发中', icon: 'none' });
  }, [hasLayers, tab, handleTabClick]);

  /**
   * 删除图层（画布上的 X 手柄 / 底部 X 按钮 / 抽屉里的 ⊖ 共用）
   *
   * 用户 2026-09-29 要求**不要二次确认**，点了直接删；删完把选中落到相邻图层（优先下面那个），
   * 保持「选中 ⇒ 有虚线框」的直觉；如果当前场景被删空，顺手把图层抽屉关掉（里面没内容了）。
   */
  const handleDeleteLayer = useCallback(
    (targetId?: string) => {
      const id = targetId || activeLayerId;
      if (!id) return;

      const index = layers.findIndex((layer) => layer.id === id);
      const rest = layers.filter((layer) => layer.id !== id);
      updateLayers((prev) => prev.filter((layer) => layer.id !== id));

      if (id === activeLayerId) {
        const next = rest[index - 1] || rest[index] || null;
        setActiveLayerId(next ? next.id : null);
      }
      if (rest.length === 0) setLayerDrawerVisible(false);
    },
    [activeLayerId, layers, updateLayers],
  );

  /** 图层：打开底部图层抽屉；失焦也能点，当前场景没图层才拦 */
  const handleLayerClick = useCallback(() => {
    if (!hasLayers) return;
    setLayerDrawerVisible(true);
  }, [hasLayers]);

  const handleLayerDrawerClose = useCallback(() => {
    setLayerDrawerVisible(false);
  }, []);

  /** 抽屉的列表数据：**视觉从上到下**（最上层在最前），所以把数组反过来 */
  const layerItems = useMemo(
    () =>
      [...layers].reverse().map((layer) => ({
        id: layer.id,
        thumb: layer.type === 'image' ? layer.src : undefined,
      })),
    [layers],
  );

  /** 抽屉拖动排序：传进来的是**从上到下**的 id，转回数组顺序（从下到上）写回 */
  const handleReorder = useCallback(
    (ids: string[]) => {
      updateLayers((prev) => {
        const map = new Map(prev.map((layer) => [layer.id, layer]));
        const next: EditorLayer[] = [];
        ids.forEach((id) => {
          const layer = map.get(id);
          if (layer) next.push(layer);
        });
        return next.length === prev.length ? next.reverse() : prev;
      });
    },
    [updateLayers],
  );

  /** 虚线框尺寸：跟随选中图层（基准 × 当前缩放），圆角固定 8px 不随缩放变 */
  const frameSize = useMemo(
    () => ({ w: baseSize.w * transform.scale, h: baseSize.h * transform.scale }),
    [baseSize, transform.scale],
  );

  return {
    selection,
    art,
    layout,
    layers,
    activeLayer,
    activeLayerId,
    baseSize,
    transform,
    frameSize,
    hasLayers,
    canUseForeground,
    focused,
    handleStageTap,
    tab,
    handleTabClick,
    tool,
    handleToolClick,
    panelItems,
    handlePanelItem,
    handleChooseImage,
    rulerOffset,
    rulerValue,
    handleRulerTouchStart,
    handleRulerTouchMove,
    handleRulerTouchEnd,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onScaleHandleStart,
    onScaleHandleMove,
    onRotateHandleStart,
    onRotateHandleMove,
    handleConfirm,
    handleDeleteLayer,
    handleLayerClick,
    layerDrawerVisible,
    layerItems,
    handleLayerDrawerClose,
    handleReorder,
  };
}
