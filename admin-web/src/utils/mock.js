/**
 * ⚠️ 本地模拟数据与模拟 WebSocket（仅离线演示用）
 * 生效条件：VITE_USE_MOCK=true，或真实 WebSocket 连续失败 2 次自动降级
 * 联调真实后端后本文件不再参与，可整体保留作为接口契约参考
 *
 * 业务接口均已接真实后端：mock 仅保留登录（mockLogin）与模拟 WebSocket（MockWs，utils/ws.js 降级用）；
 * 原 /awards、/rounds 奖项 mock 契约已随控制台改版（lottery/console.vue 改走「抽奖活动 activityType=2
 * + un_activity_people 名单」真实模型）整体删除，开启抽奖 / 开奖待后端契约定稿后另起新接口
 */

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 模拟 WebSocket：与真实 WsClient 相同接口（on/off/send/close），
 * 额外提供 simulate(type, data) 在本地模拟服务器推送
 */
export class MockWs {
  constructor() {
    this.handlers = {}
    this.readyState = 1 // 伪装为已连接
  }

  connect() {
    console.warn('[MockWS] 当前为本地模拟模式，所有消息由本地模拟产生')
    setTimeout(() => this._emit('_open', { mock: true }), 300)
  }

  on(type, fn) {
    (this.handlers[type] = this.handlers[type] || []).push(fn)
  }

  off(type, fn) {
    const list = this.handlers[type] || []
    const i = list.indexOf(fn)
    if (i > -1) list.splice(i, 1)
  }

  send() { /* mock 模式无上行消息 */ }

  close() {
    this.readyState = 3
  }

  /** 模拟服务器推送一条消息（mock 接口实现会调用） */
  simulate(type, data) {
    this._emit(type, data)
  }

  _emit(type, data) {
    (this.handlers[type] || []).slice().forEach((fn) => fn(data, { type, data }))
  }
}

// ==================== mock 接口实现（与 src/api/index.js 一一对应） ====================

export async function mockLogin({ username, password }) {
  await delay(400)
  if (username === 'admin' && password === 'admin123') {
    return { token: 'mock-token-' + Date.now(), username }
  }
  throw new Error('账号或密码错误（mock 账号：admin / admin123）')
}

// 人员管理（People）✅ 已接真实后端，mock 已整体移除（真实实现见 api/index.js 人员管理段，导入解析见 utils/peopleEnums.js）

// 活动管理（Activity）与活动人员关联（UnActivityPeople）✅ 已接真实后端，mock 已整体移除
// （真实实现见 api/index.js 活动管理 / 活动人员关联段；关联记录只存编码，姓名/部门/openId 由页面拿人员列表按 peopleCode 拼接）

// 奖品管理（Prize）与抽奖因子（PrizeFactor）✅ 已接真实后端，mock 已整体移除（真实实现见 api/index.js 对应段）

// 问卷题目（UnActivityProblem）✅ 已接真实后端，mock 已整体移除
// （真实实现见 api/index.js 问卷题目段；problemNum 为选项配置长文本、语义以业务为准，题目编码 problemCode 页面不展示）

// 奖项/轮次（Award/Round）原 /awards、/rounds mock 契约已随控制台改版整体删除：
// 抽奖活动即 activity 表 activityType=2，名单走 un_activity_people；开启抽奖/开奖待后端契约定稿后另起新接口
