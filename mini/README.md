# uniapp-v3-mp-weixin

基于原 Vue2（vue-cli / webpack）uni-app 项目结构升级而来的 **Vue 3 纯净模板**：

- Vue 3.4 + Vite 5 + Pinia（状态管理）
- 可直接构建为**微信小程序**（mp-weixin），也可构建 H5
- **不依赖任何 UI 组件库**（无 vant / uview 等），示例界面均为手写 SCSS
- 保留了原项目的通用基础设施思路：环境变量多环境配置、请求封装、本地存储封装、系统信息适配、分包结构

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式编译到微信小程序（产物在 dist/dev/mp-weixin）
npm run dev:mp-weixin

# 生产构建微信小程序（产物在 dist/build/mp-weixin）
npm run build:mp-weixin

# H5（可选）
npm run dev:h5
npm run build:h5
```

编译完成后：

1. 打开「微信开发者工具」→ 导入项目
2. 目录选择 `dist/dev/mp-weixin`（开发）或 `dist/build/mp-weixin`（生产）
3. 填入自己的小程序 AppID（或使用测试号）
4. 生产构建前，请将 `src/manifest.json` 中 `mp-weixin.appid` 替换为实际 AppID

## 目录结构

```
├── .env                     # 公共环境变量（VITE_ 前缀）
├── .env.development         # 开发环境变量
├── .env.production          # 生产环境变量
├── index.html               # H5 入口
├── jsconfig.json            # @ -> src 路径别名（IDE 支持）
├── package.json
├── vite.config.js
└── src/
    ├── main.js              # Vue3 入口（createSSRApp + Pinia）
    ├── App.vue              # 应用生命周期 + 版本更新管理
    ├── manifest.json        # uni-app 配置（小程序 AppID 等）
    ├── pages.json           # 页面路由 + 分包配置
    ├── uni.scss             # 全局 SCSS 变量（自动注入）
    ├── api/                 # 接口定义层
    ├── request/             # uni.request 封装（token / loading / 统一错误）
    ├── store/
    │   └── modules/         # Pinia：user（登录态）、app（系统信息）
    ├── utils/               # storage / auth / format 工具
    ├── mixins/              # 分享等通用 mixin（Options API 页面用）
    ├── components/          # 公共组件（no-data 空状态，纯 CSS）
    ├── static/              # 静态资源
    ├── pages/index/         # 首页（Composition API 示例）
    ├── pages/checkin/       # 扫码签到页（单按钮，凭 token 调 /sign/byToken 核销）
    ├── pages/problem/       # 问卷填写页（名次下拉互斥选人，逐题调 45 号提交）
    ├── pages/result/        # 投票结果页（openId 定位身份 + WS 推送本人各名次得票，数字滚动）
    ├── pages/nav/           # 功能导航页（48 号自检已签到后跳入；问卷/签到两个入口栏，落地处理业务占位）
    ├── utils/ws.js          # WebSocket 工具（/ws?token= 握手、PING 心跳、断线自动重连）
    └── pkg-example/         # 分包示例
```

## 环境变量

Vite 约定变量必须以 `VITE_` 开头，代码中通过 `import.meta.env.VITE_XXX` 读取：

| 变量 | 说明 |
| --- | --- |
| `VITE_API_BASE_URL` | 接口基地址，注入 `src/request/index.js` |
| `VITE_API_TIMEOUT` | 请求超时（毫秒） |

新增自定义环境（如 test）：新建 `.env.test`，并在 `package.json` 增加脚本
`"build:mp-weixin:test": "uni build -p mp-weixin --mode test"`。

## 请求封装约定

`src/request/index.js` 默认约定后端返回结构：

```json
{ "code": 0, "message": "ok", "data": {} }
```

- `code === 0` 视为成功，直接 resolve `data` 字段
- `401` 自动清除 token 并提示重新登录
- 其余情况 reject 并 toast（`silent: true` 可关闭提示）

按原 Vue2 项目习惯，接口统一定义在 `src/api/index.js`，页面中 `import api from '@/api'` 调用。

## 与原 Vue2 项目的主要差异

| 项 | 原 Vue2 项目 | 本模板 |
| --- | --- | --- |
| 构建工具 | vue-cli + webpack | Vite 5 |
| 入口写法 | `new Vue()` | `createSSRApp()`（见 `src/main.js`） |
| 状态管理 | Vuex 3 + require.context 自动装配 | Pinia（模块化，支持组合式调用） |
| 全局方法 | `Vue.prototype.$xxx` | Pinia store / utils 显式导入 |
| 过滤器 | `Vue.filter` | 工具函数（`src/utils/format.js`） |
| UI 组件 | Vant Weapp（wxcomponents） | 无，纯手写组件 |
| 环境变量 | `process.env.VUE_APP_*`（vue-cli） | `import.meta.env.VITE_*`（vite） |
| 请求库 | flyio + 自研多层封装 | 基于 `uni.request` 的轻封装 |

## 常用迁移提示（Vue2 → Vue3）

- 页面生命周期：`<script setup>` 中使用 `@dcloudio/uni-app` 的 `onLoad` / `onShow` 等
- 全局属性：避免 `Vue.prototype`，改用 Pinia 或显式 import
- `this.$store` / mapActions → `useUserStore()` 直接调用
- 条件编译注释 `#ifdef MP-WEIXIN` 语法保持不变

## 扫码签到页面（pages/checkin）注意事项

