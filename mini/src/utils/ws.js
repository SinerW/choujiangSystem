/**
 * WebSocket 连接工具（NEED_API.md 第 4 节协议）
 * 端点：ws(s)://<host>/ws?token=xxx（token 为 13 号 wx-login 返回体里的 token，openid.js 的 fetchWsToken 负责取得；
 * 地址从 VITE_API_BASE_URL 推导：http→ws / https→wss）
 * 消息统一 JSON：{ type, data }；客户端每 25s 发 PING 心跳（服务端回 PONG 或忽略均可）；
 * 异常断线自动重连（最多 5 次，仍失败回调 onClose(true) 交给页面提示重试）
 */
import { fetchWsToken } from './openid'

const HEARTBEAT_INTERVAL = 25000
const RECONNECT_DELAY = 3000
const MAX_RECONNECT = 5

let socketTask = null
let heartbeatTimer = null
let reconnectTimer = null
let reconnectCount = 0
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
      // 异常断线：自动重连，超过上限交给页面提示
      if (reconnectCount >= MAX_RECONNECT) {
        handlers.onClose && handlers.onClose(true)
        return
      }
      reconnectCount++
      reconnectTimer = setTimeout(() => doConnect(activeHandlers || handlers), RECONNECT_DELAY)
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
