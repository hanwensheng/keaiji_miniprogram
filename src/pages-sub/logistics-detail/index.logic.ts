import { useEffect, useMemo, useState } from 'react';
import type { OrdOrder, OrderImgItem, TraceItem } from '@/api/modules/order';
import { orderApi } from '@/api/modules/order';
import { getOrderSpecParts } from '@/utils/order-spec';

/** 模块级订单数据传递（订单列表 → 物流详情，避免重复请求） */
let currentOrder: OrdOrder | null = null;

export function setLogisticsOrder(order: OrdOrder) {
  currentOrder = order;
}

function getLogisticsOrder(): OrdOrder | null {
  const o = currentOrder;
  currentOrder = null;
  return o;
}

export interface LogisticsDisplayData {
  courierName: string;
  trackingNumber: string;
  address: string;
  recipient: string;
  recipientPhone: string;
  isGroup: boolean;
  imgList: OrderImgItem[];
  goodsImage: string;
  goodsName: string;
  goodsSpec: string;
  goodsNum: number;
  payPrice: number;
  deliveryPrice: number;
  orderNo: string;
  createTime: string;
  timeline: LogisticsTimelineItem[];
}

export interface LogisticsTimelineItem {
  date: string;
  time: string;
  content: string;
  statusText: string;
  operationTime: string;
  active: boolean;
}

/** 将 TraceItem 列表转为时间线数据 */
function mapTraceToTimeline(traceList: TraceItem[]): LogisticsTimelineItem[] {
  return traceList.map((item, index) => {
    const [date, time] = item.operationTime.split(' ');
    const monthDay = date ? date.slice(5) : '';
    const shortTime = time ? time.slice(0, 5) : '';
    return {
      date: monthDay,
      time: shortTime,
      content: item.operationRemark,
      statusText: item.categoryName,
      operationTime: item.operationTime,
      active: index === 0,
    };
  });
}

/** 从 order 构建展示数据 */
function buildDisplayData(order: OrdOrder, traceList: TraceItem[]): LogisticsDisplayData {
  const pp = Number(order.payPrice);
  // 实付优先用 payPrice，为空时回退 orderPrice（实付已含运费，不再单独加 deliveryPrice）
  const displayPrice = pp || Number(order.orderPrice) || 0;

  return {
    courierName: order.courier || '京东快递',
    trackingNumber: order.trackingNumber || '',
    address: order.address || '',
    recipient: order.recipient || '',
    recipientPhone: order.recipientPhone || '',
    // 新接口（`ordOrder`）只有一张预览图 `showImg`，且固定 1 件 → 不再有「多商品 / 多图」的场景
    isGroup: false,
    imgList: [],
    goodsImage: order.showImg || order.printImg1 || '',
    goodsName: order.modelName ? `${order.modelName} 手机壳` : '手机壳一个',
    goodsSpec: getOrderSpecParts(order).join('  '),
    goodsNum: 1,
    payPrice: displayPrice,
    // 新接口没有运费字段（目前全站包邮）→ 固定 0
    deliveryPrice: 0,
    orderNo: order.orderNo || '',
    createTime: order.gmtCreate || '',
    timeline: mapTraceToTimeline(traceList),
  };
}

export function useLogisticsDetailLogic() {
  const order = useMemo(() => getLogisticsOrder(), []);
  const [traceList, setTraceList] = useState<TraceItem[]>([]);

  useEffect(() => {
    if (!order?.trackingNumber) return;
    orderApi
      .getOrderTrace(order.trackingNumber)
      .then((res) => {
        setTraceList(Array.isArray(res) ? res : []);
      })
      .catch(() => {});
  }, [order?.trackingNumber]);

  const data = useMemo(() => {
    if (!order) return null;
    return buildDisplayData(order, traceList);
  }, [order, traceList]);

  return { data };
}
