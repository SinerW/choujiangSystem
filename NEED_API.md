# NEED_API.md · 后端接口需求清单

> 「实时抽奖系统」前后端接口契约。前端已按本清单完成 mock 实现（`admin-web/src/utils/mock.js` 可作为返回结构参考），
> 后端（Spring Boot 2.7.x，端口 8080）按此实现后，前端把 mock 开关改为 false 即可无缝联调。
> 文中「管理端」= admin-web（Vue 3），「小程序端」= miniprogram（微信原生）。
>
> **合计：REST 18 个 + WebSocket 端点 1 个。**

## 1. 全局约定

- 统一响应格式：`{ code, message, data }`，`code === 0` 表示成功；失败时 `message` 会直接展示给用户，写清楚原因（如「该奖项参与名单为空」）。
- 鉴权：REST 请求头 `Authorization: Bearer <token>`；WebSocket 把 token 附在连接 URL 上 `/ws?token=xxx`。token 无效/过期返回 HTTP 401。
- **号码规则（三端统一）**：每个奖项名单内的顺序即号码（1 起始）；删除某号后其余号码自动前移。
- 同一人可出现在多个奖项（各奖项人员集合独立，前端不查重）。
- 抽奖只在该奖项**自己的名单内**进行（跨奖项互不相关）。

## 2. 数据模型（建议）

| 实体 | 字段 | 说明 |
|------|------|------|
| Award 奖项 | id, name, quota, prize | name=奖项名称，quota=中奖人数(≥1)，prize=奖品内容（选填） |
| Participant 人员 | name, phone | phone 选填；属于某个奖项（1 奖项 — N 人员） |
| Employee 员工 | id, name, personType, department, openId, checkIn, winAwardId | 全局员工池；personType 枚举 `employee`/`visitor`（默认 employee）；winAwardId=中奖奖项 FK（开奖后自动回填，管理端可手动修正） |
| Round 轮次（可选） | awardId, status, winners | status: idle/assigned/drawing/result；winners: `[{number, name}]` |

## 3. REST 接口清单

### 3.1 管理端（12 个）

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 1 | POST | `/api/auth/login` | `{ username, password }` | `{ token }` | 登录（唯一免 token 接口） |
| 2 | GET | `/api/awards` | — | `[{ id, name, quota, prize, participantCount }]` | 奖项列表（列表不含人员明细） |
| 3 | POST | `/api/awards` | `{ name, quota, prize }` | 新建的奖项 | 新建（人员集合初始为空） |
| 4 | PUT | `/api/awards/{id}` | `{ name, quota, prize }` | — | 编辑（不覆盖已有人员集合） |
| 5 | DELETE | `/api/awards/{id}` | — | — | 删除奖项（级联删除其人员集合） |
| 6 | GET | `/api/awards/{id}/participants` | — | `[{ name, phone }]` | 某奖项人员列表（数组顺序即号码） |
| 7 | POST | `/api/awards/{id}/participants/import` | `{ text }`（多行文本，每行`姓名,手机号`或仅姓名） | 导入人数 | 批量导入（前端已按行解析，后端需再解析或约定改传数组） |
| 8 | POST | `/api/awards/{id}/participants` | `{ name, phone }` | — | 单个添加（追加到末尾） |
| 9 | DELETE | `/api/awards/{id}/participants/{number}` | — | — | 删除第 number 号（其余号码自动前移） |
| 10 | DELETE | `/api/awards/{id}/participants` | — | — | 清空该奖项名单 |
| 11 | POST | `/api/rounds/open` | `{ awardId }` | — | **开启本轮**：为该奖项人员分配号码并广播 ASSIGN（业务结果走 WS，HTTP 仅表示受理；校验失败如名单为空返回非 0 code） |
| 12 | POST | `/api/rounds/draw` | `{ awardId }` | — | **开始抽奖**：广播 DRAW_START → 延迟 2~3 秒 → 广播 DRAW_RESULT（同样结果走 WS） |

### 3.2 小程序端（1 个）

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 13 | POST | `/api/auth/wx-login` | `{ code }` | `{ token, userId, nickname }` | wx.login 的 code 换 token；**模拟登录即可**（开发期不对 code 做 wx.qq.com 校验也能跑通） |

投票页（pages/vote）目前为业务占位骨架，暂不需要接口；业务定稿后在此文档追加。

