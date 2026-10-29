import Taro from '@tarojs/taro';

/**
 * 读 glb 的包围盒（**不下载整个模型**，只用 Range 取头部 512KB 里的 JSON chunk）
 *
 * 为什么要自己算：后台导出的 glb 原点不一定在模型中心、尺寸也不统一，写死 `scale` / `position`
 * 换一个模型就错（2026-10-29 连踩：不居中 → 看着像绕外圈转、还忽大忽小）。有了包围盒就能像
 * web 端 `<model-viewer>` 那样**按模型自动居中 + 按尺寸自动定缩放**。
 *
 * 返回的 `center` / `size` 是 **glTF 场景空间**（= `xr-gltf` 渲染的内容空间，未乘节点 scale）。
 */

export interface GlbBounds {
  center: [number, number, number];
  size: [number, number, number];
}

type Mat4 = number[];

const GLB_MAGIC = 0x46546c67; // 'glTF'
/** 只取头部这么多字节，正常 glb 的 JSON chunk 都在这里面 */
const HEAD_BYTES = 512 * 1024;

/** UTF-8 解码（小程序没有 TextDecoder） */
function decodeUtf8(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    i += 1;
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i] & 0x3f));
      i += 1;
    } else if (b < 0xf0) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[i] & 0x3f) << 6) | (bytes[i + 1] & 0x3f),
      );
      i += 2;
    } else {
      const cp =
        ((b & 0x07) << 18) |
        ((bytes[i] & 0x3f) << 12) |
        ((bytes[i + 1] & 0x3f) << 6) |
        (bytes[i + 2] & 0x3f);
      i += 3;
      const v = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    }
  }
  return out;
}

function fromTRS(t: number[], q: number[], s: number[]): Mat4 {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  const [sx, sy, sz] = s;
  return [
    (1 - (yy + zz)) * sx,
    (xy + wz) * sx,
    (xz - wy) * sx,
    0,
    (xy - wz) * sy,
    (1 - (xx + zz)) * sy,
    (yz + wx) * sy,
    0,
    (xz + wy) * sz,
    (yz - wx) * sz,
    (1 - (xx + yy)) * sz,
    0,
    t[0],
    t[1],
    t[2],
    1,
  ];
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out: number[] = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += a[k * 4 + r] * b[c * 4 + k];
      }
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function applyPoint(m: Mat4, p: number[]): [number, number, number] {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

interface GltfJson {
  scenes?: { nodes?: number[] }[];
  scene?: number;
  nodes?: any[];
  meshes?: any[];
  accessors?: any[];
}

function computeBounds(json: GltfJson): GlbBounds | null {
  const nodes = json.nodes || [];
  const meshes = json.meshes || [];
  const accessors = json.accessors || [];
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes || nodes.map((_, i) => i);

  let min: number[] | null = null;
  let max: number[] | null = null;

  const acc = (p: number[]) => {
    if (!min || !max) {
      min = [...p];
      max = [...p];
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  };

  const walk = (index: number, parent: Mat4) => {
    const node = nodes[index];
    if (!node) return;
    const local: Mat4 = node.matrix
      ? node.matrix
      : fromTRS(
          node.translation || [0, 0, 0],
          node.rotation || [0, 0, 0, 1],
          node.scale || [1, 1, 1],
        );
    const world = multiply(parent, local);

    if (node.mesh !== undefined) {
      const primitives = meshes[node.mesh]?.primitives || [];
      primitives.forEach((primitive: any) => {
        const accessor = accessors[primitive.attributes?.POSITION];
        if (!accessor || !accessor.min || !accessor.max) return;
        for (let cx = 0; cx < 2; cx += 1) {
          for (let cy = 0; cy < 2; cy += 1) {
            for (let cz = 0; cz < 2; cz += 1) {
              const corner = [
                (cx ? accessor.max : accessor.min)[0],
                (cy ? accessor.max : accessor.min)[1],
                (cz ? accessor.max : accessor.min)[2],
              ];
              acc(applyPoint(world, corner));
            }
          }
        }
      });
    }

    (node.children || []).forEach((child: number) => walk(child, world));
  };

  roots.forEach((index) => walk(index, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));

  if (!min || !max) return null;
  const minV: number[] = min;
  const maxV: number[] = max;
  return {
    center: [(minV[0] + maxV[0]) / 2, (minV[1] + maxV[1]) / 2, (minV[2] + maxV[2]) / 2],
    size: [maxV[0] - minV[0], maxV[1] - minV[1], maxV[2] - minV[2]],
  };
}

/** 读模型包围盒；任何一步失败都返回 null（调用方用兜底常量） */
export async function readGlbBounds(url: string): Promise<GlbBounds | null> {
  try {
    const res = await Taro.request({
      url,
      method: 'GET',
      responseType: 'arraybuffer',
      header: { Range: `bytes=0-${HEAD_BYTES - 1}` },
    });
    const buffer = res.data as ArrayBuffer;
    if (!buffer || buffer.byteLength < 20) return null;

    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== GLB_MAGIC) return null;

    const jsonLength = view.getUint32(12, true);
    // Range 被截断（JSON chunk 超出头部）→ 放弃，避免半截 JSON 解析出错误包围盒
    if (20 + jsonLength > buffer.byteLength) return null;

    const json = JSON.parse(decodeUtf8(new Uint8Array(buffer, 20, jsonLength))) as GltfJson;
    return computeBounds(json);
  } catch (err) {
    console.warn('[3D] 读取模型包围盒失败，用兜底参数：', err);
    return null;
  }
}
