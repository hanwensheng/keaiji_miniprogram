# CLAUDE.md

> 本文件是本项目与 AI 助手协作的顶层规则。任何 Agent（Claude Code、Codex 等）读取项目规则时，应以同目录下的 `AGENTS.md` 为准；`AGENTS.md` 是 `CLAUDE.md` 的符号链接，二者内容永远一致。

## 1. 项目定位：第一性原理

本项目是一个 **跨端（微信小程序）前端应用**，品牌为「刻爱记」，业务为「手机壳」定制产品的在线设计、下单与订单管理。从最基础的事实出发：

- **事实 1**：业务需要同时触达 H5 与微信生态用户。
- **事实 2**：React 生态在组件复用、开发效率、人才供给上具有确定性优势。
- **事实 3**：Taro 提供了以 React 语法编写、编译到多端运行时的能力，是事实上的跨端桥梁。
- **事实 4**：小程序与 H5 的运行环境、样式单位、组件实现存在本质差异，无法 100% 复用同一套代码。

由以上事实推导出本项目的**核心原则**：

1. **只考虑微信小程序，不考虑 H5（当前最高优先级约束）**：本项目当前阶段只面向微信小程序（weapp），所有功能开发、样式调整、联调验证以微信小程序端为准，**不需要**为 H5 做适配、兼容或回归验证，也不必为 H5 差异额外写分支逻辑。仅要求：改动时不要顺手删除或破坏已有的 H5 代码、H5 构建配置与 `build:h5`（保持现状、不再投入维护即可）。
   - **验证路径也只走 weapp**：看 `npm run dev:weapp`（`taro build --type weapp --watch`）重建出的 `dist/weapp` 产物（wxss 的 rpx 换算、js 的类名与结构）核对，必要时请用户在微信开发者工具里确认；**不要用 `dev:h5` / `build:h5`、H5 截图或 H5 运行表现来验证小程序效果**，也不要为 H5 的显示差异改代码。另注意 `build:h5` 会清空整个 `dist/`，且非 watch 的小程序构建会覆盖用户正在调试的 `dist/weapp`。
   - ⚠️ **改 `*.config.ts` 后 watch 常常不重新编译该页面**（`index.json` 不变、新增的配置项好像"没生效"）→ `touch` 一下对应页面的 `.tsx`（或重启 watch）再核对产物。
   - ⚠️ **Taro 4 的页面级配置不进 `index.json`**：`enableShareAppMessage` / `enableShareTimeline` / `enablePageMeta` / `components` 被 `MiniPlugin` 当作"非官方配置"取出，编译成页面 js 里的 `component.enableShareTimeline = true`（见 `@tarojs/taro-loader/lib/page.js`）。**核对时要 grep 页面 js，不要只看 json**。
2. **一份源码，多端构建**：业务代码尽量写在 `src/` 下，通过 `TARO_ENV` 与配置区分端差异，而不是维护多份代码。
3. **原子化样式优先**：Tailwind CSS 提供与运行环境无关的工具类；小程序端通过 `weapp-tailwindcss` 自动转 rpx，H5 端保持标准 rem/px。
4. **组件库按需加载**：NutUI 组件通过 `babel-plugin-import` 按需引入，避免打包全量样式与代码。
5. **状态管理最小化**：Zustand 只用于真正需要跨组件共享的状态，避免过度设计。
6. **代码规范自动化**：格式化、Lint、Git Hooks 全部自动化，减少人工审查成本。
7. **分包加载**：主包仅保留 TabBar 页面，业务子页面放入分包，控制主包体积。
8. **老页面只作参考、不维护**（用户 2026-10-10 明确："不考虑老项目的任何功能，他唯一的作用就是给新项目做参考的，有些逻辑是一样的"）：从老项目迁移来的页面（`pages-sub/editor`、`editor-crop`、`order-confirm`、`my-orders`、`draft` 等）只用来翻阅参考（逻辑/样式相似，可以照抄**思路**），但**不考虑它们的功能** —— 不为它们写代码或做兼容、不保证它们还能用、也不修它们的 bug。新页面（`*-new`）按自己的设计图与口径独立演进（第 12 节 ADR、第 13 节的老流程标注同理）。

## 2. 技术栈与版本约束

以下版本经过实际验证，**不要随意升级或替换**，除非你有明确的兼容性测试：

| 层级 | 技术 | 版本 | 说明 |
|------|------|------|------|
| 框架 | Taro | 4.2.0 | 跨端编译框架 |
| UI 框架 | React | 18.x | 组件模型 |
| 语言 | TypeScript | 5.4.5 | 类型安全 |
| 构建工具 | Webpack 5 | 5.91.0 | Taro 默认 |
| 组件库 | @nutui/nutui-react-taro | ^3.0.20 | 小程序/H5 组件库 |
| 样式 | Tailwind CSS | ^3.4.19 | 原子化 CSS |
| 样式 | Sass | ^1.75.0 | 业务组件局部样式 |
| 状态 | Zustand | ^5.0.14 | 轻量状态管理 |
| 规范 | ESLint / Prettier / Stylelint / Husky / lint-staged / commitlint | 见 package.json | 代码质量 |

**关键版本约束**：

- `weapp-tailwindcss` 必须使用 `^4.12.0`。v5 不兼容 Tailwind CSS 3.x，会导致小程序产物丢失工具类。
- `tailwindcss` 必须使用 3.x。4.x 的 `@import "tailwindcss"` 入口在 Taro 小程序生态不可用。
- `husky` 使用 v9，`.husky/pre-commit` 触发 `lint-staged`，`.husky/commit-msg` 触发 `commitlint`。

## 3. 目录结构

```
fridgemagnet_new/
├── config/                     # Taro 构建配置
│   ├── index.ts                # 主配置：alias、缓存、webpackChain
│   ├── dev.ts                  # 开发环境配置
│   └── prod.ts                 # 生产环境配置
├── src/                        # 业务源码
│   ├── app.tsx                 # 应用入口（引入 app.css / app.scss，H5 端渲染 TabBar）
│   ├── app.css                 # Tailwind CSS 入口（必须使用 .css）
│   ├── app.scss                # 全局 SCSS 变量/样式
│   ├── app.config.ts           # 全局页面路由、分包、窗口配置
│   ├── index.html              # H5 入口 HTML
│   ├── custom-tab-bar/         # 小程序端自定义 TabBar（Taro 框架自动注入）
│   ├── pages/                  # 主包页面（TabBar 页）
│   │   ├── index/              # 首页（TabBar，小程序入口页，含扫码 scene 解析）
│   │   └── mine/               # 我的（TabBar）
│   ├── pages-sub/              # 分包页面（业务子页面）
│   │   ├── editor/             # 编辑器（旧版，图片合成/缩放裁剪参考实现，待被 editor-new 替换）
│   │   ├── editor-new/         # 编辑器（新版，制作中：模型线稿图 + 照片变换 + 焦点态）
│   │   ├── editor-crop/        # 裁剪页
│   │   ├── order-confirm/      # 订单确认
│   │   ├── my-orders/          # 我的订单
│   │   ├── order-detail/       # 订单详情
│   │   ├── logistics-detail/   # 物流详情
│   │   ├── customer-service/   # 客服
│   │   ├── address/            # 地址管理
│   │   ├── add-address/        # 新增地址
│   │   ├── edit-profile/       # 编辑资料
│   │   ├── draft/              # 草稿箱
│   │   └── product-details/    # 商品详情
│   ├── components/             # 公共组件
│   │   ├── base-page/          # 页面容器（导航栏 + 安全区）
│   │   ├── base-nav-bar/       # 自定义导航栏
│   │   ├── custom-tab-bar/     # H5 端自定义 TabBar
│   │   ├── spec-drawer/        # 规格抽屉（磁环 + 机型，首页与「我的」共用）
│   │   ├── confirm-dialog/     # 通用确认弹窗（前景图缺失 / 删除草稿…）
│   │   ├── design-stage/       # 设计画布（图层渲染口径唯一实现，编辑页/预览页/缩略图共用）
│   │   ├── design-thumb/       # 设计缩略图（确认订单页 / 草稿箱卡片共用）
│   │   ├── coupon-detail-popup/# 优惠券详情弹层
│   │   ├── pay-success-popup/  # 支付成功弹层
│   │   ├── order-total-bar/    # 订单合计条
│   │   └── region-picker/      # 地区选择
│   ├── api/                    # API 层
│   │   ├── request.ts          # 核心请求函数 + 图片上传
│   │   ├── interceptor.ts      # 请求拦截器（publicRequest / silentRequest）
│   │   ├── common.ts           # 公共类型（ApiResponse / ErrorCode）
│   │   └── modules/            # 按业务拆分的 API 模块
│   │       ├── user.ts         # 用户相关
│   │       ├── product.ts      # 商品相关
│   │       ├── order.ts        # 订单相关
│   │       ├── address.ts      # 地址相关
│   │       ├── china-region-data.ts # 中国行政区划数据
│   │       └── region-tree.ts  # 区划树工具
│   ├── store/                  # Zustand 全局状态
│   │   └── index.ts            # useAppStore（用户认证、Token、商户上下文）
│   ├── hooks/                  # 公共 Hooks
│   │   └── useTabBar.ts        # TabBar 选中态同步
│   ├── utils/                  # 工具函数
│   │   └── format.ts           # 格式化工具（尺寸标签等）
│   ├── assets/                 # 静态资源
│   │   ├── images/             # 图片
│   │   ├── svgs/               # SVG 图标
│   │   └── tabbar/             # TabBar 图标
│   └── styles/                 # 全局样式、主题变量
├── types/                      # 全局类型声明
│   └── global.d.ts
├── patches/                    # patch-package 补丁
│   └── @tarojs+webpack5-prebundle+4.2.0.patch
├── .husky/                     # Git hooks
│   ├── pre-commit              # lint-staged
│   └── commit-msg              # commitlint
├── tailwind.config.js          # Tailwind 扫描路径
├── postcss.config.js           # Tailwind + autoprefixer
├── babel.config.js             # babel-preset-taro + babel-plugin-import
├── tsconfig.json               # TypeScript 配置与 paths
├── commitlint.config.mjs       # commitlint 配置（extends conventional）
├── stylelint.config.mjs        # stylelint 配置（extends standard）
├── project.config.json         # 微信小程序项目配置
├── project.private.config.json # 微信小程序私有配置（不提交）
└── package.json
```

**路径别名**（`config/index.ts` 与 `tsconfig.json` 同步）：

```
@           -> src
@components -> src/components
@pages      -> src/pages
@store      -> src/store
@utils      -> src/utils
@styles     -> src/styles
```

## 4. 核心配置文件说明

### 4.1 `config/index.ts`

- `designWidth: 375`：设计稿基准宽度。
- `outputRoot`: H5 输出到 `dist`，微信小程序输出到 `dist/weapp`。
- `cache`: 文件系统缓存（`enable: true`）。
- `compiler.prebundle`: **当前已禁用**（`enable: false`）。补丁仍保留以备后续重新启用。
- `mini.webpackChain`:
  - 注册 `weapp-tailwindcss/webpack` 插件（`rem2rpx: true`）。
  - 注册 `thread-loader`（多核加速 babel 编译）。
  - `optimization.usedExports(false)`：修复 NutUI Swipe 等组件 `export var` 被 webpack5 tree-shaking 剥离的问题。
  - `ignoreWarnings`：忽略 NutUI 内部 Popup/popup 目录大小写不一致警告（Windows 下安全）。
- `mini.postcss.pxtransform.selectorBlackList: ['nut-']`：NutUI 的 px 单位不被转成 rpx。
- `mini.miniCssExtractPluginOption.ignoreOrder: true`：抑制 CSS 引入顺序警告。
- `h5.webpackChain`: 不注册 `weapp-tailwindcss`，H5 端 Tailwind 走标准 PostCSS 流程。

### 4.2 Tailwind CSS 配置

- `tailwind.config.js`：`content: ['./src/**/*.{js,jsx,ts,tsx}']`。
- `postcss.config.js`：注册 `tailwindcss` 与 `autoprefixer`。
- `src/app.css`：Tailwind 入口，使用 `@tailwind base/components/utilities`。
- `src/app.tsx`：引入 `app.css`。

**禁止**：在 SCSS 文件中维护 Tailwind 入口；业务组件的 `.scss` 只写局部样式。

### 4.3 NutUI 按需加载

`babel.config.js` 中配置 `babel-plugin-import`：

```js
['import', {
  libraryName: '@nutui/nutui-react-taro',
  libraryDirectory: 'dist/es/packages',
  style: 'css',
  camel2DashComponentName: false,
}, 'nutui-react-taro']
```

页面中直接按命名导入：`import { Button } from '@nutui/nutui-react-taro'`。

**NutUI 使用注意**：
- `Popup` 组件 `position="bottom"` 时自动应用圆角类，无需额外传 `round` 属性。
- 步进器组件名为 `InputNumber`（不是 `Stepper`）。

## 5. 页面架构模式

### 5.1 页面文件分层（Logic-View 分离）

本项目页面采用 **逻辑与视图分离** 的文件组织方式：

```
pages-sub/editor/
├── index.config.ts     # 页面配置（导航栏标题等）
├── index.logic.ts      # 页面业务逻辑（状态、事件处理、API 调用）
├── index.tsx           # 页面视图（纯渲染，从 logic 导入状态和方法）
└── index.scss          # 页面局部样式
```

- `index.logic.ts`：导出一个自定义 Hook（如 `useEditorLogic()`），包含所有 `useState`、`useEffect`、事件处理函数、API 调用。
- `index.tsx`：调用 logic Hook 获取状态与方法，只负责 JSX 渲染，不包含业务逻辑。
- 简单页面可以省略 `index.logic.ts`，直接在 `index.tsx` 中编写。

### 5.2 分包策略

- **主包**（`src/pages/`）：仅包含 TabBar 页面（首页、我的），控制主包体积。
- **分包**（`src/pages-sub/`）：所有业务子页面（编辑器、订单、地址等）放入分包，按需加载。
- 路由配置在 `src/app.config.ts` 的 `subPackages` 字段。
- 跳转分包页面：`Taro.navigateTo({ url: '/pages-sub/editor-new/index' })`。

### 5.3 新增页面流程

**新增主包页面**：
1. 在 `src/pages/` 下创建目录。
2. 创建 `index.tsx`、`index.config.ts`（复杂页面加 `index.logic.ts`、`index.scss`）。
3. 在 `src/app.config.ts` 的 `pages` 数组中注册路径。

**新增分包页面**：
1. 在 `src/pages-sub/` 下创建目录。
2. 创建 `index.tsx`、`index.config.ts`（复杂页面加 `index.logic.ts`、`index.scss`）。
3. 在 `src/app.config.ts` 的 `subPackages[0].pages` 数组中注册路径。

## 6. API 层架构

### 6.1 整体结构

```
src/api/
├── common.ts         # 公共类型：ApiResponse<T>、PaginatedData<T>、RequestConfig、ErrorCode
├── request.ts        # 核心请求函数 + 图片上传（uploadImage / uploadImages）
├── interceptor.ts    # 二次封装：publicRequest（无鉴权）、silentRequest（静默）
├── index.ts          # 统一导出
└── modules/          # 按业务域拆分
    ├── user.ts       # userApi
    ├── product.ts    # productApi
    ├── order.ts      # orderApi
    └── address.ts    # addressApi
```

### 6.2 请求约定

- 基础地址通过 `NODE_ENV` 切换（生产 / 开发）。
- Token 从 `Taro.getStorageSync('token')` 读取，自动注入 `Authorization` 头。
- 响应格式：`{ code: string, data: T, msg: string, status: boolean }`。
- **登录态失效 = HTTP 401 / 业务码 `3003` / `3004` / `3005` / `401`**（与 App 同一套码）→ 统一走 `utils/auth-expired.ts` 的 `handleAuthExpired()`：**清本地登录态 + 短提示 + 自动切到「我的」（登录入口），全程不需要用户点按钮**（原来那个「登录已过期」确认 modal 已删，2026-11-17）。并发请求一起失效只处理一次（`DEDUPE_MS` 去重 + 已经在该页就不重复跳）。失效时会记下当前页面，登录成功后回到那一页（`utils/login-return.ts`，见第 24 节）。
- 网络异常 / 超时：弹 Modal 强提示，用户确认后返回首页。
- 请求前自动检测网络状态（`Taro.getNetworkType`），无网络时拦截。

### 6.3 使用方式

```ts
import { userApi, productApi, orderApi } from '@/api';

// 常规请求（自动 loading + 错误提示）
const data = await productApi.getDetail(id);

// 静默请求（不显示 loading 和错误提示）
import { silentRequest } from '@/api';
const data = await silentRequest({ url: '/xxx', method: 'GET' });
```

### 6.4 图片上传

- `uploadImage(filePath, merchantId?)`：单张上传，返回 OSS 展示 URL。
- `uploadImages(filePaths[], merchantId?)`：批量上传，一次签名 + 并行 PUT。
- 流程：读取本地文件 → 获取加签 URL → PUT 上传到阿里云 OSS → 返回 showUrl。
- 上传路径：普通订单 `app/order/xxx.jpg`，商户套餐 `app/merchant/{merchantId}/xxx.jpg`。

## 7. 状态管理

### 7.1 全局 Store

项目使用单一 `useAppStore`（`src/store/index.ts`），管理以下全局状态：

| 状态 | 说明 |
|------|------|
| `userInfo` / `token` | 用户登录态，初始化时从 Storage 恢复 |
| `merchantId` / `merchantPromoterId` / `merchantPackageId` | 扫码进入时的商户上下文 |
| `isLoading` / `hasError` / `error` | 全局加载与错误状态 |

关键方法：`setUserInfo`、`setToken`、`setMerchantContext`、`logout`、`isLoggedIn`。

`logout()` 会清除 token、userInfo、商户上下文，以及两个跨页缓存里的**用户数据**：`selectedAddress`（刚选的收货地址，含姓名/电话/详址）与 `designPreview`（最近一次提交的设计快照）；**草稿（`keaiji_editor_drafts`）不清**（草稿带 `userId` 按账号隔离，见第 17 节）。

⚠️ **`logout({ keepUserData: true })`** 只清 token / userInfo，保留上面那两项跨页缓存与商户上下文 —— 只给**登录态被动失效**用（用户可能正停在确认订单页，登录完要回来接着提交，不能白编辑），见第 24 节「登录后回跳」。

### 7.2 使用原则

- 只在真正跨组件共享的状态使用 Zustand。
- 页面内局部状态优先使用 `useState` / `useReducer`。
- 页面级逻辑封装在 `index.logic.ts` 的自定义 Hook 中。

## 8. 开发工作流

### 8.1 启动开发

```bash
# H5
npm run dev:h5

# 微信小程序
npm run dev:weapp
```

### 8.2 生产构建

```bash
npm run build:h5      # 产物在 dist/
npm run build:weapp   # 产物在 dist/weapp/
```

**注意**：H5 构建会清空 `dist/`。如需同时保留两端产物，先 `build:h5` 再 `build:weapp`。

### 8.3 新增页面

参见第 5.3 节。

### 8.4 Git 提交

#### 8.4.1 提交前检查

- `.husky/pre-commit` 自动触发 `lint-staged`：
  - `*.{js,jsx,ts,tsx}` → `eslint --fix` + `prettier --write`
  - `*.{css,scss}` → `prettier --write`
- `.husky/commit-msg` 自动触发 `commitlint`（规则：`@commitlint/config-conventional`）。

#### 8.4.2 提交信息格式

**所有提交信息必须使用简体中文**，格式如下：

```text
<类型>: <简短描述>

<详细说明（可选）>
```

#### 8.4.3 类型前缀

| 类型 | 含义 | 使用场景 |
|------|------|----------|
| `feat` | 新功能 | 新增业务功能、新增页面、新增组件 |
| `fix` | 修复 bug | 修复线上或开发环境的问题 |
| `docs` | 文档更新 | 更新 README、CLAUDE.md、注释、使用说明 |
| `style` | 代码格式 | 仅调整格式，不影响代码逻辑 |
| `refactor` | 重构 | 不修改外部行为，优化内部实现 |
| `perf` | 性能优化 | 提升性能、减少包体积、优化构建速度 |
| `test` | 测试相关 | 新增或修改测试用例 |
| `chore` | 构建/工具/依赖 | 更新依赖、调整构建配置、CI/CD 变更 |

#### 8.4.4 提交信息示例

```text
feat: 添加用户登录功能

fix: 修复购物车数量显示错误

docs: 更新 CLAUDE.md 的 Git 提交规范

refactor: 重构订单状态管理逻辑

chore: 升级 weapp-tailwindcss 到 4.x
```

#### 8.4.5 注意事项

- 简短描述应以动词开头，明确说明本次提交做了什么。
- 不要写无意义的提交信息，如 `update`、`fix bug`、`提交代码`。
- 如果一次修改包含多种类型，优先拆分提交；无法拆分时使用最主要类型。
- commitlint 会强制校验格式，不符合规范的提交会被拒绝。

## 9. 跨端开发原则

### 9.1 样式单位

- **H5**：Tailwind 默认 1rem = 16px，工具类输出 rem/px。
- **小程序**：`weapp-tailwindcss` 自动将 rem 转换为 rpx（如 1rem -> 32rpx）。
- **手动写 px**：小程序构建会通过 `pxtransform` 自动转 rpx；NutUI 的 `nut-` 类名被黑名单保护，保持 px。

#### Tailwind Spacing 使用规范（重要）

Tailwind spacing 数值 = N × 0.25rem，**不是** N px。例如 `mx-10` = 2.5rem = 40px（H5）/ 80rpx（小程序）。

为降低心智负担，**本项目统一使用任意值语法** `[Npx]` 直接指定像素值：

```tsx
// ❌ 不用（需要心算 rem/rpx 换算）
<View className='mx-10 mt-16 px-4' />

// ✅ 用任意值直接写 px
<View className='mx-[10px] mt-[16px] px-[4px]' />
```

换算参考：
| Tailwind class | 实际值 | H5 (16px根) | 小程序 (rpx) |
|---|---|---|---|
| `mx-1` | 0.25rem | 4px | 8rpx |
| `mx-4` | 1rem | 16px | 32rpx |
| `mx-10` | 2.5rem | 40px | 80rpx |

> ⚠️ **细线/边框想跨端一致，要用大写 `PX`**：pxtransform 只把**小写** `px` 转成 `rpx`，而 rpx 常落在**小数设备像素**上 —— Android 会画得比 iOS 更细更淡（用户 2026-09-30 反馈：写 `2px` 的虚线框/边框在 Android 上明显偏细，改成大写 `2PX` 就一致）。大写 = 固定整数 CSS px = 整数设备像素。
> ⚠️ 但 **prettier 会把单位小写化**（`22PX` → `22px`），所以：原生 SCSS 里要用 `/* prettier-ignore */` 保住（声明上一行写），Tailwind 任意值 `w-[22PX]` 不受影响。

#### 尺寸自适应：构建层统一处理（2026-11-19/20，全局生效）

rpx = `windowWidth / 750`，**只跟屏宽走**（微信没开关；Taro 的 `postcss-pxtransform` 也只有 `designWidth` / `deviceRatio`，查过源码没有 `maxDeviceWidth`）。三个后果：宽屏（折叠屏展开 / 平板）整页放大 1.4~1.6 倍 →「傻大」；**屏高相同、屏宽不同**时所有尺寸（含高度、字号、行高）都不一样；宽而矮的机器（440×707）上占屏高 88% 的浮层比屏幕还高。

**解法在构建层、不在业务代码**：`config/rpx-cap.ts`（`WeappRpxCapPlugin`，注册在 `config/index.ts` 的 `mini.webpackChain`，**必须晚于 weapp-tailwindcss**）。它扫产物 wxss，给每条带 rpx 的声明**追加一条"三选一"声明**（原声明保留当兜底）：

```css
height: 1428rpx;                                                  /* 老引擎 / min 不支持时走这条 */
height: min(1428rpx, 818.72px, calc(100vh * 714 / 812));           /* 取最受限的那个 */
```

三个候选 = 三条约束：① 现状（按屏宽）② `N×430/750 px` **宽度封顶** ③ `calc(100vh × N / 812)` **按屏高等比**（等于把设计稿当 375×812 的画布 contain）。**负值用 `max()`**（缩放系数取最小 = 负数里绝对值最小）。