### 3.3 员工管理（5 个，全局员工池，独立于奖项人员集合）

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 14 | GET | `/api/people` | —（`?keyword=` 姓名/部门模糊，可选） | `[{ id, name, personType, department, openId, checkIn, winAwardId }]` | 员工列表 |
| 15 | POST | `/api/people` | `{ name, personType, department, openId, checkIn }` | 新建的员工 | 新增（personType 默认 employee，checkIn 默认 false，winAwardId 由开奖回填） |
| 16 | PUT | `/api/people/{id}` | 同 15 | — | 编辑（签到标识 / 中奖奖项可手动修正） |
| 17 | DELETE | `/api/people/{id}` | — | — | 删除员工 |
| 18 | POST | `/api/people/import` | `{ text }`（每行`姓名,部门,openId`，后两项可省略） | 导入人数 | 批量导入 |

> `winAwardId`（中奖奖项）语义：员工中得的奖项 FK。**后端在 DRAW_RESULT 产生后按中奖人自动回填**（按姓名/号码匹配员工，同一奖项再次开奖时覆盖旧记录）；管理端也可手动修正。
>
> 员工二维码：当前由前端 `qrcode` 库本地生成（占位内容「绑定/签到链接 + openId」），无接口；若需微信原生小程序码（wxacode.getUnlimited），后端需另加接口（如 `GET /api/people/{id}/qrcode`），届时在此文档补充。

## 4. WebSocket 协议（关键）

- 端点：`ws://<host>:8080/ws?token=xxx`，握手时校验 token（`HandshakeInterceptor`），失败拒绝连接。
- 消息统一 JSON：`{ "type": "...", "awardId": 1, "data": {} }`。

| type | 方向 | data 内容 | 时机 |
|------|------|-----------|------|
| ASSIGN | 服务端 → 多端 | 管理端等广播版：`{ awardId, awardName, assignedCount }`；该奖项每个用户端点对点版：`{ awardId, awardName, number }` | 11 号接口受理后 |
| DRAW_START | 服务端 → 所有端 | `{ awardId, awardName }` | 12 号接口受理后立即 |
| DRAW_RESULT | 服务端 → 所有端 | `{ awardId, awardName, winners: [{ number, name }] }` | DRAW_START 后延迟 2~3 秒（制造开奖悬念） |
| PING | 客户端 → 服务端 | 无 | 每 25s 心跳；回 `{type:"PONG"}` 或忽略均可 |

### 后端实现要点

1. **11/12 号接口的 HTTP 响应不承载业务结果**，前端状态机全靠 WS 推送驱动；HTTP 只表示指令受理成功/失败。
2. ASSIGN 需区分广播版（管理端展示总数）与点对点版（用户端展示自己的号码），`winners[].number` 必须与点对点下发的 `number` 同一套编号。
3. 需维护在线连接表（token/userId → WebSocketSession），支持按人点对点推送与全局广播。
4. 消息为 JSON 字符串；乱序/断线由客户端重连兜底，服务端可不做补偿推送（如需补推「当前轮次状态」接口，另行追加）。
5. Spring Boot 侧建议：`spring-boot-starter-websocket` + `TextWebSocketHandler` + `HandshakeInterceptor`；中奖名单可先内存/落库均可。

## 5. 接口消费方映射（谁在用）

| 前端文件 | 消费内容 |
|----------|---------|
| `admin-web/src/views/Console.vue` | 2~12 号 REST + WS 的 ASSIGN / DRAW_START / DRAW_RESULT |
| `admin-web/src/views/Login.vue` | 1 号 POST /auth/login |
| `admin-web/src/views/People.vue` | 14~18 号 REST（员工管理） |
| `miniprogram/pages/login` | 13 号 POST /auth/wx-login |
| `miniprogram/pages/number` | WS 的 ASSIGN（显示我的号码）/ DRAW_START（呼吸待开）/ DRAW_RESULT（中奖高亮+振动） |

## 6. 建议实现顺序

1. **先通链路**：WS 端点 + 1 / 2 / 3 / 7 / 11 / 12 → 登录、建奖项、导入名单、跑通「开启→开奖」全流程。
2. **再补细节**：4 / 5 / 6 / 8 / 9 / 10（编辑删除、单个添加、按号码删除、清空）+ 14~18（员工管理）。
3. **最后**：13 号 wx-login。

## 7. 联调开关（后端就绪后前端切换）

| 项目 | 文件 | 改动 |
|------|------|------|
| 管理端 | `admin-web/.env.development` | `VITE_USE_MOCK=false`，重启 dev |
| 小程序端 | `miniprogram/config/config.js` | `USE_MOCK=false`，填真实 `BASE_URL` / `WS_URL`；开发者工具勾选「不校验合法域名」 |
