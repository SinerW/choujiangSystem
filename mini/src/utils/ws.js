/**
 * WebSocket 连接工具（NEED_API.md 第 4 节协议；契约来源 choujiangDemo/docs/WebSocketPrompt.md）
 * 端点：ws(s)://<host>/ws?token=xxx（token 为 13 号 wx-login 返回体里的 token，openid.js 的 fetchWsToken 负责取得；
 * 地址从 VITE_API_BASE_URL 推导：http→ws / https→wss）
 * 消息统一 JSON：{ type, awardId, data }；客户端每 25s 发 PING 心跳（服务端回 PONG 或忽略均可）；
 * 异常断线指数退避自动重连（2s 起、每次 ×2、上限 30s，最多 5 次，仍失败回调 onClose(true) 交给页面提示重试）；
 * token 自愈（WebSocketPrompt.md 第 3/5 节）：token 有效期 12h 且后端重启后内存态全失效，
 * 连续 2 次连接失败视为 token 失效——清本地缓存，下一次重连由 fetchWsToken 重新 wx.login 换新 token
 */
import { fetchWsToken } from './openid'
import { removeToken } from './auth'

const HEARTBEAT_INTERVAL = 25000
const RECONNECT_DELAY_BASE = 2000 // 指数退避起点（2s 起、每次 ×2、上限 30s）
const RECONNECT_DELAY_MAX = 30000
const MAX_RECONNECT = 5
const TOKEN_FAIL_THRESHOLD = 2 // 连续连接失败达此次数，视为 token 失效清缓存强制重登

let socketTask = null
let heartbeatTimer = null
let reconnectTimer = null
let reconnectCount = 0
let reconnectDelay = RECONNECT_DELAY_BASE
let failCount = 0 // 连续连接失败计数（token 自愈依据，连接成功即清零）
let closedByUser = false // 主动关闭标记：onUnload 关连接不触发自动重连
let activeHandlers = null // 最近一次连接的回调集（自动重连时复用）

/** 由 REST 基地址推导 WS 地址：去掉结尾斜杠与 /api 后缀（若有），http→ws / https→wss，拼 /ws 端点 */
function buildWsUrl(token) {
  const base = (import.meta.env.VITE_API_BASE_URL || '')
    .replace(/\/+$/, '')
    .replace(/\/api$/, '')
  return `${base.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(token)}`
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

function startHeartbeat() {
  stopHeartbeat()
  heartbeatTimer = setInterval(() => {
    if (socketTask) socketTask.send({ data: JSON.stringify({ type: 'PING' }), fail: () => {} })
  }, HEARTBEAT_INTERVAL)
}

/** 清理当前连接与计时器（重连/主动关闭前调用） */
function detachCurrent() {
  stopHeartbeat()
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (socketTask) {
    try {
      socketTask.close({})
    } catch (e) {
      /* 连接已断开时 close 可能报错，忽略 */
    }
    socketTask = null
  }
}

/**
 * 建立 WS 连接（重复调用会先静默断开旧连接）
 * @param {Object} handlers { onOpen, onMessage, onClose }
 *   - onOpen：连接建立（自动重连成功也会触发）
 *   - onMessage(body)：收到解析后的 JSON 消息（PONG 心跳回包已过滤）
 *   - onClose(giveUp)：giveUp=true 表示重连次数用尽或无 token，页面据此展示重试入口
 */
export function connectWs(handlers = {}) {
  closedByUser = false
  activeHandlers = handlers
  // 手动重连（页面重试按钮 / 重新进页）视作全新开始：清空退避与失败计数
  reconnectCount = 0
  failCount = 0
  reconnectDelay = RECONNECT_DELAY_BASE
  doConnect(handlers)
}

function doConnect(handlers) {
  detachCurrent()
  fetchWsToken().then((token) => {
    if (!token) {
      // 拿不到握手 token（登录失败）：不重连，直接回调让页面提示
      handlers.onClose && handlers.onClose(true)
      return
    }
    socketTask = uni.connectSocket({ url: buildWsUrl(token), complete: () => {} })
    socketTask.onOpen(() => {
      reconnectCount = 0
      failCount = 0
      reconnectDelay = RECONNECT_DELAY_BASE
      startHeartbeat()
      handlers.onOpen && handlers.onOpen()
    })
    socketTask.onMessage((res) => {
      let body = null
      try {
        body = JSON.parse(res.data)
      } catch (e) {
        return // 非 JSON 消息忽略
      }
      if (body && body.type === 'PONG') return
      handlers.onMessage && handlers.onMessage(body)
    })
    socketTask.onClose(() => {
      stopHeartbeat()
      socketTask = null
      if (closedByUser) return
      // 异常断线：指数退避自动重连；连续失败达阈值清 token 缓存（大概率后端重启/过期，
      // 下次 doConnect 由 fetchWsToken 重新登录换新 token 实现自愈）；超过重连上限交给页面提示
      reconnectCount++
      failCount++
      if (failCount >= TOKEN_FAIL_THRESHOLD) removeToken()
      if (reconnectCount >= MAX_RECONNECT) {
        handlers.onClose && handlers.onClose(true)
        return
      }
      reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_DELAY_MAX)
      reconnectTimer = setTimeout(() => doConnect(activeHandlers || handlers), reconnectDelay)
    })
    socketTask.onError(() => {
      // onError 后通常紧跟 onClose，断线重连统一在 onClose 处理，这里不重复动作
    })
  })
}

/** 主动断开（页面 onUnload 调用）：置用户关闭标记，不再自动重连 */
export function closeWs() {
  closedByUser = true
  detachCurrent()
  activeHandlers = null
}