- 375×812 / 390×844 / 402×874 / 430×932 这些手机仍取 rpx，**逐像素与改造前一致**；440×707、SE(375×667) 会按屏高缩到 0.87 / 0.82，**同高不同宽渲染一致**、内容不再溢出；600+ 宽 / 平板被两条约束一起压住。
- 细线例外：`≤2rpx`（设计稿 1px）的值只做宽度封顶、不参与高度缩放，避免缩到 0.8px 后发虚/断线。
- 兜底：`min()`/`max()` 或其中的 `rpx` 不被支持时（老 iOS），第二条被浏览器丢弃 → 退回原 rpx 行为，不会"尺寸丢失"。
- 覆盖范围：所有 wxss（含 Tailwind 产物 `app-origin.wxss`、NutUI）；**业务代码照常写设计稿 px，不需要任何特殊单位**。
- 旋钮：`DESIGN_HEIGHT`（默认 812，真设计画布）决定"多矮的屏开始整体缩小"；`MAX_DESIGN_WIDTH`（430）决定"多宽开始停止放大"。
- ⚠️ **812 是用户 2026-11-20 定下的口径，别改成 667 那类"只缩矮屏"的值**：试过 667 之后，440×707 上首页轮播图（固定 238×472）**上下被裁**，用户明确要"特殊机型也能完整展示、不截断"，宁可矮屏整体缩小让字号略小。要动这个常量先问。
- ⚠️ 唯一覆盖不到的是 **JS 内联的 `xx rpx`**：目前只有 `components/base-nav-bar` 的标题字号，已按同一口径手动算（`RPX_DESIGN_WIDTH/HEIGHT`、`RPX_CAP_WIDTH` 三个常量要跟插件同步；用 `screenHeight` 对应 wxss 的 `100vh`）。
- ⚠️ 改 `config/` 后 **watch 不会自动重载**，要重启 `npm run dev:weapp` 才生效（验证：产物 wxss 里 grep `min(`）。

**浮层高度上限仍要单独做**（单位体系保证不了"一定装得下"）：接近满屏高的浮层把上限算成 **`calc(100vh − (导航胶囊底部 + 留白)px)`**（参考 `components/spec-drawer` 的 `resolveSheetMaxHeight()`，`SHEET_TOP_GAP = 16`）—— **别用固定 `vh` 百分比**，`92vh` 在矮屏/大屏上都会顶到导航栏和胶囊（用户 2026-11-19 反馈）。再让某块可压缩（型号区块 `flex: 0 1 auto; min-height: 0` 且内部有 ScrollView），底部按钮用 `padding-bottom` 预留位。

**固定尺寸的画布/图片类区域：跟着整页缩放比走，不要靠运行时测量**（用户 2026-11-20 反复要求，最终定稿）

- **图片**：固定宽高 + `max-width: 100%; max-height: 100%`（首页轮播 `.home-preview__img`）—— 不给上限会被父容器裁掉。
- **等比画布**（`pages-sub/editor-new` / `pages-sub/preview`）：画布内部是固定的 430 设计 px，页面其它元素按 rpx 缩放（=`UI_SCALE`）。
  **让画布乘上同一个 `UI_SCALE`**，画布就和页面严格同比例：
  - 布局方式 = **外层布局盒**（`设计尺寸 × 缩放比`）+ **内层 430 画布坐标**（`transform: scale(k)`、`transform-origin: 0 0`）。
    两层尺寸一致 → 不会溢出到导航栏/底栏，首帧就是最终尺寸。
  - **零测量**：之前量可用高度（`boundingClientRect` / 估算）无论怎么做都会有"先按设计尺寸渲染、量完跳一下"，
    而且首帧读数会被进场动画/异步测量的底栏污染（先后踩了"变小""先放大后缩小"两种）。别再引入测量。
  - 为什么一定装得下：整页高度 = `(画布 430 + 其它设计 px) × UI_SCALE + 导航栏`，而 `UI_SCALE` 含 `屏高/812` 封顶
    → 比例部分 ≤ 0.84×屏高，剩下给导航栏绰绰有余（`preview` 的 `(520+96)` 同理）。
  - 预览页 `k = (520/430) × UI_SCALE`；舞台高度 = `520 × UI_SCALE`（内联给，和画布同一口径）。
  - ⚠️ **两页都垂直居中**（用户 2026-11-20 定稿）：`.preview-stage` / `.edit-stage` 用 `margin: auto 0`，
    靠 auto margin 均分上下剩余空间 → **上下留白始终一样**。编辑区的居中基准天然是"有刻度尺"那一档，
    因为 `bottomBarHeight` 始终按 161 预留（见下条）。之前是顶部锚定，超长屏上空白全堆在底部、画布"飘"在上面。
    ⚠️ **容器盒子高度必须等于画布高度**：盒子比画布大（多加间距 / 内边距）时，auto 只均分"盒子之外"的空白，
    多出来那部分就变成单边偏移、上下不对称（预览页 2026-11-20 因此返工过一次）。
  - ⚠️ **尺寸不能随内容显隐变化**（编辑区）：底栏有/没有刻度尺是两档高度（107 / 161），
    所以 `bottomBarHeight` **始终按 161 预留**（`RULER_BAR_HEIGHT`），否则一选中图层画布就缩、取消又放大；
    刻度尺收起时底栏上方多一条空白，用户 2026-11-20 明确接受。
  - ⚠️ 画布缩了之后**手势位移要除以同一个系数**（`onTouchMove` 平移、`onScaleHandleMove` 缩放）；
    角度 / 双指比例不受影响。文字量尺那条 `layout.height / canvas.height` 会自动跟着缩。
- ⚠️ **给 `BasePage` / 内联样式传"设计稿尺寸"的 number 参数，必须过 `utils/ui-scale.ts` 的 `toDevicePx()`**：
  scss 里的 px 会被构造成 `min(rpx, 宽度封顶, 屏高等比)`（实际 = 设计值 × 缩放比），而 number 参数是**固定 CSS px**。
  典型 bug：编辑页 `bottomBarHeight={161}` 在缩放比 1.15 的机型上少预留 24px → 打开刻度尺时底栏反过来盖住工作区。
  同一份缩放比也用来算 `base-nav-bar` 的标题字号（`UI_SCALE`），**别再各写一份**。

### 9.2 环境判断

```ts
import Taro from '@tarojs/taro';

// 编译时判断（推荐，可被 tree-shaking）
if (process.env.TARO_ENV === 'weapp') { /* 小程序专有逻辑 */ }
if (process.env.TARO_ENV === 'h5') { /* H5 专有逻辑 */ }
```

### 9.3 组件选择

- 优先使用 `@tarojs/components` 提供的基础组件（`View`、`Text`、`Button` 等）。
- 业务组件优先使用 NutUI。
- 避免直接引入 DOM 专属库或小程序专属 API 到通用组件中。

### 9.4 页面布局规范（自定义导航 + TabBar）

本项目采用**全自定义导航栏**与**自定义 TabBar**，不使用小程序原生导航与原生 TabBar。

#### 9.4.1 BasePage 页面容器（强制）

**所有页面必须**使用 `src/components/base-page/index.tsx` 作为根容器包裹，它已内置处理以下逻辑：

- **状态栏 + 导航栏占位**：自动读取系统信息计算状态栏高度与导航栏高度，避免内容被遮挡。
- **底部安全区适配**：自动计算 iPhone X 及以上机型的底部安全区，并预留对应 padding。
- **底部固定栏支持**：支持传入底部固定栏组件，自动叠加安全区高度。
- **内置自定义导航栏**：传入 `navTitle` 等属性即可自动渲染 `BaseNavBar`，无需在每个页面单独引入导航组件。

**基础用法示例**：

```tsx
import BasePage from '@/components/base-page';

export default function MyPage() {
  return (
    <BasePage navTitle='页面标题'>
      <View>页面内容</View>
    </BasePage>
  );
}
```

**带底部固定栏示例**：

```tsx
<BasePage
  navTitle='订单确认'
  bottomBarHeight={50}
  bottomBarComponent={<View className='submit-bar'>提交订单</View>}
  safeAreaBackgroundColor='#fff'
>
  <View>页面内容</View>
</BasePage>
```

**常用属性说明**：

| 属性 | 说明 | 默认值 |
|------|------|--------|
| `navTitle` | 导航栏标题，传入后自动显示导航栏 | `''`（不显示导航栏） |
| `navShowBack` | 是否显示返回按钮 | `true` |
| `navBackgroundColor` | 导航栏背景色 | `#ffffff` |
| `navTextColor` | 导航栏文字/图标颜色 | `#000000` |
| `navFixed` | 导航栏是否 fixed 定位 | `true` |
| `backgroundColor` | 页面背景色 | `#f5f5f5` |
| `padding` | 页面内容区内边距 | `'0'` |
| `paddingBottomSafe` | 是否启用底部安全区适配 | `true` |
| `bottomBarHeight` | 底部固定栏高度（不含安全区） | 自动测量 |
| `bottomBarComponent` | 底部固定栏组件 | — |
| `safeAreaBackgroundColor` | 底部安全区占位背景色 | 继承 `backgroundColor` |

#### 9.4.2 自定义导航栏

- 导航栏由 `BaseNavBar` 组件实现，**已内置于 BasePage**，页面开发者无需直接引用。
- 小程序端通过 `Taro.getMenuButtonBoundingClientRect()` 获取胶囊按钮位置，自动对齐右侧胶囊；H5 端按标准高度渲染。
- 如需在页面中控制导航栏（如动态修改标题、显示/隐藏返回按钮），通过 BasePage 的 props 传入即可。

#### 9.4.3 自定义 TabBar（双端机制）

TabBar 在两端有不同的注入方式，但共享同一套 UI 实现：

- **小程序端**：`app.config.ts` 配置 `tabBar.custom: true`，Taro 框架自动从 `src/custom-tab-bar/` 注入 TabBar 组件。
- **H5 端**：在 `src/app.tsx` 中手动渲染 `src/components/custom-tab-bar/`（通过 `process.env.TARO_ENV === 'h5'` 条件判断）。
- **选中态同步**：TabBar 页面通过 `useTabBar(index)` Hook（`src/hooks/useTabBar.ts`）在 `useDidShow` 时触发 `tabbar:change` 事件。
- 页面级组件**不直接引用 TabBar**，TabBar 的全局显示/隐藏由框架级逻辑统一控制。
- TabBar 高度与安全区处理遵循与 BasePage 一致的逻辑，避免重复计算。

### 9.5 浮层（底部弹层 / 抽屉）的遮罩约定

本项目所有底部浮层（`components/spec-drawer`、`pages-sub/editor-new/components/layer-drawer` / `text-sheet` / `stroke-sheet`）都是同一套壳：**自绘遮罩（常驻 DOM、只切显隐）+ NutUI `Popup overlay={false}`**（遮罩 `zIndex: 1001`、弹层 `1002`）。写遮罩必须遵守：

- ⚠️ **要盖住自定义 TabBar 的弹窗，`z-index` 得给到 99999**（`components/confirm-dialog` 就是这么写的）：页面内的固定层本来都在千级（浮层遮罩 1001 / 弹层 1002 / 底部输入条 1003 / 底部栏 100），**但自定义 TabBar 不按我们写的 `999` 参与比较** —— 微信把它放在很靠前的一层，**1004 会被它压住**（2026-10-09 首页「意外退出」弹窗实测）。别再按"比 999 大一点"算层级。
  - **规格抽屉（底部浮层）不受这条影响、不用改**：它打开期间会**隐藏 TabBar**（`hooks/useSpecDrawer.ts` 广播 `tabbar:hide` / `tabbar:show`，`components/custom-tab-bar` 监听），压根不存在"盖不盖住"的问题（用户 2026-10-09）。所以那几个底部浮层的 1001 / 1002 保持原样。

- ⚠️ **尺寸只能用 `top/right/bottom/left`（工具类或 scss），绝对不要用 Tailwind 的 `inset-0`**：Tailwind 输出的是 `inset: 0rpx`，而**小程序 wxss 不认 `inset` 简写** → 遮罩退化成 0×0，`position: fixed` 还在但**完全挡不住点击**。2026-10-08 就是踩了这个：弹层开着还能点到底部 tab → 两个弹层同时打开 → 关掉上面那个时下面那个"闪一下"；顺带"点遮罩关闭"也一直是失效的。
- 显隐用**内联 `display: visible ? 'block' : 'none'`**（最稳）。别依赖内联 `pointerEvents`（不保证被序列化），也不需要淡入淡出 —— NutUI 弹层本身就是即时 `display: none`，没有退场动画，遮罩跟着即时切才一致。
- 遮罩上的 `onClick={onClose}` = 点遮罩关闭（尺寸修好后才真的生效）。
- ⚠️ **滑入动画必须写在我们自己的「打开态类」上，并把 NutUI 自带的动画关掉（`<Popup transition='none'>`）**：
  NutUI 的底部滑入是挂在 `-enter-active` 上的 **keyframes**（它**没有** `-enter` 规则），而元素**没有动画类时的静止位置就是"终态"** —— 小程序里 `display: block` 与动画类的添加**不在同一帧**，于是：
  ① 第一帧元素以终态画出来（抽屉瞬间出现在最终位置）→ ② 第二帧动画类上来、keyframes 的 `from` 把它拉到屏幕外（看起来"瞬间关闭"）→ ③ 再动画回 `to`（"又正常展开"）。用户报的就是这个"抽屉闪一下"（2026-10-08）。
  改法：`<Popup transition='none'>` + 在打开态类（`.text-sheet-visible` / `.layer-drawer-visible` / `.spec-drawer-visible`）上写
  `animation: xxx-slide-in 0.3s both;` 配 `@keyframes xxx-slide-in { from { transform: translate3d(0,100%,0) } to { transform: translate3d(0,0,0) } }`
  —— `from` 保证**首帧就在屏幕外**，不存在中间态；关闭时类被移除，下次打开动画重跑（`display:none → block` 也会让动画重新开始）。
- 浮层之间**不存在"同时打开"的合法场景**：新增浮层入口时，打开之前先把其它浮层关掉，别只依赖遮罩挡住入口。

## 10. 代码规范

### 10.1 ESLint

- 配置在 `.eslintrc.js`，`extends: ['taro/react']`。
- 已关闭 `react/jsx-uses-react` 与 `react/react-in-jsx-scope`（React 18 + JSX Transform）。
- 配置文件（`*.config.js`、`config/**/*.ts`）关闭 `import/no-commonjs`。

### 10.2 Prettier

- 配置在 `.prettierrc`。
- `singleQuote: true`、`trailingComma: 'all'`、`printWidth: 100`、`tabWidth: 2`、`semi: true`、`jsxSingleQuote: true`。

### 10.3 Stylelint

- 配置在 `stylelint.config.mjs`，`extends: ['stylelint-config-standard']`。
- 用于校验 CSS/SCSS 文件的书写规范。

### 10.4 命名与风格

- 组件目录：kebab-case（如 `base-page/`、`spec-drawer/`）。
- 页面目录：kebab-case（如 `editor-crop/`、`order-confirm/`）。
- Store 文件：`useXxxStore.ts`（当前项目为 `store/index.ts` 导出 `useAppStore`）。
- 工具函数：camelCase。
- 样式文件：与组件/页面同名，`.scss`。
- API 模块：按业务域命名（`user.ts`、`product.ts`、`order.ts`）。

## 11. 已知补丁与注意事项

### 11.1 `@tarojs/webpack5-prebundle` 补丁

`@tarojs/webpack5-prebundle@4.2.0` 会把 `roots: appPath`（字符串）传给 `enhanced-resolve@5.x`，但后者要求 `roots` 为数组，导致构建报错。通过 `patch-package` 修复为 `roots: [appPath]`，补丁位于：

```
patches/@tarojs+webpack5-prebundle+4.2.0.patch
```

`package.json` 中配置了 `postinstall: "patch-package"`，`npm install` 后自动应用。

**当前状态**：`config/index.ts` 中 `prebundle` 已设为 `enable: false`，补丁暂时不生效但保留，以备后续重新启用。

### 11.2 NutUI 兼容性问题

- **usedExports 优化冲突**：NutUI 的 Swipe 等组件使用 `export var` 导出，webpack5 的 `usedExports` 优化会错误剥离这些导出。已在 `mini.webpackChain` 中关闭 `optimization.usedExports`。
- **Popup 目录大小写**：NutUI 内部 Popup/popup 目录名不一致，Windows 下会产生警告但不影响功能，已通过 `ignoreWarnings` 屏蔽。

### 11.3 不要做的事

- 不要升级 `tailwindcss` 到 4.x。
- 不要升级 `weapp-tailwindcss` 到 5.x。
- 不要删除 `patches/` 目录中的补丁。
- 不要把 Tailwind 入口放到 `.scss` 文件中。
- 不要在 H5 配置中注册 `weapp-tailwindcss` 插件。
- 不要重新开启 `prebundle` 而不验证补丁是否仍然适用。
- 不要在 `mini.webpackChain` 中移除 `usedExports(false)`，否则 NutUI 部分组件会运行时报错。

## 12. 决策记录（ADR）

| 决策 | 原因 |
|------|------|
| Taro 4.2 + React 18 | 跨端统一 + React 生态成熟 |
| Tailwind CSS 3.x | 原子化样式、多端单位可转换、社区成熟 |
| weapp-tailwindcss 4.x | 与 Tailwind 3.x 兼容，自动 rem->rpx |
| NutUI React Taro | 官方适配 Taro，组件覆盖小程序与 H5 |
| Zustand | API 极简，无样板代码，满足本项目状态需求 |
| Husky v9 + lint-staged + commitlint | 提交前自动保证代码质量与提交信息规范 |
| Stylelint | 统一 CSS/SCSS 书写规范 |
| patch-package | 修复 Taro 4.2 prebundle 的 roots 类型问题 |
| 分包加载 | 主包仅含 TabBar 页，控制首屏加载体积 |
| Logic-View 分离 | 页面逻辑与渲染解耦，提升可维护性与可测试性 |
| 双端 TabBar 注入 | 小程序框架自动注入 vs H5 手动渲染，共享 UI 实现 |

## 13. editor ↔ editor-crop 裁剪页面流程（⚠️ 老流程，仅作参考）

> ⚠️ 这一节讲的是**老编辑页 + 裁剪页**（`pages-sub/editor`、`editor-crop`）：它们以后会废弃、不再维护，此处**只作参考**（很多页面逻辑/样式相似，可以翻阅）。**当前编辑页是 `pages-sub/editor-new`，见第 15 节。**

> **待重构（手机壳适配）**：本节描述的尺寸体系（工作区 299×202、预览区 250×155）与「花边框」概念
> 来自冰箱贴时期的**固定矩形**物料（85×40mm）。手机壳是**异形裁切区域**（机型轮廓 + 摄像头开孔），
> `UPLOAD_AREA_SIZE`、`PREVIEW_IMG_SIZE` 及相关 SCSS 尺寸需要重新设计。
> 本节的数据流、双路 Canvas 输出、状态记忆等**架构设计仍然有效**，可作为重构时的参考。

### 13.1 数据流全景

```
editor（制作页）
  │ 点击上传区 → handleChooseImage
  │   ├─ 已有图片 → 读 cropStateMap 取原图 URL → navigateToCrop
  │   └─ 无图片   → Taro.chooseImage → 原图 → navigateToCrop
  │
  ▼ navigateTo（URL 参数: imageUrl, itemIndex, width, height, previewW, previewH）
editor-crop（裁剪页）
  │ mount useEffect
  │   ├─ 检查 cropStateMap[itemIndex] 存在 → 恢复原图 + transform
  │   └─ 不存在 → URL 参数初始化，reset transform
  │
  │ 用户编辑（缩放/旋转/拖拽/翻转）
  │
  │ 点保存 → handleConfirm
  │   ├─ 按需渲染 <Canvas type='2d'>（避免挂载时 this._getData 错误）
  │   ├─ 等 150ms canvas 挂载
  │   ├─ 第一遍渲染 → 预览图（previewW×previewH，花边框贴合）
  │   ├─ 第二遍渲染 → 上传图（cropW×cropH，工作区实物比例）
  │   ├─ 存 cropResult { imageUrl, uploadUrl } 到内存
  │   ├─ 存 cropStateMap[itemIndex] = { originalImageUrl, transform, imgW, imgH }
  │   └─ navigateBack
  │
  ▼ useDidShow
editor（制作页）
  ├─ uploadMap[itemIndex] = imageUrl      → 预览区显示，花边框贴合
  └─ uploadFileMap[itemIndex] = uploadUrl  → 提交订单时上传，实物比例正确
```

### 13.2 尺寸体系（关键！）

三个尺寸各自独立、用途不同：

| 尺寸 | 来源 | 示例（85×40mm） | 用途 |
|------|------|----------------|------|
| 工作区 `cropW×cropH` | `UPLOAD_AREA_SIZE` | 299×202 | 裁剪页编辑画布、Canvas 上传图输出 |
| 预览区 `previewW×previewH` | `PREVIEW_IMG_SIZE` | 250×155 | Canvas 预览图输出，与花边 SVG 内框一致 |
| 实物印刷 | 产品规格 | 85×40mm | 后台强制缩放，本前端不处理 |

**原则**：
- 工作区尺寸 = 实物等比例（前端保证输出比例正确，避免后台缩放变形）
- 预览区尺寸 = CSS 写死，与花边 SVG 内框像素值一致
- 上传用 `uploadFileMap`（工作区尺寸），预览用 `uploadMap`（预览区尺寸）

### 13.3 双路 Canvas 输出

`handleConfirm` 中 Canvas 渲染两次（复用同一个 `<Canvas type='2d'>` 节点）：

```
renderToCanvas(canvasW, canvasH, isPreview):
  ├─ canvas.width/height = canvasW/H × dpr
  ├─ 白底 fillRect
  │
  ├─ isPreview ? 等比缩放 + 居中 :
  │     s = min(canvasW/cropW, canvasH/cropH)
  │     offsetX = (canvasW - cropW*s) / 2
  │     ctx.translate(offsetX, offsetY); ctx.scale(s, s)
  │
  └─ 然后统一在 work-area 坐标系绘制：
       ctx.translate(cropW/2 + translateX, cropH/2 + translateY)
       ctx.rotate / ctx.scale / ctx.drawImage
```

| 输出 | 尺寸 | 变量 | 等比缩放？ |
|------|------|------|-----------|
| 预览图 | previewW×previewH | `imageUrl` → `uploadMap` | ✅ s < 1，工作区等比缩小 |
| 上传图 | cropW×cropH | `uploadUrl` → `uploadFileMap` | ❌ s = 1，直接 1:1 |

### 13.4 状态记忆（内存，非持久化）

裁剪编辑状态不持久化到 Storage，避免跨会话残留。使用模块级变量 `cropStateMap`（`src/pages-sub/editor/crop-state.ts`）：

```ts
// 裁剪页保存
setCropState(itemIndex, { originalImageUrl, transform, imgW, imgH });

// 裁剪页关闭 → 清空
handleClose → removeCropState(itemIndex);

// 编辑器删除规格 → 清空
handleMenuClick('delete') → removeCropState(activeItem.index);

// 再次进入裁剪页 → 恢复原图 + transform
getCropState(itemIndex) → setImageUrl(originalImageUrl) + setTransform(...)
```

- **裁剪结果**（`CropResult`）也是一次性信号，读完即清
- 后续做草稿箱功能时再选择性持久化

### 13.5 Canvas 渲染注意事项

- `<Canvas type='2d'>` 按需渲染（`canvasVisible` 状态控制），**不要在页面 mount 时就渲染**，否则小程序引擎可能报 `this._getData is not a function`
- H5 端不做 Canvas 裁剪，降级直接传原图（`process.env.TARO_ENV === 'h5'` 跳过 Canvas 逻辑）
- `canvasToTempFilePath` 返回的图片物理像素 = 逻辑像素 × DPR

### 13.6 关键文件

| 文件 | 作用 |
|------|------|
| `src/pages-sub/editor/index.logic.ts` | 编辑器主逻辑，`UPLOAD_AREA_SIZE`、`PREVIEW_IMG_SIZE`、`uploadMap`/`uploadFileMap` |
| `src/pages-sub/editor/crop-state.ts` | 裁剪状态/结果共享内存模块 |
| `src/pages-sub/editor-crop/index.logic.ts` | 裁剪页逻辑，Canvas 双路渲染、手势处理、变换计算 |
| `src/pages-sub/editor-crop/index.tsx` | 裁剪页视图，隐藏 Canvas 节点 |
| `src/pages-sub/editor-crop/useGestureHandler.ts` | 手势处理（拖拽、缩放、旋转） |
| `src/pages-sub/editor/index.scss` | 各规格花边预览 CSS 尺寸（`upload-area--`、`preview-wrap--`、`preview-bg--`、`preview-img--`） |

## 14. Agent 协作约定：记忆文件

每轮任务收尾（需求 → 实现 → 校验完成）后，Agent 必须**主动**写记忆，不需要用户提醒：

- **项目内记忆**（**仅本地**：`.gitignore` 已忽略 `.codebuddy/`，不随仓库提交；同一台机器上的后续会话优先看这里）
  - `.codebuddy/memory/MEMORY.md`：精简的长期记忆，按主题归并，只沉淀**仍生效的结论**（尺寸约定、构建/验证约定、组件坑、仍需用户确认的事项）。
  - `.codebuddy/memory/YYYY-MM-DD.md`：当日过程记录（做了什么、根因、测量数据、踩的坑、校验结果、待确认）；同一天多次任务追加到同一文件。
