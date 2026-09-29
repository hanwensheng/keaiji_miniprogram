/**
 * 设计图 / 截图量尺工具（开发时手动跑，不参与小程序与 H5 构建）
 *
 * 为什么需要它：这台机器上 python3 被 Xcode 许可卡住、ffmpeg/imagemagick 没装、
 * sips 也不能按偏移裁图，所以这里用 Node 自带 zlib 手写 PNG 解码（IHDR/IDAT + 反过滤 → RGBA），
 * 用来把设计图里的 px 和颜色读准，而不是靠肉眼估。
 *
 * 用法（图片路径走 IMG 环境变量，子命令参数按下面写）：
 *   IMG=xxx.png node tools/png-measure.mjs info
 *   IMG=xxx.png node tools/png-measure.mjs px 40 160
 *   IMG=xxx.png node tools/png-measure.mjs runs-x 210 0 450     # 横扫某一行，看颜色分段
 *   IMG=xxx.png node tools/png-measure.mjs runs-y 210 120 900   # 竖扫某一列
 *   IMG=xxx.png node tools/png-measure.mjs bbox 45 248 208 342 220   # 某区域墨迹包围盒（阈值 220）
 *   IMG=xxx.png node tools/png-measure.mjs rows 120 258 198 300 120  # 逐行墨迹像素数（看文字行位置）
 *   IMG=xxx.png node tools/png-measure.mjs cols 266 216 370 238 110  # 逐列墨迹像素数（看文字左右边界）
 *   IMG=xxx.png node tools/png-measure.mjs dark 222 120 288 144      # 某区域最深像素 + 出现最多的颜色
 *   IMG=xxx.png node tools/png-measure.mjs color 200 195 380 248 "#fedf75" 30  # 找指定颜色的包围盒
 *   IMG=xxx.png node tools/png-measure.mjs crop 85 80 400 280 4 /tmp/card.png  # 裁切放大另存，便于看图
 *
 * 定标尺（每次量图第一步）：先用 runs-x / runs-y 量出一个"已知设计值"的像素跨度，
 * 例如抽屉内容宽 335px ↔ 图像 627px，则 缩放比 = 627/335 ≈ 1.87，
 * 之后 设计px = 图像px / 缩放比。至少用两个不同元素（如白面板高、图标宽）交叉验证再开量。
 *
 * 注意：JSX 字面量里的中文在产物里会被 Babel 转成 \uXXXX 转义，.ts 数据里的中文保持原样，
 * 所以别用 grep 中文来判断"有没有编进产物"。
 */

import fs from 'node:fs';
import zlib from 'node:zlib';

const USAGE = `png-measure —— 设计图 / 截图量尺工具

用法：IMG=图片路径 node tools/png-measure.mjs <命令> [参数...]

命令：
  info                                  输出图片尺寸
  px     x y                            某点颜色
  runs-x y x0 x1                        沿第 y 行横扫，按颜色分段输出（量边界/分隔线/描边）
  runs-y x y0 y1                        沿第 x 列竖扫，同上
  bbox   x0 y0 x1 y1 [阈值=160]          区域内暗于阈值的像素包围盒（量文字/图形尺寸与位置）
  rows   x0 y0 x1 y1 [阈值=160]          区域内逐行暗像素数（量文字行高与行位置）
  cols   x0 y0 x1 y1 [阈值=160]          区域内逐列暗像素数（量文字左右边界）
  dark   x0 y0 x1 y1                    区域内最深像素的颜色 + 出现最多的颜色（量文字/描边真实色）
  color  x0 y0 x1 y1 #rrggbb [容差=24]   区域内指定颜色的包围盒（量黄勾、色块等）
  crop   x0 y0 x1 y1 [放大=3] [输出=/tmp/out.png]   裁切放大另存 PNG，便于直接看图

透明度（alpha）相关 —— 量线稿图/透明素材用：
  alpha-bbox   [阈值=16]                  整图不透明部分的包围盒（量透明素材的实体范围）
  alpha-runs-x y x0 x1 [阈值=16]          沿某行看不透明区间的分段（量壳宽、摄像头宽度）
  alpha-runs-y x y0 y1 [阈值=16]          沿某列看不透明区间的分段
  alpha-edge-x y0 y1 x0 x1 [阈值=16]      逐行找第一个不透明像素的 x（量圆角弧线/左边缘）
  alpha-edge-y x0 x1 y0 y1 [阈值=16]      逐个 x 找第一个不透明像素的 y（量上边缘）
`;

