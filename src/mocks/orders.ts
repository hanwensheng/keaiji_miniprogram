import { OrderStatus } from '@/api/modules/order';
import type { MerchantOrder, TraceItem } from '@/api/modules/order';

/**
 * ⚠️ 订单的本地假数据（**接口不通期间看效果用**，订单列表页 + 订单详情页共用这一份）
 *
 * 用户 2026-10-10："先把订单列表的各个状态数据列表展示出来，因为目前接口不通的，mock 一点假数据看看效果"，
 * 紧接着做订单详情页也用同一份 —— 这样从列表点进详情，看到的就是那条订单本身。
 *
 * 接口通了之后：把 `USE_MOCK_ORDERS` 改成 `false` 即可 —— 两个页面的真实请求一直都在
 * （列表 `orderApi.findAllBySearchOnline` / 详情 `orderApi.findById` / 轨迹 `orderApi.getOrderTrace`），
 * 只是被这个开关短路了；以后不再需要时整份删掉。
 */

/** 开关：true = 用本地假数据（不发请求）；接口通了改 false。标注 boolean 类型，避免 TS 按字面量窄化后把真实请求那段判成 unreachable */
export const USE_MOCK_ORDERS: boolean = true;

/** 相对当前时间生成，保证一进页面倒计时就在跑（ISO 格式，iOS 也能解析） */
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000).toISOString();

/** 机型 + 壳尺寸 */
const MODELS = [
  { title: 'iPhone 15 Pro Max', width: '161.0', height: '81.0' },
  { title: 'iPhone 16 Pro', width: '152.0', height: '76.0' },
  { title: '华为 Mate 60 Pro', width: '163.0', height: '79.0' },
];

/** 工艺文案（老口径的 `CRAFT_TEXT_PLACEHOLDER` 同值） */
const CRAFT_TEXT = '双层精透';

/** 规格行的「工艺 + 磁吸」两个字段（类型定义在 `@/utils/order-spec.ts`，页面与 mock 共用） */
export type { OrderSpecFields } from '@/utils/order-spec';

interface MockOrderInput {
  pkId: number;
  orderStatus: number;
  /** MODELS 下标 */
  modelIndex: number;
  /** 磁吸文案：「有磁吸」/「无磁吸」（不传默认「有磁吸」） */
  magnetText?: string;
  orderPrice: number;
  payPrice: number;
  /** 下单时间 = 当前时间往前推几分钟 */
  createdMinutesAgo: number;
  /** 支付时间 = 当前时间往前推几分钟（待发货的「申请退款」倒计时用它） */
  paidMinutesAgo?: number;
  /** 待发货卡片的「最晚 xx 发货」 */
  deliveryTime?: string;
  /** 待收货卡片的「运输中 xx」：按后端真实形态给时间串（`2026-10-12 24:00:00`），文案由 `formatDeliveryPromise` 拼 */
  deliveryPromiseTime?: string;
}

function buildOrder(input: MockOrderInput): MerchantOrder {
  const model = MODELS[input.modelIndex];
  const pkId = String(input.pkId);
  const gmtCreate = minutesAgo(input.createdMinutesAgo);

  return {
    pkId: input.pkId,
    orderNo: `KJ20261010${String(input.pkId).padStart(4, '0')}`,
    orderTitle: model.title,
    orderStatus: input.orderStatus,
    goodsNum: 1,
    goodsPrice: input.orderPrice,
    orderPrice: input.orderPrice,
    payPrice: input.payPrice,
    deliveryPrice: 0,
    payStatus: input.orderStatus === OrderStatus.NOT_PAY ? 0 : 1,
    orderSource: 'online',
    orderType: 1,
    isDelete: 0,
    isReview: 0,
    merchantId: '',
    merchantName: '',
    address: '万象云鹤B座1111室',
    recipient: '张三',
    recipientPhone: '13111111111',
    // 收货地址是不是「默认」（详情页姓名后面那个标签；接口待定，mock 一律给 true）
    addressIsDefault: true,
    gmtCreate,
    gmtModified: gmtCreate,
    // 规格行的两个字段（见 OrderSpecFields 注释，接口待定）
    craftText: CRAFT_TEXT,
    magnetText: input.magnetText ?? '有磁吸',
    payTime: input.paidMinutesAgo === undefined ? '' : minutesAgo(input.paidMinutesAgo),
    deliveryTime: input.deliveryTime ?? '',
    deliveryPromiseTime: input.deliveryPromiseTime ?? '',
    // 物流（详情页物流卡用；只有待收货 / 已完成才展示）
    courier: '京东快递',
    trackingNumber: `7907968408${String(input.pkId).padStart(4, '0')}`,
    imgList: [
      {
        pkId: input.pkId,
        goodsId: pkId,
        // 假订单没有真实商品图：留空，列表 / 详情页的 80×80 灰底框自己兜着
        // （原来用的是 `icon_edit_img.png`，用户 2026-10-30 要删那张本地兜底图，故解引用）
        imgLink: '',
        width: model.width,
        height: model.height,
        price: input.orderPrice,
        gmtCreate,
        gmtModified: gmtCreate,
      },
    ],
  } as unknown as MerchantOrder;
}

/**
 * 各状态的假订单（时间相对"现在"生成，所以待付款 / 待发货的倒计时一进页面就有值）。
 * 待付款 = 15 分钟倒计时、待发货 = 30 分钟退款倒计时，都能看完整条卡片。
 */
