# 实时抽奖系统 · 小程序用户端（微信原生）

普通用户使用。核心页面为「我的号码」：实时接收号码分配、待开状态动画、中奖全屏高亮 + 振动。

## 目录结构

```
miniprogram/
├── project.config.json      # 开发者工具项目配置（urlCheck 已关，本地联调可用）
├── sitemap.json
├── app.js                   # 入口：有 token 则启动时连 WebSocket
├── app.json                 # 页面注册 + 全局 tabbar（投票 / 我的号码）
├── app.wxss                 # 全局公共样式
├── config/config.js         # ⭐ USE_MOCK / BASE_URL / WS_URL 全局配置
├── utils/ws.js              # WebSocket 封装（token 附 URL / 心跳 / 重连 / 按 type 分发 / mockEmit）
└── pages/
    ├── login/               # 登录页：wx.login 拿 code 换 token
    ├── vote/                # 投票页（业务占位骨架，具体业务后续开发）
    └── number/              # 号码页（核心）：ASSIGN / DRAW_START / DRAW_RESULT 三态
```

## 快速开始（mock 离线演示，无需后端）

1. 微信开发者工具 →「导入项目」→ 选择 `miniprogram` 目录 → AppID 选「测试号」（配置默认 `touristappid` 游客模式）。
2. 默认 `config/config.js` 中 `USE_MOCK: true`，无需后端即可演示。
3. 编译运行 → 登录页点「微信一键登录」→ 进入「我的号码」。

## 页面说明

| 页面 | 说明 |
|------|------|
| pages/login | wx.login 拿 code → POST `/auth/wx-login` 换 token（mock 下直接发本地假 token） |
| pages/vote | **业务占位**：创建参与抽奖人员名单和抽奖因子，仅页面框架 + 空数据结构 |
| pages/number | 核心：ASSIGN 显示我的号码 → DRAW_START 呼吸闪烁 → DRAW_RESULT 中奖全屏高亮+振动 / 未中显示遗憾提示 |

## 与后端联调步骤

1. 改 `config/config.js`：`USE_MOCK: false`，`BASE_URL` / `WS_URL` 填真实后端地址（Spring Boot 2.7.x，默认 `http://localhost:8080`）。
2. 开发者工具「详情 → 本地设置」勾选**「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」**（本地 http/ws 联调必需）。
3. 后端需实现的接口（与 Web 管理端共用同一套 WS 协议，见根 README）：
   - `POST /api/auth/wx-login`：`{ code }` → `{ code: 0, data: { token, userId, nickname } }`（模拟登录，开发者工具可跑通即可）
   - `WS /ws?token=xxx`：token 附在连接 URL，推 `ASSIGN`（含点对点 `number`）/ `DRAW_START` / `DRAW_RESULT`

## WebSocket 消息协议（与 Web 管理端一致）

```json
{ "type": "ASSIGN | DRAW_START | DRAW_RESULT", "awardId": 1, "data": {} }
```

| type | 用户端收到后的表现 |
|------|------------------|
| ASSIGN | 显示奖项名 + 我的号码（`data.number` 为点对点下发的我的号码） |
| DRAW_START | 号码进入呼吸闪烁待开状态 |
| DRAW_RESULT | 号码在 `data.winners[].number` 中 → 全屏高亮 + `wx.vibrateLong` +「恭喜中奖」；否则显示中奖号码 +「很遗憾未中奖」 |

## 验证步骤

1. 导入微信开发者工具并编译 → 登录页点「微信一键登录」→ 自动跳转到「我的号码」tab，显示「等待管理员分配号码」，即为成功。
2. mock 演示：号码页底部「演示控制」面板 → 点「发 ASSIGN」（大字显示奖项名+号码）→ 点「发 DRAW_START」（号码呼吸闪烁）→ 点「发 DRAW_RESULT」（随机：中奖则全屏高亮+振动+恭喜；未中则显示中奖号码和遗憾提示），即为成功。
3. 联调：`config.js` 改 `USE_MOCK: false` + 后端起在 8080，同时启动 Web 管理端（`VITE_USE_MOCK=false`）→ 管理端「开启本轮」后本页自动显示号码 → 管理端「开始抽奖」后本页实时进入待开/开奖状态，即为成功。
