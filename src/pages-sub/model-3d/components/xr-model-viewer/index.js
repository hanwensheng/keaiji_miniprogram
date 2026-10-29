/* eslint-disable no-undef */

/**
 * 拖动灵敏度（度/1px）：左右、上下分开 —— 上下更钝一些，手抖不会带出明显俯仰
 * （原先是统一 0.35，用户 2026-10-29："还是有点前后仰，好像是灵敏度太高了"）
 */
const YAW_DEG_PER_PX = 0.3;
const TILT_DEG_PER_PX = 0.2;
/**
 * 方向锁：手指越过这个距离后，判定**本次拖动只吃更明显的那根轴** ——
 * 横向划动时就算手指有上下偏移，也不会把模型带得前后仰（用户 2026-10-29 的诉求："保持一条直线平面"）
 */
const AXIS_LOCK_PX = 6;
/**
 * 旋转范围限制（用户 2026-10-29："左右旋转 90 度就是只能立起来，看不到背面，上下 45 度就行"）
 * - `YAW_LIMIT`（左右，绕 Y）±90°：从正面转到侧面就到底，永远看不到背面
 * - `TILT_LIMIT`（上下，绕 X）±45°：避免翻到底部/顶部看穿模型
 */
const YAW_LIMIT = 90;
const TILT_LIMIT = 45;
/** 一帧的时长：拖动更新合并到 ~60fps，避免事件频率高于帧率时白跑跨层 */
const FRAME_MS = 16;
/** 惯性：每帧衰减系数 / 低于这个角速度（度/帧）就停 */
const INERTIA_DECAY = 0.94;
const INERTIA_MIN = 0.08;
/** 进场自动左右轻摆：总时长 / 最大角度 */
const SWING_DURATION = 2000;
const SWING_MAX_ANGLE = 20;

/**
 * 优先用 xr-frame 的 Transform API 直接写旋转（逻辑层 → 渲染层一条指令，比 setData 的
 * 「JS → 视图 → 属性 → xr-frame」少一次往返，更跟手）。
 *
 * ⚠️ 这个接口在文档里查不到签名（官方文档 404），真机若发现**摆动和拖动都没了**，
 * 把它改成 `false` 就会退回 `rotation` 属性绑定 + setData 那条路（功能一定可用，只是略钝）。
 */
const USE_TRANSFORM_API = true;

/** 从 touch 事件里取坐标（xr-frame 的 touch 事件里是 pageX/pageY，兼容其它形态） */
function pickPoint(e) {
  const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (!touch) return null;
  const x =
    touch.clientX !== undefined ? touch.clientX : touch.pageX !== undefined ? touch.pageX : touch.x;
  const y =
    touch.clientY !== undefined ? touch.clientY : touch.pageY !== undefined ? touch.pageY : touch.y;
  if (x === undefined || y === undefined) return null;
  return { x, y };
}

const clampTilt = (value) => Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, value));
const clampYaw = (value) => Math.max(-YAW_LIMIT, Math.min(YAW_LIMIT, value));

/**
 * xr-frame 3D 模型查看器
 *
 * 旋转 = **转外层 pivot**（`model-pivot`），内层 `xr-gltf` 用 position 把包围盒中心挪到 pivot 原点，
 * 所以是绕模型自身中心转；相机固定不动（不用 `camera-orbit-control`，那个绕场景原点会"拉近"）。
 *
 * ⚠️ **手势只能用 xr-frame 自己的事件系统**：`scene.event.add('touchstart'|'touchmove'|'touchend', fn)`
 * （`handleSceneReady` 里注册、`detached` 里注销）。wxml 上的 `bindtouch*` 一律收不到 —— 2026-10-29 踩过两次。
 */
