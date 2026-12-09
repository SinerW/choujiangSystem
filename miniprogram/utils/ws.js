/**
 * 小程序 WebSocket 封装（wx.connectSocket）
 *
 * - 握手：token 以查询参数附在连接 URL 上（与后端约定：WS_URL?token=xxx）
 * - 心跳：每 25s 上报一次 { type: 'PING' }
 * - 断线重连：自动重试（3s / 6s / ... 最长 15s）；
 *   连续失败 2 次 → 自动降级为本地模拟模式（离线演示）
 * - 分发：按消息体 { type, data } 的 type 分发（ASSIGN | DRAW_START | DRAW_RESULT），
 *   页面通过 ws.on(type, fn) 订阅、ws.off(type, fn) 取消（onUnload/onUnload 时成对调用）
 *
 * 消息协议与 Web 管理端一致：{ type: ASSIGN | DRAW_START | DRAW_RESULT, awardId, data }
 *
 * 业务占位，后续在此扩展：如需上行消息（目前用户端只收不发，无需扩展）
 */
const config = require('../config/config')

let task = null            // 当前 SocketTask
let handlers = {}          // { type: [fn, ...] } 消息分发注册表
let retry = 0              // 重连计数
let heartbeatTimer = null  // 心跳定时器
let manualClosed = false   // 手动关闭则不再重连
let mockMode = config.USE_MOCK // 当前是否为模拟模式

/** 建立 WebSocket 连接（app.onLaunch / 登录成功后调用；重复调用幂等） */
function connect() {
  manualClosed = false
  if (mockMode) {
    // 模拟模式：不发起真实连接，直接通知页面「已就绪」
    setTimeout(function () { emit('_open', { mock: true }) }, 200)
    return
  }
  if (task) return // 已在连接/已连接，避免重复建连
  const token = wx.getStorageSync('token') || ''
  task = wx.connectSocket({
    url: config.WS_URL + '?token=' + encodeURIComponent(token)
  })
  task.onOpen(function () {
    retry = 0
    startHeartbeat()
    emit('_open', { mock: false })
  })
  task.onMessage(function (res) {
    let msg = null
    try { msg = JSON.parse(res.data) } catch (e) { return }
    if (msg && msg.type) emit(msg.type, msg.data, msg)
  })
  task.onClose(function () {
    task = null
    stopHeartbeat()
    if (!manualClosed) scheduleReconnect()
  })
  task.onError(function () { /* 错误统一由 onClose 兜底 */ })
}

function scheduleReconnect() {
  retry++
  // 真实连接失败 → 降级为本地模拟模式，保证离线也能演示完整流程
  if (retry >= 2 && !config.USE_MOCK) {
    console.warn('[ws] 真实连接失败，自动降级为本地模拟模式（检查后端 /ws 是否可用）')
    mockMode = true
    setTimeout(function () { emit('_open', { mock: true }) }, 200)
    return
  }
  const wait = Math.min(3000 * retry, 15000)
  setTimeout(function () {
    if (!manualClosed) connect()
  }, wait)
}

function startHeartbeat() {
  stopHeartbeat()
  heartbeatTimer = setInterval(function () {
    send({ type: 'PING' })
  }, 25000)
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

/** 订阅消息：type 为消息类型或内部事件 '_open' */
function on(type, fn) {
  (handlers[type] = handlers[type] || []).push(fn)
}

/** 取消订阅（页面卸载时必须成对调用，避免重复回调） */
function off(type, fn) {
  const list = handlers[type] || []
  const i = list.indexOf(fn)
  if (i > -1) list.splice(i, 1)
}

function emit(type, data, msg) {
  (handlers[type] || []).slice().forEach(function (fn) { fn(data, msg) })
}

/** 上行消息（心跳 / 业务占位） */
function send(obj) {
  if (mockMode || !task) return
  task.send({ data: JSON.stringify(obj) })
}

/** 手动关闭（退出登录时调用） */
function close() {
  manualClosed = true
  stopHeartbeat()
  if (task) {
    task.close({ code: 1000 })
    task = null
  }
}

// ============ 本地模拟：仅演示用，模拟服务器推送消息（联调后可忽略） ============

/**
 * 模拟收到一条服务器消息（页面「演示控制」按钮调用）
 * 示例：ws.mockEmit('ASSIGN', { awardId: 1, awardName: '一等奖', number: 8 })
 */
function mockEmit(type, data) {
  emit(type, data, { type: type, data: data })
}

function isMock() {
  return mockMode
}

module.exports = {
  connect: connect,
  close: close,
  send: send,
  on: on,
  off: off,
  isMock: isMock,
  mockEmit: mockEmit
}
