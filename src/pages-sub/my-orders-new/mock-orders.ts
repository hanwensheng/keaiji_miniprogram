import OrderThumb from '@/assets/edit/icon_edit_img.png';
import { OrderStatus } from '@/api/modules/order';
import type { MerchantOrder } from '@/api/modules/order';

/**
 * ⚠️ 订单列表的本地假数据（**接口不通期间看效果用**）
 *
 * 用户 2026-10-10："下一步先把订单列表的各个状态数据列表展示出来，因为目前接口不通的，
 * mock 一点假数据看看效果"。
 *
 * 接口通了之后：把 `USE_MOCK_ORDERS` 改成 `false` 即可 —— `index.logic.ts` 里那条真实请求
 * （`orderApi.findAllBySearchOnline`）一直都在，只是被这个开关短路了；以后不再需要时整份删掉。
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

/**
 * ⚠️ **接口待定**：列表规格行要的「工艺 + 磁吸」两个字段（设计图是一行两段、中间 10px 间距）。
 * 现在只有 mock 有；真实接口给别的字段名时，改 `index.logic.ts` 的 `getSpecParts` 一处即可。
 */
export interface OrderSpecFields {
  craftText?: string;
  magnetText?: string;
}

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
  /** 待收货卡片的「运输中 xx」 */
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
    address: '广东省深圳市南山区科技园南路 8 号',
    recipient: '刻爱记',
    recipientPhone: '13800000000',
    gmtCreate,
    gmtModified: gmtCreate,
    // 规格行的两个字段（见 OrderSpecFields 注释，接口待定）
    craftText: CRAFT_TEXT,
    magnetText: input.magnetText ?? '有磁吸',
    payTime: input.paidMinutesAgo === undefined ? '' : minutesAgo(input.paidMinutesAgo),
    deliveryTime: input.deliveryTime ?? '',
    deliveryPromiseTime: input.deliveryPromiseTime ?? '',
    imgList: [
      {
        pkId: input.pkId,
        goodsId: pkId,
        imgLink: OrderThumb,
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
      deliveryPromiseTime: '预计 10月12日 24:00 前送达',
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
      deliveryPromiseTime: '预计 10月13日 24:00 前送达',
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
    // 全部 / 交易取消（已取消）
    buildOrder({
      pkId: 9,
      orderStatus: OrderStatus.CANCELED,
      modelIndex: 1,
      magnetText: '无磁吸',
      orderPrice: 189,
      payPrice: 0,
      createdMinutesAgo: 60 * 24 * 3,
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