- **系统侧记忆**（跨会话自动加载）：`~/.codebuddy/projects/<项目 slug>/memory/`，`MEMORY.md` 作索引，条目文件带 frontmatter（`feedback_*` / `project_*`），如本项目 slug 为 `Users-jianxi-hnjx-hjs-keaiji_miniprogram`。
- 只写结论与用户约定，不写能从代码/git 读出的内容（目录结构、实现细节）；项目改名或迁移时，把旧 slug 的记忆迁到新 slug。

## 15. editor-new 编辑区（新版）产品约定

> 编辑页 = `src/pages-sub/editor-new/`（老的 `pages-sub/editor/` 只作参考、以后废弃）。下面是**产品/交互层面的约定**，改代码时不要违背；实现细节看源码注释。

### 15.1 图层模型

- **两个场景各自独立**：背景图（`bg`）/ 前景图（`fg`），各有自己的图层数组。前置条件：背景图场景为空时不允许进前景图。
- 数组顺序 = 层级（**靠后的盖在上面**）。线稿图永远在最上层：摄像头不透明区天然挡住下面所有图层，所以**不需要摄像头坐标**。
- 一次「上传图片」= 追加一个图片图层；点「文字」= 追加一个文字图层。**不是替换**（旧编辑器是替换）。
- **图层数上限 20，按场景算**。文字工具 / 上传图片 / 复制图层三个入口都要拦，超限弹窗文案固定为：`当前设计最多支持 20 个图层，请先删除部分图层后再添加`。
- 图层抽屉列表 **从上到下 = 图层数组倒序**（列表用的和数组顺序相反，别搞反）。

### 15.2 焦点（选中）

- **有选中图层 = 聚焦**：显示虚线框 + 三个手柄（删除 / 缩放 / 旋转）+ 壳外 30% 半透明层。⚠️ 溢出层**图片和文字都要有**（文字曾漏掉：超出壳面直接被裁掉、看不见；2026-11-10 补的 `.edit-text-overflow`，直接复用 `DesignTextLayer` 保证壳内外重合）。⚠️ **溢出层是"可交互"的**：它自己挂 `onTouchStart/Move/End`（壳外那半在画布容器外，收不到画布手势）、**不能写 `pointer-events: none`**，并带 `data-role="layer"` + `data-layer-id` —— 按住能拖、点它等于点这个图层（不会被判成「点空白」而失焦）。
- **点整个屏幕的任意空白 = 失焦**（不只是线稿图范围内）：以上全部隐藏，并且**除「上传图片 / 图层 / ✓」外全部禁用**（工具行、X、刻度尺、右侧操作区），拖动、双指缩放、手柄一律无效 —— **必须先点图层重新获取焦点**。
- **底部 ✕ 的例外**（用户 2026-10-09）：可点条件是 `canRoundX = focused || (tab === 'fg' && !hasLayers)` —— **前景图场景一个图层都没有**时，这个 ✕ 不是"删除"而是**退回背景图场景**（走 `handleTabClick('bg')`，上方 tab 跟着回到「背景图」、选中落到背景图最上面那个图层）；**有图层但没焦点仍然禁用**。空场景里点「删除」本来也没意义，退回去才是用户想干的。
- 空白判定：`e.target.dataset.role` 为 `layer` / `handle` / `ui` 的不算空白；控件除了打 `data-role` 还要在回调里 `stopPropagation()`，否则点到控件内层节点会被判成"点空白"。
- 拖动/双指松手后那一次 click 不算点空白（否则刚缩放完就失焦）。
- **工具随选中图层类型双向切换**（不是提示，是直接改）：选中**文字**图层 → 切到「文字」（「字体 / 样式」只在文字工具下才有）；选中项**不是文字图层**（图片图层，**或没选中**）而工具停在「文字」→ 退回「缩放」（图片没有字体/样式，不能让用户点到）。
  - ⚠️ 判断依据是**图层类型变化**，不是 `activeLayer` 对象 —— 拖动、缩放、改文案都会让图层对象换新，拿对象做依赖会导致用户拖到一半工具自己跳。
  - ⚠️ **「没选中」这一档不能少**（2026-10-08 修）：删掉最后一个文字图层（或删掉后选中落到 `null`）时工具必须退回「缩放」，否则「文字」tab 会**一直高亮**。原因是「文字」是唯一**失焦也保持可用**的 tab（`enabled = item.id === 'text' || focused`），其余三个 tab 失焦时 `enabled=false` 会自然失去高亮 —— 所以只有「文字」会露出"没有任何选中却还亮着"的状态。
  - 同类型内换图层**不重置**工具：文字图层上手动切到「缩放」不会被拉回去。
  - **「描边」对图片和文字图层都可用**（2026-09-30 需求变更：文字也要支持描边）—— 所以「文字图层 + 描边工具」这个组合现在**会**出现。点「描边」tab **直接弹出描边样式弹层**（和右侧操作区的「样式」是同一个功能），不再是"选中项变了才弹"。

### 15.3 文字图层

- 默认字号 24、**默认颜色 `#000000`**（`TEXT_DEFAULT_COLOR`，也是预设里最后一个色块 → 弹层打开时对号落在最后那个黑色块上）；**文案上限 100 字，换行符也算 1 个**。到顶后原生输入会静默拦掉，输入框右下角的计数变红提示「已达上限」。
- **折行宽度 = 壳内宽**：文字只在壳宽内折行；支持手动回车换行，长英文单词也会断。
- 点底部「文字」**每点一次都新建一个文字图层**并选中，位置按已有文字图层个数错开（0 / 12 / 24 / 36 循环）。**改已有文案 = 点画布上那段文字** → 弹出键盘上方的输入条（**不做画布内原地编辑**）。
- 文字虚线框比文字**大一圈内边距**（文字贴框太局促）；框的宽高来自"量尺节点"量出的真实文字尺寸。
- **文字描边（2026-09-30 新增，app 没有这个能力）**：字段复用 `outlineColor` / `outlineWidth`（和图片同一套档位、同一个弹层），渲染用 `-webkit-text-stroke`（**跟着字形走** = 异形，矩形边框做不到）。**必须是"两层文字"**：描边层（留在文档流里、在下，字色也取描边色）+ 填充层（**绝对定位**、在上，只填字色）→ 由填充层盖住描边内侧那一半。⚠️ **不要用单层 + `paint-order: stroke fill`**：真机认、**微信开发者工具不认**，工具里整个字会被描边色糊掉（用户实测）。两层共用 `.edit-text` 的换行/居中规则，字形完全重合；量尺节点**不需要**同步（text-stroke 不改变布局盒）。
  - **宽度算式**：可见宽度 = `getTextOutlineWidth(layer)` = `(outlineWidth / 最大档位 10) × TEXT_STROKE_MAX_PX + TEXT_STROKE_EXTRA_PX`；写进样式的 `-webkit-text-stroke-width` = 可见宽度 × `TEXT_STROKE_WIDTH_SCALE`
    - `TEXT_STROKE_MAX_PX = 2`（2026-10-28 用户：「文字描边最大只能 2px，0/2/4/6/8/10 这几档在 2px 里平分」）：文字可见宽度 = 0 / 0.4 / 0.8 / 1.2 / 1.6 / 2。**图片描边不受影响**（仍 = 档位值，见 `getImageOutlineWidth`），弹层刻度也仍是同一套 0~10 档位值，只在文字渲染时按比例压到 2px 内。
    - `TEXT_STROKE_EXTRA_PX = 0`：不额外垫基准。只在 `outlineWidth > 0` 时生效，0 档必须真是 0。
    - `TEXT_STROKE_WIDTH_SCALE = 2`：text-stroke 跨着字形轮廓画、内侧一半被填充层盖住 → 可见只有一半，×2 后可见宽度才等于上面那个值。**同 app 抠图描边的做法**（`strokeWidth = outlineWidth * 2`，注释："原图盖住内侧一半，故画两倍"）。
  - **占位文案（还没输入内容时的「点击编辑文字」）和真文字一模一样地渲染**（2026-10-08 用户要求）：吃图层自己的 `color`、也照常描边，**不是**灰色提示文案 —— 它是"这段文字还没写内容"时的样子，所以默认色就跟着图层默认色 `#000000`（原来是灰的 `rgba(28,28,30,.35)`，已删除 `.edit-text--placeholder` 那个 class 与样式）。两层（描边层 + 填充层）渲染的都是 `layer.text || TEXT_PLACEHOLDER`，别只给填充层换成占位。
- **文字弹层**（右侧面板点「字体」/「样式」打开，组件 `components/text-sheet/`）：
  - **弹层壳**：三个视图共用 **290 高**（`box-sizing: border-box` —— ⚠️ 项目没有全局 border-box reset，不加会变成 290+底部内边距）、标题 62 高、内容区左右 20 内边距。
  - **底部 X / ✓ 用绝对定位 `bottom: 38px`**（不是 `margin-top: auto`）：这样字体 / 样式 / 色板三个弹层的 footer 位置完全一致，也不会随内容多少漂。
    - ⚠️ **不要给 `.text-sheet` 加 `position: relative`**：NutUI 的 `.nut-popup` 本身就是 `position: fixed`（`.nut-popup-bottom{bottom:0}` 贴屏幕底），而**页面 wxss 在 `app.wxss` 之后加载**，写 relative 会把它覆盖掉 → 弹层脱离贴底、footer 直接跑到视野外。fixed 的弹层自己就是绝对定位 footer 的参照（`layer-drawer` 里那个绝对定位的关闭图标同理，它也没加 relative）。
  - **顶部 ✕ 自己画**（`.text-sheet-close`，`top: 23px; right: 0`），**不要用 NutUI 的 `closeable`**：它内部有"已关闭"状态，遇到"只切视图、不真关弹层"（色板 ✕ = 返回样式）会先播一次关闭动画再失效，第二次点就没反应。自绘的 ✕ 和底部 X 走同一个 `handleCancel`。
  - **字体视图 = 接口字体列表（2026-10-30 接的，`POST /v1/bizFont/findAllBySearch`）+ 字重刻度（按字体的"变体"动态生成）**。
    - **聚合规则（同 app，用户 2026-10-30 明确"思源黑体属于一个分类下面的不同粗细"）**：接口里 `fontFullName` 形如 `思源黑体-超细-250 / -细-300 / -常规-400 / -中等-500 / -粗-700 / -加粗-900` 的 6 条记录，在 `font-library.ts` 里被**聚合成 1 个字体**（`key = remote-font-source-han-sans`），每个字重是一个**变体**（`weight` + `label` + **各自的字体文件与 family**）；其它字体只有 1 条记录 = 1 个变体（400）。
    - **字重刻度只有多变体的字体才渲染**（整块不出现，不是置灰）；刻度档位/标签来自变体（思源黑体 6 档：超细/细/常规/中等/粗/加粗）。⚠️ **接口的 `isSupportModify` 不参与判断**（同 app，那个字段是脏的）。
    - **切字重 = 换字体文件**（不是 CSS 字重）：`handleWeightTouch` 会把 `fontFamily` 换成对应变体的 family 并加载它；⚠️ 渲染时图层 `font-weight` **一律 400**（`layer.fontFamily ? 400 : layer.fontWeight`），否则会在静态文件上再叠一次伪加粗 —— 同 app 的 `getDiyRenderedFontWeight`。
    - 列表：横向滚动胶囊，字体名用接口的 **`fontImg`**（**`mode='heightFix'`**，高 16、宽按比例；无图回退 `fontName` 文本、已加载则用该字体自己渲染）；选中 = 黑边框。**列表阶段不下载任何字体文件**。
    - 加载：点某个字体才 `wx.loadFontFace`（`family = DiyRemoteFont-<pkId>`、`source = url("<fontLink>")`、`global: true`、`scopes: ['webview','native']`），进行中去重、失败可重试；加载中胶囊淡显。口径全在 `components/design-stage/font-library.ts`。
    - ⚠️ **`wx.loadFontFace` 的 `source` 必须是 https**，字体域名要在「downloadFile 合法域名」里；中文字体 ttf 动辄几 MB，首次选中要等（也正因如此列表才用 `fontImg` 图片，而不是给每个字体渲染预览）。
    - 刻度视觉规格（用户 2026-09-30 给的）：线 **2px `#D9D9D9`**；圆点按档位递增 **6 → 14** 线性插值（5 档时正好 6/8/10/12/14）；**选中的那个固定 14×14、白底 + 2px `#222` 边框**；标签 **12px `#000`**，与圆点用同一个 left 百分比对齐。
    - **首尾两个圆点压在线两端**（位置 = 0% 与 100%，线/点/标签同一坐标系 + `translate` 居中），不是等宽格子里居中。
    - 图层的字体字段：`fontPresetKey`（稳定键 `remote-font-<pkId>` / `remote-font-source-han-sans`，弹层比选中用）+ `fontFamily`（**变体**的运行时族名，渲染用）+ `fontWeight`（选了哪个变体的标记）；`DesignStage` 会自动给图层里用到的 family `loadFontFace`（编辑页 / 预览页 / 订单缩略图都走它），加载完成通过 `useFontRevision()` 触发重渲染。
    - ⚠️ **量尺节点必须带同一 `fontFamily` / `fontWeight`**，且字体加载完成后要**重新量**（否则虚线框停留在默认字体的宽度上）；`fontRevision` 已在量尺 effect 的依赖里。
    - ⚠️ 换字体时 `fontFamily` 与 `fontWeight` 要**一起换**（单变体字体只有 400，沿用思源黑体选过的 700 会变成"400 文件 + 伪加粗"）。
  - 本地那 5 张字体名图（`icon_edit_ttf1~5.svg`）**已不再引用**（2026-10-30 接口化）；`icon_edit_ttf6.svg` 1.5MB 从来没用过，别引。
  - 样式视图 = **一行**放「颜色」二字 + 色盘：最左边是「色盘」（图标 `src/assets/images/color-picker.png`，44×44 的 2 倍图）—— **它只能点击（打开色板），不参与选中、永远不显示对勾**；后面 6 个预设色固定为 `#FFFFFF / #FFE863 / #5C85FF / #69FF78 / #F14800 / #000000`（同 app 的 `DIY_TEXT_COLOR_PRESETS`）。⚠️ **色盘这个圆形缩略图本身不描边**（`.text-sheet-color--custom { border: 0 }` —— 用户 2026-09-30 指出设计上它没有边框；预设色块仍保留 1px `rgba(0,0,0,.1)`）。
    - 规格（用户 2026-09-30）：色块 **22×22**、`1px rgba(0,0,0,0.1)` 边框、**间距 12px**（含「颜色」二字与第一个色块之间）；**选中不加黑边框**，只显示对勾。
    - **在色板里选出的自定义色**会**额外插一个色块**在预设前面（app 同做法），**它是「草稿级」状态、不写进图层**：打开时按"图层当前的色不在 6 个预设里"推导；色板里取完色后 `color` 与 `customColor` 一起更新 —— 所以之后就算点预设，**这块也不会立刻消失**（要关闭弹层再进来才消失）；反过来说，确认的就是那个自定义色 → 下次打开它还在。这一块可以点回来重新选中（同 app）。
    - 对勾用图片 `src/assets/edit/icon_color_y.svg`（12×8 的**黑**勾）；底色亮度 < 96 时加 `filter: invert(1)` 反成白的（同 app 的 `getTextCheckmarkColor` 规则）。
  - **字号不做**（用户 2026-09-29：文字大小靠缩放手柄调）。
  - 色板视图 = 亮度饱和度方块 + 色相条（在「样式」里点自定义进来；色板里的 ✓ 只是并回样式草稿并返回，不关闭整个弹层）。
    - 色相条左右各内缩 **7px**（= 滑块 14 的一半），否则滑块在两端会顶出弹层的 20px 内边距；**方块里的指示点同理** —— 位置用 `calc((100% - 14px) * 比例 + 7px)` 算（不要写 `比例 * 100%`），否则贴边时中心正好压住边缘，会被方块那层 `overflow:hidden` 裁得只剩一小块。
  - **点选即时预览（用户 2026-10-30，同 app）**：字体 / 字重 / 颜色**点一下就立刻反映到画布上**，但**不写进图层**——弹层通过 `onPreview` 把草稿交给编辑页，编辑页存 `stylePreview` 并生成 `renderLayers`（只给当前选中图层套上预览值）渲染画布；`X` / 点遮罩 / 顶部 ✕ = **丢弃预览**（画布还原图层原值），`✓` = 写回图层并关闭（写回与清预览在同一次更新里，不会闪回旧值）。
    - ⚠️ 预览也要作用在**量尺节点**上（`activeLayer` 取的是 `renderLayers` 版本）：换字体后文字宽度会变，量尺不跟着换就会让虚线框和文字对不上。
    - ⚠️ 图层抽屉 / 禁用态 / 空态判断仍用**原始 `layers`**，不要跟着预览闪。
  - 字体文件在弹层里点选时就开始下载（中文字体几 MB），`✓` 时通常已就绪；即使没下完，画布那边的 `DesignStage` 也会自动等它加载完再重渲染。

### 15.4 描边弹层（图片 + 文字，各按自己的形状描边）

- 入口（2026-09-30 简化）：选中**图片或文字**图层 → 点底部「描边」tab **直接弹层**；右侧操作区的「样式」是同一个功能（两条路都进同一个弹层）。
- 结构 = 文字弹层**去掉「字体」视图**，只剩「样式」+ 二级「色板」；**样式直接复用 `components/text-sheet/index.scss`**（组件在 `components/stroke-sheet/`），类名也是 `text-sheet-*` —— **改样式只改那一份**。
- 数据同 app（`DIY_IMAGE_OUTLINE_*`）：颜色预设 10 个（`#FFFFFF / #000000 / #FFFF9E / #FFEFA9 / #FFC3A9 / #FFA9A9 / #F14800 / #D8FFA9 / #7DCF72 / #DDE1FF`）、**横向滚动**（一行放不下）；粗细档位 `[0,2,4,6,8,10]`（**0 = 关闭描边**）、默认白 + 4。
- 粗细行 = 「粗细」二字 + 刻度条（圆点大小按档位递增 6~16，**选中那个固定 16**、白底 + 2px `#222` 边框；⚠️ 和文字弹层字重刻度的选中 **14** 不一样，别改成一个数）。
- 写回图层的字段是 **`outlineColor` / `outlineWidth`**（不要直接把弹层的 `{color,width}` 展开写进图层）。
- **点选即时预览**：颜色 / 粗细一点就反映到画布（含色板拖动过程），X / 遮罩丢弃、✓ 才写回 —— 与文字弹层同一套机制（`onPreview` → 编辑页 `stylePreview` → `renderLayers`），见 15.3。
- **画布渲染（2026-09-30 已做，矩形版）**：所有图片图层**常显**（不看是否选中），`outlineWidth > 0` 才画，颜色 hex 直用 —— 这三条和 app 一致。具体行为：
  - **外描边**：整圈画在图片**外侧**，可见宽度 = `outlineWidth`（等价 app 的 SVG 口径：`Rect` 外扩 `strokeWidth/2` + 居中 stroke）。⚠️ app 的 iOS 分支是"边框内绘 + inset -w/2"，可见宽只有一半，**不要照抄 iOS 那条**。
  - **宽度写的是逻辑值，不乘 `transform.scale`**：app 里描边是"逻辑画布单位"，改图层尺寸是写 `width/height`，描边始终是那个逻辑常量 → 这边就取 `outlineWidth` px。校准系数是 `OUTLINE_WIDTH_SCALE`。⚠️ 但**视觉上描边仍会随图层等比放大** —— 描边元素套在图层那层 `transform: scale()` 里，CSS 会把边框一起缩放（描边∶内容 的比例不变）；app 是靠改元素 width/height 缩放、描边是绝对逻辑值，所以它放大后描边相对更细，**两边在这一点上不一样**。
  - `IMAGE_STROKE_EXTRA_PX = 0`：**可见宽度严格等于 `outlineWidth`**（2026-10-08 用户要求"屏幕上量出来的就是档位值 0/2/4/6/8/10"，此前取 2 让最细档更明显，已推翻）。只在 `outlineWidth > 0` 时垫，0 档必须真是 0。口径统一在 `getImageOutlineWidth(layer)` 里，**壳内那条和壳外 30% 那条都走它**。
  - ⚠️ **"最细档（2）在手机上看不见"不要靠加基准解决**：描边宽度写的是 **inline style 的 `border: Npx`**，不过 postcss、`pxtransform` **不转 rpx**，固定整数 CSS px（dpr3 = 6 物理像素）任何手机都画得出来。✅ **2026-10-08 真机确认：基准归零后 2 档正常可见**，"2px 太细看不见"这个前提不成立。若以后再现"看不见"，排查方向（本次未复现）：① 默认描边色 `#FFFFFF` 画在浅色照片上看不出来；② 图片是**外描边**、落在 `.edit-workspace-canvas`（`overflow: hidden`）之外被裁，壳外补偿层 `.edit-photo-overflow-outline` 只有 `opacity: .3` → 贴边的照片 2px 描边可能等于没有（文字在画布内部不贴边，所以一直看得见 —— 对上过 2026-09-30"文字的能看见、图片的看不到"）。
  - **壳外 30% 那层（选中图层溢出壳面的部分）也要显示描边**：`.edit-photo-overflow-outline` ＝ 与 ghost 图片同样的 transform + `content-box + border` 的同一宽度描边，`opacity: 0.3`（与 ghost 一致）。
  - **描边弹层的颜色行必须处理好行高**：它的色块在 `ScrollView.text-sheet-colors-scroll`（`height: 22px`）里，色块是 `inline-flex` —— 容器要 `line-height: 0`、色块要 `vertical-align: top`，**不能用 `middle`**（middle 依赖字体 x-height，微信开发者工具里会把 22×22 的圆形色块往下推、底部被裁；真机看不出来）。
  - **圆角：全部取消，直角（2026-09-30 用户要求）**：虚线框 / 壳内图片本体 / 壳内描边 / 壳外 30% ghost / 壳外描边 —— **一律直角**，`FRAME_RADIUS` 常量与 `frameRadiusOf()` 都已删除。⚠️（历史：曾要求过"四层共用虚线框的 8px 圆角"，公式是 `FRAME_RADIUS / scale`，因为这几层都套在 `transform: scale()` 里、CSS 会把圆角一起放大；若以后要恢复圆角可直接照这个思路。）四层唯一的差异只剩壳外那两层 `opacity: 0.3`。
  - 实现：与图片同变换的兄弟 `<View class="edit-photo-outline">`，靠 `content-box + border` 让边框往外长一圈；描边在图层树内、**在选中虚线框之下**（`data-role="layer"` → 点/拖描边和点图片等价）；超出壳面的部分被 `.edit-workspace-canvas` 裁掉。
  - **文字图层**：同一套字段 / 同一个弹层，但渲染是 `-webkit-text-stroke`（**跟着字形** = "异形描边"的第一种，矩形边框做不到），且**必须是"两层文字"**（描边层在流内、填充层绝对定位压在上面）—— ⚠️ **别用 `paint-order: stroke fill`**：真机认、微信开发者工具不认（细节见 15.3）；app 没有文字描边，是本项目新增。
- **抠图（2026-12-03 已接真流程）**：底部工具顺序 `缩放 / 旋转 / 抠图 / 描边 / 文字`；**「抠图」只有选中图片图层时可点**（文字 / 未选中禁用）。
  - 弹层 `components/cutout-sheet/` 是 Figma c5-1 / c5-3（金色次数卡 + `335×335` 预览 + 开始按钮）；`remainingCount === 0` 显示「轻松抠图 更便捷 / 开通即享-智能抠图权益」且按钮置灰 `开始抠图`；`remainingCount > 0` 显示「剩余抠图次数 N 次」且按钮高亮 `开始抠图（消耗1次）`，点「立即充值」进 `pages-sub/cutout-purchase/index`。每次打开弹层都 `syncCutoutCount({ force: true })` 拉一次真实次数。
  - 开始后：`prepareCutoutUploadImage`（≤1MiB、宽高 <2000，逐档压缩）→ `POST /v1/appUserCutoutImg/saveByFile` → 结果下载并 `persistImage` 进本地 → `CutoutResultSheet`（c5-4 / c5-5，常驻挂载 + 本地缓存最后一帧防收起闪现）展示处理中（原图无遮罩 + 旋转加载图标）/ 成功（棋盘格透明底 + 扣次提示 + 双环 ✕ / ✓）/ 失败；结果出图时 `consumeCutoutCount()` + `syncCutoutCount`（同 App，服务端此时已扣），用户 ✓ 才原位替换图层 `src`（保留 transform/base），X 不回滚次数。
  - 剩余次数与历史充值标记 `hasRecharged` 统一走 `utils/cutout-session.ts`（**`GET /v1/appUser/find` 的 `remainingCount` / `rechargeCount` / `rechargeTime`，与 App 同口径**；`GET /getUserInfo` 只校验登录态），跨页订阅、登录成功同步、购买页轮询到账、退出登录 `logout()` 时调用 `resetCutoutSession()` 重置；编辑页只在点「抠图」/ 从购买页返回 / 扣次后刷新（进页与相册选图不重复请求）。真实抠图图的描边以后仍按 **alpha 轮廓**走（app `cutout-outline.ts`，`strokeWidth = outlineWidth * 2` + round），到时只换 `.edit-photo-outline` 的实现。
