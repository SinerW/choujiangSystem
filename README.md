# 实时抽奖系统

两个独立前端项目 + 已定后端（Spring Boot 2.7.x，REST 前缀 `/api`，WebSocket 统一消息协议）：

| 项目 | 目录 | 技术栈 | 用途 |
|------|------|--------|------|
| Web 管理端 | `admin-web/` | Vue 3 + Vite + Element Plus | 配置奖项/人员、控制开始抽奖 |
| 小程序用户端 | `miniprogram/` | 微信原生小程序 | 投票（占位）、查看我的号码与开奖结果 |

两端默认 **mock 离线演示模式**（不依赖后端可完整跑通交互），联调时各自改为真实地址，详见各自 README。

**后端接口契约的唯一权威文档：[`NEED_API.md`](./NEED_API.md)**（REST 13 个 + WS 1 个端点，含实现要点与建议顺序）。

## WebSocket 统一消息协议

连接：`ws://<host>:8080/ws?token=xxx`（token 附在 URL 上）

```json
{ "type": "ASSIGN | DRAW_START | DRAW_RESULT", "awardId": 1, "data": {} }
```

| type | data 内容 | 触发时机 |
|------|-----------|---------|
| ASSIGN | `{ awardId, awardName, assignedCount }`，用户端点对点另含 `number`（我的号码） | 管理端「开启本轮」，后端分配号码后广播 |
| DRAW_START | `{ awardId, awardName }` | 管理端「开始抽奖」，进入待开状态 |
| DRAW_RESULT | `{ awardId, awardName, winners: [{ number, name }] }` | 开奖完成 |
| PING | 无 | 客户端每 25s 心跳，服务端回 PONG 或忽略均可 |

**号码规则（三端统一）**：每个奖项名单内的导入顺序即号码（该奖项第 1 个导入 = 1 号）。每个奖项独立拥有自己的参与人员集合。

## REST 接口清单

管理端（见 `admin-web/src/api/index.js` 注释）：登录、奖项 CRUD（名称 / 中奖人数 / 奖品内容）、按奖项配置参与人员（批量导入 / 单个添加 / 删除 / 清空）、`rounds/open`、`rounds/draw`、员工管理（姓名 / 部门 / openId / 签到标识 / 中奖奖项）。
小程序端：`POST /api/auth/wx-login`（code 换 token 模拟登录）。

统一响应格式：`{ code, message, data }`，`code === 0` 为成功。