function decodePNG(file) {
  const buf = fs.readFileSync(file);
  let pos = 8;
  let w = 0;
  let h = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  let palette = null;
  let trns = null;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('only bitDepth 8 supported, got ' + bitDepth);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error('unsupported colorType ' + colorType);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = Buffer.alloc(w * h * 4);
  const prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    raw.copy(cur, 0, p, p + stride);
    p += stride;
    // 逐字节反过滤
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = cur[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a);
        const pb = Math.abs(pp - b);
        const pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 0xff;
    }
    cur.copy(prev);
    // 统一展开成 RGBA
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (colorType === 6) {
        out[o] = cur[x * 4];
        out[o + 1] = cur[x * 4 + 1];
        out[o + 2] = cur[x * 4 + 2];
        out[o + 3] = cur[x * 4 + 3];
      } else if (colorType === 2) {
        out[o] = cur[x * 3];
        out[o + 1] = cur[x * 3 + 1];
        out[o + 2] = cur[x * 3 + 2];
        out[o + 3] = 255;
      } else if (colorType === 3) {
        const idx = cur[x];
        out[o] = palette[idx * 3];
        out[o + 1] = palette[idx * 3 + 1];
        out[o + 2] = palette[idx * 3 + 2];
        out[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else if (colorType === 0) {
        out[o] = out[o + 1] = out[o + 2] = cur[x];
        out[o + 3] = 255;
      } else if (colorType === 4) {
        out[o] = out[o + 1] = out[o + 2] = cur[x * 2];
        out[o + 3] = cur[x * 2 + 1];
      }
    }
  }
  return { w, h, data: out };
}

function encodePNG({ w, h, data }) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    data.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const chunk = (type, payload) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(payload.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), payload]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function hex(data, w, x, y) {
  const o = (y * w + x) * 4;
  const rgb = '#' + [data[o], data[o + 1], data[o + 2]].map(pad).join('');
  return data[o + 3] === 255 ? rgb : `${rgb}(a${data[o + 3]})`;
}

function pad(v) {
  return v.toString(16).padStart(2, '0');
}

function lum(data, w, x, y) {
  const o = (y * w + x) * 4;
  return (data[o] * 299 + data[o + 1] * 587 + data[o + 2] * 114) / 1000;
}

function load() {
  const file = process.env.IMG;
  if (!file) {
    console.error('缺少图片路径：请用 IMG=xxx.png node tools/png-measure.mjs ...');
    process.exit(1);
  }
  return decodePNG(file);
}

/** 坐标夹到 0..max（越界时提示，避免直接抛栈追踪） */
function limit(v, max) {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) {
    console.error(`注意：坐标 ${v} 小于 0，已按 0 处理`);
    return 0;
  }
  if (v > max) {
    console.error(`注意：坐标 ${v} 超出上限 ${max}，已按 ${max} 处理`);
    return max;
  }
  return v;
}

const num = (i, fallback) => (args[i] === undefined ? fallback : Number(args[i]));
/** 取 x0 y0 x1 y1 四个参数并按图片尺寸夹边 */
const coords = (img) => ({
  x0: limit(num(0), img.w - 1),
  y0: limit(num(1), img.h - 1),
  x1: limit(num(2), img.w - 1),
  y1: limit(num(3), img.h - 1),
});