- ⚠️ **还没接的：导出/合成时的描边**。现在描边只是**视图层**叠加（`.edit-photo-outline`），导出如果按计划用 Canvas 2D 重写，必须自己再画一遍描边；app 是"导出复用同一个画布组件 + `captureRef` 截图"，所以它天然带描边（`outlinePreview` 那种临时预览值不传给它）。

### 15.5 视觉硬规则

- **线稿图不能被任何容器裁切**：它 PNG 自带圆角 + 灰色描边，套进壳型圆角（`layout.radius`）里，四个角的灰边会被啃掉约 1px。所以线稿图放在壳面裁切容器的**外面**（兄弟节点、排在 canvas 之后）。
- `layout.radius` **只用来裁图层**（照片超出壳面要按壳型裁掉）。
- 虚线框：**直角**、边框 **2px dashed rgba(28,28,30,.5)**（2026-09-30 用户要求「虚线框 / 图片 / 描边（壳内壳外）全部取消圆角 → 直角」，`FRAME_RADIUS` 常量与那几层圆角代码已一并删除；若以后恢复圆角，屏幕 8px 要写成 `FRAME_RADIUS / scale`，因为图片/描边/ghost 都带 scale）。
- 选中框尺寸 = 当前图层基准尺寸 × 缩放。

### 15.6 机型素材与接口字段（2026-10-30 起全走接口，无本地兜底）

> 用户 2026-10-30（第二轮修正）："首页不需要我本地的兜底图了…直接走接口就行，而且也不用走新的 get id 接口吧，我在首页抽屉型号所有数据都返回了其实直接带过来就行"；"壳型圆角不会有这个字段，我记得原来就是 js 分析的圆角，虽然给的二倍图但是展示大小是根据高度 430 固定自适应宽度的"；"磁环图字段 `modelRingImg`，这个图是原尺寸图很大，但是比例是一样的"。

- 素材全部收敛在 `src/components/design-stage/model-art.ts`（编辑页 / 预览页 / 确认订单缩略图 / 草稿箱缩略图共用这一份）：
  - **线稿图 = `bizModel.modelAppletDrawImg`（小程序 2 倍图）**，⚠️ **不是** `modelDrawImg`（1 倍图）
  - **空态预览图**（原来写死的 `icon_edit_img`）= `bizModel.modelImgList[0].modelImg`（手机壳底图）
  - **磁环线稿 = `bizModel.modelRingImg`**（已确认）：接口给的是**原尺寸大图**，但**比例与线稿一致** → 直接按 `layout` 宽高铺满，不做任何定位/缩放换算
  - **宽高 = `Taro.getImageInfo({ src }).width/height`**（`measureModelArt`，用户 2026-10-30 确认「上线肯定会在后台配置合法域名」）。它一次还能拿到**本地临时 `path`**，正好给圆角分析用，网络图只下一次。2 倍图读出来就是 2 倍像素，按 430 高缩放时倍率自动抵消
  - ⚠️ **宽高是插入图片的前提**：`layout.width === 0` 时 contain 只剩 `FIT_INSET` 的 40px 兜底 → 图片会被缩得极小。所以 `useReady` 里**先 `await ensureArtMeasured()` 再开相册**，`applyImage` 里也有一道排队兜底（`pendingUploadRef`）。2026-10-30 用户报"选完图回到编辑器图特别小"就是这个
  - ⚠️ **`applyImage` 里不能读闭包里的 `layout`**：`useReady` 只注册一次、捕获的是首帧（`width: 0`），`await` 之后仍是旧闭包 → 第一张图会被误判成"尺寸未就绪"排队，而 `layout` 早已变过、补插 effect 不再触发 → 表现为"选完图没回显，再点一次上传才出现、且多一个图层"（2026-10-30）。正确做法：`layoutRef` 存最新 layout，并**在 `getImageInfo` 回调里再读一次**（两步都异步）；补插走独立的 `flushPendingUpload()`
- **数据来源 = 抽屉的型号接口，编辑页不再请求机型详情**（`getModelDetail` / `loadModelArt` 已删）：
  - `spec-drawer/phone-models.ts` 映射型号时顺手 `buildModelArt(model)`，存进 `PhoneModel.art`；
  - 编辑页取 `findCachedPhoneModel(pkId)?.art`（`spec-drawer/catalog.ts`）—— 从抽屉进来时必定命中（选机型必先展开该品牌）；
  - 草稿 / 「重新打开」优先用设计快照里的 `DesignPreviewData.art`（宽高已量好、与图层坐标匹配，直接用不会错位）。
- **壳型圆角没有接口字段**（用户确认，以后也不会加）→ **运行时从线稿图的 alpha 通道量**（用户 2026-10-30 选定"alpha 更精准就用它"）：
  - `measureRadiusRatio()`：`getImageInfo` 拿本地 `path` → 离屏 canvas（`Taro.createOffscreenCanvas`）**只画左上角 `160×160`** → `getImageData` → 沿 **x = y 对角线**找第一个不透明像素 d → `R = d / (1 − √2/2) + 3`（同 `tools/png-measure.mjs` 口径），返回 `R / 线稿图宽` 存进 `radiusRatio`。
  - 开销：`getImageData` 只有约 100KB，一次十几毫秒；**整个设计流程只量一次**（结果随 `art` 快照进草稿 / 预览，不再量）。前提是域名已配好（用户会配）。
  - 兜底：`createOffscreenCanvas` 不可用 / 图没有透明背景（`d < 3`）/ 任何异常 → 退回按机型名的经验比例（iPhone `46/243`、华为 `30/244`，认不出用 iPhone 的偏大值）。展示高度固定 430、宽度自适应，按宽度比例换算与按高度换算等价。
- ⚠️ **没有本地兜底图**（用户 2026-10-30 明确要删，`assets/edit/models/*.png` 与 `icon_edit_img.png` 都会删掉）：素材只从接口组装，拿不到（老草稿、机型不在缓存里）→ `EMPTY_ART`，画布不渲染。
- **机型 id = 后端 `pkId`**：`DesignPreviewData.modelId` 存它，`DesignPreviewData.art` 另存素材快照（`src` / `previewSrc` / `ringSrc` / `w` / `h` / `radius` / `radiusRatio`）—— 预览页、缩略图、草稿恢复都直接吃这份，**不二次请求**，也不会出现"先按兜底图排版、再换尺寸"的图层错位。
- ⚠️ **圆角不能按切线点量**：iPhone 的角是连续曲率（超椭圆），按切线量出 39、对角线实际要 42.7，用 39 裁照片会从角上露出来。正确做法：找 **x≈y 的对角交点 d**，`R = d / 0.2929`。

### 15.7 其它交互约定

- 进页面直接唤起相册（`Taro.chooseMedia`，微信原生面板，不自绘弹层）；用户取消 = 停在"还没有图层"的空态。上传后的初始尺寸 = 等比缩放到工作区内（contain，两侧各留 12px，只缩不放）并居中。
- 工作区手势：单指拖动、双指缩放、角上手柄缩放/旋转、双击在「默认尺寸」和「100% 铺满」之间切（图片图层）；位移 6px 内吸附回中。缩放范围 0.1~10。
- 拖缩放/旋转手柄会把底部工具**反向联动**切到对应工具（右侧操作面板与刻度尺跟着变）。**刻度尺只在「缩放 / 旋转」两个工具下出现**（2026-11-10：文字 / 描边没有可调数值；底部占位高度同时 161 → 107，否则会留一条空白）。
- 刻度尺是本页自己一套参数（401 根；**一格 = 5 CSS px = 0.1×（缩放）/ 3°（旋转）**，5 格一根长刻线；缩放 0.1~10 倍），**不要照搬 editor-crop（那套是 201 根）**。刻度与数值是**线性绑定**（拖动 5px 数值差一格），⚠️ 不要再改回 log2 那种倍率映射（2026-11-10 用户：「一格代表多少就滑一格加多少」）。刻度间距/线宽写成**大写 `PX`**（固定 CSS px），否则 rpx 换算会让刻度和数值在宽屏手机上对不上。零点小圆点是**独立 `<View>`**（`.edit-ruler-dot`），不能用刻度上的伪元素 —— iOS 真机会偶发画两遍。⚠️ 刻度尺内部（指示线 / 刻线高宽 / 圆点）统一用**整数 CSS px**，偏移量 `Math.round` 取整，圆点再用 `translate3d` + `will-change` 单独提层：小数位置会让 1px 线和 4px 圆点在 iOS 上被抗锯齿成"多颗淡淡的残影"（2026-11-11 用户报的）。
- 右侧操作区语义：「复制」= 新图层 + 偏移 12/12 并选中；「置顶」= 移到数组末尾；「水平 / 垂直」= **镜像翻转**（flipX / flipY，不是转 180°）。
- 导出/合成：工厂要求的 `2367×5000` 不可改，**小程序本地 Canvas 做不了**（iOS canvas 边长上限 4096、单张 backing store 47MB、峰值内存 150MB+）→ 必须走后端（或后端分块拼接）。

### 15.8 前景图场景：背景同屏参照（2026-10-08）

> 用户 2026-10-08："背景图跟前景图是两个独立的，所有的操作按钮都是独立负责当前的图层……切换到前景图的时候，我在设置不能影响背景图的功能"，并选定：编辑前景图时**同屏淡化显示背景图**当参照。

- **操作隔离（本来就成立，别破坏）**：两个场景各一份图层（`layersByScene[tab]`），所有增删改都走 `updateLayers` → **只写当前场景**；选中项 / 虚线框 / 手柄 / 右侧操作面板 / 刻度尺 / 弹层取值全部从"当前场景 + 当前选中图层"派生。切场景只改 `tab` + 选中该场景最上层。
- **显示不隔离**：切到前景图时，背景图图层仍**同屏显示在下面**，**默认淡化到 50%**（`BACKDROP_OPACITY`，同 app 的 `DIY_DEFAULT_DUAL_BACKGROUND_OPACITY`；可用左侧「背景透明」滑块实时调，见下）—— 否则在空白壳上摆前景图完全没法对位。前景层在上，中间没有任何夹层（磁环/线稿图在本项目里是画在最上层的线稿图）。
- 参照层**只读**：整组套 `.design-stage-group--readonly`（铺满画布 + `pointer-events: none`），里面的图层**不带 `data-role` / `data-layer-id`** → 点它等于点空白（取消选中），永远不会被选中、不参与手势。
- 渲染口径**只有一份**：画布与图层渲染（含参照层）统一走共享组件 `src/components/design-stage/`（2026-10-09 抽出去的，预览页也用它，见 15.10）—— 编辑页只是把两组图层交给它（`groups={[{ layers: backdropLayers, opacity: backdropOpacity, readonly: true }, { layers, interactive: true }]}`）。
- 画布的显隐条件从「当前场景有没有图层」改成「**当前场景有图层 或 有背景参照层**」（`hasCanvasContent`，管预览图 / 线稿图 / 壳型圆角）：前景图场景为空时显示「线稿图 + 50% 背景」而不是空态预览图（`icon_edit_img`）。⚠️ `hasLayers`（= 当前场景有图层）语义不变，**仍管禁用态**（工具行 / 刻度尺 / 图层 / 手势）—— **只把「✓」除外**（改用 `canConfirm`，见 15.9）。
- **左侧「背景透明」滑块**（2026-10-08 新增，**只在前景图场景渲染**）：`position: fixed; left: 20px; top: 50%` + 垂直居中，纵向 flex、各元素都以**轨道轴线**水平居中（量过设计图：图标/文案/轨道/百分比的中轴在同一条线上）。自上而下：12×12 的 `icon_edit_hint.svg` → 文案 → 轨道 → 百分比，间距 6 / 9 / 6（量自设计图）。
  - 文案是**两行**（「背景」/「透明」——字符串里带一个换行符，配 `white-space: pre-wrap` 才保留；设计图就是两行，别改成一行）；文案与百分比同规格 **10px / `line-height: 14px` / `#222`**。
    - ⚠️ **整列必须固定列宽（`.edit-backdrop { width: 20px }`）、百分比文字固定 `width: 24px` + `text-align: center`**：不固定的话列宽 = 最宽子元素，百分比从「50%」变「100%」（多一位、宽约 5px）时整列被撑宽，而 `left: 20px` 固定 → **整列往右挤一下**（2026-10-08 用户报的）。固定后超宽文字只是以列中心**对称溢出**，其它元素纹丝不动。
  - 轨道分两层：**视觉条** `.edit-backdrop-bar` = 4×140、`#D9D9D9`、`border-radius: 4px`；**外层 `.edit-backdrop-track` 是 20 宽的命中区**（轨道只有 4px 宽，直接拿它当热区按不住），⚠️ **命中区高度必须与视觉条一致**，否则换算出来的值不准。
  - 已选段 `.edit-backdrop-fill`：`bottom: 0` + `height: 值×100%` + `#262629`；把手 `.edit-backdrop-dot`：8×8、白底、`1PX #222` 边框（`box-sizing: border-box`）、`bottom: 值×100%` + `translate(-50%, 50%)`（把自身中心对到比例位置）。
  - **语义：值就是参照层的 `opacity`**（1 = 背景原样），滑块显示的百分比 = 值 × 100 —— 所以默认 0.5 显示「50%」，与 app 的 `backgroundOpacity` 同口径（**不是**"越透明数字越大"）。⚠️ **下限 10%**（`BACKDROP_OPACITY_MIN = 0.1`，用户 2026-10-08：不能把背景压到完全看不见）—— 拖到底会停在 10%，把手/已选段/百分比都按这个值算。
  - 交互：`onTouchStart` / `onTouchMove` 共用 `handleBackdropTouch`（绝对定位，不需要拖动基准点）：`clamp((rect.bottom - y) / rect.height, 0, 1)`。轨道位置在切到前景图后用 `createSelectorQuery` 量（30ms + 400ms 各一次，同 stroke-sheet）；容器要 `catchMove` + touch/click 都 `stopPropagation`（否则这一下会被判成"点空白"而取消选中）。
- **磁环线稿**（2026-10-08，**只在前景图场景**渲染）：首页选了「有磁环」（`selection.magnet === 'magnetic'`）**且**该机型有素材时才出现，位置**夹在背景参照层与前景图层之间** —— app 的语义原文是"磁环线稿显示在背景图和前景图之间"（接口字段 **`modelRingImg`** → app 的 `caseRingImageUri`，app 的显示条件还多一条"材质是 mag-safe"）。⚠️ **背景图场景不显示**（用户 2026-10-08 明确）。
  - 素材契约（**给接口的图**）：必须是**整张画布、与机型线稿图同坐标系**的叠加图 → 渲染时直接按 `layout` 的宽高铺满、`left/top: 0`，**不需要任何定位**（摄像头位置不用管）。⚠️ 因此下发的图要与线稿**严格等比**（线稿 = `modelAppletDrawImg`：**高统一 1000**、宽按机型，2 倍图）—— 只要求比例一致，尺寸可以是原尺寸大图；比例不一致会被拉伸、与线稿错位。
  - 素材 = **`bizModel.modelRingImg`**（2026-10-30 确认，见 15.6）：接口给的是**原尺寸大图**（很大），但**比例与线稿一致** → 直接按 `layout` 宽高铺满，不做定位/缩放换算。本地那两张 `*-ring.png` 占位图已不再引用（用户会删）。
  - 纯视觉层：`pointer-events: none`，不参与点选/手势；**不跟左侧「背景透明」滑杆淡化**（滑杆只管背景参照层）。
- 本次**未做**：前景图 ✓ 走到"提交制作"这步仍是占位 toast（`前景图保存开发中`）；滑块的透明度**不持久化**（离开页面就回默认 0.5）。
- 背景参照层里的**文字图层**用的是它在背景场景里已经量好并回写过的 `base`，不重新量（量尺只服务当前选中图层）。

### 15.9 前景图缺失确认弹窗（2026-10-08）

- **背景图 ✓** 要求当前场景有图层（`!hasLayers` 时按钮本来就是禁用态）；**前景图 ✓ 常驻可点** —— 用户 2026-10-08："前景图的底部对号默认没图片也是可以点击的，点击弹窗"。判据是 `canConfirm = hasLayers || tab === 'fg'`（视图的 `onClick` 与 `disabledCls` 都改用它）。
- 前景图**没图层**点 ✓ → 弹「前景图缺失」确认弹窗（**用公共弹窗 `components/confirm-dialog/`** —— 2026-10-09 从这一处抽出去，给草稿箱的「删除」共用，同 app 的 `DiyMissingForegroundDialog`）；**有图层**点 ✓ → **进预览页**（见 15.10）。
- 弹窗尺寸/颜色**以 `components/confirm-dialog/index.scss` 为准**：初版是 2026-10-08 用 `tools/png-measure.mjs` 量用户的设计图得到的（标尺 = 卡片宽 300 → 缩放比 ≈ 1.307），**用户当天就自己手调了一轮**，当前值 = 卡片 300 宽 / `padding: 20px` / 圆角 **8** / 白底；标题 18px `#1E1E1E` + `icon_edit_warn.svg` **20×20**（间距 10，✕ 用 `margin-right: auto` 顶到最右）；正文 14px `rgba(30,30,30,.5)` + `margin: 12px 0 20px`（**原来的 flex `gap: 20px` 被用户去掉了**，靠这个 margin 撑纵向间距）；右下两个 **高 38 胶囊**（radius 19、文字 14px、间距 16；**宽度跟着文案走 = 左右 padding 20** —— 2026-10-09 从写死的 68px 改的，2 字算下来正好 68、4 字「重新打开」自动变宽）—— 取消 = 白底 + 3PX `#E5E5E5` 描边 + `#1E1E1E` 字，确认 = `#262628` 底 + 白字（文字色由按钮 `color` 继承，别在子 `Text` 里写死）；遮罩 `rgba(0,0,0,.5)`，**`z-index: 99999`**（⚠️ 2026-10-09 从 1004 提到 99999：**自定义 TabBar 不按我们写的 999 参与比较**，1004 会被它压住，见 9.5）。⚠️ **不要按设计图量出来的旧值（圆角 16 / 正文 `#8E8E8E` / 69×38 / 2PX / gap）改回去** —— 同 spec-drawer 那条惯例。
- ⚠️ **点遮罩不关闭**：出口只有 ✕ / 取消 / 确认（用户没要求点遮罩关，确认类弹窗避免误触）。
- ⚠️ **边框要写大写 `PX`**（当前 `3PX`）：本项目的既有惯例 = 大写 `PX` 是"固定整数 CSS px、不被 pxtransform 转 rpx"（rpx 会落在小数设备像素上，Android 上细线/边框会画得更细更淡）。prettier 会把单位小写化，所以 scss 里必须写成声明上一行 `/* prettier-ignore */` 再写 `border: 3PX solid #e5e5e5` —— 已实测：`prettier --check` 通过，产物 wxss 里 `PX` 保持原样、没有被转成 rpx。
- 实现是**自绘的 fixed 遮罩 + 卡片**（`return null` 控制显隐、无动画），没有用 NutUI Popup —— 居中确认框用不上抽屉那套常驻挂载/动画。
- 状态在 `index.logic.ts`：`missingDialogVisible` / `handleMissingDialogClose` / `handleMissingDialogConfirm`（「确认」= 允许前景图留空 → **进预览页**，见 15.10）。

### 15.10 预览页（`pages-sub/preview`，2026-10-09）

> 用户 2026-10-09："现在需要做下一步就是预览页面，可以是新页面，也可以在当前页面，你感觉怎么合适都行。导航标题是预览，展示内容就是背景加前景的设计，线稿图也要存在，如果有磁环也需要都展示，基于高度 540px；margin-top：24px；底部固定有一个提交订单按钮（335×56 胶囊…）"

- **做成独立页面**（不是编辑页里的浮层）：导航标题「预览」、返回键回编辑页、底部固定按钮 + 安全区都直接吃 `BasePage` 的现成设施（`navTitle` / `bottomBarComponent`），返回栈也干净（编辑 → 预览 → 以后接 `order-confirm`）。
- **入口 = 编辑页前景图的 ✓**（背景图 ✓ 仍是切场景）：没图层时走「前景图缺失」弹窗，弹窗「确认」= 允许留空 → **同样进预览**。
- **跨页数据用 storage 快照**（key `designPreview`），同老编辑器的 `orderData`（`pages-sub/editor/index.logic.ts` 写、`order-confirm` 读）那条先例。快照 = `{ modelId, modelName, magnet, art, bg, fg }`（`art` = 机型素材快照，见 15.6；两组 `EditorLayer`），编辑页跳转前 `Taro.setStorageSync`，预览页读一次；读不到 → 页面上给一句兜底文案（不自动返回）。图层里的图片 `src` **2026-11-17 起是本地持久目录的路径**（原先是 `chooseMedia` 的临时路径，被回收后草稿会丢图，见 15.11）。⚠️ **快照不主动清理**（只在编辑页点 ✓ 时被覆盖）：它就是"最近一次提交的设计"，以后「提交订单」/下单页还要读同一份，别在预览页读完就删。
- **画布等比放大、不重排**：**显示高 `520`**（用户 2026-10-30 从 540 改的）；内部仍按编辑区那套（`getArtLayout` → 高 `430` + 该机型宽/圆角）渲染，外层套 `transform: scale(520 / 430)` 居中。图层变换的 px 全是按 430 算的 —— 重排要逐个换算（位置/字号/描边宽度都得乘系数，漏一个就偏），缩放则是"和编辑区像素级一致"的所见即所得。⚠️ `.preview-stage` 要 `flex: none`：内容区是纵向 flex，小屏放不下时默认会被 shrink 压扁，而内层缩放比写死 → 画布会被裁。
- **背景层不淡化**：预览是**最终效果**，背景图层照原样（`opacity: 1`）铺在下面，**不是**编辑时那个 50% 参照；左侧「背景透明」滑杆只影响编辑时的参照显示。
- **不显示壳外 30% 溢出层**（`.edit-photo-overflow*` / `.edit-text-overflow` 都是编辑辅助），设计按壳型裁切显示；线稿图（含不透明摄像头区域）照旧盖在最上层。
- **渲染口径只有一份**：图层渲染（图片外描边、文字两层描边、磁环、线稿图、壳型裁切）、机型素材配置（`model-art.ts`）、描边/文字的渲染常量都搬到共享组件 **`src/components/design-stage/`**，编辑页与预览页都用它 —— 改口径只改这一处。
- 底部按钮（`BasePage` 的 `bottomBarComponent`）：**335×56** 胶囊（`border-radius: 100px`、`#262629`、两个阴影、白字 16px/700）。⚠️ **距底部 38px 是"含安全区"的**（用户 2026-10-09 明确）：`BasePage` 会在这一层**下面**再垫一条安全区（有底部栏时兜底 34），所以组件内只写 **4px**（38 − 34）—— 和编辑页 `.edit-bottom { padding-bottom: 4px }` 同一个口径，别写成 38。
- **版权提示 + 免责声明弹窗（用户 2026-10-10，2026-10-30 改位置）**：整行居中 = `icon_black_hint.svg`（12×12）+「图片版权免责声明」，图标与文字间距 **4px**；文字 `#262629` / 12px / `font-weight: 300` / `line-height: 12px`、**带下划线**（`text-decoration: underline`，同订单详情页「复制」那条先例）。
  - ⚠️ **位置在 `bottomBarComponent` 里、提交按钮正上方 24px**（用户 2026-10-30）：原来是画布下方普通流元素（`margin-top: 28px`），长屏手机上画布与提示之间空一大片、看着怪；放进底栏后永远贴按钮，小屏也不会被固定底栏盖住。
  - ⚠️ **不要给 `BasePage` 传 `bottomBarHeight`**：底栏内部尺寸走 scss 设计稿 px（转 rpx、随屏宽缩放），而 `bottomBarHeight` 是内联 px（不缩放）→ 传死值在宽屏上会少预留几像素。让 `BasePage` 自动测量即可（画布是从内容区顶部往下排的，测出来之前也不会跳动）。
  - 点这行（`preview-hint`）→ 弹**公共弹窗 `components/confirm-dialog`**（标题同文案、正文 = 版权/肖像授权免责那段）：**没有左按钮、也没有右上角 ✕**，唯一出口就是右侧那个黑色按钮（为此给公共弹窗加了 `showCancel` / `showClose` 两个布尔，见 15.9）。⚠️ 按钮文案用户在 2026-10-10 手改成了**「我知道了」**（不是默认的「确认」），别按默认值"纠正"回去。
