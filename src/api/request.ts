import Taro from '@tarojs/taro';

import { handleAuthExpired, isAuthExpiredCode } from '@/utils/auth-expired';
import { ApiResponse, RequestConfig, ErrorCode, HTTP_MESSAGES } from './common';
/** API 基础地址 — 根据环境切换 */
export const BASE_URL =
  process.env.NODE_ENV === 'production'
    ? 'https://api.zhonghantong.vip/api'
    : 'https://test.zhonghantong.vip/api';
//: 'http://192.168.110.85:8080/keaiji_app_bg';
// : 'https://api.zhonghantong.vip/api';

/** 请求超时时间 (ms) */
const TIMEOUT = 20000;

/**
 * **登录拦截开关**（2026-10-28 登录接口已通，恢复拦截）
 *
 * `true`：HTTP 401 / 业务码 `401` / `3003` / `3004` / `3005` 一律走
 * `utils/auth-expired.ts` 的 `handleAuthExpired()` —— 清登录态 + 短提示 + **自动**进登录入口（「我的」），
 * 不弹确认框、不需要点任何按钮（2026-11-17 起，口径同 App 的响应拦截器）。
 * （2026-10-09 ~ 10-28 因登录没通临时置 `false`，那时只 reject、不弹不跳。）
 */
const ENABLE_LOGIN_GUARD = true;

/** 当前并发请求数 */
let requestCount = 0;

/**
 * 显示全局 loading
 *
 * 用引用计数管理：并发请求中只有第一个真正弹出，避免互相覆盖。
 */
function showLoading() {
  requestCount++;
  if (requestCount === 1) {
    Taro.showLoading({ title: '加载中...', mask: true });
  }
}

/**
 * 关闭全局 loading
 *
 * 引用计数减一，归零时才真正关闭并重置计数。
 */
function hideLoading() {
  requestCount--;
  if (requestCount <= 0) {
    requestCount = 0;
    Taro.hideLoading();
  }
}

/**
 * 轻提示错误文案（2 秒后自动消失）
 * @param msg 提示文案
 */
function showError(msg: string) {
  Taro.showToast({ title: msg, icon: 'none', duration: 2000 });
}

/** 网络异常 Modal 是否正在显示（防重入，避免并发请求重复弹窗） */
let isShowingNetworkModal = false;

/**
 * 显示网络异常 Modal（拦截性最强，需用户点「我知道了」关闭）
 *
 * 确认后清空页面栈回到首页；并发请求时靠 `isShowingNetworkModal` 防重入，避免重复弹窗。
 * @param title 弹窗标题
 * @param content 弹窗正文
 * @returns 弹窗关闭（用户确认或弹窗失败）后 resolve
 */
function showNetworkModal(title: string, content: string): Promise<void> {
  return new Promise((resolve) => {
    if (isShowingNetworkModal) {
      resolve();
      return;
    }
    isShowingNetworkModal = true;
    Taro.showModal({
      title,
      content,
      showCancel: false,
      confirmText: '我知道了',
      success: () => {
        isShowingNetworkModal = false;
        // 用户点击确认后，清空页面栈返回首页
        Taro.switchTab({ url: '/pages/index/index' });
        resolve();
      },
      fail: () => {
        isShowingNetworkModal = false;
        resolve();
      },
    });
  });
}

/**
 * 检测网络状态，无网络时弹 Modal 提示
 *
 * 检测本身失败时不阻塞，按「有网络」处理，交给后续请求的错误处理兜底。
 * @returns 有网络返回 `true`；无网络返回 `false`，用于拦截请求
 */
async function ensureNetworkAvailable(shouldShowModal = true): Promise<boolean> {
  try {
    const { networkType } = await Taro.getNetworkType();
    if (networkType === 'none') {
      if (shouldShowModal) {
        await showNetworkModal('网络异常', '当前无网络连接，请检查网络后重试');
      }
      return false;
    }
    return true;
  } catch {
    // 检测本身失败时不阻塞，交给后续请求的错误处理兜底
    return true;
  }
}

function getToken(): string {
  return Taro.getStorageSync('token') || '';
}

/** 根据文件扩展名获取 MIME 类型 */
function getMimeType(ext: string): string {
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    bmp: 'image/bmp',
    webp: 'image/webp',
  };
  return map[ext.toLowerCase()] || 'image/jpeg';
}

