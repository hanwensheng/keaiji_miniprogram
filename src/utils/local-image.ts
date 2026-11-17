import Taro from '@tarojs/taro';
import type { EditorLayer } from '@/components/design-stage/layer';
import type { DesignPreviewData } from '@/utils/design-preview';
import { readAllDesignDrafts } from '@/utils/design-draft';
import { readAnyWorkingDesign } from '@/utils/design-working';
import { readDesignPreview } from '@/utils/design-preview';

/**
 * 设计图片的本地持久化（用户 2026-11-17）
 *
 * 📌 **要解决的问题**：编辑页选图拿到的是 `chooseMedia` 的**临时路径**，草稿 / 工作快照 / 预览快照
 * 直接把它存进 storage。临时文件只保证"当前会话"，重启小程序、后台被系统回收、用户清缓存之后
 * 就找不到文件了 —— 再打开草稿，画布只剩虚线框、图表层缩略图也是空白，看着像程序坏了。
 *
 * 📌 **做法**：选图成功那一刻就把文件 `copyFile` 到 `USER_DATA_PATH/design-images/`（用户目录，
 * 不随临时文件回收失效），图层 `src` 从此是持久路径；**失败就退回原路径**（降级成老行为，不能挡用户做图）。
 *
 * ⚠️ 只解决"storage 还在、临时文件被回收"这一档：用户去微信设置里「清除缓存」会把 storage 一起清掉，
 * 那时草稿本身也没了，不存在"草稿在、图没了"。
 *
 * ⚠️ **不做老草稿迁移**（用户 2026-11-17：老草稿直接清空即可）：恢复时只做**校验**，
 * 不把历史临时路径转存一遍。
 *
 * 同目录相关的模块：`design-draft.ts`（草稿）/ `design-working.ts`（意外退出快照）/
 * `design-preview.ts`（预览跨页快照）—— 它们只存路径，不关心文件在哪。
 */

/** 持久化目录名（`USER_DATA_PATH` 下） */
const IMAGE_DIR_NAME = 'design-images';

/**
 * 孤儿文件保护期：**刚转存、但还没被任何草稿 / 快照引用**的文件先不删
 *
 * 选图即转存 → 用户还没点「保存草稿」（草稿里没这个路径）→ 万一这时跑清理，文件就被当成孤儿删了。
 * 文件名前缀是转存时间戳，10 分钟内的文件一律跳过（正常编辑一次不会超过这个时间）。
 */
const PRUNE_MIN_AGE_MS = 10 * 60 * 1000;

/**
 * 旧版本留在用户目录根下的导出产物（`design-bg-1726xxx.png` 这种）
 *
 * 只用于"扫历史垃圾"，现在的导出产物上传后即删（见 `design-export.ts` 的 `removeLocalFiles`）。
 */
const EXPORT_ARTIFACT_RE = /^design-(bg|fg|show)-\d+\.png$/;

/** 图片扩展名白名单（不在表内的按 `.jpg` 存：小程序按文件头解码，扩展名只影响可读性） */
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|heic)$/i;

/**
 * 转存失败是否已经提示过（**整个小程序生命周期只提示一次**）
 *
 * 用户目录满 / 写入失败时我们只能退回临时路径，用户完全看不出来 —— 之后草稿里的图会失效。
 * 提示一次让他知道"这单草稿可能不保"，但不能每次选图都弹（会烦死人）。
 */
let persistWarned = false;

/** 转存失败的提示（同时留一条 console，方便排查到底是满盘还是 API 不可用） */
function warnPersistFailure(err: unknown) {
  // eslint-disable-next-line no-console
  console.warn('[local-image] 图片未能转存到本地，退回临时路径：', err);
  if (persistWarned) return;
  persistWarned = true;
  Taro.showToast({
    title: '本地存储空间不足，图片可能无法长期保留',
    icon: 'none',
    duration: 2500,
  });
}

/** 持久化目录（拿不到 `USER_DATA_PATH` 时返回空串 = 走降级） */
export function persistDirPath(): string {
  const base = Taro.env?.USER_DATA_PATH;
  return base ? `${base}/${IMAGE_DIR_NAME}` : '';
}

/** 这个路径是不是已经在持久化目录里（幂等依据：是就不再重复拷贝） */
export function isPersistentImagePath(src?: string | null): boolean {
  const dir = persistDirPath();
  return !!src && !!dir && src.startsWith(`${dir}/`);
}

/**
 * 是不是**本机文件**（临时文件 / 持久文件）
 *
 * ⚠️ 开发者工具的临时路径是 `http://tmp/xxx.jpg`（真机是 `wxfile://tmp_xxx.jpg`），
 * 所以**不能**用"是不是 http 开头"判断网络图，否则工具里会把它当网络图、跳过转存和校验。
 * 真正的网络图（后端 OSS）是 `https://...`，不在下面任何一类里。
 */