- 「提交订单」已接到**新确认订单页**（`pages-sub/order-confirm-new`，见第 16 节）。

### 15.11 图片持久化 + 失效兜底（2026-11-17）

> 用户 2026-11-17："草稿箱存图片是临时路径，受到微信缓存影响，时间长了或者手动清缓存临时路径就失效了…再通过草稿箱点击进入编辑页会出现展示工作区虚线边框但是图片是空白的，就连图层缩略图也是空图"。

- **选图即转存**：`handleChooseImage` 在 `chooseMedia` 成功后先 `persistImage(tempFilePath)`（`utils/local-image.ts`）——把文件 `copyFile` 到 `${Taro.env.USER_DATA_PATH}/design-images/<时间戳>-<随机>.<ext>`，图层的 `src` 从此是**持久路径**，草稿 / 工作快照 / 预览快照存的都是它。转存失败**原样返回临时路径**（降级成老行为，不挡编辑）。
  - **为什么不等到"保存草稿"再转存**：小程序拿不到被杀回调，中途被杀那一刻还没转存就等于图丢了。
  - **不做老草稿迁移**（用户 2026-11-17 明确："老草稿直接清空就行"）：恢复时只 `validateDesignImages()` **校验**，不在恢复路径里搬文件。
- **失效兜底**：失效状态**不进数据模型**，只按 `src` 记在运行时集合里（`invalidSrcs`），因为草稿结构不能动、复制图层还会共用同一个 `src`。
  - `DesignStage` 新增三个可选 props：`invalidSrcs`（外部预检结果）/ `onImageError`（`<Image>` 报错补充）/ `onInvalidImageClick`（编辑页重选用）；命中的图层画 `.edit-photo--invalid` 占位（虚线边 + 灰底 + 「图片已失效」，尺寸与 `layerTransform` 跟图片完全一致）。
  - ⚠️ **不能只靠 `onError`**：微信对不存在的本地路径**不保证**触发 `binderror`（开发者工具就不触发）→ 编辑页恢复草稿时用 `FileSystemManager.access` 预检，`access` 失败**再用 `getImageInfo` 复核**（开发者工具的临时路径是 `http://tmp/...`，不认 `access`，只判一次会误报失效）。
  - ⚠️ 占位块**和占位里的文字**都要带 `data-role` / `data-layer-id`：点在文字上时事件 target 是 `<Text>`，没有这两个属性会被判成"点空白"、把选中态清掉。
  - 点占位 → `handleReplaceImage` 重新选图，**只换 `src` / `base`**，`transform`（位置/缩放/旋转/镜像）、描边、层级全部保留；写回要**按图层所在场景**（失效图层可能不在当前 tab）。
  - 图层抽屉缩略图用 `.layer-item-thumb--invalid` 显示「失效」；壳外 30% 溢出层（`.edit-photo-overflow`）是页面自己写的、**不在 `DesignStage` 里**，必须同步改一份。
- **下单前拦截**：`exportDesignImages` 先 `countMissingLayerImages()` 校验**用户图层**（磁环 / 线稿这类素材缺失仍按原逻辑跳过，别升级成"下不了单"），缺图抛 `DesignExportImageMissingError`；确认订单页 `handlePay` 在 `saveDesignDraft` **之前**再做一次同样的预检（避免写入"看着正常、其实没图"的脏草稿），`catch` 里对该错误单独提示「回编辑页重新添加」，不要走"支付失败/已取消"的话术。
- **空间回收**：`pruneUnreferencedImages()` 按**整机所有账号**的草稿（`readAllDesignDrafts`）+ 工作快照（`readAnyWorkingDesign`）+ 预览快照收集引用，删 `design-images/` 里的孤儿文件。⚠️ **只在草稿箱（`useDidShow` / 删草稿后）调用，不要在编辑页调用**（正在编辑、还没存草稿的图会被误删）；另有一道保护：文件名时间戳 10 分钟内的文件一律跳过。
- **用户目录满（约 200MB）时的行为**（用户 2026-11-17 追问后补的口径）：
  - 选图转存失败 → **退回临时路径**，编辑照常；此时草稿只保当前会话，之后失效走占位。`warnPersistFailure()` 会 `console.warn` 一次并 toast「本地存储空间不足，图片可能无法长期保留」，**整个小程序生命周期只弹一次**（每次选图都弹会烦）。
  - 存草稿本身仍能成功（只写路径文本，storage 是另一套额度）；storage 满时 `saveDesignDraft` 的 catch 是静默丢弃，属极小概率。
  - 下单导出 `writeFile` 失败 → 抛错 → 页面提示失败，**不建单**（不会出残图）。
  - **导出产物用完即删**：`exportAndUploadDesignImages` 在 `finally` 里 `removeLocalFiles()` 删掉三张临时 PNG；`exportDesignImages` 中途失败也会删掉已写出的半成品。`pruneUnreferencedImages` 另外扫一遍用户目录根下 `design-(bg|fg|show)-<时间戳>.png` 的历史垃圾（以前从不删，一张几 MB，是吃满空间的主力）。

### 15.12 抠图权益购买页（`pages-sub/cutout-purchase`，2026-12-03）

> Figma「设计区 抠图c5-2」（未充值 Banner 态 `9093:26505` / 已充值次数卡态 `9620:29368` / 购买须知 `9101:27480`）；接口与 App `components/screens/craft/cutout-purchase` 对齐，UI 按新设计稿。

- 入口：抠图弹层「立即充值」`navigateTo('/pages-sub/cutout-purchase/index')`；支持 `?source=mine` 区分来源（从编辑页进入支付成功后返回编辑页，从「我的」进入留在当前页）。
- 内容接口 `GET /v1/bizCutout/find`：`banner` / `setmenuList`（数组或 JSON 字符串，字段 `pkId,setmenuPrice,setmenuCount,setmenuName,setmenuTag,setmenuIcon`）/ `rules`（支持 `<ol>`/`<ul>`/`<p>`/`<div>` 富文本或纯文本，转成购买须知列表）。
- 购买：`POST /v1/bizCutoutOrder/save`（**`{ setmenuId, orderSource: 2 }`**，1=App 2=小程序）→ `POST /v1/bizCutoutOrder/pay/{id}` → `readPayParams` / `isMiniProgramPayParams` → `Taro.requestPayment`；支付面板 success 后轮询 `/v1/appUser/find` 的 `remainingCount` 涨上来（最多 5×800ms），再 toast 成功并按入口决定是否返回。
- 页面结构：BasePage 导航「抠图权益」+ 头部双态（未充值过按原图比例自适应显示 Banner，最高 155；历史充值过显示金色剩余次数卡 + 右侧「充值记录」入口）+ 套餐卡（选中白底黑边、右上角 tag，无 `setmenuIcon` 时不展示默认兜底图标）+ 三特性行 + 底部固定 tip/CTA/购买须知；购买须知用自绘遮罩 + NutUI Popup，禁止 `inset-0`。
- 未登录点购买：`rememberLoginReturn()` 后 `switchTab` 到「我的」，登录成功由 `restoreAfterLogin` 回本页。

## 16. 确认订单页（新版 `pages-sub/order-confirm-new`，2026-10-09）

> 用户 2026-10-09：按设计图新做一版确认订单页，"图标跟逻辑可以参考现有的确认订单页面，基本差不多吧，精简了优惠弹窗等一些内容更简单了"。

- **独立页面**：路由 `pages-sub/order-confirm-new/index`，导航标题「确认订单」（`BasePage` 自绘；截图右上角的「···」和「◎」是**微信原生胶囊按钮**，不归页面管）。老页 `pages-sub/order-confirm` 只留作参考、不维护（见本项目记忆的"新旧页面口径"）。
- **入口**：预览页的「提交订单」（原来那句占位 toast 已换掉）。
- **数据**：读编辑页写的**设计快照** `designPreview`（不是老流程的 `orderData.specs`）—— 快照 = `{ modelId, modelName, magnet, art, bg, fg }`（`art` 见 15.6）；读不到时页面给一句兜底文案（不自动返回）。
- **比老页精简掉的**：优惠弹窗（`CouponDetailPopup` ⚠️ **组件别删**，订单详情页还在用）、商品卡的「单品」标签、件数行、底栏的「共 N 件 / 优惠明细」入口、费用明细里的「满 40 包邮 / 8 折」说明标签与「配送服务」行。
- **定制商品提示条**（2026-10-13 加回，用户给的规格）：`.oc-page` 里的**第一个元素**（在地址卡上面）；文案「定制商品无质量问题不支持退换，付款后30分钟内可退款。」；`width: 100%`、高 **26**、底 `#FFEDE9`、字 `#FF2A00` / `12px`，与下面卡片间距 10。⚠️ 因为在 `.oc-page`（`padding: 16px 20px 0`）**内**，100% 是**内容宽**（跟卡片左右对齐）；要通屏（贴屏幕左右边）就把 `.oc-notice` 改成 `margin: 0 -20px 10px; width: auto;`（注释里留了这句）。
- **复用共享组件（2026-10-09 已按新页面收敛成唯一形态，没有可选开关）**：
  - `components/order-total-bar` = 「总计 ¥xx」+「微信支付」：标签固定「总计」、**没有件数行 / 优惠明细入口**、人民币符号固定比金额小一档（12px）
  - `components/pay-success-popup`：商品图用 **`product` 传节点**（本页传实时渲染的设计缩略图，组件提供 80×80 的框）；⚠️ **收货地址行当前关着**（新设计图没有这一行）—— 组件里 `SHOW_ADDRESS = false`，`address` prop 照旧传入；**代码保留别删**（用户："先别删以后没准会加"），以后要显示改这一个常量就行
  - 地址逻辑（**拉列表自己挑默认地址** + `selectedAddress` storage + 跳 `pages-sub/address?from=order-confirm`）。
    - ⚠️ **从地址页返回时必须按最新列表核对，不能直接信任已有地址**（2026-11-18，用户报"在地址页删掉地址，回来确认订单页还显示它"）：`useDidShow` 里用 `syncPickedAddress()` —— 读 storage 的 `selectedAddress` 的 `pkId`，到 `findAllBySearch` 的最新列表里找：找到就 `setAddress` 用最新数据（编辑过的也一并生效）；**找不到（已删除）就清 storage 并回落默认地址**（`isDefault === '1'` 那条，没有就第一条），一条都没有 → 空态。口径同 App（`keaiji_app` 的 `order-confirm-screen.tsx` 里 `activeAddress = 列表里按 id 找 ?? getDefaultAddress()`）。⚠️ 这个请求是**静默**的（`findAllBySearch(false, false)`），失败时保持现有地址不动，别因为一次网络失败把用户的地址清掉；并且只在**从地址页返回**时跑（`addressPageOpenedRef`），普通的 `useDidShow`（切前台）不重复请求。
  - **费用明细的运费固定 0、优惠固定 0，但两行都要显示**（用户 2026-11-03："目前都是包邮的所以确认订单的邮费都是 0，而不是 10"、"目前也是没有优惠的也显示 0"）。⚠️ 之前的"满 40 包邮、否则 10"占位口径**已废弃**（商品价低时会莫名多 10 块运费）；常量在 `index.logic.ts` 的 `SHIPPING_FEE` / `totalDiscount`，将来按 `getPrice().deliveryPrice` 与优惠券换。
  - **金额展示用 `formatMoney()`**（`index.logic.ts` 导出）：**0 → `0`**，非 0 才两位小数（用户 2026-11-03："直接 ¥0 就行，不需要 .00"）。总计 / 运费 / 优惠三处都用它；底栏 `OrderTotalBar` 仍是 `toFixed(2)`（公共组件，总计一般不会是 0）。
    - 默认地址走 **`GET /v1/appUserAddress/findDefault`**（`showError: false`，无地址是正常空态）。⚠️ 2026-11-02 上半场这个接口还是 404、临时改成"拉列表挑 `isDefault`"，后端当天补上后已换回**一次请求**。
    - **地址详情最多两行、超出省略号**（用户 2026-11-02）：`.oc-address-text` 用 `display: -webkit-box` + `-webkit-line-clamp: 2` + `overflow: hidden`（缺一个都不生效），配 `word-break: break-all`；卡片高度相应改成 **`min-height: 95px`**（单行仍是 95，两行时 97 不会被压掉）。
- **商品缩略图 = 实时渲染的设计**：共享组件 `DesignStage`（组装口径走 `utils/design-preview.ts` 的 `buildDesignStageProps`），**缩放比固定 `THUMB_SCALE = 0.15`**（用户 2026-10-09 指定；画布 209×430 → 约 31×65）。商品卡与支付成功弹窗**同一尺寸 80×80**（前者是页面 `.oc-thumb` 的外框、后者是组件自带的 `.pay-success-image` 外框，底色都 `#E8EAEB`），所以两处看起来一样大；`DesignThumb` 本身只出"缩放后的画布"、不带框。**不依赖后端合成**，和预览页所见一致；以后后端出成品图，把它换成图片即可。
- 金额里的**人民币符号「¥」单独一档 12px**（用户 2026-10-09）：页面内用 `.oc-money-symbol`，底栏由 `OrderTotalBar` 自己处理（`.order-total-bar-symbol`）—— 都是写死的样式，不是可传参数。
- ⚠️ **三处占位（等接口；用户 2026-10-09 选定"页面自己凑占位"）**，都集中在 `index.logic.ts` 文件头：
  1. **单价** = 规格抽屉那份占位价（`MAGNET_OPTIONS`：无磁环 109 / 有磁环 129，抽屉里本来就 TODO「按机型 × 磁环由接口下发」）
  2. **规格行的工艺文案** = `CRAFT_TEXT_PLACEHOLDER`（老流程是商品接口的 `SpecItem.intro`）
  3. **下单 + 支付链路（2026-11-03 全通）**：点「微信支付」→ 校验地址 / 品牌 → **存一份草稿**（见下）→ 合成 + 上传三张设计图 → `POST /v1/ordOrder/save` 建**待支付**订单（用 `readOrderId` 取 id：**`pkId` 优先、`orderId` 兜底**）→ `clearWorkingDesign()` → `POST /v1/ordOrder/pay/{id}` 拿 `payParams` → `Taro.requestPayment`：
     - **成功** → 弹「支付成功」`components/pay-success-popup`（倒计时回首页 / 「查看订单」），**不跳转**；
     - **取消 / 失败** → toast（`支付已取消` / 具体错误）+ **1.1s 后** `reLaunch` 到「我的订单 - 待付款」(`?from=cancel-pay&tab=pending_payment`) —— 因为**订单这时已经落库**了（只是没付）。
     - ⚠️ 拉起 `requestPayment` **之前必须 `Taro.hideLoading()`**，否则 loading 遮罩会压在原生支付页上。
     - ⚠️ `signType` 要 cast 成 `'MD5' | 'HMAC-SHA256' | 'RSA'`（Taro 的类型定义）。
     - ⚠️ **`pay/{id}` 的 id 是订单主键 `pkId`（不是 `orderNo`）**；老项目是 `saveAppend` 建单**同时**返回 `payParams`（一次搞定），新接口拆成 save + pay 两步，所以先看建单返回里有没有支付参数，没有才调 `pay` 接口（`readPayParams` 判断）。
     - ⚠️ **`ordOrder/pay` 是「小程序 + App 共用」的接口**，但**结构已定稿**（2026-11-03 实测通过、与后端确认），所以前端**不做字段兼容**：只认 `payParams` 里的 `timeStamp` / `nonceStr` / `package` / `signType` / `paySign`（`signType` 缺省 `MD5`、`timeStamp` 允许数字），四项必要字段缺一返回 null。**不要**再加嵌套 / `sign` / `prepayId` 拼接这类兜底 —— 接口不对就该当场暴露，兼容会掩盖配置错误。
     - 只保留两道**配置校验**（`isMiniProgramPayParams`，不是字段兼容）：① `package` 必须 `prepay_id=` 开头（App 那套 `Sign=WXPay` 会让微信报「调用支付JSAPI缺少参数: total_fee」）；② `appId` 必须等于小程序 appid（否则 `APPID_MCHID_NOT_MATCH`）。不合格直接提示「支付参数不匹配，请联系客服」并**留在本页**（订单已建，后端修好后可直接重试）。
       - ✅ **2026-11-03 实测通过**：后端按端区分下单后返回 `{ pkId, orderNo, payParams: { appId: 'wx0f6801b0ee0a907f', timeStamp, nonceStr, package: 'prepay_id=wx...', signType: 'RSA', paySign } }`，标准 JSAPI 参数（结构见 `readPayParams` 注释）。⚠️ 订单 id 字段名在不同环境出现过 `pkId` / `orderId` 两种 → 一律用 `readOrderId()` 取，别在业务代码里直接读字段。
       - ⚠️ 排查留下的两个护栏：`isMiniProgramPayParams()` 校验 `appId` 与小程序 appid（`getAccountInfoSync()` 运行时取）是否一致，不一致就报「支付参数不匹配，请联系客服」；`handlePay` 会把两侧 appid 打到 `[order-pay] appid = ...` 日志里。
       - ⚠️ 踩坑记录：小程序商户号 `1118194396` vs App 的 `1701266000`；共用商户号要求该商户号关联了小程序 appid，否则统一下单报 `APPID_MCHID_NOT_MATCH`。**App 那套参数（`package: Sign=WXPay` + `partnerid` + `prepayid` + `sign`）小程序用不了**（会报「调用支付JSAPI缺少参数: total_fee」）。
     - **草稿不删**（用户 2026-11-02 改成"只手动删"）。
    - **下单即存草稿（2026-11-02 用户要求，目的是"再来一单"）**：校验通过、开始出图前就 `saveDesignDraft(design, draftId)` —— **成功失败都存**；从草稿箱来的替换那一条、从首页来的新增；`orderedDraftIdRef` 记住新 id，**失败重试时替换它**（否则每点一次多一条），并把新 id **回写进设计快照**（`saveDesignPreview`）—— 这样失败后离开本页再进来下单，仍然替换同一条。
    - ⚠️ 我的订单页目前还在 `USE_MOCK_ORDERS` 假数据阶段，跳过去看不到新订单 —— 接列表接口时一起关。
- **设计图合成（用户 2026-11-02，`utils/design-export.ts`）**：
  - 三张图：**`printImg1` = 背景素材图**、**`printImg2` = 前景素材图**、**`showImg` = 预览图**
  - 小程序端**不拼 2367×5000 完整刀图**，只出「素材图」给后台贴图：
    - 尺寸 = **该机型磁环图（`modelRingImg`）的原始宽高**（每机型不同；拿不到磁环图才退回 `layout × 2`）
    - 内容按 `k = 素材图宽 / layout.width` 等比映射、**坐标与磁环图完全对齐**；图层没铺满的区域就是透明空白；**不裁壳型**
    - 没做前景图层 → **`printImg2` 留空**（不生成空白图、也不上传；用户 2026-11-02 实测后确认"printImg2 可以为空"）
  - `showImg` = 预览页效果（背景 → 磁环 → 前景 → 线稿图），高度 **`SHOW_IMG_HEIGHT = 520`**（与 15.10 预览页一致）
    - ⚠️ **必须按壳型圆角裁切**（用户 2026-11-04：之前导出是直角，壳外内容会带出来）：`clipRoundRect()` 在画内容**之前** `ctx.clip()`，圆角 = `layout.radius × (showImg宽 / layout.width)`；`layout.radius` 为 0 时用 `art.radiusRatio` 兜底。**只裁 `showImg`** —— `printImg1/2` 是后台贴图素材，要保留完整内容。
  - 实现：`Taro.createOffscreenCanvas({type:'2d'})` + `createImage`（网络图先 `getImageInfo` 落本地再加载）+ `toDataURL('image/png')` → base64 写 `USER_DATA_PATH` 临时文件 → `orderApi.uploadImage`
  - ⚠️ **图层坐标口径必须与 `design-stage` 的 CSS 逐字一致**：`left:50%;top:50%` + `translate(-50%,-50%) translate(x,y) rotate(r) scale(s) scaleX/Y`；图片 `aspectFill` 居中裁切、描边是**外描边**（`strokeRect` 外扩 `ow/2`、线宽 `ow`）
  - ⚠️ **文字**：像素级复刻 `.edit-text` —— 折行宽度 = `layout.width`、`white-space: pre-wrap` + `break-all`（先按 `\n`、再逐字符测宽断行）、行高 `1.2`、每行居中；描边**两层**（先描边色 `strokeText` + `fillText`，再填字色），`lineWidth = getTextOutlineWidth × 2`
  - ⚠️ 磁环/线稿图可能是 2000+ 的大图，**离屏 canvas 单边超过 4096 会失败** → 代码里等比缩到 4096 内（比例不变，后台按比例贴图仍对得上）
- **`/v1/ordOrder/save` 字段口径（待接，用户 2026-11-02 已确认）**：
  - **价格字段基本都不传**（用户："后端会自动匹配价格，前端只是需要根据用户选择的 `goodsGuidePrice + ringGuidePrice` 展示价格就行"；⚠️ 2026-11-16 起**磁环价 = `ringGuidePrice + ringCostPrice`**，缺字段按 0 兜底，见 `buildMagnetOptions`）—— `orderPrice` / `payPrice` / `printEffectPrice` / `phoneCasePrice` / `ringPrice` / `couponPrice` 都不传
    - ⚠️ **例外：`designPrice` 必须传 0** —— `design_price` 这一列 DB 非空且无默认值，不传会报 `Field 'design_price' doesn't have a default value`（2026-11-02 实测）
  - `brandId` / `brandName` ← 设计快照的 `DesignPreviewData.brandId/brandName`（编辑页从抽屉 `selection` 带过来）
    - ⚠️ **快照里可能是空的**（老快照 / 从草稿箱进编辑页时路由只有 `draftId`）→ 后端直接报 `参数错误:brandId_不能为null`（2026-11-02 踩到）。三层兜底：① 编辑页 `selection.brandId` 用 `restoreDesign.brandId` 兜；② `toPhoneModel` 映射时把型号自带的 `brandId/brandName` 存进 `PhoneModel`；③ 确认订单页 `resolveOrderBrand()` 用 `findCachedPhoneModel(modelId)` 反查，仍拿不到就提示「缺少品牌信息，请回编辑页重新提交」
  - `modelId` / `modelName` ← 快照；`isRing` = `magnet === 'magnetic' ? 1 : 0`；`orderSource` = **4**（小程序）
  - `phoneCaseId` = **写死 `287322944013144066`**（材质，小程序没有材质概念）；`printEffectId` = **当前商户的效果 id**（`loadSpecEffect()` 拿到的 `pkId`，2026-11-05 起不再写死常量）
  - **商户 id 统一走 `utils/merchant.ts` 的 `resolveMerchantId()`**（store 的扫码上下文 → `DEFAULT_MERCHANT_ID` 兜底）：效果查询 / 下单 `merchantId` / 图片上传目录三处必须一致。扫码 `pages/index/index?scene=xxx` 时首页 `useLoad` 调 `applySceneMerchant()` 存进 store + `merchantContext` storage（退出登录才清）。
  - `printImg1` / `printImg2`（可为空）/ `showImg` ← 上面合成的三张图
  - ⚠️ **2026-11-05 用户要求不传**：`orderStatus` / `payStatus` / `payCurrency` / `merchantName` / `salesId` / `salesName` / `subMchId` —— 后端按 `orderSource` 定初始状态、按 `merchantId` 反查商户与业务员。现在请求体**只剩 16 个字段**
  - `address` = **省 + 市 + 区 + 详细，直接相连不加分隔符**（用户 2026-11-04："不需要空格分割" —— 与改地址接口 `updateDeliveryInfo`、app 的口径一致）；`recipient` / `recipientPhone` ← 地址卡
  - **商户 id 统一走 `utils/merchant.ts` 的 `resolveMerchantId()`**：扫码 scene 存进 store（`merchantContext`）优先，没有则用 `DEFAULT_MERCHANT_ID`（暂 `370006145334046722`，上线前替换）。下单 `merchantId`、效果查询、上传目录前缀（`app/merchant/<id>`）三处都用它，保证一致。⚠️ `merchantName` / `salesId` / `salesName` / `subMchId` **2026-11-05 起不传**（后端按 `merchantId` 反查）
  - 不传：`coupon*`（一期不用）、`showModel`、各种时间字段、`courier`、`trackingNumber`、`userId/userName/userImg/userEmail`（保存时无需传递）、`pkId`
  - **老项目流程核对**（`pages-sub/order-confirm/index.logic.ts` 的 `handlePay`）：上传图 → `saveAppend`/`saveSingle`（**返回 `payParams`，订单此刻已落库为待支付**）→ `Taro.requestPayment` → 成功 `setPayPopupVisible(true)`（弹窗、不跳转）；取消/失败 → toast（"支付已取消"/"支付失败"）+ 1.1s 后 `reLaunch('my-orders-new?from=cancel-pay')`。
    - 所以**待支付订单 = save 时就生成**，`PaySuccessPopup` 只属于真支付成功分支（文案不用改）。支付接上后：`saveOnline` 拿 `payParams` → `requestPayment` → 成功弹窗 / 失败跳我的订单。