/**
 * 上传图片到阿里云 OSS，返回展示 URL
 * 流程：获取加签 URL → PUT 上传文件 → 返回 showUrl
 * @param merchantId 可选，套餐上传时传入，路径为 app/merchant/{merchantId}/xxx.jpg
 */
export async function uploadImage(filePath: string, merchantId?: string): Promise<string> {
  // 网络检测拦截
  if (!(await ensureNetworkAvailable())) {
    throw new Error('当前无网络连接');
  }
  const fs = Taro.getFileSystemManager();

  // 读取本地文件为 ArrayBuffer
  const fileData = await new Promise<ArrayBuffer>((resolve, reject) => {
    fs.readFile({
      filePath,
      dataType: 'arraybuffer',
      success: (res) => resolve(res.data as ArrayBuffer),
      fail: (err) => reject(new Error(err.errMsg || '读取文件失败')),
    } as any);
  });

  // 生成唯一 objectName 和 contentType
  const ext = filePath.split('.').pop() || 'jpg';
  const contentType = getMimeType(ext);
  const prefix = merchantId ? `app/merchant/${merchantId}` : 'app/order';
  const objectName = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  // 获取加签 URL
  const token = getToken();
  const header: Record<string, string> = {};
  if (token) header['Authorization'] = token;

  const signRes = await Taro.request({
    url: `${BASE_URL}/secureImageUploadUrl`,
    method: 'POST',
    data: { contentType: [contentType], objectName: [objectName] },
    header,
    timeout: TIMEOUT,
  });

  const signData = signRes.data as ApiResponse<{ uploadUrl: string[]; showUrl: string[] }>;
  if (!signData.status || !signData.data) {
    throw new Error(signData.msg || '获取上传地址失败');
  }

  const uploadUrl = signData.data.uploadUrl[0];
  const showUrl = signData.data.showUrl[0];

  // PUT 上传到 OSS — Content-Type 必须与后端签名时一致
  await Taro.request({
    url: uploadUrl,
    method: 'PUT',
    data: fileData,
    header: {
      'Content-Type': contentType,
      'x-oss-forbid-overwrite': 'true',
      'x-oss-content-length-range': `1,${10 * 1024 * 1024}`,
    },
    timeout: 30000,
  });

  return showUrl;
}

