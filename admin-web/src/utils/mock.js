/**
 * ⚠️ 本地模拟数据与模拟 WebSocket（仅离线演示用）
 * 生效条件：VITE_USE_MOCK=true，或真实 WebSocket 连续失败 2 次自动降级
 * 联调真实后端后本文件不再参与，可整体保留作为接口契约参考
 *
 * 数据模型：每个奖项独立拥有自己的参与人员集合（奖项 1 — N 人员）
 * 业务占位，后续在此扩展：mock 数据结构即接口契约，后端按此实现即可
 */

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

import { peopleComLabel } from './peopleEnums'

// ⚠️ 假数据：奖项列表（quota=中奖人数，prize=奖品内容，participants=该奖项的参与人员集合）
let awards = [
  {
    id: 1,
    name: '一等奖',
    quota: 1,
    prize: 'iPhone 一部',
    participants: [
      { name: '张三', phone: '13800000001' },
      { name: '李四', phone: '13800000002' },
      { name: '王五', phone: '13800000003' },
      { name: '赵六', phone: '13800000004' },
      { name: '钱七', phone: '13800000005' }
    ]
  },
  {
    id: 2,
    name: '二等奖',
    quota: 2,
    prize: '空气炸锅',
    participants: [
      { name: '孙八', phone: '13800000006' },
      { name: '周九', phone: '13800000007' },
      { name: '吴十', phone: '13800000008' },
      { name: '郑一', phone: '13800000009' }
    ]
  },
  {
    id: 3,
    name: '三等奖',
    quota: 5,
    prize: '保温杯',
    participants: [
      { name: '刘二', phone: '13800000010' },
      { name: '陈九', phone: '13800000011' },
      { name: '杨五', phone: '13800000012' },
      { name: '朱六', phone: '13800000013' },
      { name: '胡七', phone: '13800000014' },
      { name: '林八', phone: '13800000015' }
    ]
  }
]
let nextAwardId = 4

function findAward(awardId) {
  const award = awards.find((a) => a.id === awardId)
  if (!award) throw new Error('奖项不存在')
  return award
}

/** 解析多行文本名单：每行「姓名,手机号」或仅姓名，自动跳过 CSV 表头与空行 */
function parseParticipants(text) {
  return String(text)
    .replace(/^﻿/, '') // 去掉 CSV 的 BOM 头
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[,，\t]/)
      return { name: (parts[0] || '').trim(), phone: (parts[1] || '').trim() }
    })
    .filter((p) => p.name && p.name !== '姓名')
}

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

export async function mockGetAwards() {
  await delay(200)
  // 列表不返回 participants 明细（抽屉里单独拉），只带人数
  return awards.map((a) => ({
    id: a.id,
    name: a.name,
    quota: a.quota,
    prize: a.prize,
    participantCount: a.participants.length
  }))
}

export async function mockSaveAward({ id, name, quota, prize }) {
  await delay(200)
  if (!name || !name.trim()) throw new Error('奖项名称必填')
  if (!quota || quota < 1) throw new Error('中奖人数须 ≥ 1')
  const data = { name: name.trim(), quota, prize: (prize || '').trim() }
  if (id) {
    const target = findAward(id)
    // 编辑时不覆盖已有人员集合
    Object.assign(target, data)
    return { ...data, id: target.id }
  }
  const created = { id: nextAwardId++, ...data, participants: [] }
  awards.push(created)
  return { ...data, id: created.id }
}

export async function mockDeleteAward(id) {
  await delay(200)
  awards = awards.filter((a) => a.id !== id)
}

// ==================== 按奖项配置参与人员 ====================

export async function mockGetAwardParticipants(awardId) {
  await delay(200)
  // 号码 = 数组顺序（1 开始），返回前做深拷贝
  return findAward(awardId).participants.map((p) => ({ ...p }))
}

export async function mockImportAwardParticipants(awardId, text) {
  await delay(300)
  const list = parseParticipants(text)
  if (list.length === 0) throw new Error('未解析到有效名单（每行「姓名,手机号」或仅姓名）')
  findAward(awardId).participants.push(...list)
  return list.length
}

export async function mockAddAwardParticipant(awardId, { name, phone }) {
  await delay(200)
  if (!name || !name.trim()) throw new Error('姓名必填')
  findAward(awardId).participants.push({ name: name.trim(), phone: (phone || '').trim() })
}

export async function mockRemoveAwardParticipant(awardId, number) {
  await delay(200)
  // number 为 1 起始的顺序号；删除后其余人员号码自动前移（顺序即号码）
  const participants = findAward(awardId).participants
  if (number < 1 || number > participants.length) throw new Error('号码不存在')
  participants.splice(number - 1, 1)
}

export async function mockClearAwardParticipants(awardId) {
  await delay(200)
  findAward(awardId).participants = []
}

// 人员管理（People）✅ 已接真实后端，mock 已整体移除（真实实现见 api/index.js 人员管理段，导入解析见 utils/peopleEnums.js）

// ==================== 活动管理（活动 1 — N 人员，人员从员工池勾选加入） ====================
// ⚠️ 假数据：活动列表（业务占位，待活动管理接口完成后替换）
// Activity 字段：code=活动编码 / name=活动名称 / startTime / endTime / enabled=是否生效
// members=活动人员集合（从人员池按 id 复制 { id, name, personType, department, openId, checkIn }）

/** 员工池人员 → 活动成员（映射为活动人员契约字段；checkIn 待签到模块支持，默认未签到） */
function toMember(p) {
  return {
    id: p.id,
    name: p.peopleName,
    personType: p.peopleType === 1 ? 'visitor' : 'employee',
    department: peopleComLabel(p.peopleCom),
    openId: p.peopleOpenId,
    checkIn: false
  }
}

