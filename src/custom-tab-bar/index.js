/* eslint-disable no-undef */
// 原生自定义 TabBar（小程序专用）—— 绕开 Taro/React 渲染层，选中态/显隐都走微信原生 setData
// 每个 tab 页 onShow 时由 useTabBar 调 this.getTabBar().setData({ selected }) 同步
import Taro from '@tarojs/taro';
// 中间「创作」按钮用 **3 倍 PNG**（348×324，显示仍是 116×108）：
// iOS 的 image 组件会把 SVG 按 svg 声明的 1 倍尺寸栅格化再拉伸 → 糊（2026-11-11 用户反馈），
// 且这张图带 filter 投影，栅格化偶发整张空白；换 PNG 后两条链路都绕开。
import addIcon from '@/assets/tabbar/add_img.png';

var ICONS = {};
ICONS.home =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgiIGhlaWdodD0iMjgiIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTE2LjA4MzkgNC4xNjEyMkMxNC44NDI4IDMuNDQxMjkgMTMuMzExMSAzLjQ0MTI5IDEyLjA3IDQuMTYxMjJMNS4xMzg3NiA4LjE4MTYzQzMuOTA1MSA4Ljg5NzIxIDMuMTQ1NzUgMTAuMjE1NSAzLjE0NTc1IDExLjY0MTdWMjEuMDM1OUMzLjE0NTc1IDIzLjI0NSA0LjkzNjYxIDI1LjAzNTkgNy4xNDU3NSAyNS4wMzU5SDIxLjAwODJDMjMuMjE3MyAyNS4wMzU5IDI1LjAwODIgMjMuMjQ1IDI1LjAwODIgMjEuMDM1OVYxMS42NDE3QzI1LjAwODIgMTAuMjE1NSAyNC4yNDg4IDguODk3MjEgMjMuMDE1MSA4LjE4MTYzTDE2LjA4MzkgNC4xNjEyMlpNMjIuNzY4MiAyMC43OTU5QzIyLjc2ODIgMjEuOTAwNCAyMS44NzI3IDIyLjc5NTkgMjAuNzY4MiAyMi43OTU5SDcuMzg1NzVDNi4yODExOCAyMi43OTU5IDUuMzg1NzUgMjEuOTAwNCA1LjM4NTc1IDIwLjc5NTlWMTEuNzgwNkM1LjM4NTc1IDExLjA2NzUgNS43NjU1MSAxMC40MDgyIDYuMzgyNDUgMTAuMDUwNUwxMi4wNzAzIDYuNzUyMDlDMTMuMzExMyA2LjAzMjQ3IDE0Ljg0MjYgNi4wMzI0NyAxNi4wODM2IDYuNzUyMDlMMjEuNzcxNSAxMC4wNTA1QzIyLjM4ODQgMTAuNDA4MiAyMi43NjgyIDExLjA2NzUgMjIuNzY4MiAxMS43ODA2VjIwLjc5NTlaIiBmaWxsPSJibGFjayIgZmlsbC1vcGFjaXR5PSIwLjQiLz4KPHBhdGggZD0iTTEyLjk1NyAxNS4xMDM1QzEyLjk1NyAxNC41NTEyIDEzLjQwNDcgMTQuMTAzNSAxMy45NTcgMTQuMTAzNUgxNC4xOTdDMTQuNzQ5MyAxNC4xMDM1IDE1LjE5NyAxNC41NTEyIDE1LjE5NyAxNS4xMDM1VjE4LjMzODFDMTUuMTk3IDE4Ljg5MDQgMTQuNzQ5MyAxOS4zMzgxIDE0LjE5NyAxOS4zMzgxSDEzLjk1N0MxMy40MDQ3IDE5LjMzODEgMTIuOTU3IDE4Ljg5MDQgMTIuOTU3IDE4LjMzODFWMTUuMTAzNVoiIGZpbGw9ImJsYWNrIiBmaWxsLW9wYWNpdHk9IjAuNCIvPgo8L3N2Zz4K';
ICONS.home_active =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgiIGhlaWdodD0iMjgiIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTE2LjA4MzkgNC4xNjE3MUMxNC44NDI4IDMuNDQxNzggMTMuMzExMSAzLjQ0MTc4IDEyLjA3IDQuMTYxNzFMNS4xMzg3NiA4LjE4MjEyQzMuOTA1MSA4Ljg5NzcgMy4xNDU3NSAxMC4yMTYgMy4xNDU3NSAxMS42NDIyVjIxLjAzNjRDMy4xNDU3NSAyMy4yNDU1IDQuOTM2NjEgMjUuMDM2NCA3LjE0NTc1IDI1LjAzNjRIMjEuMDA4MkMyMy4yMTczIDI1LjAzNjQgMjUuMDA4MiAyMy4yNDU1IDI1LjAwODIgMjEuMDM2NFYxMS42NDIyQzI1LjAwODIgMTAuMjE2IDI0LjI0ODggOC44OTc3IDIzLjAxNTEgOC4xODIxMkwxNi4wODM5IDQuMTYxNzFaTTIyLjc2ODIgMjAuNzk2NEMyMi43NjgyIDIxLjkwMDkgMjEuODcyNyAyMi43OTY0IDIwLjc2ODIgMjIuNzk2NEg3LjM4NTc1QzYuMjgxMTggMjIuNzk2NCA1LjM4NTc1IDIxLjkwMDkgNS4zODU3NSAyMC43OTY0VjExLjc4MTFDNS4zODU3NSAxMS4wNjc5IDUuNzY1NTEgMTAuNDA4NyA2LjM4MjQ1IDEwLjA1MUwxMi4wNzAzIDYuNzUyNThDMTMuMzExMyA2LjAzMjk2IDE0Ljg0MjYgNi4wMzI5NiAxNi4wODM2IDYuNzUyNThMMjEuNzcxNSAxMC4wNTFDMjIuMzg4NCAxMC40MDg3IDIyLjc2ODIgMTEuMDY3OSAyMi43NjgyIDExLjc4MTFWMjAuNzk2NFoiIGZpbGw9ImJsYWNrIi8+CjxwYXRoIGQ9Ik0xMi45NTcgMTUuMTAzNUMxMi45NTcgMTQuNTUxMiAxMy40MDQ3IDE0LjEwMzUgMTMuOTU3IDE0LjEwMzVIMTQuMTk3QzE0Ljc0OTMgMTQuMTAzNSAxNS4xOTcgMTQuNTUxMiAxNS4xOTcgMTUuMTAzNVYxOC4zMzgxQzE1LjE5NyAxOC44OTA0IDE0Ljc0OTMgMTkuMzM4MSAxNC4xOTcgMTkuMzM4MUgxMy45NTdDMTMuNDA0NyAxOS4zMzgxIDEyLjk1NyAxOC44OTA0IDEyLjk1NyAxOC4zMzgxVjE1LjEwMzVaIiBmaWxsPSJibGFjayIvPgo8L3N2Zz4K';
ICONS.mine =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgiIGhlaWdodD0iMjgiIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTE0LjAwMTMgM0MxMS44MjU3IDIuOTk5NzQgOS42OTg4MSAzLjY0NDY1IDcuODg5NyA0Ljg1MzE5QzYuMDgwNTggNi4wNjE3MiA0LjY3MDQ4IDcuNzc5NiAzLjgzNzcxIDkuNzg5NTZDMy4wMDQ5NCAxMS43OTk1IDIuNzg2OTIgMTQuMDExMyAzLjIxMTIgMTYuMTQ1MkMzLjYzNTQ5IDE4LjI3OTEgNC42ODMwNCAyMC4yMzkyIDYuMjIxMzYgMjEuNzc3N0M3Ljc1OTY4IDIzLjMxNjIgOS43MTk2OSAyNC4zNjQgMTEuODUzNSAyNC43ODg1QzEzLjk4NzMgMjUuMjEzMSAxNi4xOTkxIDI0Ljk5NTMgMTguMjA5MiAyNC4xNjI4QzIwLjIxOTMgMjMuMzMwMyAyMS45MzczIDIxLjkyMDQgMjMuMTQ2MSAyMC4xMTE0QzI0LjM1NDggMTguMzAyNCAyNSAxNi4xNzU2IDI1IDE0QzI0Ljk5NjggMTEuMDgzOCAyMy44MzcxIDguMjg3OTYgMjEuNzc1MiA2LjIyNTc5QzE5LjcxMzIgNC4xNjM2MSAxNi45MTc1IDMuMDAzNTIgMTQuMDAxMyAzWk0xNC4wMDEzIDIyLjg3NDZDMTIuMjQ2IDIyLjg3NDkgMTAuNTMwMSAyMi4zNTQ2IDkuMDcwNDggMjEuMzc5NkM3LjYxMDg3IDIwLjQwNDYgNi40NzMxOCAxOS4wMTg3IDUuODAxMjggMTcuMzk3MUM1LjEyOTM3IDE1Ljc3NTUgNC45NTM0MyAxMy45OTExIDUuMjk1NzEgMTIuMjY5NUM1LjYzNzk5IDEwLjU0NzkgNi40ODMxMiA4Ljk2NjQyIDcuNzI0MjEgNy43MjUxNEM4Ljk2NTMgNi40ODM4NyAxMC41NDY2IDUuNjM4NTEgMTIuMjY4MiA1LjI5NTk3QzEzLjk4OTcgNC45NTM0MyAxNS43NzQyIDUuMTI5MSAxNy4zOTU5IDUuODAwNzZDMTkuMDE3NiA2LjQ3MjQyIDIwLjQwMzcgNy42MDk5MSAyMS4zNzg5IDkuMDY5MzdDMjIuMzU0MSAxMC41Mjg4IDIyLjg3NDcgMTIuMjQ0NyAyMi44NzQ3IDE0QzIyLjg3MjIgMTYuMzUyNyAyMS45MzY2IDE4LjYwODQgMjAuMjczMSAyMC4yNzIxQzE4LjYwOTYgMjEuOTM1OSAxNi4zNTQgMjIuODcxOCAxNC4wMDEzIDIyLjg3NDZaIiBmaWxsPSJibGFjayIgZmlsbC1vcGFjaXR5PSIwLjUiLz4KPHBhdGggZD0iTTEzLjk4NTYgMTcuNzM0NkMxMy4xMzYgMTcuNzM1OSAxMi4zMDc4IDE3LjQ3MiAxMS42MTk1IDE2Ljk4MDhDMTEuMjA0NSAxNi42ODQ2IDEwLjg1MzIgMTYuMzE0OSAxMC41ODE3IDE1Ljg5MzVDMTAuMjg0MSAxNS40MzE0IDkuNzMxOTcgMTUuMTM2OSA5LjIwOTE3IDE1LjMwNjVMOC45MzIyNyAxNS4zOTYzQzguNDAzOTUgMTUuNTY3NyA4LjEwOTc2IDE2LjE0MjEgOC4zNjg0NCAxNi42MzM2QzguODE3NjIgMTcuNDg3MSA5LjQ2Mjk5IDE4LjIzMDkgMTAuMjU4NCAxOC44MDI2QzExLjMzMDEgMTkuNTcyOCAxMi42MiAxOS45OTE2IDEzLjk0NjEgMTkuOTk5OUMxNS4yNzIxIDIwLjAwODIgMTYuNTY3MyAxOS42MDU1IDE3LjY0ODggMTguODQ4OEMxOC40NTE0IDE4LjI4NzEgMTkuMTA2MiAxNy41NTE2IDE5LjU2NjMgMTYuNzAzOUMxOS44MzEzIDE2LjIxNTYgMTkuNTQ0MyAxNS42MzczIDE5LjAxNzkgMTUuNDU5M0wxOC43NDA4IDE1LjM2NTZDMTguMjIwOCAxNS4xODk4IDE3LjY2NTcgMTUuNDc2NyAxNy4zNjI0IDE1LjkzNDNDMTcuMDg5OCAxNi4zNDU2IDE2Ljc0MDYgMTYuNzA1OSAxNi4zMzAzIDE2Ljk5NDdDMTUuNjQ2MSAxNy40NzY0IDE0LjgyNjMgMTcuNzM1MSAxMy45ODU2IDE3LjczNDZaIiBmaWxsPSJibGFjayIgZmlsbC1vcGFjaXR5PSIwLjUiLz4KPC9zdmc+Cg==';
ICONS.mine_active =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgiIGhlaWdodD0iMjgiIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTE0LjAwMTMgM0MxMS44MjU3IDIuOTk5NzQgOS42OTg4MSAzLjY0NDY1IDcuODg5NyA0Ljg1MzE5QzYuMDgwNTggNi4wNjE3MiA0LjY3MDQ4IDcuNzc5NiAzLjgzNzcxIDkuNzg5NTZDMy4wMDQ5NCAxMS43OTk1IDIuNzg2OTIgMTQuMDExMyAzLjIxMTIgMTYuMTQ1MkMzLjYzNTQ5IDE4LjI3OTEgNC42ODMwNCAyMC4yMzkyIDYuMjIxMzYgMjEuNzc3N0M3Ljc1OTY4IDIzLjMxNjIgOS43MTk2OSAyNC4zNjQgMTEuODUzNSAyNC43ODg1QzEzLjk4NzMgMjUuMjEzMSAxNi4xOTkxIDI0Ljk5NTMgMTguMjA5MiAyNC4xNjI4QzIwLjIxOTMgMjMuMzMwMyAyMS45MzczIDIxLjkyMDQgMjMuMTQ2MSAyMC4xMTE0QzI0LjM1NDggMTguMzAyNCAyNSAxNi4xNzU2IDI1IDE0QzI0Ljk5NjggMTEuMDgzOCAyMy44MzcxIDguMjg3OTYgMjEuNzc1MiA2LjIyNTc5QzE5LjcxMzIgNC4xNjM2MSAxNi45MTc1IDMuMDAzNTIgMTQuMDAxMyAzWk0xNC4wMDEzIDIyLjg3NDZDMTIuMjQ2IDIyLjg3NDkgMTAuNTMwMSAyMi4zNTQ2IDkuMDcwNDggMjEuMzc5NkM3LjYxMDg3IDIwLjQwNDYgNi40NzMxOCAxOS4wMTg3IDUuODAxMjggMTcuMzk3MUM1LjEyOTM3IDE1Ljc3NTUgNC45NTM0MyAxMy45OTExIDUuMjk1NzEgMTIuMjY5NUM1LjYzNzk5IDEwLjU0NzkgNi40ODMxMiA4Ljk2NjQyIDcuNzI0MjEgNy43MjUxNEM4Ljk2NTMgNi40ODM4NyAxMC41NDY2IDUuNjM4NTEgMTIuMjY4MiA1LjI5NTk3QzEzLjk4OTcgNC45NTM0MyAxNS43NzQyIDUuMTI5MSAxNy4zOTU5IDUuODAwNzZDMTkuMDE3NiA2LjQ3MjQyIDIwLjQwMzcgNy42MDk5MSAyMS4zNzg5IDkuMDY5MzdDMjIuMzU0MSAxMC41Mjg4IDIyLjg3NDcgMTIuMjQ0NyAyMi44NzQ3IDE0QzIyLjg3MjIgMTYuMzUyNyAyMS45MzY2IDE4LjYwODQgMjAuMjczMSAyMC4yNzIxQzE4LjYwOTYgMjEuOTM1OSAxNi4zNTQgMjIuODcxOCAxNC4wMDEzIDIyLjg3NDZaIiBmaWxsPSJibGFjayIvPgo8cGF0aCBkPSJNMTMuOTg1NiAxNy43MzQ2QzEzLjEzNiAxNy43MzU5IDEyLjMwNzggMTcuNDcyIDExLjYxOTUgMTYuOTgwOEMxMS4yMDQ1IDE2LjY4NDYgMTAuODUzMiAxNi4zMTQ5IDEwLjU4MTcgMTUuODkzNUMxMC4yODQxIDE1LjQzMTQgOS43MzE5NyAxNS4xMzY5IDkuMjA5MTcgMTUuMzA2NUw4LjkzMjI3IDE1LjM5NjNDOC40MDM5NSAxNS41Njc3IDguMTA5NzYgMTYuMTQyMSA4LjM2ODQ0IDE2LjYzMzZDOC44MTc2MiAxNy40ODcxIDkuNDYyOTkgMTguMjMwOSAxMC4yNTg0IDE4LjgwMjZDMTEuMzMwMSAxOS41NzI4IDEyLjYyIDE5Ljk5MTYgMTMuOTQ2MSAxOS45OTk5QzE1LjI3MjEgMjAuMDA4MiAxNi41NjczIDE5LjYwNTUgMTcuNjQ4OCAxOC44NDg4QzE4LjQ1MTQgMTguMjg3MSAxOS4xMDYyIDE3LjU1MTYgMTkuNTY2MyAxNi43MDM5QzE5LjgzMTMgMTYuMjE1NiAxOS41NDQzIDE1LjYzNzMgMTkuMDE3OSAxNS40NTkzTDE4Ljc0MDggMTUuMzY1NkMxOC4yMjA4IDE1LjE4OTggMTcuNjY1NyAxNS40NzY3IDE3LjM2MjQgMTUuOTM0M0MxNy4wODk4IDE2LjM0NTYgMTYuNzQwNiAxNi43MDU5IDE2LjMzMDMgMTYuOTk0N0MxNS42NDYxIDE3LjQ3NjQgMTQuODI2MyAxNy43MzUxIDEzLjk4NTYgMTcuNzM0NloiIGZpbGw9ImJsYWNrIi8+Cjwvc3ZnPgo=';