export function getMockOrders(): MerchantOrder[] {
  return [
    // 全部 / 待付款：刚下单 5 分钟 → 倒计时 10 分钟左右
    buildOrder({
      pkId: 1,
      orderStatus: OrderStatus.NOT_PAY,
      modelIndex: 0,
      orderPrice: 199.2,
      payPrice: 107.3,
      createdMinutesAgo: 5,
    }),
    // 全部 / 待付款：第二条（机型不同）
    buildOrder({
      pkId: 2,
      orderStatus: OrderStatus.NOT_PAY,
      modelIndex: 2,
      magnetText: '无磁吸',
      orderPrice: 189,
      payPrice: 129,
      createdMinutesAgo: 1,
    }),
    // 全部 / 待发货：已付款 5 分钟 → 退款倒计时 25 分钟左右，带发货信息条
    buildOrder({
      pkId: 3,
      orderStatus: OrderStatus.TO_BE_SHIPPED,
      modelIndex: 1,
      orderPrice: 189,
      payPrice: 189,
      createdMinutesAgo: 12,
      paidMinutesAgo: 5,
      deliveryTime: '2026-10-12',
    }),
    // 全部 / 待发货：第二条
    buildOrder({
      pkId: 4,
      orderStatus: OrderStatus.TO_BE_SHIPPED,
      modelIndex: 0,
      orderPrice: 209,
      payPrice: 199,
      createdMinutesAgo: 40,
      paidMinutesAgo: 35,
      deliveryTime: '2026-10-13',
    }),
    // 全部 / 待收货：带运输中信息条
    buildOrder({
      pkId: 5,
      orderStatus: OrderStatus.TO_BE_RECEIVED,
      modelIndex: 2,
      magnetText: '无磁吸',
      orderPrice: 219,
      payPrice: 199,
      createdMinutesAgo: 60 * 30,
      paidMinutesAgo: 60 * 29,
      deliveryPromiseTime: '2026-10-12 24:00:00',
    }),
    // 全部 / 待收货：第二条
    buildOrder({
      pkId: 6,
      orderStatus: OrderStatus.TO_BE_RECEIVED,
      modelIndex: 1,
      orderPrice: 199.2,
      payPrice: 107.3,
      createdMinutesAgo: 60 * 50,
      paidMinutesAgo: 60 * 49,
      deliveryPromiseTime: '2026-10-13 24:00:00',
    }),
    // 全部 / 已完成
    buildOrder({
      pkId: 7,
      orderStatus: OrderStatus.COMPLETED,
      modelIndex: 0,
      orderPrice: 199.2,
      payPrice: 107.3,
      createdMinutesAgo: 60 * 24 * 9,
      paidMinutesAgo: 60 * 24 * 9,
    }),
    // 全部 / 已完成：第二条
    buildOrder({
      pkId: 8,
      orderStatus: OrderStatus.COMPLETED,
      modelIndex: 2,
      orderPrice: 159,
      payPrice: 139,
      createdMinutesAgo: 60 * 24 * 20,
      paidMinutesAgo: 60 * 24 * 20,
    }),
    // 全部 / 交易取消（已取消：让详情页能展示「订单金额 (已原路退回)」，所以给了已付金额）
    buildOrder({
      pkId: 9,
      orderStatus: OrderStatus.CANCELED,
      modelIndex: 1,
      magnetText: '无磁吸',
      orderPrice: 189,
      payPrice: 189,
      createdMinutesAgo: 60 * 24 * 3,
      paidMinutesAgo: 60 * 24 * 3,
    }),
    // 全部 / 交易取消（已退款）
    buildOrder({
      pkId: 10,
      orderStatus: OrderStatus.REFUNDED,
      modelIndex: 0,
      orderPrice: 199.2,
      payPrice: 107.3,
      createdMinutesAgo: 60 * 24 * 6,
      paidMinutesAgo: 60 * 24 * 6,
    }),
    // 全部 / 退款中
    buildOrder({
      pkId: 11,
      orderStatus: OrderStatus.APPLY_REFUND,
      modelIndex: 2,
      orderPrice: 209,
      payPrice: 199,
      createdMinutesAgo: 60 * 24 * 2,
      paidMinutesAgo: 60 * 24 * 2,
    }),
  ];
}

/** 详情页用：按 pkId 取那一条（列表点进来的就是它；取不到返回 null） */
export function getMockOrderByPkId(pkId: number | string): MerchantOrder | null {
  const id = Number(pkId);
  if (!Number.isFinite(id)) return null;
  return getMockOrders().find((order) => order.pkId === id) ?? null;
}

/** `YYYY-MM-DD HH:mm:ss`，相对当前时间往前推 N 小时（和订单时间一样保持"新鲜"） */
function hoursAgoStamp(hours: number): string {
  const d = new Date(Date.now() - hours * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * 详情页物流卡用的假轨迹（结构与接口 `orderApi.getOrderTrace` 的 `TraceItem` 一致）：
 * 第 1 条是最新节点（页面上是黑点 + 状态标签），其余是历史节点。
 */
export function getMockOrderTrace(): TraceItem[] {
  const build = (hours: number, categoryName: string, operationRemark: string): TraceItem => ({
    category: 0,
    categoryName,
    operationRemark,
    operationTime: hoursAgoStamp(hours),
    operationTitle: categoryName,
    operatorName: '',
    state: '',
    waybillCode: '',
  });

  return [
    build(
      2,
      '运输中',
      '[重庆市] 快件已发往 京南转运中心（如遇问题无需找商家/平台），请致电【客服热线：95311】',
    ),
    build(6, '已到达', '[重庆市] 快件已到达 重庆铜梁分拣中心'),
    build(26, '已发货', '[重庆市] 快件已离开 重庆分拣中心，发往 成都双流分拨中心'),
    build(30, '已揽收', '[重庆市] 京东快递已揽收，揽收员：王师傅 13800000000'),
    build(34, '已下单', '您的订单已提交，等待商家发货'),
  ];
}