/** 批量上传图片，一次签名请求，并行上传 */
export async function uploadImages(filePaths: string[], merchantId?: string): Promise<string[]> {
  // 网络检测拦截
  if (!(await ensureNetworkAvailable())) {
    throw new Error('当前无网络连接');
  }
  const fs = Taro.getFileSystemManager();

  // 并行读取所有文件
  const fileDataList = await Promise.all(
    filePaths.map(
      (filePath) =>
        new Promise<ArrayBuffer>((resolve, reject) => {
          fs.readFile({
            filePath,
            dataType: 'arraybuffer',
            success: (res) => resolve(res.data as ArrayBuffer),
            fail: (err) => reject(new Error(err.errMsg || '读取文件失败')),
          } as any);
        }),
    ),
  );

  // 生成 objectName 和 contentType
  const contentTypes: string[] = [];
  const objectNames: string[] = [];
  const prefix = merchantId ? `app/merchant/${merchantId}` : 'app/order';
  filePaths.forEach((filePath) => {
    const ext = filePath.split('.').pop() || 'jpg';
    contentTypes.push(getMimeType(ext));
    objectNames.push(`${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
  });

  // 一次签名请求
  const token = getToken();
  const header: Record<string, string> = {};
  if (token) header['Authorization'] = token;

  const signRes = await Taro.request({
    url: `${BASE_URL}/secureImageUploadUrl`,
    method: 'POST',
    data: { contentType: contentTypes, objectName: objectNames },
    header,
    timeout: TIMEOUT,
  });

  const signData = signRes.data as ApiResponse<{ uploadUrl: string[]; showUrl: string[] }>;
  if (!signData.status || !signData.data) {
    throw new Error(signData.msg || '获取上传地址失败');
  }

  const { uploadUrl, showUrl } = signData.data;

  // 并行上传所有文件
  await Promise.all(
    fileDataList.map((fileData, i) =>
      Taro.request({
        url: uploadUrl[i],
        method: 'PUT',
        data: fileData,
        header: {
          'Content-Type': contentTypes[i],
          'x-oss-forbid-overwrite': 'true',
          'x-oss-content-length-range': `1,${10 * 1024 * 1024}`,
        },
        timeout: 30000,
      }),
    ),
  );

  return showUrl;
}

/** 核心请求函数 */
export async function request<T = any>(config: RequestConfig): Promise<T> {
  const {
    url,
    method = 'GET',
    data,
    header = {},
    showLoading: needLoading = true,
    showError: needShowError = true,
    timeout = TIMEOUT,
  } = config;

  // 注入 Token
  const token = getToken();
  if (token) {
    header['Authorization'] = token;
  }

  // 网络检测拦截：放在 loading 之前，避免 loading 与 Modal 冲突
  if (!(await ensureNetworkAvailable(needShowError))) {
    return Promise.reject({
      code: ErrorCode.NETWORK_ERROR,
      message: '当前无网络连接',
    });
  }

  if (needLoading) showLoading();

  // 微信里 showLoading 与 showToast 共用原生浮层，需在弹 Toast / Modal 前先关 loading
  let loadingClosed = false;
  const closeLoading = () => {
    if (needLoading && !loadingClosed) {
      loadingClosed = true;
      hideLoading();
    }
  };

  try {
    const response = await Taro.request({
      url: `${BASE_URL}${url}`,
      method,
      data,
      header,
      timeout,
    });
    closeLoading();

    const { statusCode, data: resData } = response;

    // HTTP 层错误
    if (statusCode < 200 || statusCode >= 300) {
      const msg = HTTP_MESSAGES[statusCode] || `请求错误 (${statusCode})`;
      if (statusCode === 401) {
        // 登录拦截（见 `ENABLE_LOGIN_GUARD`）：清登录态 + 自动进登录入口，不需要点按钮
        if (ENABLE_LOGIN_GUARD) handleAuthExpired();
        return Promise.reject({ code: ErrorCode.UNAUTHORIZED, message: msg });
      }
      if (needShowError) showError(msg);
      return Promise.reject({ code: statusCode, message: msg });
    }

    // 业务层错误
    const apiRes = resData as ApiResponse<T>;
    if (!apiRes.status) {
      /**
       * 登录态失效（`401` / `3003` / `3004` / `3005`）：清登录态 + 自动进登录入口（见 `ENABLE_LOGIN_GUARD`）
       *
       * `3005` 是"压根没有凭证"，文案用「请先登录」；其余是 token 过期 / 被顶掉。
       * 这类错误**不走** `showError`（`handleAuthExpired` 自己会提示）。
       */
      if (isAuthExpiredCode(apiRes.code)) {
        if (ENABLE_LOGIN_GUARD) {
          // 后端 code 可能给数字（3005），统一按字符串比
          handleAuthExpired(String(apiRes.code) === '3005' ? '请先登录' : '登录已过期，请重新登录');
        }
        return Promise.reject(apiRes);
      }
      if (needShowError) showError(apiRes.msg || '请求失败');
      return Promise.reject(apiRes);
    }

    return apiRes.data;
  } catch (err: any) {
    closeLoading();
    const errMsg = String(err?.errMsg || '');

    // 切后台或页面中断导致的请求取消，静默处理不打断用户
    if (/abort|interrupted/i.test(errMsg)) {
      return Promise.reject({
        code: ErrorCode.NETWORK_ERROR,
        message: '请求已取消',
      });
    }

    // 请求超时：轻提示，不再弹强拦截 Modal 踢回首页
    const isTimeout = /timeout/i.test(errMsg);
    if (isTimeout) {
      const msg = '请求超时，请稍后重试';
      if (needShowError) showError(msg);
      return Promise.reject({
        code: ErrorCode.TIMEOUT,
        message: msg,
      });
    }

    // 其他网络错误：先核实是否真的断网，真断网才弹强提示 Modal，否则轻提示即可
    let isOffline = false;
    try {
      const { networkType } = await Taro.getNetworkType();
      isOffline = networkType === 'none';
    } catch {
      // 检测失败按有网波动处理
    }

    const msg = isOffline ? '当前无网络连接，请检查网络后重试' : '网络连接异常，请稍后重试';
    if (needShowError) {
      if (isOffline) {
        await showNetworkModal('网络异常', msg);
      } else {
        showError(msg);
      }
    }
    return Promise.reject({
      code: ErrorCode.NETWORK_ERROR,
      message: msg,
    });
  } finally {
    closeLoading();
  }
}
