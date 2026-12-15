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
