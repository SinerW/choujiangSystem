/**
 * REST 接口层（前缀 /api，开发环境由 vite 代理转发，见 vite.config.js）
 * USE_MOCK=true 时全部走本地 mock（见 utils/mock.js），可完全离线演示
 *
 * 业务占位，后续在此扩展：后端就绪后保持函数签名不变即可无缝切换
 *
 * 与后端约定的最小接口清单：
 * | 方法   | 路径                                   | 说明                                        |
 * | POST   | /api/auth/login                        | 登录 { username, password } -> { token }    |
 * | GET    | /api/awards                            | 奖项列表（含 participantCount）             |
 * | POST   | /api/awards                            | 新建奖项 { name, quota, prize }             |
 * | PUT    | /api/awards/{id}                       | 修改奖项                                    |
 * | DELETE | /api/awards/{id}                       | 删除奖项                                    |
 * | GET    | /api/awards/{id}/participants          | 某奖项参与人员列表（号码 = 顺序，1 起始）   |
 * | POST   | /api/awards/{id}/participants/import   | 批量导入某奖项名单 { text }（多行文本）     |
 * | POST   | /api/awards/{id}/participants          | 单个添加某奖项人员 { name, phone }          |
 * | DELETE | /api/awards/{id}/participants/{number} | 删除某奖项第 number 号（其余号码自动前移）  |
 * | DELETE | /api/awards/{id}/participants          | 清空某奖项名单                              |
 * | POST   | /api/rounds/open                       | 开启本轮（分配号码并广播 ASSIGN）{ awardId } |
 * | POST   | /api/rounds/draw                       | 开始抽奖（广播 DRAW_START / DRAW_RESULT）{ awardId } |
 * | GET    | /api/people                            | 员工列表 ?keyword=（姓名/部门模糊，可选）    |
 * | POST   | /api/people                            | 新增员工 { name, personType, department, openId, checkIn } |
 * | PUT    | /api/people/{id}                       | 编辑员工（人员类型/签到标识/中奖奖项可修正） |
 * | DELETE | /api/people/{id}                       | 删除员工                                     |
 * | POST   | /api/people/import                     | 批量导入员工 { text }（每行「姓名,部门,openId」） |
 */
import request from '../utils/request'
import { getWs, isMock } from '../utils/ws'
import * as mock from '../utils/mock'

export function login(data) {
  return isMock() ? mock.mockLogin(data) : request.post('/auth/login', data)
}

export function getAwards() {
  return isMock() ? mock.mockGetAwards() : request.get('/awards')
}

export function saveAward(data) {
  if (isMock()) return mock.mockSaveAward(data)
  return data.id ? request.put(`/awards/${data.id}`, data) : request.post('/awards', data)
}

export function deleteAward(id) {
  return isMock() ? mock.mockDeleteAward(id) : request.delete(`/awards/${id}`)
}

// ==================== 按奖项配置参与人员 ====================

export function getAwardParticipants(awardId) {
  return isMock()
    ? mock.mockGetAwardParticipants(awardId)
    : request.get(`/awards/${awardId}/participants`)
}

export function importAwardParticipants(awardId, text) {
  return isMock()
    ? mock.mockImportAwardParticipants(awardId, text)
    : request.post(`/awards/${awardId}/participants/import`, { text })
}

export function addAwardParticipant(awardId, person) {
  return isMock()
    ? mock.mockAddAwardParticipant(awardId, person)
    : request.post(`/awards/${awardId}/participants`, person)
}

export function removeAwardParticipant(awardId, number) {
  return isMock()
    ? mock.mockRemoveAwardParticipant(awardId, number)
    : request.delete(`/awards/${awardId}/participants/${number}`)
}

export function clearAwardParticipants(awardId) {
  return isMock()
    ? mock.mockClearAwardParticipants(awardId)
    : request.delete(`/awards/${awardId}/participants`)
}

// ==================== 员工管理（全局员工池，独立于奖项人员集合） ====================

export function getPeople(keyword) {
  return isMock()
    ? mock.mockGetPeople(keyword)
    : request.get('/people', { params: { keyword } })
}

export function savePeople(data) {
  if (isMock()) return mock.mockSavePeople(data)
  return data.id ? request.put(`/people/${data.id}`, data) : request.post('/people', data)
}

export function deletePeople(id) {
  return isMock() ? mock.mockDeletePeople(id) : request.delete(`/people/${id}`)
}

export function importPeople(text) {
  return isMock() ? mock.mockImportPeople(text) : request.post('/people/import', { text })
}

// ==================== 抽奖控制 ====================

/** 开启本轮：后端为该奖项人员分配号码并向所有用户端广播 ASSIGN */
export function openRound(awardId) {
  return isMock() ? mock.mockOpenRound(awardId, getWs()) : request.post('/rounds/open', { awardId })
}

/** 开始抽奖：后端在该奖项名单内开奖，广播 DRAW_START → DRAW_RESULT */
export function startDraw(awardId) {
  return isMock() ? mock.mockDraw(awardId, getWs()) : request.post('/rounds/draw', { awardId })
}