function isLocalImagePath(src: string): boolean {
  return (
    isPersistentImagePath(src) ||
    /^(wxfile|file):\/\//i.test(src) ||
    /^https?:\/\/tmp\//i.test(src) ||
    /^https?:\/\/usr\//i.test(src)
  );
}

/** 取扩展名（识别不出就用 `.jpg`） */
function extOf(src: string): string {
  const match = String(src).match(IMAGE_EXT_RE);
  return match ? match[0].toLowerCase() : '.jpg';
}

/** 包一层 Promise 方便 await（小程序的 FS API 都是回调式） */
function callFs<T>(fn: (options: any) => void, options: Record<string, any>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    fn({ ...options, success: (res: T) => resolve(res), fail: (err: any) => reject(err) });
  });
}

/** 确保目录存在（已存在时 `mkdir` 会 fail，忽略即可） */
async function ensureDir(dir: string): Promise<void> {
  const fs = Taro.getFileSystemManager();
  try {
    await callFs<void>((options) => fs.mkdir(options), { dirPath: dir, recursive: true });
  } catch {
    // 目录已存在等错误：后面 copyFile 失败会自己降级
  }
}

/** 兜底复制：`copyFile` 不可用时读成 ArrayBuffer 再写（用户目录里的大图不常见，失败就算了） */
async function copyByReadWrite(src: string, dest: string): Promise<void> {
  const fs = Taro.getFileSystemManager();
  const res = await callFs<any>((options) => fs.readFile(options), { filePath: src });
  // `readFile` 的成功回调给的是 `{ data, errMsg }`（不给 encoding 时 data 是 ArrayBuffer），
  // 个别基础库直接给 ArrayBuffer —— 两种都兼容
  const data = res?.data ?? res;
  await callFs<void>((options) => fs.writeFile(options), { filePath: dest, data });
}

/**
 * 把图片转存到本地持久目录，返回**可长期使用的路径**
 *
 * - 已经是持久路径 / 网络图 / 拿不到用户目录 → 原样返回（幂等、不阻断）
 * - 转存失败 → 原样返回（降级成"临时路径"的老行为，不抛错）
 */
export async function persistImage(src: string): Promise<string> {
  if (!src || isPersistentImagePath(src) || !isLocalImagePath(src)) return src;

  const dir = persistDirPath();
  if (!dir) return src;

  try {
    await ensureDir(dir);
    const dest = `${dir}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extOf(src)}`;
    const fs = Taro.getFileSystemManager();

    try {
      await callFs<void>((options) => fs.copyFile(options), { srcPath: src, destPath: dest });
    } catch {
      await copyByReadWrite(src, dest);
    }
    return dest;
  } catch (err) {
    // 空间不足 / 路径异常 / API 不支持 → 继续用原路径，编辑不受影响（但提示一次，见 `warnPersistFailure`）
    warnPersistFailure(err);
    return src;
  }
}

/**
 * 这张图现在还能不能取到
 *
 * 先 `access` 探一下（只看元信息，不读内容）；**失败再用 `getImageInfo` 复核一次** ——
 * 开发者工具里的 `http://tmp/...` 有些基础库不认 `access`，直接判"失效"会误报。
 */
export async function isImageAvailable(src?: string | null): Promise<boolean> {
  if (!src) return false;
  if (!isLocalImagePath(src)) return true; // 网络图交给 <Image> 自己判断

  const fs = Taro.getFileSystemManager();
  try {
    await callFs<void>((options) => fs.access(options), { path: src });
    return true;
  } catch {
    try {
      await Taro.getImageInfo({ src });
      return true;
    } catch {
      return false;
    }
  }
}

/** 从图层里挑出图片路径（去重；文字图层 / 空 src 跳过） */
function collectLayerImagePaths(layers?: EditorLayer[] | null): string[] {
  const paths = new Set<string>();
  (layers || []).forEach((layer) => {
    if (layer?.type === 'image' && layer.src) paths.add(layer.src);
  });
  return Array.from(paths);
}

/** 一份设计里所有图片路径（背景组 + 前景组，去重） */
export function collectDesignImagePaths(design: DesignPreviewData): string[] {
  return Array.from(
    new Set([...collectLayerImagePaths(design.bg), ...collectLayerImagePaths(design.fg)]),
  );
}

export interface DesignImageCheckResult {
  /** 已取不到的图片路径（去重） */
  invalidSrcs: string[];
  /** 失效图层 id（同一张图被多个图层引用时会都算上） */
  invalidLayerIds: string[];
}

/**
 * 校验一份设计里的图片是否都还在（**只校验，不迁移老路径**）
 *
 * 编辑页恢复草稿 / 意外退出快照后调它：拿到的 `invalidSrcs` 用来画占位 + 提示张数。
 * 只读场景（草稿箱缩略图 / 预览页）不需要它 —— 那边靠 `DesignStage` 的 `onError` 兜底。
 */
