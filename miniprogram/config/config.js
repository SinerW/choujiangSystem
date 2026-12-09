// 全局配置
// 联调真实后端时：USE_MOCK 改为 false，并填入真实后端地址
// 注意：本地 http/ws 联调需在开发者工具「详情 → 本地设置」勾选「不校验合法域名」
module.exports = {
  USE_MOCK: true, // 离线演示开关：true = 本地模拟消息，可脱离后端演示
  BASE_URL: 'http://localhost:8080/api', // REST 前缀
  WS_URL: 'ws://localhost:8080/ws' // WebSocket 端点（token 会附在 URL 上）
}
