# NEED_API.md · 后端接口需求清单

> 「实时抽奖系统」前后端接口契约。前端已按本清单完成 mock 实现（`admin-web/src/utils/mock.js` 可作为返回结构参考），
> 后端（Spring Boot 2.7.x，端口 8080）按此实现后，前端把 mock 开关改为 false 即可无缝联调。
> 文中「管理端」= admin-web（Vue 3），「小程序端」= miniprogram（微信原生）。
>
> **合计：REST 33 个 + WebSocket 端点 1 个。**

## 1. 全局约定

- 统一响应格式：`{ code, message, data }`，`code === 0` 表示成功；失败时 `message` 会直接展示给用户，写清楚原因（如「该奖项参与名单为空」）。人员管理后端（PeopleApi.md）错误字段名为 `msg`，前端 request 层已做 `msg`/`message` 兼容。
- 鉴权：REST 请求头 `Authorization: Bearer <token>`；WebSocket 把 token 附在连接 URL 上 `/ws?token=xxx`。token 无效/过期返回 HTTP 401。
- **号码规则（三端统一）**：每个奖项名单内的顺序即号码（1 起始）；删除某号后其余号码自动前移。
- 同一人可出现在多个奖项（各奖项人员集合独立，前端不查重）。
- 抽奖只在该奖项**自己的名单内**进行（跨奖项互不相关）。

## 2. 数据模型（建议）

| 实体 | 字段 | 说明 |
|------|------|------|
| Award 奖项 | id, name, quota, prize | name=奖项名称，quota=中奖人数(≥1)，prize=奖品内容（选填） |
| Participant 人员 | name, phone | phone 选填；属于某个奖项（1 奖项 — N 人员） |
| People 人员 | id, peopleCode, peopleName, peopleType, peopleCom, peopleOpenId | 全局人员池；peopleType：0 员工 / 1 访客；peopleCom：0 研发部 / 1 商务部 / 2 财务部门 / 4 总经办（**没有 3**）；✅ 后端已提供（见 3.3，全 POST） |
| Round 轮次（可选） | awardId, status, winners | status: idle/assigned/drawing/result；winners: `[{number, name}]` |
| Activity 活动 | id, code, name, startTime, endTime, enabled, members | code=活动编码（可留空由后端按「ACT+年月日+序号」生成）；enabled=是否生效；members=活动人员集合（从员工池按员工 id 勾选复制） |
| Prize 奖品 | id, prizeCode, prizeName, prizeNum, enable, addTime, updateTime | prizeCode=奖品编码（唯一，不传由后端生成，前缀 PZ）；prizeNum=数量(≥0)；enable=是否启用（JSON 布尔，默认 true）；addTime/updateTime 后端维护前端只读；✅ 后端已提供（见 3.5，全 POST） |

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

### 3.3 人员管理（7 个，✅ 后端已就绪 · 全 POST · 基础路径 `/api/admin/people`）

> 契约来源：`D:\workdoc\产品设计\抽奖系统\后端接口\PeopleApi.md`。约定：**全部 POST**（参数不进 URL、PUT/DELETE 不经网关）；鉴权暂不校验；错误字段名为 `msg`；`peopleCom` 部门枚举没有 3。

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 14 | POST | `/api/admin/people` | `{ peopleCode?, peopleName, peopleType, peopleCom, peopleOpenId }` | 新建的 People（含 id） | 新增；peopleName 必填；peopleCode 可选——**不传由后端生成**（表单新增），传了则校验唯一并采用（批量导入场景） |
| 15 | POST | `/api/admin/people/list` | —（`?type=0` 只查员工 / `?type=1` 只查访客，可不传查全部） | `[{ ...People }]` | 人员列表（type 在 URL query 上） |
| 16 | POST | `/api/admin/people/{id}` | — | People | 人员详情 |
| 17 | POST | `/api/admin/people/code/{code}` | — | People | 按员工编码查询 |
| 18 | POST | `/api/admin/people/openid/{openid}` | — | People | 按 openId 查询（抽奖场景：登录态换人员信息） |
| 19 | POST | `/api/admin/people/{id}/update` | 任意部分字段（同 14） | 更新后的 People | 更新（只覆盖传入字段） |
| 20 | POST | `/api/admin/people/{id}/delete` | — | — | 删除人员 |

> People 表暂无 `checkIn`（签到标识）/ `winAwardId`（中奖奖项）字段：签到状态在「人员签到配置」页按活动维度展示（待活动/签到模块接口）；中奖回填待开奖模块后端补充后在此追加接口。
>
> 批量导入：后端暂无导入接口，前端解析文本后逐行调 14 号（每行「编码,姓名,类型,部门」，失败即中止并提示已完成条数）。
>
> 人员二维码：前端 `qrcode` 库本地生成（占位内容「绑定/签到链接 + openId」）；若需微信原生小程序码（wxacode.getUnlimited），后端需另加接口（如 `GET /api/people/{id}/qrcode`），届时在此文档补充。