「人员签到」完整链路：管理端（`admin-web` 人员签到二维码页）选活动与人员 → 调 `/api/admin/unActivityPeople/sign/qrcode` 签发一次性 token → 再调 **`/api/build/qrCode`**（scene=裸 token、page=`pages/checkin/index`、env_version=页面所选版本）生成**微信小程序码** → 员工微信扫码直接拉起本小程序 `pages/checkin/index`（从 `options.scene` 拿到 token）→ 点「签到」调 `/api/admin/unActivityPeople/sign/byToken` 核销。

### 小程序码方案（现行）：平台侧要做什么

码是微信原生小程序码（后端透传 getwxacodeunlimit 生成），**扫一扫直接拉起小程序，无需配置「扫普通链接二维码打开小程序」规则**（不需要 https 备案域名、校验文件、全网发布那一套）。要保证扫码能打开，只需**码上写的 `env_version` 对应的版本真实存在**：

| env_version（管理端下拉） | 要求 | 用途 |
|---|---|---|
| `trial` 体验版（默认） | 公众平台已上传体验版，扫码人是**体验成员** | 日常联调（页面未发正式版时必选，否则报 page 不存在） |
| `develop` 开发版 | 扫码人是开发者/体验成员，且存在开发版 | 开发调试 |
| `release` 正式版 | 小程序已**审核发布**上线 | 正式启用（年会现场用这个） |

操作：微信开发者工具点「上传」→ 登录 [微信公众平台](https://mp.weixin.qq.com) →「版本管理」把上传的版本设为体验版 →「成员管理」把扫码测试的人加为体验成员 → 管理端生成码（版本选「体验版」）→ 手机微信直接扫。

> 旧方案（普通链接二维码，已弃用）：码内容为 `https://域名/checkin?token=xxx`，需在平台「开发设置 → 扫普通链接二维码打开小程序」配规则（https + ICP 备案域名前缀、根路径校验文件、功能页面 `pages/checkin/index`、先测试范围后全网发布）。小程序 checkin 页的 `options.q` 解析分支即为此方案保留的兼容。

### 本地测试方法（不用等平台配置）

签到页靠扫码参数（token）进入，测试按由易到难四条路走：

1. **编译模式直参（最快，纯工具）**：微信开发者工具 → 工具栏「编译」下拉 →「添加编译模式」→ 启动页面 `pages/checkin/index`、启动参数 `token=复制的token值` → 编译即带参打开签到页
2. **模拟小程序码参数**：同样在编译模式里，启动参数填 `scene=token值`（裸 token 或 `token=xxx` 均可），可测 `options.scene` 解析分支（现行小程序码方案的正式通道）
3. **真机带参**：选好上面的编译模式后点「预览」，手机微信扫预览码 → 小程序按当前编译模式（带 token 参数）在真机启动
4. **真实小程序码链路**：后端 + admin-web 跑起来 → 管理端人员签到页选活动与人员生成小程序码 → 手机微信直接扫（所选版本要与公众平台已上传的版本一致；token 只有 3 分钟有效期，生成后尽快扫）

token 获取：跑起后端 + admin-web → 首页「人员签到」卡片选活动与人员生成二维码 → 页面下方会显示 token 字符串，复制即可（3 分钟内有效）。

### 其他注意事项

- **token 时效**：后端签发的签到 token 有效期 **3 分钟**、**一人一码**（重复生成旧码作废）、**一次性核销**（核销即焚，防截图重放）、**服务重启全部失效**（内存态）；过期或核销失败，管理端点「重新生成」重新签发即可，无需其他处理
- **接口合法域名**：`VITE_API_BASE_URL` 的域名需在「开发设置 → 服务器域名 → request 合法域名」配置；本地调试在开发者工具「详情 → 本地设置」勾选「不校验合法域名」
- **token 来源兼容**：`pages/checkin/index` 同时支持三种进入方式的 token 解析——`options.scene`（**小程序码，现行主通道**，管理端 `/api/build/qrCode` 生成，裸 token 或 `token=xxx` 形式均可）、`options.q`（普通链接二维码，旧方案保留兼容）、`options.token`（调试直跳）
- **错误提示**：`/sign/byToken` 失败原因（「签到码无效或已过期，请重新生成」/「该人员已签到： 员工编码」）由 request 层 toast 展示，页面内同步红字提示
- **历史实现**：仓库根目录 `miniprogram/`（微信原生小程序）下的 checkin 页为旧占位实现，扫码签到以本目录 uni-app 页面为准

## 投票结果页（pages/result）注意事项

问卷（`pages/problem`）答卷全部提交成功后自动 `redirectTo` 进入本页（携带 openId），流程与依赖：

1. **身份定位**：openId → 18 号接口换 peopleCode/姓名（openid 未注册人员池时降级提示，结果仍按 WS 连接身份点对点下发，不受影响）
2. **结果通道**：WS `/ws?token=xxx`（token 经 `utils/openid.js` 的 fetchWsToken 取得并缓存；地址由 `VITE_API_BASE_URL` 推导 http→ws）；每 25s PING 心跳，断线自动重连 5 次，失败页面展示「重新连接」按钮
3. **结果展示**：只认 `PROBLEM_RESULT` 点对点推送（本人各题各名次所选人员得票，契约见根目录 `NEED_API.md` 第 4 节，⚠️ 后端待开发）；收到后数字从 0 滚动到真实票数（约 1 秒 easeOut）
4. **调试方式**：编译模式启动页面 `pages/result/index`、启动参数 `openid=你的openid`；后端未推送时页面停在「等待投票结果推送」属预期
