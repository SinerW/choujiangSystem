# 实时抽奖系统 · Web 管理端

Vue 3 + Vite + Element Plus。管理员专用，只做两件事：**配置奖项和抽奖人员**、**控制开始抽奖**。

数据模型：**每个奖项独立拥有自己的参与人员集合**（奖项 1 — N 人员）；奖项字段 = 名称 + 中奖人数（quota）+ 奖品内容（prize）。在奖项行点「人员配置」以抽屉形式配置该奖项的名单。

## 目录结构

```
admin-web/
├── index.html
├── package.json
├── vite.config.js            # 代理配置：/api -> 8080，/ws -> ws://8080
├── .env.development          # VITE_USE_MOCK 离线演示开关
└── src/
    ├── main.js               # 入口（Element Plus + 路由）
    ├── App.vue
    ├── router/index.js       # 登录页 / 控制台页 + 登录守卫
    ├── api/index.js          # REST 接口层（mock/真实 双实现）
    ├── utils/
    │   ├── request.js        # axios 封装（token、code/data 统一处理）
    │   ├── ws.js             # WebSocket 封装（token 握手/心跳/重连/按 type 分发）
    │   └── mock.js           # ⚠️ 本地模拟数据与模拟 WS（离线演示用）
    └── views/
        ├── Login.vue         # 登录页（mock 账号 admin/admin123）
        ├── Console.vue       # 控制台：奖项配置（含人员配置抽屉）/ 抽奖控制
        └── People.vue        # 员工管理：姓名/部门/openId/签到标识/中奖奖项（路由 /people）
```

## 快速启动（mock 离线演示，无需后端）

```bash
cd admin-web
npm install
npm run dev          # http://localhost:5173
```

登录账号：`admin / admin123`（mock 模式下已预填）。右上角 WS 状态显示「模拟模式」即离线演示生效。

## 代理配置（vite.config.js）

| 前缀 | 转发目标 | 说明 |
|------|---------|------|
| `/api` | `http://localhost:8080` | REST，`changeOrigin: true` |
| `/ws`  | `ws://localhost:8080`   | WebSocket，`ws: true` |

后端地址/端口变化时只改这两处 target。生产环境建议前后端同域部署（无需代理）。

## 与后端联调步骤

1. 把 `.env.development` 中 `VITE_USE_MOCK` 改为 `false`，重启 `npm run dev`。
2. 后端（Spring Boot 2.7.x，端口 8080）需实现 `src/api/index.js` 注释中的接口清单：

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/auth/login` | 登录 `{ username, password }` → `{ token }` |
| GET | `/api/awards` | 奖项列表（含 `participantCount`） |
| POST | `/api/awards` | 新建奖项 `{ name, quota, prize }` |
| PUT | `/api/awards/{id}` | 修改奖项（不覆盖该奖项已有人员集合） |
| DELETE | `/api/awards/{id}` | 删除奖项（级联删除其人员集合） |
| GET | `/api/awards/{id}/participants` | 某奖项参与人员列表（号码 = 顺序，1 起始） |
| POST | `/api/awards/{id}/participants/import` | 批量导入某奖项名单 `{ text }`（多行文本：`姓名,手机号`） |
| POST | `/api/awards/{id}/participants` | 单个添加某奖项人员 `{ name, phone }` |
| DELETE | `/api/awards/{id}/participants/{number}` | 删除某奖项第 number 号（其余号码自动前移） |
| DELETE | `/api/awards/{id}/participants` | 清空某奖项名单 |
| POST | `/api/rounds/open` | **开启本轮**：为该奖项人员分配号码并广播 ASSIGN，`{ awardId }` |
| POST | `/api/rounds/draw` | **开始抽奖**：在该奖项名单内开奖，广播 DRAW_START、DRAW_RESULT，`{ awardId }` |
| GET | `/api/people` | 员工列表（`?keyword=` 姓名/部门模糊，可选） |
| POST | `/api/people` | 新增员工 `{ name, personType, department, openId, checkIn }` |
| PUT | `/api/people/{id}` | 编辑员工（人员类型 / 签到标识 / 中奖奖项可修正） |
| DELETE | `/api/people/{id}` | 删除员工 |
| POST | `/api/people/import` | 批量导入 `{ text }`（每行 `姓名,部门,openId`） |

3. 统一响应格式：`{ code, message, data }`，`code === 0` 为成功；登录态失效返回 HTTP 401。
4. WebSocket：端点 `/ws?token=xxx`（token 附在 URL 上），管理端登录成功后自动连接。

## WebSocket 消息协议（管理端 + 小程序端通用）

```json
{ "type": "ASSIGN | DRAW_START | DRAW_RESULT", "awardId": 1, "data": {} }
```

| type | 方向 | data 内容 | 触发时机 |
|------|------|-----------|---------|
| ASSIGN | 服务端 → 所有端 | `{ awardId, awardName, assignedCount }`（用户端点对点另含 `number`，即我的号码） | 「开启本轮」，后端分配号码后 |
| DRAW_START | 服务端 → 所有端 | `{ awardId, awardName }` | 「开始抽奖」，进入待开状态 |
| DRAW_RESULT | 服务端 → 所有端 | `{ awardId, awardName, winners: [{ number, name }] }` | 开奖完成 |
| PING | 客户端 → 服务端 | 无（服务端回 PONG 或忽略均可） | 每 25s 心跳 |

号码规则：**每个奖项名单内的导入顺序即号码**（该奖项第 1 个导入 = 1 号），三端统一按此展示。

## 验证步骤

1. `npm install && npm run dev` → 打开 http://localhost:5173 → 用 `admin / admin123` 登录（默认 mock 模式，右上角显示「模拟模式」）。
2. 控制台新建/编辑奖项（名称、中奖人数、奖品内容）→ 点奖项行的「人员配置」展开抽屉 → 粘贴名单（每行 `姓名,手机号`）或单个添加 → 选奖项 → 点「开启本轮（分配号码）」→ 状态变绿后点「开始抽奖」→ 约 2 秒后弹出**全屏大字滚动**中奖展示和结果弹窗（含奖品内容），即为成功。
3. 联调：`.env.development` 改 `VITE_USE_MOCK=false`，后端起在 8080（REST `/api` + WS `/ws`），刷新页面右上角变「已连接」，所有操作走真实接口、小程序端实时收到消息，即为成功。