var TABS = [
  { pagePath: '/pages/index/index', text: '首页', icon: ICONS.home, activeIcon: ICONS.home_active },
  { pagePath: '/pages/mine/index', text: '我的', icon: ICONS.mine, activeIcon: ICONS.mine_active },
];

// 点击切换时同步记下的目标 tab。tabbar 实例是按页创建的，新页的实例在 attached 时读它，
// 就能让"首帧"直接画对高亮 —— 不依赖页面栈、也不依赖任何生命周期时序（由点击方负责写）。
var tappedIndex = -1;

Component({
  data: {
    // 不要写死 0：tabbar 实例第一次创建时（第一次切到某个 tab 页），初值会先被渲染一帧，
    // 写死 0 就会先亮"首页"再跳到目标页 —— 就是"切到我的时高亮闪一下"的根因。
    // -1 = 未定，首帧两个 tab 都画非激活态，不会出现错误高亮。
    selected: -1,
    // 规格抽屉打开期间由 useSpecDrawer 通过 tabbar:hide / tabbar:show 收起 / 恢复
    hidden: false,
    tabs: TABS,
    addIcon: addIcon,
  },

  attached: function () {
    var self = this;
    // 本次实例就是点击切页带来的（新页首次创建）：直接用点击时的目标，首帧即正确
    if (tappedIndex >= 0) {
      this.setData({ selected: tappedIndex });
      // 用完即清：否则实例被重建（reLaunch / 内存回收后重进）时会拿上一次点击的旧值画错一帧
      tappedIndex = -1;
    }
    // 兜底：attached 的 setData 可能晚于首帧，且此刻页面栈可能还停在上一个 tab 页
    wx.nextTick(function () {
      self.syncFromRoute();
    });

    // 浮层（规格抽屉等）用它收起 / 恢复 TabBar：原生组件拿不到 props，只能走事件
    this.onTabBarShow = function () {
      self.setData({ hidden: false });
    };
    this.onTabBarHide = function () {
      self.setData({ hidden: true });
    };
    Taro.eventCenter.on('tabbar:show', this.onTabBarShow);
    Taro.eventCenter.on('tabbar:hide', this.onTabBarHide);
  },

  detached: function () {
    Taro.eventCenter.off('tabbar:show', this.onTabBarShow);
    Taro.eventCenter.off('tabbar:hide', this.onTabBarHide);
  },

  pageLifetimes: {
    // 页面每次显示都按页面栈校正一次：原生时机，比 Taro 层的 useDidShow 更早，且不依赖其渲染层时序
    show: function () {
      this.syncFromRoute();
    },
  },

  methods: {
    // 按当前页面栈算选中态（幂等：值没变就不 setData）
    syncFromRoute: function () {
      var pages = getCurrentPages();
      var top = pages[pages.length - 1];
      var route = top && top.route ? '/' + top.route : '';
      var index = -1;
      for (var i = 0; i < TABS.length; i++) {
        if (TABS[i].pagePath === route) {
          index = i;
          break;
        }
      }
      if (index >= 0 && index !== this.data.selected) {
        this.setData({ selected: index });
      }
    },

    switchTab: function (e) {
      var index = Number(e.currentTarget.dataset.index);
      if (index === this.data.selected) return;
      // 先记下目标：目标页 tabbar 实例可能是本次切换才创建的，它靠这个值保证首帧高亮正确
      tappedIndex = index;
      this.setData({ selected: index });
      wx.switchTab({ url: TABS[index].pagePath });
    },

    // 中间浮起的创作按钮：只让当前 tab 页打开它自己的规格抽屉（payload = 目标页下标）
    openSpecDrawer: function () {
      var index = this.data.selected >= 0 ? this.data.selected : 0;
      Taro.eventCenter.trigger('spec-drawer:open', index);
    },
  },
});