- 尺寸口径（量自 2026-10-09 设计图；标尺 = 地址卡实测 77 image px × 1.2295 ≈ **95**，与老页 `height: 95px` 同值）：页左右边距 **20**、卡片圆角 **16** / 间距 **10**、地址卡高 **95**、商品图 **80×80**（圆角 8）。

## 17. 草稿箱（`pages-sub/draft`，2026-10-09）

> 用户 2026-10-09："现在来做草稿箱功能，在编辑页面点击返回的时候拦截一下，参考老项目 `editor/index.tsx`"；设计图 = 白卡片列表（缩略图 + 机型名 + 规格 + 最后编辑时间 + 右侧垃圾桶）、底部「到底啦 ~」、删除前弹确认框。

- **草稿的生命周期（2026-11-02 用户重新定）**：**除用户手动在草稿箱点删除，不会被自动删除**
  - **下单（无论成功失败）都会存/更新一条**（`order-confirm-new` 的 `handlePay` 里 `saveDesignDraft`）—— 目的是"再来一单"：草稿里永远留着最近一次的编辑状态；从草稿箱改出来的**替换那一条**，从首页做的**新增**；
  - 只有**编辑页返回时选「直接退出」**（退出弹层）才不存；
  - ⚠️ 所以"支付成功才删草稿"那条老规则**已废弃**（`fromDraftId` 现在只用于定位要替换哪条草稿）。
- ⚠️ **从草稿箱进编辑页不自动调起相册**（用户 2026-10-09）：`editor-new/index.logic.ts` 那个 `useReady` 的「进页面直接开相册」只在**没有 `draftId`**（从抽屉「去制作」进来）时执行 —— 草稿里本来就有图层。
- **草稿按账号隔离**（用户 2026-10-09："加个用户标识不就行了吗"）：每条草稿带 `userId`（= `userInfo.pkId` 的字符串）；`readDesignDrafts()` 只返回「自己的 + 无主的」。因此**退出登录不再清草稿**（`store` 的 `logout` 里那一行已去掉）：草稿还在本地，但不是"当前账号"的了 —— 换账号进来是空列表，同一账号再登录又都回来。
  - 「无主草稿」（`userId: ''`）**只存在于开发阶段**：现在进编辑页必经抽屉的手机号授权（2026-10-28，见第 24 节），草稿必然带账号，这条分支走不到（保留判定只为兼容早先存的本地草稿）。
  - ⚠️ 写回（`saveDesignDraft` / `removeDesignDraft`）必须基于 `readRawDrafts()`（**不做账号过滤**）—— 只按当前账号读再写回会把别人的草稿抹掉。
  - 首页草稿角标走同一个 `readDesignDrafts()`，天然跟着账号走。
- **编辑页返回拦截**：`BasePage` 的 `onNavLeftClick`（传了它就**不再走默认的 `navigateBack`**，见 `base-nav-bar` 的 `handleLeftClick`）→ **有图层**弹退出弹层（`editor-new/components/exit-popup/`，样式照搬老编辑页 `.exit-popup*`：全屏遮罩 + 导航栏下方 220 宽一列 3 项）：「保存草稿并退出」= 白底黑字、「直接退出」/「取消」= `#1c1c1e` 底白字，**点遮罩 = 取消**；**空画布直接返回**（判据 `hasAnyLayers` = 背景 / 前景**任一**场景有图层，不是当前场景那一个）。
- **草稿 = 设计快照 + 时间**（`utils/design-draft.ts`；storage key **沿用 `keaiji_editor_drafts`** —— 首页草稿角标与「退出登录清缓存」都读它）：`{ id, design, createdAt, savedAt }`，其中 `design` 就是 `DesignPreviewData`（预览页 / 确认订单页同一份结构）。
  - 「保存草稿并退出」= `saveDesignDraft(design, fromDraftId)`：有 lineage 时**原地更新那一条**（沿用 id、只刷新 `createdAt`；2026-11-10 改的，之前"删旧建新"会让同一条草稿变两条）；从首页进来没有 id = 纯新增。
  - 图片 = 图层 `src`，**2026-11-17 起是本地持久目录的路径**（`USER_DATA_PATH/design-images/...`，选图即转存，见 15.11）；改动前是 `chooseMedia` 的临时路径，被回收后草稿会变成"有虚线框没图"。
  - **删草稿后回收图片**：`pruneUnreferencedImages()`（`utils/local-image.ts`）在 `useDidShow` 与删草稿后各跑一次，删掉不再被任何草稿 / 快照引用的文件（按整机所有账号收集引用 + 10 分钟内新文件保护）。
- **草稿箱页**（重做，替换老那版 `Swipe` 左滑删除）：卡片 = 缩略图（公共组件 `components/design-thumb`，与确认订单页同一个缩放比 `0.15` / 框 80×80）+ 机型名（`design.modelName`，没带就用 `utils/product.ts` 的 `findModelName` 兜底）+ 规格（`buildSpecText`：「双层精透　有磁环」）+ 「最后编辑时间：…」（`savedAt`）；右侧垃圾桶 `draft_del.svg`（**点它要 `stopPropagation`**，别顺带触发卡片的「进编辑」），删前弹 `ConfirmDialog`；列表底部「到底啦 ~」；空列表「暂无草稿」。
  - **每次显示都重读**（`useDidShow`）：从编辑页存完草稿返回要立刻看到最新那条。
  - 点卡片 → `utils/editor.ts` 的 `navigateToDraftEditor(id)`：**只带 `?draftId=`**，机型 / 磁环 / 两组图层都由编辑页从草稿里取（`editor-new/index.logic.ts` 的 `draft` + `selection` 兜底，`layersByScene` 用它当**初值**）。
  - 删除行为**同老页**（用户 2026-10-09："要老行为，删除完毕就跳首页"）：删完**最后一条回首页**（延迟 500ms 让弹窗收完再 `switchTab`）；还有草稿就留在本页。
- **公共确认弹窗 `components/confirm-dialog`**（2026-10-09 抽出）：`icon_edit_warn` + 标题 + ✕ + 一句话 + 「取消 / 确认」；**按钮最多两个**（左 / 右），**按钮文案是内容、不是开关** —— 默认「取消 / 确认」，需要别的词传 `cancelText` / `confirmText`（首页「意外退出」用「忽略 / 重新打开」）；**只读告知型**可传 `showCancel={false}`（去掉左按钮）/ `showClose={false}`（去掉右上角 ✕）—— 两个都是 2026-10-10 为预览页「图片版权免责声明」加的，两个都关掉时唯一出口就是那个黑色按钮，**除这两个布尔以外别再放行为开关**；点遮罩不关闭；遮罩 **`z-index: 99999`**（自定义 TabBar 层级很高，见 9.5）。用户："删除弹层样式跟编辑页面的缺失前景图的弹窗一样的，可以提出来公共弹窗组件，因为别的页面还有这样的弹窗" —— 编辑页「前景图缺失」（原 `editor-new/components/missing-foreground-dialog/`，**已删**）与草稿箱「删除」都用它。尺寸/颜色口径见 15.9（以 `confirm-dialog/index.scss` 为准）。
- 首页草稿入口**已接真实数据**（2026-10-09）：`draftCount > 0` 才显示入口，角标 = 真实条数（`pages/index/index.tsx`，原来那两条「常驻显示 / 固定 3」的 TODO 已去掉）。
- ⚠️ **只拦自绘导航栏的返回键**：微信原生返回（iOS 侧滑 / Android 物理返回键）拦不住 —— 2026-10-09 定的口径是**不拦、但保证不丢**：这两种返回走 `useUnload` **静默存成草稿**（见 17.1），所以不会弹我们那套三选项弹层（要做只能上 `enableAlertBeforeUnload` 那种原生框，样式与设计不符，且对手势侧滑无效）。

### 17.1 「意外退出」续做（工作快照，2026-10-09）

> 用户 2026-10-09 给了弹窗设计（⚠ + 「意外退出」+ "点击\"重新打开\"以再次打开未完成的定制流程，若忽略提醒该定制会保存至草稿箱。" + 「忽略 / 重新打开」），问"小程序能不能做到"，并定了：**首页弹**、**✕ 等于忽略**、**一次意外只弹一次**、**重新打开和草稿箱一样全恢复**（时间限制让我定 → 7 天）。

- ⚠️ **前提**：小程序**拿不到"被杀掉"的回调**（上滑杀进程 / iOS 侧滑 / 系统回收都不执行代码，`onHide`/`onUnload` 都不跑）→ 所以不是"退出时保存"，而是**边做边存**：`utils/design-working.ts` 的工作快照（key `designWorking`，结构 `{ design, updatedAt, asked }`，`design` 就是 `DesignPreviewData`）。
- **写**：编辑页对 `currentDesign` 生效（防抖 1s）+ `useDidHide` 补写一次。读最新值走 `designRef`（`useDidHide` 的回调只注册一次，直接闭包会拿旧值）。
  - ⚠️ **空设计（没有任何图层）不写、也不转草稿**（`hasDesignContent()`，用户 2026-10-09："没有任何图层的侧滑返回也不需要保存草稿"）：`saveWorkingDesign` 自己拦一层，所以**存下来的快照一定有内容**，"转草稿"的地方（`unload` / `rescue` / 7 天超期）就不会生出空草稿。
  - **画布从"有"变"空"（用户把图层删光）→ 顺手清掉残留**（用户 2026-10-09："没有图层还保留意外不太理解"）：用 `hadLayersRef` 只认"**从有到无**"这一种转变 —— 页面刚挂载本来就空的情况**绝不能清**，否则冷启动直接落进编辑页时会把还没问过的残留误删。
- **清（正常出口）**：「保存草稿并退出」/「直接退出」（编辑页）、**下单支付成功**（确认订单页 `handlePaySuccess`）→ 只有没走出口才留下"意外退出"的痕迹。
- **系统返回（iOS 侧滑 / Android 物理返回键）= 静默存草稿**（用户 2026-10-09 选定的方案 A）：这两种返回我们拦不住，但**页面卸载回调 `useUnload` 会跑** → 编辑页在里面 `saveDesignDraft(最新设计, draftId)` + 清工作快照 → **不算"意外"**（首页不再弹），数据也不丢（进草稿箱）。
  - ⚠️ 判据是"**工作快照还在不在**"：保存草稿并退出 / 直接退出 / 下单成功都已经清过快照 → 这里直接 return，**不会多存一条**，也不会把「直接退出」偷偷存回来（下单后成功的 `switchTab`/`reLaunch` 会连带卸载编辑页，同样不存）。
  - ⚠️ `useUnload` **只能做"不需要用户点"的动作**（同步写 storage）：它是"已经在销毁"的回调，没有 `preventDefault`，我们自己的弹层跟着页面一起销毁 → **没法在侧滑时弹窗问用户**；唯一能拦住系统返回的 `wx.enableAlertBeforeUnload` 对**手势侧滑明确不拦截**（官方原文）且只有「取消/确定」两态，做不出设计里那套。
- **弹**：首页 `useDidShow` → `readPendingWorkingDesign()` 返回非空就弹。
  - ⚠️ **不再有"问过没问过"的标志位**（用户 2026-10-09 指出）：既然所有能识别的出口都会清快照，**残留就一定是真意外**，"内容变没变"这种去重没有意义了。而弹窗只有「忽略（存草稿 + 清掉）/ 重新打开（进编辑页）/ ✕（= 忽略）」三个出口、**必须解决才会消失** → "一次意外只弹一次"天然成立；用户在弹窗上直接杀进程 → 下次进来**还会弹**（那次意外仍未解决）✓ 比之前的 `asked` 更合理（旧做法会把它卡成"悬挂"状态，只能等 7 天超期才落地）。
  - 超过 **7 天**（`WORKING_EXPIRE_MS`）→ **静默转成草稿** + 清掉 + 不弹（用户 2026-10-09 让我定；既不打扰也不丢）。
  - 极端路径保险：进**全新**设计时（`!draftId && !resuming`）编辑页会调一次 `rescuePendingWorkingDesign()` —— 还躺着残留就先落成草稿（冷启动直接落在编辑页、首页那次弹窗没机会出现时不会丢东西）。
- **「重新打开」** = `utils/editor.ts` 的 `navigateToResumeEditor()`（`?resume=1`）→ 编辑页 `restoreDesign = 草稿 ?? 工作快照`，与草稿箱那条路**共用同一套恢复**（`layersByScene` 初值 + `selection` 机型兜底），并且**不自动调起相册**（判据：`draftId || resuming`）。**「忽略」/ ✕** = `saveDesignDraft(design)` + `clearWorkingDesign()`（角标立刻 +1）。
- 弹窗复用 `components/confirm-dialog`：为此给它加了 `cancelText` / `confirmText` 两个**文案**参数（默认仍是「取消 / 确认」）；行为开关**只有两个** —— `showCancel` / `showClose`（2026-10-10 为预览页的免责声明加的，传 `false` 分别去掉左按钮、右上角 ✕），别的不要加。

## 18. 我的订单（新版 `pages-sub/my-orders-new`，2026-10-10）

> 用户 2026-10-10 给了一版我的订单设计图（列表 + 各状态详情页），原话："跟老项目我的订单很像，逻辑啥的也都差不多，布局结构都一样，就是些细节不一样，你先建一个我的订单相关页面"。**本轮只做列表页**（详情页那几张还没做）。

- **独立新页**：路由 `pages-sub/my-orders-new/index`，导航标题「我的订单」；老页 `pages-sub/my-orders` 保留、不维护（第 12 节口径）。逻辑整体照老页搬（tab 筛选请求、倒计时、取消 / 支付 / 退款 / 删除 / 物流），只按设计图收敛了展示。
- **Tab 有 5 个**：全部 / 待付款 / 待发货 / 待收货 / 已完成。
  - 历史：2026-10-10 先做 5 个 → 2026-10-12 补第 6 个「交易取消」→ **2026-11-04 用户要求去掉「交易取消」，回到 5 个**。
  - 已取消 / 已退款 / 已关闭的订单**仍在「全部」里显示**，状态文案**逐个直译**（2026-11-04 用户："不能无脑都叫交易取消了，得改成跟随接口状态来的已取消、已退款、已关闭"）→ 见 `utils/order-status.ts` 的 `STATUS_TEXT_MAP` / `getStatusText()`。
  - 状态文案见 `utils/order-status.ts`：待付款 / 待发货 / 待收货 / 已完成 / 退款中 / **已退款** / **已取消** / **已关闭** / 待制作；未知状态兜底 `-`。
- **tab 筛选用状态集合**：`TABS` 每项是 `orderStatuses?: number[]`（不是单值）——「全部」不筛（`undefined`），其余都是单状态。
- **列表接口 = `POST /v1/ordOrder/findPageBySearch`（2026-11-04 接）**：body `{ orderStatus?, pageNum, pageSize }`，`orderStatus` **不传 = 全部**，每个 tab 直接下发单状态值；返回用 `pickOrderPage()` 解析（数组 / `{ list, total }` 都认）。
  - **分页 + 滚动容器**：`PAGE_SIZE = 10`，`ORDER_PAGE_START = 1`（已确认从 1 起）。列表放在 **`ScrollView scrollY`（`.mo-scroll`）** 里，**页面级不再滚动**：
    - ⚠️ **`ScrollView` 的高度必须显式下发**（`style={{ height: windowHeight - navBarHeight }}`），**不能只给 `flex: 1`** —— Taro 编译后的内部结构里 flex 常常算不出高度，症状是「上拉加载永不触发」「列表中间下滑被误判成下拉刷新」「刷新后卡住滚不回去」（2026-11-04 真机踩到）。
    - 上拉 = `onScrollToLower`（`lowerThreshold: 100`）→ `loadMore()`，底部「⭕ 加载中... / 没有更多了」；
    - 下拉 = `refresherEnabled` + `refresherTriggered={refreshing}` + `onRefresherRefresh` → `refresh('pull')`；**`enablePullDownRefresh` 必须是 `false`**。
    - ⚠️ **为什么不用页面级下拉刷新**（2026-11-04 真机踩到）：页面是自定义导航栏（`BasePage`），页面级 `enablePullDownRefresh` 的指示器**固定在状态栏位置**、被导航栏压住，只露一条缝。换成 `ScrollView` 自带 `refresher-*` 后指示器出现在**滚动容器顶部（tab 栏下方）**，位置正确、样式仍是原生的。
    - `refresh('pull')` **不清空列表**（保留旧数据），失败只 toast；`refresh()`（首屏 / 切 tab / 操作后）走整页 `loading` + 大一号转圈。
  - **卡片字段来源变了**（新接口和老 `bizOrder` 不是一套）：缩略图 = `showImg`（兜底 `printImg1`）、标题 = `modelName`、规格 = `printEffectName` + `isRing`（`utils/order-spec.ts`）。
  - 类型是 `OrdOrder`（`api/modules/order.ts`），**不是** `MerchantOrder`；详情页走 `GET /v1/ordOrder/findById/{id}`（与 app 同一个接口）。
  - **订单操作接口全部走 `ordOrder`（2026-11-04 用户给全）**：取消 `POST /v1/ordOrder/cancel/{pkId}`、退款 `refund/{pkId}`、确认收货 `confirmReceipt/{pkId}`、删除 `deleteById/{pkId}` —— **都是 POST + 路径带 pkId、无 body**（`cancelOrdOrder` / `refundOrdOrder` / `confirmReceiptOrdOrder` / `deleteOrdOrder`）。
    - ⚠️ 老的 `/v1/bizOrder/{cancel,refund,confirmReceipt,deleteById}` 那组**查不到新订单**（不同的表），只剩不维护的老页（`my-orders` / `order-detail`）在用。
    - 四个操作在列表页和详情页都有 **`Taro.showModal` 二次确认**（取消 / 申请退款 / 确认收货 / 删除）。
- **tab 栏：5 个等分、一屏放得下、不滚动**（2026-11-04）：`ScrollView scrollX` 保留（小屏极端情况兜底），内容 `.mo-tabs-inner` 是 `flex` + `width: 100%` + 左右 12 内边距，`.mo-tab` 用 **`flex: 1` + `min-width: 0`**。
  - ⚠️ **删掉了原来那套横向滚动相关实现**（`scrollIntoView` 自动定位、tab 定宽 80、`scrollWithAnimation`）：那是 6 个 tab 放不下时才需要的，5 个一屏放得下就没意义了。
- **状态文案**：待付款（老页写的是「待支付」，新页按设计图改成「待付款」）/ 待发货 / 待收货 / 已完成 / 退款中 / 已退款 / 已取消 / 已关闭；红色高亮仍是 待付款 / 待发货 / 待收货。
- **卡片**（设计图）= 商品图外框 **80×80 / 圆角 8 / 底色 `#E8EAEB`**（`.mo-card-thumb`，里面图片 `mode='aspectFit'` **完整展示**，口径同确认订单页的缩略图）+ 标题（状态在卡片右上角）+ 规格行 + 价格行（左下灰字 `orderPrice`、右下「实付」+ `payPrice`）+ 物流条（仅待发货 / 待收货；**「查看物流」入口和箭头图标已注释隐藏**，用户 2026-10-10）。卡片内边距 / 间距等细节**以 `index.scss` 为准**。
  - **物流条（2026-11-04 改）**：待发货 = 「发货信息 + 预计2个工作日内发货」（还没发货，文案写死）；**待收货 = 「发货信息 + 已发货 `deliveryTime`」**——文案是 **`已发货 2026-11-04 15:30`**（`formatShipTime()` 只到分钟、不显示秒），没给时间就只显示「已发货」。⚠️ 原来的「运输中 + `deliveryPromiseTime`」口径**已废弃**（新接口没有预计送达字段）。
  - **规格行 = 「工艺 + 磁环」两段**（用户 2026-10-10：`双层精透` + `有磁环 / 无磁环`，一行两段、中间 **10px** 间距），由 `index.logic.ts` 的 `getSpecParts()` 返回字符串数组渲染。⚠️ 这两个字段**现在只存在于 mock 里**（`mock-orders.ts` 的 `OrderSpecFields`，接口待定），真实接口给别的字段名时只改 `getSpecParts` 这一处。（原来的壳尺寸文案 `formatSizeLabel` 已被替换掉。）
  - 老页卡片头那行「单品 / 组合」标签**已去掉**（设计图没有）；⚠️ **新项目只有单品订单**（用户 2026-10-10："不存在组合订单了，只有一种单品订单"）→ 页面里**没有**组合分支，图片 / 规格都只取 `imgList[0]`，老页那套多图横滚不再需要。
- **按钮（设计图口径）**：待付款 = 取消订单 + **去支付**（倒计时，用户 2026-10-10 从「立即支付」改的）；待发货 = 申请退款（倒计时）；待收货 = 确认收货（`orderApi.confirmReceiptOrdOrder`；物流条右侧那个「查看物流」入口用户 2026-10-10 已让注释隐藏）；**已完成 / 已取消 / 已退款 / 交易关闭 / 退款中 = 只保留「删除订单」**。
  - ⚠️ **「再买一单」「重新下单」两个按钮 2026-11-04 已删除**（用户："删除再买一单跟重新下单按钮及功能，订单详情的也是一样删除"）—— 它们原来只是回首页开一个空白规格抽屉，带不回这单的设计（订单没存图层数据 / 草稿 id），容易误导。**详情页与列表页口径一致**。
- **App 订单（`merchantId` 没有值）只能看、不能操作**（用户 2026-11-16）：订单上的 `merchantId` **有值 = 小程序订单**（正常展示，什么都不用处理）；**没有值 = App 下的单**：
  - ① 卡片里的**操作按钮全部隐藏**（取消 / 支付 / 退款 / 确认收货 / 删除一个都不给，回 App 操作）；
  - ② 卡片**顶部加「APP订单」标识**（`.mo-card-app-tag`）：`icon_phone1.svg` 16×16 + 文字 `APP订单`（11px `#000`、`letter-spacing: 0.06PX`），**88×24 / 圆角 100px / 底色 `rgba(232, 234, 235, .5)`**（= 设计稿的 `#E8EAEB` + 50% 透明；**用底色半透明而不是 `opacity`**，否则文字和图标也会一起变淡），图标与文字间距 4px，标识与下方商品行间距 12px；
  - 判据统一走 `utils/order-status.ts` 的 **`isMiniProgramOrder(order)`**（`undefined` / `null` / 空串 / `'0'` 都算"没有值"），别在页面里各写一份。
- **空态** = `icon_order_default.svg`（60×60）+ 「暂无订单」+ 黑色胶囊「去制作」；点「去制作」/「再次下单」= **回首页并弹出首页的规格抽屉**（用户 2026-10-10 要求"跟老项目一样"），走 `hooks/useSpecDrawer` 的 **`openSpecDrawerOnTabBar(0)`** = `setStorageSync('specDrawerPendingTab', '0')` + `switchTab`，由首页 `useSpecDrawer(0)` 的 `useDidShow` 消费。
  - ⚠️ **踩过的坑（2026-10-10，用户实测"跳转到首页抽屉没打开"）**：老页那种「先 `Taro.eventCenter.trigger(SPEC_DRAWER_OPEN_EVENT, 0)` 再 `switchTab`」在**目标 TabBar 页首次加载时会丢事件** —— 它的监听器要等 React 挂载后才注册，而事件在 `switchTab` 之前就同步发出去了，只有"首页早就挂载过"的路径才碰巧能用（编译模式直接打开 `my-orders-new` / 冷启动直达子包页必现）。storage 标记这条路两种入口都稳（已挂载的 TabBar 页 `switchTab` 同样会触发 `onShow`）。老页 `my-orders` 仍是老写法，**没改**（第 12 节口径：老页不为它写代码）。
- ✅ **本地假数据已下线（2026-11-04）**：`src/mocks/orders.ts` 的 `USE_MOCK_ORDERS` 改成 `false` 且**两个页面都不再引用它**（列表走 `ordOrder/findPageBySearch`、详情走 `ordOrder/findById`、轨迹走 `getOrderTrace`）。文件先留着（断网看样式时能临时恢复），确认不再需要可以整份删掉。
- ✅ **入口已切到新页**（用户 2026-10-10："把「我的订单」入口整体切到 my-orders-new"）：
  - `pages/mine` 的「我的订单」→ `navigateTo('/pages-sub/my-orders-new/index')`（首页没有订单入口，只有 TabBar 到「我的」）。
  - `components/pay-success-popup`（支付成功弹窗「查看订单」）→ `reLaunch('/pages-sub/my-orders-new/index?from=cancel-pay')`。
  - `pages-sub/order-confirm`（老页）支付失败那条 → 同样改成 `my-orders-new`（用户明确点名要改；只换 URL、没动它的逻辑）。
  - `order-confirm-new` 的失败路径**还没实现**（`handlePaySuccess` 只弹成功弹窗），它注释里那条 URL 也一并改成新页。
  - 新页 logic 补了 **`isFromCancelPay`**（读 `router.params.from === 'cancel-pay'`）→ `BasePage` 的左键改成 `switchTab('/pages/index/index')`：这两处是 `reLaunch` 过来、栈里只有本页，`navigateBack` 会静默失败把人卡住（口径同老页）。
  - 老页 `pages-sub/my-orders` 仍在 `app.config.ts` 里注册（可以直接编译模式打开当参考），但**已没有任何入口指向它**。