### 3.4 活动管理（7 个，活动 1 — N 人员，人员从员工池勾选加入）

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 21 | GET | `/api/activities` | — | `[{ id, code, name, startTime, endTime, enabled, memberCount }]` | 活动列表（列表不含人员明细） |
| 22 | POST | `/api/activities` | `{ code, name, startTime, endTime, enabled }` | 新建的活动 | 新增；code 留空由后端生成；人员集合初始为空 |
| 23 | PUT | `/api/activities/{id}` | 同 22 | — | 编辑（不覆盖已配置的人员集合） |
| 24 | DELETE | `/api/activities/{id}` | — | — | 删除活动（级联删除其人员集合） |
| 25 | GET | `/api/activities/{id}/members` | — | `[{ id, name, personType, department, openId, checkIn }]` | 活动人员列表 |
| 26 | POST | `/api/activities/{id}/members` | `{ personIds: [员工 id] }` | 实际加入人数 | 批量添加（已在名单中的 id 自动跳过，不报错） |
| 27 | DELETE | `/api/activities/{id}/members/{personId}` | — | — | 移除活动成员（按员工 id） |

> 时间格式统一 `YYYY-MM-DD HH:mm:ss`；`enabled=false` 表示未生效（前端仅作展示标识）。
>
> 人员签到页（`admin-web/src/views/people/peopleSign.vue`）当前仅展示签到状态并出示签到二维码（前端 qrcode 本地生成，内容为占位签到链接「/checkin?activityId=xx&openId=xx」）；员工扫码后的**签到接口（如 `POST /api/activities/{id}/checkin { openId }`）待业务定稿后在此补充**。

### 3.5 奖品管理（6 个，✅ 后端已就绪 · 全 POST · 基础路径 `/api/admin/prize`）

> 契约来源：`D:\workdoc\产品设计\抽奖系统\后端接口\PrizeApi.md`。约定：**全部 POST**（参数不进 URL、PUT/DELETE 不经网关）；鉴权暂不校验；错误字段名为 `msg`；`enable` 为 JSON 布尔值（非 0/1）；时间字段 ISO 格式带 `T`（前端展示自行处理）。

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 28 | POST | `/api/admin/prize` | `{ prizeName, prizeNum, enable }` | 新建的 Prize（含 id、生成的编码） | 新增；prizeName 必填；**prizeCode 不传由后端生成**（前缀 PZ），传了则校验唯一并采用；enable 不传默认 true |
| 29 | POST | `/api/admin/prize/list` | —（`?enable=true` 只查启用 / `?enable=false` 只查停用，可不传查全部） | `[{ ...Prize }]` | 奖品列表（enable 在 URL query 上，按 id 倒序） |
| 30 | POST | `/api/admin/prize/{id}` | — | Prize | 奖品详情 |
| 31 | POST | `/api/admin/prize/code/{code}` | — | Prize | 按奖品编码查询 |
| 32 | POST | `/api/admin/prize/{id}/update` | 任意部分字段（同 28） | 更新后的 Prize | 更新（只覆盖传入字段；addTime 不可改，updateTime 后端自动刷新） |
| 33 | POST | `/api/admin/prize/{id}/delete` | — | — | 删除奖品 |

> 奖品（Prize）与奖项（Award，其 `prize` 字段目前为文本）的关系待业务定稿：是「奖项引用奖品」还是保持文本，确定后在此追加关联字段/接口；抽中扣减库存同理。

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
| `admin-web/src/views/people/people.vue` | 14~20 号 REST（人员管理，✅ 后端已就绪） |
| `admin-web/src/views/activity/index.vue` | 21~27 号 REST（活动管理，人员从 15 号人员池勾选） |
| `admin-web/src/views/people/peopleSign.vue` | 21 号（活动下拉）+ 25 号（该活动人员列表）+ 前端本地生成签到二维码 |
| `admin-web/src/views/prize/index.vue` | 28~33 号 REST（奖品管理，✅ 后端已就绪） |
| `miniprogram/pages/login` | 13 号 POST /auth/wx-login |
| `miniprogram/pages/number` | WS 的 ASSIGN（显示我的号码）/ DRAW_START（呼吸待开）/ DRAW_RESULT（中奖高亮+振动） |

## 6. 建议实现顺序

1. **先通链路**：WS 端点 + 1 / 2 / 3 / 7 / 11 / 12 → 登录、建奖项、导入名单、跑通「开启→开奖」全流程。
2. **再补细节**：4 / 5 / 6 / 8 / 9 / 10（编辑删除、单个添加、按号码删除、清空）+ 14~20（人员管理，✅ 后端已提供）+ 21~27（活动管理）+ 28~33（奖品管理，✅ 后端已提供）。
3. **最后**：13 号 wx-login。

## 7. 联调开关（后端就绪后前端切换）

| 项目 | 文件 | 改动 |
|------|------|------|
| 管理端 | `admin-web/.env.development` | `VITE_USE_MOCK=false`，重启 dev |
| 小程序端 | `miniprogram/config/config.js` | `USE_MOCK=false`，填真实 `BASE_URL` / `WS_URL`；开发者工具勾选「不校验合法域名」 |