export async function validateDesignImages(
  design: DesignPreviewData,
): Promise<DesignImageCheckResult> {
  const srcs = collectDesignImagePaths(design);
  if (!srcs.length) return { invalidSrcs: [], invalidLayerIds: [] };

  const flags = await Promise.all(srcs.map(async (src) => [src, await isImageAvailable(src)]));
  const invalidSrcs = flags.filter(([, ok]) => !ok).map(([src]) => src as string);
  if (!invalidSrcs.length) return { invalidSrcs: [], invalidLayerIds: [] };

  const invalidSet = new Set(invalidSrcs);
  const invalidLayerIds = [...(design.bg || []), ...(design.fg || [])]
    .filter((layer) => layer.type === 'image' && !!layer.src && invalidSet.has(layer.src))
    .map((layer) => layer.id);

  return { invalidSrcs, invalidLayerIds };
}

/**
 * 清理**没有任何草稿 / 快照引用**的图片文件
 *
 * ⚠️ 必须按**整机所有账号**的草稿来收集引用（`readAllDesignDrafts`）：
 * 草稿在 storage 里是同一个 key、按 `userId` 字段区分，界面上只显示当前账号的；
 * 如果只扫当前账号，换账号后清理会把别人的图片删掉（草稿还在、图没了）。
 *
 * ⚠️ 图片只动 `design-images/` 目录；用户目录根下另有一类**导出产物**（`design-bg-*.png` 等）
 * 按文件名格式单独扫掉，其它文件一律不碰。
 * ⚠️ 只在**草稿箱**（删草稿 / 每次显示）调用，不要在编辑页调 —— 正在编辑、还没存草稿的图会被误删。
 */
export async function pruneUnreferencedImages(): Promise<void> {
  const dir = persistDirPath();
  if (!dir) return;

  try {
    const referenced = new Set<string>();
    readAllDesignDrafts().forEach((draft) => {
      collectDesignImagePaths(draft.design).forEach((src) => referenced.add(src));
    });
    // 工作快照（意外退出）与预览快照也引用同一批文件，必须算进去
    const working = readAnyWorkingDesign();
    if (working) collectDesignImagePaths(working.design).forEach((src) => referenced.add(src));
    const preview = readDesignPreview();
    if (preview) collectDesignImagePaths(preview).forEach((src) => referenced.add(src));

    const fs = Taro.getFileSystemManager();
    const now = Date.now();

    /* ---------- ① 清 `design-images/` 里的孤儿图片 ---------- */
    try {
      // `readdir` 的成功回调给的是 `{ files: string[] }`（不是数组本身）
      const res = await callFs<{ files?: string[] }>((options) => fs.readdir(options), {
        dirPath: dir,
      });

      await Promise.all(
        (res?.files ?? []).map(async (name) => {
          const filePath = `${dir}/${name}`;
          if (referenced.has(filePath)) return;

          // 刚转存、用户可能还没保存草稿 → 保护期内不删
          const createdAt = Number(String(name).split('-')[0]);
          if (!Number.isFinite(createdAt) || now - createdAt < PRUNE_MIN_AGE_MS) return;

          try {
            await callFs<void>((options) => fs.unlink(options), { filePath });
          } catch {
            // 删不掉就算了，下次再清
          }
        }),
      );
    } catch {
      // 目录不存在 / 读不了：跳过，不影响下面的历史产物清理
    }

    /* ---------- ② 扫掉历史遗留的导出产物 ---------- */
    /**
     * 旧版本下单导出把图写在**用户目录根下**（`design-bg-*.png` / `design-fg-*.png` /
     * `design-show-*.png`）、用完从不删（一张几 MB），是"空间被慢慢吃满"的主力；
     * 现在上传后即删（`design-export.ts` 的 `removeLocalFiles`），这里只清理以前留下的。
     * ⚠️ 只认这个文件名格式，别的文件一律不碰。
     */
    const root = Taro.env?.USER_DATA_PATH || '';
    if (!root) return;

    try {
      const rootRes = await callFs<{ files?: string[] }>((options) => fs.readdir(options), {
        dirPath: root,
      });

      await Promise.all(
        (rootRes?.files ?? [])
          .filter((name) => EXPORT_ARTIFACT_RE.test(name))
          .map(async (name) => {
            const createdAt = Number(String(name).match(/\d+/)?.[0] ?? 0);
            if (!createdAt || now - createdAt < PRUNE_MIN_AGE_MS) return;

            try {
              await callFs<void>((options) => fs.unlink(options), {
                filePath: `${root}/${name}`,
              });
            } catch {
              // 删不掉就算了
            }
          }),
      );
    } catch {
      // 读不了用户目录：静默
    }
  } catch {
    // storage 读取异常等：静默，不影响任何流程
  }
}