## 19. 订单详情（新版 `pages-sub/order-detail-new`，2026-10-10）

> 用户 2026-10-10 给了 5 张详情页设计图（待付款 / 待发货 / 待收货 / 已完成 / 交易取消），原话："继续开始做订单详情页面吧，还是参考老的订单详情，mock 模拟数据吧，当前接口不通没有数据，然后物流信息页面没有了，提到订单详情页面了；但是布局结构都差不多"。

- **独立新页**：路由 `pages-sub/order-detail-new/index`，**导航标题 = 订单状态**（待付款 / 待发货 / …，取 `utils/order-status.ts` 的 `STATUS_TEXT_MAP`）；老页 `pages-sub/order-detail` 保留、不维护（第 12 节口径）。**入口 = 订单列表卡片点击**（`my-orders-new` 已改跳新页）。
- **物流并入本页**：老的独立物流页 `pages-sub/logistics-detail` **不再使用**（用户原话"物流信息页面没有了，提到订单详情页面了"）—— 待收货 / 已完成的详情页里直接渲染「快递 + 运单号 + 轨迹节点 + 展开更多物流明细」。
- **三个接口（2026-11-04 接 `ordOrder`）**：
  - 详情 `GET /v1/ordOrder/findById/{pkId}`（`findByIdOnline`）
  - **改收货信息** `POST /v1/ordOrder/updateDeliveryInfo`，body `{ pkId, address, recipient, recipientPhone }`（`updateDeliveryInfoOrdOrder`）—— 点「修改」跳地址页（`?from=order-detail&orderId=…&selectable=1`），**地址页选中后直接调这个接口** + `trigger('order-detail:refresh')`，详情页监听该事件重拉详情（老详情页同一套）
    - ⚠️ **收货地址只能改一次**（app 口径：`addressUpdateNum < 1`，`>= 1` 就提示「收货地址仅可修改一次」）。入口仍按状态显示（待付款 / 待发货），点了才告诉用户超限。
  - **地址文本最多两行、超出省略号**（`.od-address-text`：`display:-webkit-box` + `-webkit-box-orient:vertical` + `-webkit-line-clamp:2` + `overflow:hidden`），与确认订单页同一口径。
  - **物流** `GET /v1/ordOrder/expressInfo/{pkId}`（`expressInfoOnline`）—— 按**订单主键**查，不是老的按运单号查第三方（`/v1/bizOrder/getOrderTrace/{code}`）。⚠️ 返回结构后端还没给示例 → `pickTraceList()` 兼容数组 / `{list|records|data}`。
  - ⚠️ 底部按钮：已完成 / 已取消 / 已退款 / 交易关闭 / 退款中 = **只有「删除订单」**（与列表页一致）；「再买一单 / 重新下单」2026-11-04 已删。
  - **⚠️ `showLoading` 会顶掉 `showToast`（2026-11-04 真机踩到「操作完没有 toast」）**：小程序里两者**共用同一个原生浮层**——请求发出时 `showLoading` 把 toast 覆盖成"加载中..."，`hideLoading` 又一起关掉。
    - 所以**静默刷新类请求必须 `showLoading: false`**：`findByIdOnline` / `findPageBySearchOnline` / `expressInfoOnline` / `payOnline` / `saveOnline`（这五个都已在封装里写死 `showLoading: false`，调用方自己控 loading）。
    - 详情页首屏的"加载中"由 `fetchOrder(true)` 手动 `showLoading` + `finally hideLoading` 负责；**操作后的 `fetchOrder()` 一定不传 true**。
  - **「去支付」（列表卡片 + 详情底部）与确认订单页完全同一套**：`payOnline(pkId)` → `readPayParams()` → 四项校验 → `isMiniProgramPayParams()` 拦 App 参数 → **`hideLoading()` 之后**才 `requestPayment`。
    - ⚠️ **方法名陷阱（2026-11-04 真机 404 的根因）**：`orderApi.payOrderOnline()` 名字像"线上订单支付"，实际是**老的** `/v1/bizOrder/payOrder/{id}`；新接口是 **`orderApi.payOnline()`** → `/v1/ordOrder/pay/{id}`。新页一律用 `payOnline`，`payOrderOnline` 已标 `@deprecated`。
  - **轨迹节点样式**（用户 2026-10-10 给的规格）：圆点 **10×10**，最新一个是**实心黑点**（`#1c1c1e`）、其余**白底 + `1PX rgba(0,0,0,.3)` 描边**；连接线 = **`0.5PX` 虚线 `rgba(0,0,0,.3)`**（`.od-trace-line` 用 `border-left: 0.5PX dashed`，自身 `width: 0`）。
  - ⚠️ **节点之间的间距必须放在 `.od-trace-body` 的 `padding-bottom` 上，不能用 `.od-trace` 的 `margin`** —— 用 margin 时左侧连线会在节点之间断开（用户当天指出）；另外每个节点 rail 有 `padding-top: 5px`（让圆点与首行居中），所以连线还要 `margin-bottom: -5px` 往下多伸 5px，才能接到下一个圆点。
- **页面结构**：卡 1 = 物流（仅待收货 / 已完成）+ 收货地址；卡 2 = 商品 + 价格明细 + 订单信息。
  - ⚠️ **卡片的 padding 不能加在 `.od-card` 上**（用户 2026-10-10）：区块之间是**通栏（100% 宽）分割线**，整卡 padding 会让线到不了左右边缘。约定 = `.od-card` 只管背景 / 圆角 / `overflow: hidden`，内边距下放到各区块（`.od-logi` / `.od-address` / `.od-goods` / `.od-price` / `.od-info` 共用一条 `padding: 16px` 规则），分割线 `.od-divider` = `height: 0.5PX; background: #E5E5E5`（物流↑地址、商品↑价格、价格↑订单信息各一条）。
  - 价格明细 = 总价（`orderPrice`）/ 运费（0 显示「免配运费」）/ 优惠（`总价 + 运费 − 实付`）/ 最后一行（值都是 `payPrice`）：label 分三种 —— **待付款 = 「待支付」、取消类 = 「订单金额」（并带红字「(已原路退回)」）、其余 = 「实付款」**（用户 2026-10-10）。
  - 金额里的**人民币符号「¥」单独一档**（用户 2026-10-10）：`.od-price-symbol` = `12px / #000` + `margin-right: 4px`，由页面里的 `renderAmount()` 统一渲染。⚠️ **`font-weight: 600` 只给最后一行**（`.od-price-value--strong .od-price-symbol`）—— 上面几行（总价 / 运费 / 优惠）整行是常规字重，符号跟着常规走，**别一刀切 600**（用户当天纠正过一次）。口径与订单列表页「实付」的 `.mo-card-pay-symbol` 一致：那行本身就是加粗行。⚠️ 价格区字号 / 行距用户自己调过（label 与 value 12px、strong 14px/600、行距 20px），**以 `index.scss` 为准**。
  - 订单信息 = 订单编号 + 「复制」/ 下单时间 / 支付时间（**待付款没有支付时间**，按 `payTime` 有没有来渲染）。
  - 地址块：左边是内容（地址 + 姓名 + 脱敏手机号 + **「默认」标识**），右边是「修改 >」——**贴右、相对整个地址块上下垂直居中**；「修改」只有待付款 / 待发货才有（沿用老流程跳 `pages-sub/address?from=order-detail&orderId=…`，回来靠 `orders:refresh` 那条事件刷新）。手机号**脱敏**（`maskPhone` → `131****1111`）+ `line-height: 15px`；颜色**默认 `#000`，只有带物流卡的两种状态（待收货 / 已完成）才是 `rgba(0,0,0,.5)`**（判据同缩进那条：有没有 `.od-address-line`）。
  - ⚠️ **两种形态**（用户 2026-10-10）：**带物流卡的**（待收货 / 已完成）第一行是「📍 送至 {address}」，姓名行**缩进 26px**（`.od-address-line + .od-address-user`，与地址文字左对齐）、且**不显示「默认」标识**；**不带物流的**（待付款 / 待发货）地址是纯文本（姓名行不缩进）、姓名后面才带「默认」标识。
  - ⚠️ 地址块**没有「复制」按钮**（用户 2026-10-10 纠正）：姓名后面那个是**「默认」标识** —— `28×14px`、底色 `#222`、白字 `10px`、`border-radius: 7px 7px 7px 0`（左下直角）。数据取 `addressIsDefault`（**接口待定**，现在 mock 一律给 `true`）。
- **底部栏**（`BasePage` 的 `bottomBarComponent`，用户 2026-10-10 给的规格）：整条**设计高 108px（含安全区）**、底色 `#F6F6F6`、上边一条 `1PX rgba(0,0,0,.1)`，**按钮距顶 28px**、按钮本身 **34px 高**胶囊。⚠️ 传给 BasePage 的 `bottomBarHeight` 要传 **108 − 安全区**（页面自己算 `safeAreaBottom`，算不出按 34 兜底）—— BasePage 会在这条下面**再垫一条同色安全区**（`safeAreaBackgroundColor='#F6F6F6'`），两条加起来才是设计稿的 108。按钮组用 `margin-left: auto` 贴右。
- 待付款时底栏**左侧多一块「总计 ¥107.30」**（`.od-bottom-total`，金额取 `payPrice`）：行高 = 按钮高 34；**只有「总计」二字是 `rgba(0,0,0,.5)`（12px）**，符号与金额都是 `#000` —— 符号 **12px/600**、金额 **16px/600**、**两者之间不加间距**（用户 2026-10-10 澄清的颜色分工）。
- **按钮内容**（按状态）：待付款 = 取消订单 + 去支付（倒计时）；待发货 = 申请退款（倒计时）；待收货 = 确认收货；**已完成 / 已取消 / 已退款 / 交易关闭 / 退款中 = 只有「删除订单」**。
  - ⚠️ 「再买一单」「重新下单」**2026-11-04 用户要求删除**（连同功能）—— 详见 16 节按钮口径那条；**详情页与列表页一致**。
  - ⚠️ 「待制作（`TO_BE_UPLOAD = 8`）」**新接口没有这个状态**（用户 2026-11-04 确认），新页不再按它判断按钮；`OrderStatus` 里的枚举和老页文案保留（老接口用过）。
  - **App 订单（`merchantId` 没有值）= 底部操作按钮全部隐藏**（用户 2026-11-16，判据 `isMiniProgramOrder(order)`，口径见第 18 节）：`bottomActions` 直接返回 `null`。⚠️ 地址卡右侧的「修改」**不隐藏、不置灰**（用户 2026-11-16 明确："改地址不需要隐藏禁用"）。
  - ⚠️ **底栏"有按钮才画"**：`showBottomBar = bottomActions != null`（2026-11-16 改）—— 没有按钮时若还渲染底栏，会留一条 108px 空灰条 + **上边那条 1PX 分割线**，看着像少加载了东西（用户报的就是"待发货订单详情底部没有按钮、但分割线还在"）。
    - **真正的坑：`bottomActions` 每个分支"没按钮"时必须返回真正的 `null`，不能返回只包了一个 `false` 的空 Fragment `<>…</>`** —— Fragment 对象本身是 truthy，`!= null` 判断照样通过，底栏和分割线还在（待发货的「申请退款」在退款倒计时过期后就是这种情况，2026-11-16 就是这么漏的）。现在待发货改成 `if (!refundCountdown || refundCountdown.isExpired) return null;` 再返回单个按钮。
    - 会落进"没按钮"的情况：App 订单 / 待收货（`SHOW_CONFIRM_RECEIPT_ACTION` 关着）/ 待发货且退款倒计时已过期。
  - **App 订单顶部提示条 `.od-app-tip`**（用户 2026-11-16）：放在 `BasePage` 内容的**第一个子节点**（所以是紧贴导航栏下方的通栏条，不走 `.od-page` 的左右 20px 内边距）—— `icon_phone2.svg` 16×16 + 文案「**APP订单，请移步APP对该订单进行其他操作**」，**宽 100% / 高 26px / 底色 `#FFEDB1`**、水平垂直居中、文字 **12px `#735900`**、图标与文字间距 4px；与导航栏间距 **4px**（`margin-top`）、与下方卡片间距 **10px**（`margin-bottom`）。⚠️ 有提示条时 `.od-page` 加 `--with-tip` 修饰类把 `padding-top` 置 0，否则 10 + 14 会叠成 24px。
- **数据（mock）**：按 `pkId` 从 `@/mocks/orders.ts` 取那条假订单（**与列表页共用同一份**，所以点进来数据对得上）；轨迹走 `getMockOrderTrace()`。操作按钮同样是**本地假成功**（取消 → 交易取消、支付 → 待发货、退款 → 退款中、确认收货 → 已完成、删除 → 回列表），接口通了去掉 mock 开关即可（`orderApi.findById` / `getOrderTrace` / 各操作接口那条路都在）。
- **本轮顺手抽的公共件（列表页 + 详情页共用，改口径只改一处）**：
  - `src/mocks/orders.ts` —— 订单假数据 + 假物流轨迹 + `USE_MOCK_ORDERS`（原先在 `my-orders-new/mock-orders.ts`，已挪走）
  - `src/utils/order-countdown.ts` —— 支付 / 退款倒计时口径 + `formatCountdown`（并给时间字符串解析失败加了兜底，不再可能渲染 `NaN:NaN`）
    - ⚠️ **时间解析必须兼容 iOS**（2026-11-04）：iOS 的 JSCore **不认 `2026-11-04 11:52:58`**（空格 + 短横线）→ `Invalid Date`；安卓认得。用 `toTimestamp()` 统一处理：ISO（含 `T`）原样给 `new Date`，否则 `-` 换 `/`。**不修的话 iOS 上待付款倒计时恒为"已过期"→「去支付」按钮直接不显示**（列表 / 详情都一样）。
  - `src/utils/order-status.ts` —— `STATUS_TEXT_MAP` / `HIGHLIGHT_STATUSES`
  - `src/utils/order-spec.ts` —— `OrderSpecFields` + `getOrderSpecParts`（工艺 + 磁环两段）
  - `src/components/countdown-text/` —— 逐字符定宽的倒计时文本组件（字符宽度用 `em` 跟字号自适应；列表页原来那套 `.mo-btn-time-char` 已删，只留容器宽度）

## 20. 我的页（`pages/mine`，2026-10-12）

> 用户 2026-10-12 给了设计图（头像 + 昵称 + ID → 「我的订单」卡片 + 功能卡片 + 退出登录），原话："这是我的页面的设计图，逻辑参考旧项目的我的页面"（旧项目 = `fridgemagnet_new/src/pages/mine`）。9 个图标（`icon_avatar` / `icon_more_right` / `icon_daizhif` / `icon_daifah` / `icon_daishouh` / `icon_yiwancheng` / `icon_quxiao` / `icon_customer_service` / `icon_addres`）**项目里本来就有、和设计图给的一致**，没有新增资源。

- **尺寸是量图得来的**：设计图图形宽 511 ↔ 设计宽 375 → **缩放 ≈ 1.27**（校验：导航标题「我的」2 字 ↔ 43px → 17.7pt ≈ `BaseNavBar` 默认的 18px ✓；头像圆 82px ↔ 64pt = `icon_avatar.svg` 的原尺寸 ✓）。改成**独立 `index.scss` + 语义类名**（原来是 Tailwind 内联类，尺寸多了不好读）。
- **头部**：`BasePage navTitle='我的' navShowBack={false}`；头像 **64×64** 圆形（**固定用 `icon_avatar.svg`，不取接口 `userImg`** —— 2026-10-28 用户要求；后端给的是 `/app/user_img/logo.png` 这种相对路径，小程序加载不出来）、距导航栏底 **23**；昵称 18px/600/`#000`（距头像 12）；ID 行 12px/`rgba(0,0,0,.4)`（距昵称 6）。
  - **ID 就一段** = `id{pkId}`（用户 2026-10-28："Id 这里只有这个不会有下划线后面的字段"）。⚠️ `pkId` 后端下发的是**字符串**（19 位雪花，如 `"372906277090131969"`，声明成 `number` 会丢精度）。
- **「我的订单」卡片**（`margin: 35px 20px 0` —— 35 是量出来的、比卡片之间那 16 大；`padding: 12`、圆角 16）：标题行 `我的订单` 14px/600 + 右侧 `全部` 14px `rgba(0,0,0,.5)` + `icon_more_right` 16px；下面 **4 个状态入口等分一行**：待支付 / 待发货 / 待收货 / 已完成（图标 24px、文案 12px `#4d4d4d`、距图标 6）。
  - ⚠️ 第 5 个「取消」入口 **2026-11-04 随订单页「交易取消」tab 一起下线**（`ORDER_ENTRIES` 里删掉，`icon_quxiao.svg` 暂不引用）；布局是 `flex: 1` 等分，自动变 4 格。
  - **点状态入口 = 打开订单列表并直接选中对应 tab**（`/pages-sub/my-orders-new/index?tab=<key>`）——为此给 `my-orders-new` 的 `activeTab` 初值加了读 `router.params.tab`（认不出就回「全部」）。⚠️ 注意两处文案不一致是**故意的**：这里按设计图叫「待支付」，列表页 tab 叫「待付款」；「取消」对应列表页的「交易取消」tab（`key: 'canceled'`）。
- **功能卡片**（`margin: 16px 20px 0`）：两行 `地址管理` / `联系客服`，**行高 60**、左内边距 12、右内边距 16；左侧 **36 的浅黄圆**（`#FFFAE8`）+ 里面 **20px** 的图标（`icon_addres` / `icon_customer_service` 是 20 viewBox、**只有描边/图形、没有底圆**，底圆是页面画的）；文案 12px `#000` 距图标 8；右侧 `icon_more_right` 16px 靠右。
  - 行间分割线用 `.mine-fn-row + .mine-fn-row::before` 画：`#F5F5F5`、高 1、**左缩进 56**（= 12 内边距 + 36 图标 + 8 间距，正好和文字左对齐）、右边不留空。
- **退出登录**：`fixed bottom: 137px`（12px / `#F24623`）—— 137 是算出来的：`custom-tab-bar` 总高 84（含安全区让位）+ 设计图里"距 TabBar 顶 79" = 163 中心距屏底，减自身高 52 的一半 → 137。⚠️ **改 TabBar 高度时这里要跟着算**。
  - **流程（用户 2026-10-28）**：点它弹 `Taro.showModal` 二次确认（`content: '确定要退出登录吗？'`）→ 确认后调 **`userApi.logOut()`（`GET /logOut`，用户 2026-10-28 确认是 GET）** → 再 `logout()` 清本地登录态 → `switchTab` 回首页。⚠️ **接口失败也照常清本地**（`catch` 里不管），否则用户会卡在退不出去的状态。
- **未登录态**：设计图只给了登录态，沿用原来的「欢迎体验刻爱记 / 立即登录」（`openType='getPhoneNumber'`）那套，只换了类名；卡片照样渲染，点入口会提示「请先登录」（口径同旧项目）。
- **入口相关**：`pages/mine` 就是 TabBar 第二项（`useTabBar(1)`）；「我的订单」的 3 个入口（卡片右上「全部」、状态格子、原来那个 `handleMenuClick('order')`）都指向 `pages-sub/my-orders-new/index`。

- ✅ **登录拦截已全部恢复（2026-10-28，登录接口测通）**：2026-10-12 那两个临时开关（`MOCK_LOGGED_IN` / `SKIP_LOGIN_CHECK`）**已删除**，`isLoggedIn` 回到 `!!token`、昵称/ID 直接取 `userInfo`；两处入口（订单状态格子 / 功能行 + 卡片右上「全部」）仍统一走 `ensureLoggedIn()` → 未登录提示「请先登录」。
  - 接口层 `src/api/request.ts` 的 `ENABLE_LOGIN_GUARD` 也已改回 `true`（401 / `3003` / `3004` / `3005` → 清登录态 + 提示 + **自动**跳「我的」，无 modal、不用点，见第 24 节）。
  - 进编辑页也要登录，但**不在入口弹提示**（用户 2026-10-28："未登录打开抽屉的时候直接弹让他登录那个弹窗，然后登录完继续跳转不打断他的流程，老项目就是这么写的"）—— 见第 4 节「抽屉未登录 = 手机号授权按钮」那条。`utils/editor.ts` 的 `navigateToEditor()` **不再做登录判断**。

## 21. 联系客服页（`pages-sub/customer-service`，2026-10-12 加底部联系方式）

- **页面主体没动**：顶部 130 处一个 263×263 的白底圆角 16 卡片，里面 188×188 客服二维码（`assets/images/kf_code.png`，带长按识别）。这页用 **Tailwind 类**（没有 scss）。
- ⚠️ **底部两行联系方式现在是隐藏的**（用户 2026-10-12 当天下午："底部联系信息先隐藏吧"）：用文件顶部常量 **`SHOW_CONTACT_INFO: boolean = false`** 关掉的（代码 / 样式全留着，改成 `true` 就恢复 —— 口径同「先注释隐藏、恢复时放开」那条）。下面这些规格是它显示时的样子：
  - 两行 `客服热线：18740006374` / `发送邮件：xkai@xxx.com` —— 距**屏幕底部 100**、两行间距 **20**、整体水平居中；文字 `12px` / 行高 `16` / `#000`，**电话号码那段单独用 `#08F`**（渲染成 `rgba(0,136,255)`）。本页内容一屏放得下、不滚动，所以 `fixed bottom-[100px]` 就等于"页面底部往上 100"。
  - ⚠️ 用户最初那版文案前面带了 `📞` / `✉` 两个 emoji，**他后来自己删掉了**（代码里没有，别再"加回去"）。
  - **点号码 = 底部抽屉「呼叫 / 复制号码 / 取消」**（2026-10-12 最后落地的形态）：**自绘浮层** `kf-mask` + `kf-sheet`（页面自己的 `index.scss`），样式照微信 action sheet —— 白底圆角面板、行高 56、选项间 1px 分割线、「呼叫」品牌蓝、单独一块灰字「取消」（三行都靠 `display` 内联切换显隐，点遮罩 / 「取消」关闭）。点「呼叫」→ `Taro.makePhoneCall`；点「复制号码」→ `Taro.setClipboardData` + 「号码已复制」。
    - **演变过程（三种都试过，别再绕回去）**：① 直接 `makePhoneCall` → 用户报"点击没弹、直接跳走了"（真机上部分 Android 不弹确认框、直接进拨号）；② `Taro.showActionSheet(['呼叫', '复制号码'])`（原生底部列表）→ 用户要"优化成抽屉版"；③ 现在的自绘抽屉。⚠️ 微信聊天里那种"纯数字 → 底部抽屉"是**微信客户端**的行为，**小程序没有对应 API**。
    - ⚠️ `makePhoneCall` 只吃**纯数字**（先 `replace(/\D/g,'')`）、用户点「取消」会 reject（`makePhoneCall:fail cancel`）要 `catch`；**开发者工具里不会真弹窗**（模拟器没拨号能力），别在工具里判断"没生效"。
    - 浮层照项目两条口径（9.5）：遮罩铺满全屏**不能写 `inset-0`**（wxss 不认、静默失效）→ `top/right/bottom/left` 分开写；滑入动画挂**打开态类**、keyframes 的 `from` 保证首帧在屏幕外。
  - ⚠️ 「客服热线：」和号码是**两个并列 `Text`（不是一个 Text 里嵌套 `Text`）**：嵌套写法一旦被 prettier 拆行，冒号和号码之间会多出一个空格；拆成两个 Text 由 flex 排，既没有空格问题，点击区也正好只有号码。
- ⚠️ **Tailwind 产物在 `dist/weapp/app-origin.wxss`**（`src/app.css` 里有 `@tailwind` 三条指令；页面自己的 `index.wxss` 只有一个 `@import`），而且类名被 `weapp-tailwindcss` 转义过：`pt-[130px]` → `.pt-_b130px_B`、`text-[#08F]` → `.text-_b_h08F_B`（`[`→`_b`、`]`→`_B`、`#`→`_h`）。**在产物里 grep Tailwind 类名要按这个形式找**，直接搜 `pt-[130px]` 是搜不到的（踩过）。

## 22. 主按钮统一投影（2026-10-12）

> 用户 2026-10-12："「我的」页那个黑色大按钮，我的页面的抽屉里面的按钮，确认订单的微信支付按钮，支付成功的返回首页按钮都需要"（同一套双阴影，最先出现在预览页的「提交订单」上）。

