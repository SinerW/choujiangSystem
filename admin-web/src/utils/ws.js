/**
 * WebSocket 统一封装（管理端）
 *
 * - 握手：token 以查询参数附在连接 URL 上（与后端约定：ws://host/ws?token=xxx）
 * - 心跳：每 25s 上报一次 { type: 'PING' }，防止连接被网关闲置断开
 * - 断线重连：自动重试（3s / 6s / ... 最长 15s）；
 *   连续失败 2 次 → 自动降级为本地模拟模式（离线演示，见 utils/mock.js 的 MockWs）
 * - 分发：按消息体 { type, data } 的 type 分发到注册的处理器
 *   消息协议：{ type: ASSIGN | DRAW_START | DRAW_RESULT, awardId, data }
 *
 * 业务占位，后续在此扩展：如需上行消息（目前管理员操作走 REST，无需扩展）
 */
import { MockWs } from './mock'

// 离线演示开关：.env.development 中 VITE_USE_MOCK=true 时不连真实后端
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

// 开发环境走 vite 代理（见 vite.config.js），生产环境同域部署
const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

let ws = null              // 当前实例（真实 WebSocket 或 MockWs）
let handlers = {}          // { type: [fn, ...] } 消息分发注册表
let retry = 0              // 重连计数
let heartbeatTimer = null  // 心跳定时器
let manualClosed = false   // 手动关闭则不再重连
let mockMode = USE_MOCK    // 当前是否为模拟模式

/** 建立 WebSocket 连接（登录成功后调用；重复调用幂等） */
export function connectWs() {
  manualClosed = false
  if (mockMode) {
    ws = new MockWs()
    ws.connect()
    return
  }
  realConnect()
}

function realConnect() {
  const token = sessionStorage.getItem('token') || ''
  try {
    ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`)
  } catch (e) {
    scheduleReconnect()
    return
  }
  ws.onopen = () => {
    retry = 0
    startHeartbeat()
    emit('_open', { mock: false })
  }
  ws.onmessage = dispatch
  ws.onclose = () => {
    stopHeartbeat()
    if (!manualClosed) scheduleReconnect()
  }
  ws.onerror = () => { /* 错误统一由 onclose 兜底 */ }
}

function scheduleReconnect() {
  retry++
  // 连不上 → 降级为本地模拟模式，保证离线也能演示完整流程
  if (retry >= 2 && !USE_MOCK) {
    console.warn('[WS] 真实连接失败，自动降级为本地模拟模式（检查后端 /ws 是否可用）')
    mockMode = true
    ws = new MockWs()
    ws.connect()
    return
  }
  const wait = Math.min(3000 * retry, 15000)
  setTimeout(() => {
    if (!manualClosed) realConnect()
  }, wait)
}

function startHeartbeat() {
  stopHeartbeat()
  heartbeatTimer = setInterval(() => sendWs({ type: 'PING' }), 25000)
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

/** 解析服务端消息并按 type 分发 */
function dispatch(event) {
  let msg
  try {
    msg = JSON.parse(event.data)
  } catch (e) {
    return
  }
  if (msg && msg.type) {
    emit(msg.type, msg.data, msg)
  }
}

function emit(type, data, msg) {
  (handlers[type] || []).slice().forEach((fn) => fn(data, msg))
}

/** 订阅消息：type 为消息类型或内部事件 '_open' */
export function onWs(type, fn) {
  (handlers[type] = handlers[type] || []).push(fn)
}

/** 取消订阅（页面卸载时必须成对调用，避免重复回调） */
export function offWs(type, fn) {
  const list = handlers[type] || []
  const i = list.indexOf(fn)
  if (i > -1) list.splice(i, 1)
}

/** 上行消息（心跳 / 业务占位） */
export function sendWs(obj) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj))
  }
}

/** 手动关闭（退出登录时调用） */
export function closeWs() {
  manualClosed = true
  stopHeartbeat()
  if (ws) ws.close()
}

export function isMock() {
  return mockMode
}

export function getWs() {
  return ws
}