function findActivity(activityId) {
  const activity = activities.find((a) => a.id === activityId)
  if (!activity) throw new Error('活动不存在')
  return activity
}

let activities = [
  {
    id: 1,
    code: 'ACT20261220',
    name: '12月员工年会抽奖',
    startTime: '2026-12-20 18:00:00',
    endTime: '2026-12-20 21:00:00',
    enabled: true,
    // ⚠️ 假数据：活动成员为演示占位（人员管理已走真实后端，此处成员与人员池 mock 解耦）
    members: [
      { id: 1, name: '张三', personType: 'employee', department: '研发部', openId: 'mock-openid-zhangsan', checkIn: false },
      { id: 2, name: '李四', personType: 'employee', department: '研发部', openId: 'mock-openid-lisi', checkIn: false },
      { id: 4, name: '赵六', personType: 'employee', department: '财务部门', openId: 'mock-openid-zhaoliu', checkIn: false }
    ]
  },
  {
    id: 2,
    code: 'ACT20270101',
    name: '元旦迎新抽奖',
    startTime: '2027-01-01 10:00:00',
    endTime: '2027-01-01 12:00:00',
    enabled: false,
    members: []
  }
]
let nextActivityId = 3

/** 紧凑日期串（活动编码自动生成用） */
function dateCompact(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

export async function mockGetActivities() {
  await delay(200)
  // 列表不返回 members 明细（配置人员抽屉里单独拉），只带人数
  return activities.map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    startTime: a.startTime,
    endTime: a.endTime,
    enabled: a.enabled,
    memberCount: a.members.length
  }))
}

export async function mockSaveActivity({ id, code, name, startTime, endTime, enabled }) {
  await delay(200)
  if (!name || !name.trim()) throw new Error('活动名称必填')
  if (startTime && endTime && startTime >= endTime) throw new Error('结束时间须晚于开始时间')
  const data = {
    code: (code || '').trim(),
    name: name.trim(),
    startTime: startTime || '',
    endTime: endTime || '',
    enabled: !!enabled
  }
  if (id) {
    const target = findActivity(id)
    // 编辑时不改动已配置的人员集合
    Object.assign(target, data)
    return { ...data, id: target.id }
  }
  const seq = String(activities.length + 1).padStart(3, '0')
  // 活动编码留空时按「ACT + 年月日 + 序号」自动生成
  const created = { id: nextActivityId++, members: [], ...data, code: data.code || `ACT${dateCompact()}${seq}` }
  activities.push(created)
  return { ...data, id: created.id }
}

export async function mockDeleteActivity(id) {
  await delay(200)
  activities = activities.filter((a) => a.id !== id)
}

export async function mockGetActivityMembers(activityId) {
  await delay(200)
  return findActivity(activityId).members.map((m) => ({ ...m }))
}

/**
 * 从人员池批量添加活动成员（personIds 为人员 id 数组，已在名单中的自动跳过）
 * personList：人员完整对象列表（页面把人员池数据一并传入，mock 据此构造成员展示字段；真实后端只用 personIds）
 */
export async function mockAddActivityMembers(activityId, personIds, personList) {
  await delay(250)
  const activity = findActivity(activityId)
  const ids = (personIds || []).map(Number)
  if (!ids.length) throw new Error('请先在员工池中勾选人员')
  let added = 0
  ids.forEach((pid) => {
    if (activity.members.some((m) => m.id === pid)) return
    const person = (personList || []).find((p) => p.id === pid)
    if (!person) throw new Error(`人员 ${pid} 不存在`)
    activity.members.push(toMember(person))
    added++
  })
  return added
}

export async function mockRemoveActivityMember(activityId, personId) {
  await delay(200)
  const activity = findActivity(activityId)
  activity.members = activity.members.filter((m) => m.id !== personId)
}

// 奖品管理（Prize）✅ 已接真实后端，mock 已整体移除（真实实现见 api/index.js 奖品管理段）

// ==================== 抽奖控制 ====================

/**
 * 模拟「开启本轮」：为该奖项的人员分配号码后推送 ASSIGN（真实后端会广播给所有用户端）
 * @returns 分配结果
 */
export async function mockOpenRound(awardId, ws) {
  const award = findAward(awardId)
  if (award.participants.length === 0) {
    throw new Error('该奖项参与名单为空，请先在「人员配置」抽屉中导入人员')
  }
  await delay(600)
  ws.simulate('ASSIGN', {
    awardId,
    awardName: award.name,
    assignedCount: award.participants.length
  })
  return { assignedCount: award.participants.length }
}

/**
 * 模拟「开始抽奖」：先推 DRAW_START，2 秒后按中奖人数在该奖项名单内随机抽出 DRAW_RESULT
 * @returns 中奖名单 [{ number, name }]
 */
export async function mockDraw(awardId, ws) {
  const award = findAward(awardId)
  await delay(400)
  ws.simulate('DRAW_START', { awardId, awardName: award.name })
  await delay(2000)
  // 号码规则：该奖项名单顺序即号码（1 开始），与用户端展示保持一致
  const pool = award.participants.map((p, i) => ({ number: i + 1, name: p.name }))
  const winners = shuffle(pool).slice(0, Math.min(award.quota, pool.length))
  // 业务占位：开奖后回填人员「中奖奖项」待后端支持（People 表暂无该字段），当前仅推送开奖结果
  ws.simulate('DRAW_RESULT', { awardId, awardName: award.name, winners })
  return winners
}

function shuffle(arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
