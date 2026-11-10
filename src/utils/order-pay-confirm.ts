import Taro from '@tarojs/taro';
import { orderApi, OrderStatus } from '@/api/modules/order';

/**
 * 支付结果确认（三个支付入口共用：确认订单页 / 待付款列表 / 订单详情）
 *
 * **`Taro.requestPayment` 的 success ≠ 订单已支付**：它只代表「支付面板交互结束」，
 * 被微信风控拦下、面板被系统挂断时也可能回 success（用户 2026-11-10 真机踩到：
 * 微信弹「小程序对应支付能力已被限制」，前端却弹了「支付成功」，后台那笔仍是**待付款**）。
 * 所以一律以**后端订单状态**为准。
 *
 * ⚠️ 判据 = 「不再是待付款」或 `payStatus = 1`；支付回调可能略晚，所以重试几次。
 */
const PAY_CONFIRM_RETRIES = 3;
const PAY_CONFIRM_INTERVAL_MS = 800;

async function confirmOrderPaid(orderId: string): Promise<boolean> {
  for (let i = 0; i < PAY_CONFIRM_RETRIES; i += 1) {
    try {
      // `false` = 静默：查单失败就重试，不该弹全局错误
      const order = await orderApi.findByIdOnline(orderId, false);
      if (order) {
        const status = Number(order.orderStatus);
        if (status !== OrderStatus.NOT_PAY || Number(order.payStatus) === 1) return true;
      }
    } catch {
      // 查询失败当作「还没确认」，继续重试
    }
    if (i < PAY_CONFIRM_RETRIES - 1) {
      await new Promise((resolve) => setTimeout(resolve, PAY_CONFIRM_INTERVAL_MS));
    }
  }
  return false;
}

/**
 * 开发者工具里的支付是**模拟**的：不真走微信支付、后端也收不到支付回调 →
 * 工具里查单永远停在「待付款」，会把每次调试都判成失败。所以工具跳过查单，
 * 真机 / 体验版照常校验（`platform` 只有模拟器是 `devtools`）。
 */
function isPayMockedInDevtools() {
  try {
    return Taro.getDeviceInfo().platform === 'devtools';
  } catch {
    return false;
  }
}

/** 支付回调成功后调用：返回 true 才可以提示「支付成功」 */
export function confirmPayResult(orderId: string | number): Promise<boolean> {
  if (isPayMockedInDevtools()) return Promise.resolve(true);
  return confirmOrderPaid(String(orderId));
}
