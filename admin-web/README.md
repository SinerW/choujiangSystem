# 实时抽奖系统 · Web 管理端

Vue 3 + Vite + Element Plus。管理员专用，做三件事：**配置奖项和抽奖人员**、**管理活动与活动人员**、**控制开始抽奖**。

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
    ├── App.vue               # 全局布局：渐变侧边栏（可折叠菜单）+ 头部（页面标题/WS 状态/用户下拉退出）
    ├── router/index.js       # 首页 / 登录 / 控制台 / 员工管理 / 活动管理 路由 + 登录守卫
    ├── api/index.js          # REST 接口层（mock/真实 双实现）
    ├── utils/
    │   ├── request.js        # axios 封装（token、code/data 统一处理）
    │   ├── ws.js             # WebSocket 封装（token 握手/心跳/重连/按 type 分发）
    │   └── mock.js           # ⚠️ 本地模拟数据与模拟 WS（离线演示用）
    └── views/
        ├── login.vue         # 登录页（mock 账号 admin/admin123）
        ├── home.vue          # 首页：模块入口卡片（点击右侧卡片进入各模块）
        ├── lottery/
        │   └── console.vue   # 抽奖配置（菜单：活动配置>抽奖配置）：奖项配置（含人员配置抽屉）/ 抽奖控制
        ├── people/
        │   ├── people.vue     # 人员管理（✅ 已对接 /api/admin/people，全 POST）：编码/姓名/类型/部门/openId
        │   └── peopleSign.vue # 人员签到配置（菜单：活动配置>人员签到配置）：选活动 → 签到列表 + 二维码弹窗
        ├── activity/
        │   └── index.vue     # 活动管理：活动列表 + 编辑抽屉 + 配置人员抽屉（员工池勾选）
        └── prize/
            └── index.vue     # 奖品管理（✅ 已对接 /api/admin/prize，全 POST）：编码/名称/数量/启用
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
| POST | `/api/admin/people` | 新增人员 `{ peopleCode, peopleName, peopleType, peopleCom, peopleOpenId }` |
| POST | `/api/admin/people/list` | 人员列表 `?type=0员工/1访客/2老板`（可省略查全部） |
| POST | `/api/admin/people/{id}` | 人员详情 |
| POST | `/api/admin/people/code/{code}` | 按员工编码查询 |
| POST | `/api/admin/people/openid/{openid}` | 按 openId 查询 |
| POST | `/api/admin/people/{id}/update` | 更新人员（部分更新，只覆盖传入字段） |
| POST | `/api/admin/people/{id}/delete` | 删除人员 |
| GET | `/api/activities` | 活动列表（含 `memberCount`） |
| POST | `/api/activities` | 新增活动 `{ code, name, startTime, endTime, enabled }`，code 留空自动生成 |
| PUT | `/api/activities/{id}` | 编辑活动（不覆盖已配置的人员集合） |
| DELETE | `/api/activities/{id}` | 删除活动（级联删除其人员集合） |
| GET | `/api/activities/{id}/members` | 活动人员列表 |
| POST | `/api/activities/{id}/members` | 批量添加活动人员 `{ personIds: [员工 id] }` |
| DELETE | `/api/activities/{id}/members/{personId}` | 移除活动人员（按员工 id） |
| POST | `/api/admin/prize` | 新增奖品 `{ prizeName, prizeNum, enable }`，编码留空后端生成 |
| POST | `/api/admin/prize/list` | 奖品列表 `?enable=true/false`（可省略查全部） |
| POST | `/api/admin/prize/{id}` | 奖品详情 |
| POST | `/api/admin/prize/code/{code}` | 按奖品编码查询 |
| POST | `/api/admin/prize/{id}/update` | 更新奖品（部分更新，只覆盖传入字段） |
| POST | `/api/admin/prize/{id}/delete` | 删除奖品 |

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
