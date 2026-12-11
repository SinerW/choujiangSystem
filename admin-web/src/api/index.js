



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
 * | POST   | /api/admin/people                      | 新增人员 { peopleCode, peopleName, peopleType, peopleCom, peopleOpenId }（后端已就绪） |
 * | POST   | /api/admin/people/list                 | 人员列表 ?type=0员工/1访客（可省略查全部）  |
 * | POST   | /api/admin/people/{id}                 | 人员详情                                    |
 * | POST   | /api/admin/people/code/{code}          | 按员工编码查询                              |
 * | POST   | /api/admin/people/openid/{openid}      | 按 openId 查询（登录态换人员信息）          |
 * | POST   | /api/admin/people/{id}/update          | 更新人员（部分更新，只覆盖传入字段）        |
 * | POST   | /api/admin/people/{id}/delete          | 删除人员                                    |
 * | GET    | /api/activities                        | 活动列表（含 memberCount）                  |
 * | POST   | /api/activities                        | 新增活动 { code, name, startTime, endTime, enabled } |
 * | PUT    | /api/activities/{id}                   | 编辑活动（不覆盖已配置的人员集合）          |
 * | DELETE | /api/activities/{id}                   | 删除活动（级联删除其人员集合）              |
 * | GET    | /api/activities/{id}/members           | 活动人员列表                               |
 * | POST   | /api/activities/{id}/members           | 批量添加活动人员 { personIds: [员工 id] }   |
 * | DELETE | /api/activities/{id}/members/{personId}| 移除活动人员（按员工 id）                   |
 * | POST   | /api/admin/prize                       | 新增奖品 { prizeName, prizeNum, enable }，编码留空后端生成（后端已就绪） |
 * | POST   | /api/admin/prize/list                  | 奖品列表 ?enable=true/false（可省略查全部） |
 * | POST   | /api/admin/prize/{id}                  | 奖品详情                                    |
 * | POST   | /api/admin/prize/code/{code}           | 按奖品编码查询                              |
 * | POST   | /api/admin/prize/{id}/update           | 更新奖品（部分更新，只覆盖传入字段）        |
 * | POST   | /api/admin/prize/{id}/delete           | 删除奖品                                    |
 */
import request from '../utils/request'
import { getWs, isMock } from '../utils/ws'
import { parsePeopleImport } from '../utils/peopleEnums'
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

// ==================== 人员管理（✅ 已接真实后端，无 mock；契约见 D:\workdoc\产品设计\抽奖系统\后端接口\PeopleApi.md） ====================
// 后端约定：基础路径 /api/admin/people，全部 POST（PUT/DELETE 不经网关），鉴权暂不校验，响应字段名为 msg（request 层已兼容）

/** 人员列表（type：0 只查员工 / 1 只查访客，不传查全部；type 在 URL query 上，body 为空） */
export function getPeople(type) {
  return request.post('/admin/people/list', null, type != null ? { params: { type } } : undefined)
}

/** 新增/编辑人员（peopleName 必填；peopleCode 由后端生成，表单新增/编辑前端均不传，批量导入场景才传；编辑为部分更新，只覆盖传入字段） */
export function savePeople(data) {
  if (data.id) {
    const { id, ...rest } = data
    return request.post(`/admin/people/${id}/update`, rest)
  }
  return request.post('/admin/people', data)
}

/** 删除人员 */
export function deletePeople(id) {
  return request.post(`/admin/people/${id}/delete`)
}

/** 人员详情 */
export function getPeopleDetail(id) {
  return request.post(`/admin/people/${id}`)
}

/** 按员工编码查询（编码含特殊字符时需 encodeURIComponent） */
export function getPeopleByCode(code) {
  return request.post(`/admin/people/code/${encodeURIComponent(code)}`)
}

/** 按 openId 查询（抽奖场景：登录态换人员信息） */
export function getPeopleByOpenId(openid) {
  return request.post(`/admin/people/openid/${encodeURIComponent(openid)}`)
}

/** 批量导入：后端暂无导入接口，前端解析文本后逐行调新增；失败即中止并提示已完成条数 */
export async function importPeople(text) {
  const list = parsePeopleImport(text)
  if (!list.length) throw new Error('未解析到有效数据（每行「编码,姓名,类型,部门」，编码必填）')
  let ok = 0
  for (const row of list) {
    try {
      await request.post('/admin/people', row)
      ok++
    } catch (e) {
      throw new Error(`第 ${ok + 1} 条导入失败（${row.peopleCode} ${row.peopleName}），前 ${ok} 条已成功`)
    }
  }
  return ok
}

// ==================== 活动管理（活动 1 — N 人员，人员从员工池勾选加入） ====================

export function getActivities() {
  return isMock() ? mock.mockGetActivities() : request.get('/activities')
}

export function saveActivity(data) {
  if (isMock()) return mock.mockSaveActivity(data)
  return data.id ? request.put(`/activities/${data.id}`, data) : request.post('/activities', data)
}

export function deleteActivity(id) {
  return isMock() ? mock.mockDeleteActivity(id) : request.delete(`/activities/${id}`)
}

export function getActivityMembers(activityId) {
  return isMock()
    ? mock.mockGetActivityMembers(activityId)
    : request.get(`/activities/${activityId}/members`)
}

export function addActivityMembers(activityId, personIds, personList) {
  return isMock()
    ? mock.mockAddActivityMembers(activityId, personIds, personList)
    : request.post(`/activities/${activityId}/members`, { personIds })
}

export function removeActivityMember(activityId, personId) {
  return isMock()
    ? mock.mockRemoveActivityMember(activityId, personId)
    : request.delete(`/activities/${activityId}/members/${personId}`)
}

// ==================== 奖品管理（✅ 已接真实后端，无 mock；契约见 D:\workdoc\产品设计\抽奖系统\后端接口\PrizeApi.md） ====================
// 后端约定：基础路径 /api/admin/prize，全部 POST（PUT/DELETE 不经网关），鉴权暂不校验，响应字段名为 msg（request 层已兼容）

/** 奖品列表（enable：true 只查启用 / false 只查停用，不传查全部；enable 在 URL query 上，body 为空） */
export function getPrizes(enable) {
  return request.post('/admin/prize/list', null, enable != null ? { params: { enable } } : undefined)
}

/** 新增/编辑奖品（prizeName 必填；prizeCode 由后端生成（前缀 PZ），表单新增/编辑均不传；enable 为布尔值非 0/1；编辑为部分更新，只覆盖传入字段） */
export function savePrize(data) {
  if (data.id) {
    const { id, ...rest } = data
    return request.post(`/admin/prize/${id}/update`, rest)
  }
  return request.post('/admin/prize', data)
}

/** 删除奖品 */
export function deletePrize(id) {
  return request.post(`/admin/prize/${id}/delete`)
}

/** 奖品详情 */
export function getPrizeDetail(id) {
  return request.post(`/admin/prize/${id}`)
}

/** 按奖品编码查询（编码含特殊字符时需 encodeURIComponent） */
export function getPrizeByCode(code) {
  return request.post(`/admin/prize/code/${encodeURIComponent(code)}`)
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