```scss
box-shadow:
  0 8px 10px -6px rgba(0, 0, 0, 0.1),
  0 20px 25px -5px rgba(0, 0, 0, 0.1);
```

- 当前带它的按钮：`preview` 的「提交订单」（`.preview-submit`）、`address` / `add-address` 的「添加新地址 / 保存地址」（Tailwind 任意值 `shadow-[...]`）、`spec-drawer` 的「¥ xx 去制作」（`.spec-drawer-submit`）、`order-total-bar` 的「微信支付」（`.order-total-bar-pay-btn`）、`pay-success-popup` 的「返回首页」（`.pay-success-home-btn`）。
- ⚠️ **明确不带的几种**（用户 2026-10-12 当场划掉）：`mine` 未登录态的「立即登录」（`.mine-guest-btn`，加了又撤）；**所有"置灰态"** —— `spec-drawer` 的 `.spec-drawer-submit-disabled`（`box-shadow: none` 覆盖可用态那份）、`add-address` 的「保存地址」（`!isValid` 时阴影类压根不出现在 `className` 里）。**一句话口径：投影只属于"当前可点的主按钮"**，新加时照这个判断。
- ⚠️ **新加"主按钮"（黑底 / 品牌底的那个大按钮）时照这套加上**，别再各写各的阴影值。
- ⚠️ 写 `px` 就行（构建会转 `rpx`，产物里是 `0 16rpx 20rpx -12rpx …`，375 基准下等价）。Tailwind 任意值版的类名会被 `weapp-tailwindcss` 转义，在产物里要按转义后的名字找（见第 21 节末尾那条）。
- ⚠️ **底部 TabBar 中间那个黑色圆形按钮加不了**：它是 `assets/.../add_img.svg` 图片（黑圆画在图里）、不是 CSS 画的盒子 —— 要阴影得改 svg 或改成 CSS 画圆。

### 22.1 底部栏的投影会被安全区那一层截掉（2026-10-12 修）

- **现象**（用户 2026-10-12 报）：地址页那两个按钮放在 `BasePage` 的 `bottomBarComponent` 里，按钮的 `box-shadow` **往下投的部分被切平了**，边界很锐利。
- **根因**：`BasePage` 的底部栏是**两个兄弟节点** —— `.base-page__bottom-bar-area`（放按钮）在前、`.base-page__safe-area`（安全区占位，带不透明背景色 = `safeAreaBackgroundColor` / 页面底色）在后。**后绘制的安全区压在按钮溢出的阴影上** → 阴影下半截被那块底色盖掉。
- **修法**：给 `.base-page__bottom-bar-area` 加 `position: relative; z-index: 1`，让按钮连同它的阴影整体画在安全区之上（安全区该有的底色仍在、只是不再遮挡）。⚠️ **这是 `BasePage` 层的全局修复**，所有用 `bottomBarComponent` 的页面（地址两页、`preview` 的「提交订单」、订单详情的底部按钮…）一起受益。
- ⚠️ 阴影最大下溢 ≈ `offsetY + blur/2 + spread`（这套是 `20 + 12.5 − 5 ≈ 27.5`），**比 iOS 安全区的 34 小**，所以抬层之后能完整显示；以后要加更"深"的投影（下溢 > 34）才需要再给按钮留底部空间。

## 23. 本地假数据 / 临时开关清单（2026-10-12 汇总）

> 接口 / 登录还没通的这段时间，项目里攒了几个"先造假数据 / 先关掉校验"的开关。**要恢复成真实链路时，改这些一个常量就够**；以后新增同类开关也记到这一节。

| 开关 | 位置 | 当前值 | 作用 |
| --- | --- | --- | --- |
| `USE_MOCK_ORDERS` | `src/mocks/orders.ts` | `true` | 订单列表 / 详情的假数据（含假物流轨迹），操作按钮也走本地假成功 |
| `USE_MOCK_ADDRESS` | `src/mocks/address.ts` | `true` | **只短路地址列表读取**（`addressApi.findAllBySearch`）；删除 / 设为默认 / 选择仍走真实接口 |
| `ENABLE_LOGIN_GUARD` | `src/api/request.ts` | `true` | 401 / `3003` / `3004` / `3005` 是否清登录态并**自动**跳「我的」页（已恢复拦截） |
| `SHOW_CONTACT_INFO` | `src/pages-sub/customer-service/index.tsx` | `false` | 客服页底部两行联系方式（客服热线 / 发送邮件）的显隐 |

- ⚠️ 标 `boolean` 类型是为了让 TS 不把"死分支"判成 unreachable（`const X = true` 会被窄化成字面量）—— 新建同类开关照做。
- ✅ **登录相关的临时开关已全部恢复（2026-10-28 登录接口测通）**：`ENABLE_LOGIN_GUARD`（`src/api/request.ts`）已改回 `true`，`pages/mine/index.logic.ts` 的 `MOCK_LOGGED_IN` / `SKIP_LOGIN_CHECK` **已删除**。

## 24. 登录 / 退出登录（2026-10-28 接口测通）

- **登录唯一实现** = `src/utils/login.ts` 的 **`loginByPhoneCode(phoneCode)`**：`Taro.login()` 拿 code + 按钮回调里的 `phoneCode` → `userApi.miniProgramLogin` → 写 storage（`token` / `userInfo`）+ store，返回 `true` 表示成功。两个入口共用它，别再各写一份。
- **入口 1｜规格抽屉（首页 + 我的）未登录时「去制作」= 微信手机号授权按钮**（`components/spec-drawer/index.tsx`）：footer 按 `isLoggedIn` 切换 —— 登录态是 `View`，未登录态是 `<Button openType='getPhoneNumber' onGetPhoneNumber={handleLogin}>`；授权成功 → **接着走 `handleSubmit()`**（关抽屉 + 进编辑页），不打断用户选规格的流程。⚠️ 这是用户 2026-10-28 指定的口径（"老项目就是这么写的"，参考 `fridgemagnet_new/components/spec-select-popup`）；**不要**改成 toast「请先登录」或跳「我的」页。按钮外观靠 `.spec-drawer-submit-btn` 抹掉小程序 button 原生样式（含 `::after` 描边）。
- **入口 2｜我的页未登录态「立即登录」**（`pages/mine`）同样走 `loginByPhoneCode`。
- **进编辑页不再单独做登录判断**：`utils/editor.ts` 的 `navigateToEditor()` 直接跳转（登录在抽屉里已经完成）。
- **退出登录**：`pages/mine` 二次确认「确定要退出登录吗？」→ `userApi.logOut()`（**`GET /logOut`**，静默）→ `store.logout()` 清本地 → 回首页；接口失败也照常清本地。
- **接口层**：`ENABLE_LOGIN_GUARD = true`（第 23 节），401 / `3003` / `3004` / `3005` → 清登录态 + 提示 + **自动**跳「我的」（见下条）。
- ✅ **登录态失效 = 自动进登录入口（2026-11-17，照 App `api/interceptors.ts` 的口径）**：
  - 唯一实现 `src/utils/auth-expired.ts` 的 **`handleAuthExpired(message?)`**：`rememberLoginReturn()` 记下去向 → `logout({ keepUserData: true })`（只清 token / userInfo，**保留** `designPreview` / `selectedAddress` / 商户上下文）→ 短提示（`请先登录` / `登录已过期，请重新登录`）→ `switchTab('/pages/mine/index')`。**没有确认弹窗、不需要点任何按钮**；并发请求同时失效只处理一次，已经在该页就不重复跳。
  - 「我的」页未登录态就是本项目的**登录页**（手机号授权按钮），所以"失效回登录"= 切这页。
  - 提示走 `setTimeout(DEFER_MS)`：`showToast` 与 `showLoading` 共用一个原生浮层，等当前请求的 `finally` 关掉 loading 再弹，否则 toast 会被 `hideLoading` 顶掉。
  - **主动校验**：`pages/mine` 的 `useDidShow` 会（有 token 时）静默调 **`GET /getUserInfo`**（`userApi.getUserInfo()`，`showLoading/showError=false`）—— 本机 token 会被 App 端登录顶掉，只判"token 存在"会一直显示登录态、直到某个需要登录的接口才被踢。校验失败由上面的拦截器统一处理；**网络异常不算失效**（不清登录态，同 App）。
  - ✅ **登录后回跳（`src/utils/login-return.ts`，2026-11-17，同 App 的 `returnTo`）**：失效时把**当前页路径 + 参数**记在内存（`rememberLoginReturn()`，在 `logout()` 之前记才能读到旧账号 id），「我的」页 `handleLogin` 登录成功后 `restoreAfterLogin()` 用 `navigateTo` 回到那一页 —— 典型场景：编辑完点「微信支付」时才走接口、被踢，登录完直接回确认订单页接着付，设计快照还在（所以被动失效不能清 `designPreview`）。规则：记录的是 TabBar 页 / 没有记录 → 不跳；**记录的账号与刚登录的账号不一致** → 丢掉 `designPreview` / `selectedAddress`、不回跳（防串号）；规格抽屉里的手机号授权是"继续去制作"，**不消费**这条记录（登录成功顺手 `clearLoginReturn()`）。
    - ⚠️ **不要补栈**（2026-11-17 用户否掉了"垫回编辑页 → 预览页"的版本，连跳三层太不友好）：回跳只 `navigateTo` 一层，栈 = 我的 → 目标页。为此确认订单页回跳时带 **`?from=relogin`**（`RELOGIN_RESTORE_QUERY`），它的 `onNavLeftClick` 改成 **`switchTab` 回首页**（首页有草稿入口，能接着改设计）—— 普通流程进来的确认订单页不传这个 handler，仍是默认 `navigateBack` 回预览页。
    - ⚠️ **回跳确认订单页之前先落一份草稿**（用户问"草稿会默认保存吗"）：用户可能还没点过「微信支付」（比如进页面拉默认地址就 3005），草稿箱是空的；`restoreAfterLogin` 里 `saveDesignDraft(design, design.fromDraftId)`（有 `fromDraftId` 就是原地更新，不会越点越多）+ 把新 id 写回 `designPreview` + `clearWorkingDesign()`（设计已进草稿箱，别让首页再弹"继续编辑"）。
    - `restoring` 守卫（2 秒）防重复调用把页面垫出两套。

## 25. 360° 全屏 3D 预览（`pages-sub/model-3d`，2026-10-28）

> 用户：「首页右上角不是有一个 360 图标，点击图标是展示一个全屏的 3d 模型，新建一个页面吧，背景是黑色的，这个 3d 模型接口是图片同级的 `modelLinks` 数组，但是不需要循环…取这个字段里面的第二个数据（下标 1）…参考老项目里面的产品详情就有模型展示」。

- **入口**：首页「效果预览图 · 双层精透」那行右侧的 360 图标 → `Taro.navigateTo('/pages-sub/model-3d/index')`（原来是 Toast 占位）。
- **渲染 = 小程序原生 `xr-frame`**（微信没有别的 3D 方案）：页面 json 用 `usingComponents` 注册 `./components/xr-model-viewer/index`，组件 json 声明 `{"component": true, "renderer": "xr-frame"}`；组件内是 `<xr-scene>` + `xr-env` + 两盏 `xr-light` + `xr-gltf` + `xr-camera`。**这套是从老项目 `product-details/components/xr-model-viewer` 搬来的**（老页已于 2026-11-05 连同 `getGoodsShow` 一起删除，它那份结构是**已知正确的参照**）。
  - ⚠️ **`xr-frame` 尺寸与结构的硬规矩（2026-11-23 终版定案，修完 11-05 遗留隐患）**：
    1. **组件内部 `<xr-scene>` 必须直接作为组件根节点**，不包 `view`、不给 `<xr-scene>` 传 `width`/`height` 属性、也不给 `<xr-scene>` 写 CSS 尺寸。
    2. **调用层宿主标签 `<xr-model-viewer>` 必须同时传 `width`/`height` 属性 + `style` 显式 px**（微信 `xr-frame` 官方双通道规范）：
       - `width={renderSize.width}` / `height={renderSize.height}`（物理像素 = `stageSize × dpr`，`RENDER_DPR_LIMIT = 3` 且单边上限 `MAX_RENDER_EDGE = 4096`）→ 决定底层 WebGL 画布分辨率；
       - `style="width:${stageSize.width}px;height:${stageSize.height}px;display:block;"` → 决定页面 CSS 显示大小，与 `width/height` 严格同比例；
       - **历史教训**：11-05 那版只传了自定义属性 `renderWidth`/`renderHeight`（组件内未用）而漏传宿主 `width`/`height`，并用外层 `SUPERSAMPLE=2 + transform: scale(0.5)` 凑清晰度；新基础库（如 3.17.6）不再隐式用宿主 CSS 撑满未指定宽高的 canvas，直接退化回默认 `300×150`（2:1），硬拉进竖屏容器表现为「又窄又糊」。且 `width`/`height` **不能**加到组件内部的 `<xr-scene>` 上，必须加在页面层的 `<xr-model-viewer>` 宿主标签上（并确保 `dist/weapp/base.wxml` 的 `tmpl_*_xr-model-viewer` 包含 `width="{{i.width}}" height="{{i.height}}"`）。
    3. **不再使用外层 `SUPERSAMPLE` + `transform: scale(0.5)`**：改用官方 `width/height` 物理分辨率后，模拟器与真机均直接按 DPR 清晰渲染且不变形。
  - ⚠️ **组件里不要放非 `xr-` 前缀的元素**（`view` 做 loading / 报错层会触发 `[xr-frame] Only support element with prefix 'xr-'` 警告）。loading 圈和错误文案一律放**页面层**（`pages/model-3d/index.tsx` 已有）。
  - `xr-scene` 的相机 `clear-color` 是 **`0 0 0 1`**（黑底，用户要求全屏黑背景），相机**固定**在 `0 0 10`。
  - ⚠️ **不要用 `camera-orbit-control`**（2026-10-29 用户反馈"旋转不是基于中心点、转过来被拉近特别大"）：它绕的是**场景原点**，而模型视觉中心相对原点偏了 ≈1.68（glb 根节点 translation −0.0305 × `MODEL_SCALE` 55），相机绕一圈距离 8.3~11.7 变化 → 转到近侧就顶满屏。现在改成**转台**：手势直接改 pivot 节点的 `rotation`（欧拉角、度），相机距离恒定。**旋转限位**（用户 2026-10-29）：左右 `YAW_LIMIT = 90°`（只能从正面转到侧面，看不到背面）、上下 `TILT_LIMIT = 45°`，拖到边界就不动，惯性撞限位会把该轴速度清零。模型的位移沿 Z、正落在 Y 轴上，所以水平旋转不会甩动。⚠️ **手势只能走 xr-frame 自己的事件系统**：`scene.event.add('touchstart' | 'touchmove' | 'touchend' | 'touchcancel', fn)`（`handleSceneReady` 里注册、`detached` 里 `remove`），事件对象取 `e.touches[0].pageX/pageY`。**wxml 上的 `bindtouch*` 无论绑在外层 `view` 还是 `xr-scene` 上，一律收不到**（2026-10-29 连试两次都拖不动；`xr-scene` 是原生画布）。进场还有 2s 的左右轻摆（`startAutoSwing`，衰减 sin、最大 20°，用户一碰就停）。要缩放就改 `xr-gltf` 的 `scale`，别再退回 orbit control。
  - ⚠️ **两个旋转轴必须分两层节点**（用户 2026-10-29："左右旋转的时候上下他也会跟着动前后，我想保持一条直线平面"）：同一个节点同时写 x/y 欧拉角会耦合（左右转时被带着前后仰）。现在外层 `<xr-node id="model-tilt" rotation="{{rotationX}}">` 只转 X、内层 `<xr-node id="model-pivot" rotation="{{rotationY}}">` 只转 Y，组合 `R = Rx · Ry` → 左右是绕世界竖轴的纯平面旋转；相机 `target="model-tilt"`。**通用结论：同一节点别写两个轴的欧拉角，多轴就嵌套节点分轴。**
  - **残余俯仰用方向锁解决**（分轴后还有"有点前后仰"，实际是手指横划时不水平）：`AXIS_LOCK_PX = 6` —— 起手 6px 内判定本次手势的主动轴并**锁死整段手势只吃这根轴**（惯性也只沿锁定轴滑）；灵敏度分轴 `YAW_DEG_PER_PX = 0.3` / `TILT_DEG_PER_PX = 0.2`。
  - 🔁 **以后可能改回"360° 自由旋转"**（用户 2026-10-29："以后有可能还会改回去 360 度"）—— 只需改 `components/xr-model-viewer/index.js` 顶部常量，**结构（两层节点、pivot 居中、包围盒自动定尺寸/相机）都不用动**：
    - `YAW_LIMIT = 90` → 改到 **180**（或更大）= 允许转到背面；`TILT_LIMIT = 45` → 想上下自由就放到 **80~89**（别到 90，欧拉/视角会翻）；
    - 想允许斜着划（横竖一起动）→ **`AXIS_LOCK_PX` 调大到 999**（等于关闭方向锁）；
    - 想整体更灵敏/更钝 → `YAW_DEG_PER_PX`（左右）、`TILT_DEG_PER_PX`（上下）。
  - **手感（2026-10-29 优化）**：旋转优先走 `scene.getNodeById('model-pivot').getComponent(xr.Transform).setData({ rotation: {x,y,z} })` 直写（少一次跨层），开关 `USE_TRANSFORM_API`（当前 `true`；真机若转不动/角度不对——可能是弧度制——改 `false` 退回属性绑定 + setData）；松手有**惯性**（`INERTIA_DECAY 0.94` / `INERTIA_MIN 0.08`，约 1s 滑停）；`touchmove` 用 `scheduleApply()` 合并到 ~60fps（`setTimeout(16)`）。
  - ⚠️ **原生组件必须给具体 px 尺寸**：页面先 `useReady` + `createSelectorQuery('#model-3d-stage')` 量出舞台宽高，再以内联 `style` 传给组件（百分比尺寸在小程序原生组件上不可靠）。
  - ⚠️ **`<xr-model-viewer>` 在 TSX 里要 `@ts-ignore`**（它不是 Taro 组件，是小程序原生自定义组件）。
  - ⚠️ **微信开发者工具对 xr-frame 支持有限，以真机为准**。
- **模型地址**：`/v1/bizPrintEffect/findAllBySearch` → `data[0].modelLinks[1]`（常量 `MODEL_LINK_INDEX = 1`，别再循环）；取不到 → 页面中间提示「暂无可预览的 3D 模型」。
- **模型缩放**（2026-11-19 修正，原 `MODEL_SCALE = '55 55 55'` 已废弃）：模型大小**只由 `TARGET_SIZE`（`model-3d/index.logic.ts`）决定**，最终换算成 `xr-gltf` 的 `scale` 三个数字（越大模型越大）。要调大小只改它，别再写死 scale。
- ⚠️ **按模型自动算包围盒，且旋转要转外层 pivot**（2026-10-29 定的终版，别再写死 scale/position）：
  - `pages-sub/model-3d/glb-bounds.ts`：`Taro.request` 带 `Range: bytes=0-524287` 只取 glb 头部（JSON chunk 通常几 KB），解析 `nodes/meshes/accessors` 按 TRS 矩阵级联算出**世界包围盒** → `center` / `size`；页面据此 `scale = TARGET_SIZE(9.4) / 最长边`、`position = −center × scale`。控制台打 `[3D] 实测/兜底包围盒 ... → scale ...` 便于换模型核对。
  - ⚠️ **读不到包围盒时用「实测包围盒常量」兜底，不再写死 scale 字符串**：`FALLBACK_SIZE` / `FALLBACK_CENTER`（线上模型 `1794971051959_1111111.glb` 2026-11-19 实测：`size ≈ [0.0749, 0.1511, 0.0141]`、`center ≈ [0, 0.00004, -0.0305]`）。原因：原来是 `scale='55 55 55' / position='0 0 1.68'`，**真机若读不到包围盒（域名白名单/网络），`TARGET_SIZE` 怎么改都毫无反应** —— 2026-11-19 用户报"改大小没变化"就是这个坑。现在两条路都走同一套算法，所以改 `TARGET_SIZE` **一定生效**。
  - **必须是两层节点**：`<xr-node id="model-pivot" rotation="{{rotation}}">` 包里层 `<xr-gltf scale position>`。原因：节点变换是 **T·R·S（位移最后加）**，把 `rotation` 和 `position` 放同一个节点时 `position` 不参与旋转 → 中心照样被甩开（2026-10-29 踩了很久）。内层先把包围盒中心挪到 pivot 原点，外层再转 = 真正的绕模型中心。
  - 相机固定 `position="0 0 11.5"`、`target="model-pivot"`，模型归一化成最长边 `TARGET_SIZE = 9.4` → **任何模型构图一致**（等价 web 端 `<model-viewer>` 默认行为）。要调大小只动 `TARGET_SIZE` 或相机 z；⚠️ 该距离下可见高度 ≈ `2 × 11.5 × tan22.5° ≈ 9.53`，`TARGET_SIZE` 上限就在 9.5 附近，再大模型上下边会被裁切。（2026-11-19 用户「模型整体变大一些」，由 8 → 9.2 → 9.4。）
  - **抗锯齿**：`xr-camera` 的 `post-process` 填的是**后处理资源的 asset-id**，必须先声明资源：`<xr-asset-post-process asset-id="fxaa" type="fxaa" />`，否则只写 `post-process="fxaa"` 会**静默不生效**（2026-10-29 踩过）。若该基础库没有 `fxaa` 类型，控制台会报未知类型。
  - **清晰度（2026-11-23 终版）**：走微信 `xr-frame` 官方方案——`<xr-model-viewer>` 宿主标签直接传 `width={renderSize.width}` / `height={renderSize.height}`（物理像素 = `stageSize × dpr`，`RENDER_DPR_LIMIT = 3` 且单边上限 `4096`）+ `style` 传逻辑 `stageSize` 显式 px，去掉原先的 `SUPERSAMPLE=2 + transform: scale(0.5)` 外壳。真机与开发者工具均按 DPR 清晰渲染且比例一致。
  - **Android 端 FXAA 是否生效由 xr-frame / GPU 决定，小程序侧没有可控接口**；已核实模型贴图够清（1036×2192、4096×4096）。再提升只能走内容侧或产品上接受（以 Web/App 为准）。
  - **画质/灯光**：⚠️ 两条都试过并被否，别再走：①「`xr-scene` 布局 200% + `scale(0.5)` 做超采样」**无效**（渲染分辨率不跟元素 CSS 尺寸走）；②「三点布光」**太亮，把材质纹理冲掉了**（用户 2026-10-29）→ 灯光保持最小一套：**环境光 `2` + 一盏方向光 `40 70 0` / `1.2`**（2026-10-29 从 3/2 调暗，用户两次反馈偏亮），别再往上加灯（xr-frame 的光是叠加的，很容易过曝），要调只改这两个 `intensity`。⚠️ xr-frame **不认 glTF 的 `KHR_materials_clearcoat / transmission / specular`**（该模型三个都有）→ 通透感比 web 弱，这是框架上限，前端补不了。
- ⚠️ **模型文件必须没有 `normalized` accessor**：xr-frame 的 glTF 解析器不支持，会整份解析失败（控制台 `Normalized accessors are not supported`，页面纯黑）。2026-10-28 踩到：`modelLinks[1]` 那个 glb 的**顶点色 `COLOR_0`/`COLOR_1` 是 normalized 整数**（50 个）→ 让美术/后端重新导出（Blender 导出时**不导顶点色**），或 `npx @gltf-transform/cli@4 dequantize 原.glb 新.glb` 转成 float。**前端不要试图运行时修补**。
- 加载失败有兜底文案：**在页面层**（`pages/model-3d/index.tsx` 的 `.model-3d-tip` + 加载圈）—— 2026-11-05 之前的 `.xr-model-error` / `.xr-loading` 已从组件里删掉（组件里只能放 `xr-` 前缀元素）。
- 页面结构照项目约定：`index.config.ts` / `index.logic.ts` / `index.tsx` / `index.scss`。⚠️ **这一页用小程序原生导航栏**（用户 2026-10-28："返回箭头跟标题改成白色的，用原生导航就行"）：`index.config.ts` 里 `navigationStyle: 'default'`（覆盖全站的 `custom`）+ `navigationBarTitleText: '模型预览'` + `navigationBarBackgroundColor: '#000000'` + `navigationBarTextStyle: 'white'`；**所以根容器不用 `BasePage`**（它内置自定义导航 + 状态栏占位，套上会多出一截），改成 `.model-3d-page`（`height: 100vh` + 黑底 + flex 列）直接铺满。
- **取 `modelLinks[1]`**（`MODEL_LINK_INDEX = 1`）。2026-10-28 一度临时用 `[0]` 验证渲染，后端换过模型后已改回 `[1]`；**以后每次换模型都要先核对新 glb 有没有 `normalized` accessor**。