Component({
  properties: {
    modelSrc: {
      type: String,
      value: '',
      observer: 'onModelSrcChange',
    },
    scale: {
      type: String,
      value: '1 1 1',
    },
    position: {
      type: String,
      value: '0 0 0',
    },
    /** 物理渲染宽度（CSS px × 设备像素比）—— 给 `xr-scene` 的 width，决定实际像素量 */
    renderWidth: {
      type: Number,
      value: 0,
    },
    /** 物理渲染高度 */
    renderHeight: {
      type: Number,
      value: 0,
    },
  },

  data: {
    currentModelId: '',
    /** 模型解析/加载中：中央转一个小白圈，避免黑屏干等 */
    loading: true,
    /** 加载失败时在场景上盖一层文案（否则页面就是纯黑，什么都看不到） */
    errorText: '',
    /** 走 setData 退路时才用（`USE_TRANSFORM_API = false` 时）；两个轴分两层节点，避免欧拉耦合 */
    rotationX: '0 0 0',
    rotationY: '0 0 0',
  },

  lifetimes: {
    attached() {
      this._rotX = 0;
      this._rotY = 0;
      this._drag = null;
      this._lastMove = null;
      this._axis = '';
      this._velX = 0;
      this._velY = 0;
      this._applyTimer = null;
      this._inertiaTimer = null;
      this._swingTimer = null;
      this._onTouchStart = this.handleTouchStart.bind(this);
      this._onTouchMove = this.handleTouchMove.bind(this);
      this._onTouchEnd = this.handleTouchEnd.bind(this);
    },
    detached() {
      this._drag = null;
      this.stopAutoSwing();
      this.stopInertia();
      this.cancelPendingApply();
      this.bindSceneEvents(false);
      this.scene = null;
    },
  },

  methods: {
    handleSceneReady(e) {
      const scene = e.detail && e.detail.value;
      if (!scene) return;
      this.scene = scene;
      // 手势走 xr-frame 自己的事件系统（wxml 上的 bindtouch* 在 xr-scene 上收不到）
      this.bindSceneEvents(true);
      if (this.data.modelSrc) {
        this.loadModel(this.data.modelSrc);
      }
    },

    /** 注册 / 注销场景的触摸手势（xr-frame：`scene.event.add('touchstart', fn)`） */
    bindSceneEvents(bind) {
      if (!this.scene || !this.scene.event) return;
      const action = bind ? 'add' : 'remove';
      this.scene.event[action]('touchstart', this._onTouchStart);
      this.scene.event[action]('touchmove', this._onTouchMove);
      this.scene.event[action]('touchend', this._onTouchEnd);
      this.scene.event[action]('touchcancel', this._onTouchEnd);
    },

    /**
     * 取两层节点的 Transform：`model-tilt`（只转 X）+ `model-pivot`（只转 Y）
     * 拿不到就返回 null → 退回属性绑定
     */
    getTransforms() {
      if (!USE_TRANSFORM_API) return null;
      try {
        const xr = wx.getXrFrameSystem && wx.getXrFrameSystem();
        if (!this.scene || !xr) return null;
        const tiltNode = this.scene.getNodeById('model-tilt');
        const pivotNode = this.scene.getNodeById('model-pivot');
        const tilt = tiltNode && tiltNode.getComponent(xr.Transform);
        const pivot = pivotNode && pivotNode.getComponent(xr.Transform);
        if (!tilt || !pivot) return null;
        if (typeof tilt.setData !== 'function' || typeof pivot.setData !== 'function') return null;
        return { tilt, pivot };
      } catch (err) {
        return null;
      }
    },

    /**
     * 写旋转（优先 Transform API，其次 setData 属性）
     *
     * ⚠️ 两个轴**分别写在两层节点上**：同一个节点同时有 x/y 时，欧拉角会耦合 —— 左右转的时候
     * 模型会跟着前后仰（用户 2026-10-29："左右旋转的时候上下他也会跟着动前后，我想保持一条直线平面"）。
     */
    applyRotation() {
      const rx = Math.round(this._rotX);
      const ry = Math.round(this._rotY);
      const transforms = this.getTransforms();
      if (transforms) {
        try {
          transforms.tilt.setData({ rotation: { x: rx, y: 0, z: 0 } });
          transforms.pivot.setData({ rotation: { x: 0, y: ry, z: 0 } });
          return;
        } catch (err) {
          // 落到属性绑定那条路
        }
      }
      this.setData({ rotationX: `${rx} 0 0`, rotationY: `0 ${ry} 0` });
    },

    /** 合并到 ~60fps：一帧内多次 touchmove 只写一次旋转 */
    scheduleApply() {
      if (this._applyTimer) return;
      this._applyTimer = setTimeout(() => {
        this._applyTimer = null;
        this.applyRotation();
      }, FRAME_MS);
    },

    cancelPendingApply() {
      if (this._applyTimer) {
        clearTimeout(this._applyTimer);
        this._applyTimer = null;
      }
    },

    /** 记录按下位置与当前角度，同时停掉摆动/惯性；`_axis` 为空 = 还没判定本次拖动的方向 */
    handleTouchStart(e) {
      this.stopAutoSwing();
      this.stopInertia();
      const point = pickPoint(e);
      if (!point) return;
      this._drag = { x: point.x, y: point.y, rotX: this._rotX, rotY: this._rotY };
      this._lastMove = null;
      this._axis = '';
      this._velX = 0;
      this._velY = 0;
    },

    /**
     * 水平拖动 = 绕 Y 轴转；垂直拖动 = 上下俯仰（限幅）
     * 越过 `AXIS_LOCK_PX` 后锁轴：横划只转左右、竖划只做俯仰，避免"横着划结果前后仰"
     */
    handleTouchMove(e) {
      if (!this._drag) return;
      const point = pickPoint(e);
      if (!point) return;

      const dxPx = point.x - this._drag.x;
      const dyPx = point.y - this._drag.y;

      // 方向锁：只在起手阶段判定一次，之后整个手势都锁在同一根轴上
      if (!this._axis && Math.abs(dxPx) + Math.abs(dyPx) > AXIS_LOCK_PX) {
        this._axis = Math.abs(dxPx) >= Math.abs(dyPx) ? 'y' : 'x';
      }
      const allowYaw = this._axis !== 'x';
      const allowTilt = this._axis !== 'y';

      const now = Date.now();
      const nextRotY = allowYaw ? clampYaw(this._drag.rotY + dxPx * YAW_DEG_PER_PX) : this._rotY;
      const nextRotX = allowTilt ? clampTilt(this._drag.rotX + dyPx * TILT_DEG_PER_PX) : this._rotX;

      // 角速度（度/帧）：用相邻两次 move 的位移估算，供松手后的惯性用
      if (this._lastMove) {
        const elapsed = Math.max(now - this._lastMove.t, 8);
        const frames = Math.max(elapsed / FRAME_MS, 1);
        this._velY = (nextRotY - this._lastMove.rotY) / frames;
        this._velX = (nextRotX - this._lastMove.rotX) / frames;
      }
      this._lastMove = { t: now, rotY: nextRotY, rotX: nextRotX };

      this._rotY = nextRotY;
      this._rotX = nextRotX;
      this.scheduleApply();
    },

    /** 松手：带着速度继续衰减旋转（惯性），约 1 秒停住；只有锁定的那根轴会滑 */
    handleTouchEnd() {
      const axis = this._axis;
      const velX = axis === 'y' ? 0 : this._velX;
      const velY = axis === 'x' ? 0 : this._velY;
      this._drag = null;
      this._lastMove = null;
      this._axis = '';
      this.startInertia(velX, velY);
    },

    startInertia(velX, velY) {
      this.stopInertia();
      if (Math.abs(velX) < INERTIA_MIN && Math.abs(velY) < INERTIA_MIN) return;
      this._velX = velX;
      this._velY = velY;

      const step = () => {
        this._velX *= INERTIA_DECAY;
        this._velY *= INERTIA_DECAY;

        // 撞到左右 / 上下限位就立刻泄掉对应方向的速度，避免在边界"抖动"
        const nextY = clampYaw(this._rotY + this._velY);
        if (nextY !== this._rotY + this._velY) this._velY = 0;
        this._rotY = nextY;

        const nextX = clampTilt(this._rotX + this._velX);
        if (nextX !== this._rotX + this._velX) this._velX = 0;
        this._rotX = nextX;

        this.applyRotation();
        if (Math.abs(this._velX) > INERTIA_MIN || Math.abs(this._velY) > INERTIA_MIN) {
          this._inertiaTimer = setTimeout(step, FRAME_MS);
        } else {
          this._inertiaTimer = null;
        }
      };
      this._inertiaTimer = setTimeout(step, FRAME_MS);
    },

    stopInertia() {
      if (this._inertiaTimer) {
        clearTimeout(this._inertiaTimer);
        this._inertiaTimer = null;
      }
    },

    /** 进场轻摆一下（转模型，不转相机） */
    startAutoSwing() {
      this.stopAutoSwing();
      const startTime = Date.now();
      const tick = () => {
        const progress = Math.min((Date.now() - startTime) / SWING_DURATION, 1);
        this._rotY = Math.sin(progress * Math.PI * 2) * SWING_MAX_ANGLE * (1 - progress);
        this.applyRotation();
        if (progress < 1) {
          this._swingTimer = setTimeout(tick, FRAME_MS);
        } else {
          this._swingTimer = null;
          this._rotY = 0;
          this.applyRotation();
        }
      };
      this._swingTimer = setTimeout(tick, FRAME_MS);
    },

    stopAutoSwing() {
      if (this._swingTimer) {
        clearTimeout(this._swingTimer);
        this._swingTimer = null;
      }
    },

    loadModel(src) {
      if (!this.scene || !src) return;
      const assetId = 'model-' + Date.now();
      this._currentAssetId = assetId;
      this.setData({ errorText: '', loading: true });

      const result = this.scene.assets.loadAsset({
        type: 'gltf',
        assetId,
        src,
      });

      if (result && result.then) {
        result
          .then(() => {
            if (this._currentAssetId === assetId) {
              this.setData({ currentModelId: assetId, loading: false });
              this.startAutoSwing();
            }
          })
          .catch((err) => {
            console.error('[xr-model-viewer] 模型加载失败:', err);
            // 解不出来时给出提示，别让用户对着纯黑屏（常见原因：模型导出带了 normalized 顶点色，xr-frame 不支持）
            if (this._currentAssetId === assetId) {
              this.setData({ errorText: '模型加载失败，请稍后重试', loading: false });
            }
          });
      }
    },
  },
});