/** 沿一行/一列扫描，按颜色分段输出 */
function printRuns(img, axis, fixed, from, to) {
  const at =
    axis === 'x' ? (i) => hex(img.data, img.w, i, fixed) : (i) => hex(img.data, img.w, fixed, i);
  const label = axis === 'x' ? 'x' : 'y';
  let prev = null;
  let start = from;
  for (let i = from; i <= to; i++) {
    const c = at(i);
    if (c !== prev) {
      if (prev !== null) console.log(`${label} ${start}-${i - 1} (${i - start}) ${prev}`);
      prev = c;
      start = i;
    }
  }
  console.log(`${label} ${start}-${to} (${to - start + 1}) ${prev}`);
}

const [cmd, ...args] = process.argv.slice(2);

if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') {
  console.log(USAGE);
} else if (cmd === 'info') {
  const img = load();
  console.log('size', img.w, img.h);
} else if (cmd === 'px') {
  const img = load();
  const x = limit(num(0), img.w - 1);
  const y = limit(num(1), img.h - 1);
  console.log(x, y, hex(img.data, img.w, x, y));
} else if (cmd === 'runs-x') {
  const img = load();
  printRuns(img, 'x', limit(num(0), img.h - 1), limit(num(1), img.w - 1), limit(num(2), img.w - 1));
} else if (cmd === 'runs-y') {
  const img = load();
  printRuns(img, 'y', limit(num(0), img.w - 1), limit(num(1), img.h - 1), limit(num(2), img.h - 1));
} else if (cmd === 'color') {
  const img = load();
  const { x0, y0, x1, y1 } = coords(img);
  const target = args[4] || '';
  const tol = num(5, 24);
  const tr = parseInt(target.slice(1, 3), 16);
  const tg = parseInt(target.slice(3, 5), 16);
  const tb = parseInt(target.slice(5, 7), 16);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const o = (y * img.w + x) * 4;
      if (
        Math.abs(img.data[o] - tr) <= tol &&
        Math.abs(img.data[o + 1] - tg) <= tol &&
        Math.abs(img.data[o + 2] - tb) <= tol
      ) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!count) {
    console.log(`color ${target} tol=${tol} count=0（区域内没有匹配像素，试着放大容差）`);
  } else {
    console.log(
      `color ${target} tol=${tol} count=${count} bbox x ${minX}..${maxX} (w ${maxX - minX + 1}) y ${minY}..${maxY} (h ${maxY - minY + 1})`,
    );
  }
} else if (cmd === 'dark') {
  const img = load();
  const { x0, y0, x1, y1 } = coords(img);
  const hist = {};
  let darkest = null;
  let darkestLum = Infinity;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = hex(img.data, img.w, x, y);
      hist[c] = (hist[c] || 0) + 1;
      const l = lum(img.data, img.w, x, y);
      if (l < darkestLum) {
        darkestLum = l;
        darkest = `${c} @${x},${y} lum=${l.toFixed(1)}`;
      }
    }
  }
  console.log('darkest:', darkest);
  console.log(
    'top colors:',
    Object.entries(hist)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([c, n]) => `${c}x${n}`)
      .join(' '),
  );
} else if (cmd === 'bbox' || cmd === 'rows' || cmd === 'cols') {
  const img = load();
  const { x0, y0, x1, y1 } = coords(img);
  const th = num(4, 160);
  const rowCount = new Array(y1 - y0 + 1).fill(0);
  const colCount = new Array(x1 - x0 + 1).fill(0);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (lum(img.data, img.w, x, y) < th) {
        rowCount[y - y0]++;
        colCount[x - x0]++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (cmd === 'bbox') {
    console.log(
      maxX < 0
        ? `bbox 空（阈值 ${th} 内没有像素）`
        : `bbox x ${minX}..${maxX} (w ${maxX - minX + 1}) y ${minY}..${maxY} (h ${maxY - minY + 1})`,
    );
  } else if (cmd === 'rows') {
    rowCount.forEach((c, i) => c > 0 && console.log(`y ${y0 + i} ${c}`));
  } else {
    colCount.forEach((c, i) => c > 0 && console.log(`x ${x0 + i} ${c}`));
  }
} else if (cmd === 'alpha-bbox') {
  const img = load();
  const TH = num(0, 16);
  let minX = 1e9;
  let minY = 1e9;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (img.data[(y * img.w + x) * 4 + 3] > TH) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  console.log(
    `alpha>${TH} bbox x ${minX}..${maxX} (w ${maxX - minX + 1}) y ${minY}..${maxY} (h ${maxY - minY + 1})，不透明像素 ${count}`,
  );
} else if (cmd === 'alpha-runs-x' || cmd === 'alpha-runs-y') {
  const img = load();
  const axis = cmd === 'alpha-runs-x' ? 'x' : 'y';
  const fixedMax = (axis === 'x' ? img.h : img.w) - 1;
  const spanMax = (axis === 'x' ? img.w : img.h) - 1;
  const fixed = limit(num(0), fixedMax);
  const from = limit(num(1), spanMax);
  const to = limit(num(2), spanMax);
  const TH = num(3, 16);
  const isOpaque =
    axis === 'x'
      ? (i) => img.data[(fixed * img.w + i) * 4 + 3] > TH
      : (i) => img.data[(i * img.w + fixed) * 4 + 3] > TH;
  const label = axis === 'x' ? `y=${fixed} 行` : `x=${fixed} 列`;
  let start = null;
  for (let i = from; i <= to; i++) {
    if (isOpaque(i)) {
      if (start === null) start = i;
    } else if (start !== null) {
      console.log(`${label} ${start}..${i - 1} 不透明（宽/高 ${i - start}）`);
      start = null;
    }
  }
  if (start !== null) console.log(`${label} ${start}..${to} 不透明（宽/高 ${to - start + 1}）`);
} else if (cmd === 'alpha-edge-x' || cmd === 'alpha-edge-y') {
  const img = load();
  // alpha-edge-x y0 y1 x0 x1 [th]：逐行找第一个不透明像素的 x（量圆角弧线）
  // alpha-edge-y x0 x1 y0 y1 [th]：逐个 x 找第一个不透明像素的 y
  const alongX = cmd === 'alpha-edge-x';
  const a0 = limit(num(0), (alongX ? img.h : img.w) - 1);
  const a1 = limit(num(1), (alongX ? img.h : img.w) - 1);
  const b0 = limit(num(2), (alongX ? img.w : img.h) - 1);
  const b1 = limit(num(3), (alongX ? img.w : img.h) - 1);
  const TH = num(4, 16);
  const alphaAt = (x, y) => img.data[(y * img.w + x) * 4 + 3];
  for (let a = a0; a <= a1; a++) {
    let found = null;
    for (let b = b0; b <= b1; b++) {
      if (alphaAt(alongX ? b : a, alongX ? a : b) > TH) {
        found = b;
        break;
      }
    }
    if (found !== null) console.log(alongX ? `y=${a} 起始 x=${found}` : `x=${a} 起始 y=${found}`);
  }
} else if (cmd === 'crop') {
  const img = load();
  const { x0, y0, x1, y1 } = coords(img);
  const scale = num(4, 3);
  const out = args[5] || '/tmp/out.png';
  const sx = (x1 - x0) * scale;
  const sy = (y1 - y0) * scale;
  const dst = Buffer.alloc(sx * sy * 4);
  for (let y = 0; y < sy; y++) {
    const srcY = y0 + Math.floor(y / scale);
    for (let x = 0; x < sx; x++) {
      const srcX = x0 + Math.floor(x / scale);
      const so = (srcY * img.w + srcX) * 4;
      const d = (y * sx + x) * 4;
      dst[d] = img.data[so];
      dst[d + 1] = img.data[so + 1];
      dst[d + 2] = img.data[so + 2];
      dst[d + 3] = 255;
    }
  }
  fs.writeFileSync(out, encodePNG({ w: sx, h: sy, data: dst }));
  console.log('wrote', out, sx, sy);
} else {
  console.error(`未知命令：${cmd}\n`);
  console.log(USAGE);
  process.exit(1);
}
