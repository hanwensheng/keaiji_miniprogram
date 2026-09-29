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
 * 编辑区（设计区）逻辑
 *
 * 图层（从下到上）：壳底色 → 用户照片 → **线稿图**（透明=可印区、摄像头不透明，天然挡住照片）
 * 触摸手势绑在**工作区外层容器**上，线稿图 pointer-events:none，所以隔着线稿图也能拖拽/缩放照片。
 *
 * TODO: 前景图（文字 / 贴纸）、图层（复制 / 置顶）、导出下单（Canvas 合成 + 摄像头区镂空）待做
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

  // 用户照片 + 变换（scale=1 = 默认适配尺寸：整图放进壳内且手柄点得到；coverScale 才是「100% 铺满」）
  const [imageUrl, setImageUrl] = useState('');
  const [baseSize, setBaseSize] = useState({ w: 0, h: 0 });
  const [transform, setTransform] = useState<Transform>({ scale: 1, x: 0, y: 0, rotate: 0 });
  const hasImage = !!imageUrl;

  // 背景图 / 前景图（未传图时前景图不可用；背景图确认后自动切前景图）
  const [tab, setTab] = useState<EditorTab>('bg');

  /**
   * 焦点：点图片 → 聚焦（显示虚线框 + 四个操作图标 + 壳外半透明部分）；
   * 点空白区域 → 失焦（这些都隐藏）。多图层（文字/描边）以后按「当前选中图层」来管。
   */
  const [focused, setFocused] = useState(false);
  const handleTabClick = useCallback(
    (next: EditorTab) => {
      if (next === 'fg' && !hasImage) return;
      setTab(next);
    },
    [hasImage],
  );

  // 底部工具（未传图 / 未选中图层时全部禁用）
  const [tool, setTool] = useState<EditTool>('zoom');
  const handleToolClick = useCallback(
    (next: EditTool) => {
      if (!hasImage || !focused) return;
      setTool(next);
    },
    [hasImage, focused],
  );
  const panelItems = PANEL_BY_TOOL[tool];

  /** 右侧操作项（TODO: 图层能力等前景图元素做出来后接） */
  const handlePanelItem = useCallback((id: string, label: string) => {
    Taro.showToast({ title: `${label}开发中`, icon: 'none' });
    void id;
  }, []);

  /**
   * 照片默认摆放：按比例缩放到工作区**可视范围内**并居中（`scale = 1` 就是这个尺寸）
   *
   * 之前按「最长边」缩（最长边 = 工作区最长边），横图会被撑到 430px 宽、超出工作区，
   * 虚线框和角上的手柄就跑到可视区外点不到了；现在改成 contain + 两侧留出 12px，
   * 保证「虚线框 + 手柄」始终落在工作区内。小图不放大，保持原始尺寸。
   */
  const applyImage = useCallback(
    (filePath: string) => {
      const resetTransform = { scale: 1, x: 0, y: 0, rotate: 0 };
      Taro.getImageInfo({ src: filePath })
        .then((info) => {
          const maxW = Math.max(layout.width - FIT_INSET, 40);
          const maxH = Math.max(layout.height - FIT_INSET, 40);
          const fit = Math.min(1, maxW / info.width, maxH / info.height);
          const w = Math.round(info.width * fit);
          const h = Math.round(info.height * fit);
          setBaseSize({ w, h });
          setTransform(resetTransform);
          setImageUrl(filePath);
          setFocused(true); // 刚带入的图片默认是选中状态
        })
        .catch(() => {
          setBaseSize({ w: layout.width, h: layout.height });
          setTransform(resetTransform);
          setImageUrl(filePath);
          setFocused(true);
        });
    },
    [layout],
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
      if (!hasImage) return;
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
    [hasImage, transform.x, transform.y, transform.scale],
  );

  const onTouchMove = useCallback(
    (e: any) => {
      // 失焦时不能操作（要先点图片获取焦点），拖动/缩放一律不生效
      if (!hasImage || !focused) return;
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
    [hasImage, focused],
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
      return { scale: isCover ? 1 : coverScale, x: 0, y: 0, rotate: prev.rotate };
    });
  }, [coverScale]);

  const tapRef = useRef({ lastTime: 0, lastX: 0, lastY: 0 });

  const onTouchEnd = useCallback(
    (e: any) => {
      const wasPinching = g.current.pinching;
      g.current.pinching = false;
      if (!hasImage || wasPinching) return;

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

      // 点在图片上 → 聚焦；点在壳面空白处 → 失焦（隐藏虚线框/操作图标/壳外半透明部分）
      const onPhoto = e.target?.dataset?.role === 'photo';
      if (!onPhoto || !focused) {
        tapRef.current.lastTime = 0;
        // 未聚焦 → 这次点击只负责「选中」（不顺手做双击全铺）
        setFocused(onPhoto);
        return;
      }

      setFocused(true);
      const now = Date.now();
      const isDouble =
        now - tapRef.current.lastTime < 300 &&
        Math.abs(x - tapRef.current.lastX) < 40 &&
        Math.abs(y - tapRef.current.lastY) < 40;

      tapRef.current = { lastTime: isDouble ? 0 : now, lastX: x, lastY: y };
      if (isDouble) toggleFit();
    },
    [hasImage, focused, toggleFit],
  );

  /**
   * 点空白失焦：作用范围是**整个页面**（不只是线稿图里）
   * - 图片（`photo`）、操作手柄（`handle`）、可点控件（`ui`）不算空白
   * - 刚做过拖动/双指手势时那一下 click 不算（否则缩放着就失焦了）
   */
  const handleStageTap = useCallback((e: any) => {
    if (gestureRef.current) {
      gestureRef.current = false;
      return;
    }
    const role = e.target?.dataset?.role;
    if (role === 'photo' || role === 'handle' || role === 'ui') return;
    setFocused(false);
  }, []);

  /** 角上的缩放手柄（拖动即等比缩放，与 editor-crop 的拉伸按钮同一套算法） */
  const onScaleHandleStart = useCallback(
    (e: any) => {
      if (!hasImage) return;
      e.stopPropagation();
      g.current.startX = e.touches[0].clientX || e.touches[0].x;
      g.current.startY = e.touches[0].clientY || e.touches[0].y;
      g.current.baseScale = transform.scale;
    },
    [hasImage, transform.scale],
  );

  const onScaleHandleMove = useCallback(
    (e: any) => {
      if (!hasImage) return;
      e.stopPropagation();
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      const delta = cx - g.current.startX - (cy - g.current.startY);
      const scale = clamp(g.current.baseScale * (1 + delta * 0.005), MIN_SCALE, MAX_SCALE);
      setTransform((prev) => ({ ...prev, scale }));
    },
    [hasImage],
  );

  /** 右下角旋转手柄：以工作区中心为轴心，绕圈连续旋转 */
  const onRotateHandleStart = useCallback(
    (e: any) => {
      if (!hasImage) return;
      e.stopPropagation();
      const cx = e.touches[0].clientX || e.touches[0].x;
      const cy = e.touches[0].clientY || e.touches[0].y;
      g.current.baseRotate = transform.rotate;
      g.current.startAngle = g.current.center ? angleOf(cx, cy, g.current.center) : 0;
      measureWorkspace();
    },
    [hasImage, transform.rotate, measureWorkspace],
  );

  const onRotateHandleMove = useCallback(
    (e: any) => {
      if (!hasImage) return;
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
    [hasImage],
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
      if (!rulerDrag.current.dragging || !hasImage || !focused) return;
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
    [tool, hasImage, focused],
  );

  const handleRulerTouchEnd = useCallback((e: any) => {
    e.stopPropagation();
    rulerDrag.current.dragging = false;
  }, []);

  // ========== 底部按钮 ==========

  /** ✓：背景图点确认 → 切到前景图（前景图元素待做）；失焦也能点，没传图才拦 */
  const handleConfirm = useCallback(() => {
    if (!hasImage) return;
    if (tab === 'bg') {
      setTab('fg');
      return;
    }
    Taro.showToast({ title: '前景图保存开发中', icon: 'none' });
  }, [hasImage, tab]);

  /** X：移除当前图片（回到未传图状态） */
  const handleRemoveImage = useCallback(() => {
    if (!hasImage || !focused) return;
    Taro.showModal({ title: '提示', content: '确定移除当前图片吗？' })
      .then((res) => {
        if (!res.confirm) return;
        setImageUrl('');
        setBaseSize({ w: 0, h: 0 });
        setTransform({ scale: 1, x: 0, y: 0, rotate: 0 });
        setTab('bg');
        setFocused(false);
      })
      .catch(() => {});
  }, [hasImage, focused]);

  /** 图层（TODO: 前景图元素做出来后接图层列表）；失焦也能点，没传图才拦 */
  const handleLayerClick = useCallback(() => {
    if (!hasImage) return;
    Taro.showToast({ title: '图层开发中', icon: 'none' });
  }, [hasImage]);

  /** 虚线框尺寸：跟随图片（原始基准 × 当前缩放），圆角固定 8px 不随缩放变 */
  const frameSize = useMemo(
    () => ({ w: baseSize.w * transform.scale, h: baseSize.h * transform.scale }),
    [baseSize, transform.scale],
  );

  return {
    selection,
    art,
    layout,
    imageUrl,
    baseSize,
    transform,
    frameSize,
    hasImage,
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
    handleRemoveImage,
    handleLayerClick,
  };
}
