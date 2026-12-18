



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
 * | POST   | /api/admin/activity                    | 新增活动 { activityName, activityType?, auto?, beginTime?, endTime?, enable? }，auto=true 自动（关联起止时间）/false 手动（不填时间），编码留空后端生成（前缀 ACT）（后端已就绪） |
 * | POST   | /api/admin/activity/list               | 活动列表 ?enable=true/false（可省略查全部，按 id 倒序） |
 * | POST   | /api/admin/activity/{id}               | 活动详情                                    |
 * | POST   | /api/admin/activity/code/{code}        | 按活动编码查询                              |
 * | POST   | /api/admin/activity/{id}/update        | 更新活动（部分更新，只覆盖传入字段）        |
 * | POST   | /api/admin/activity/{id}/delete        | 删除活动                                    |
 * | POST   | /api/admin/unActivityPeople            | 新增活动人员关联 { activityCode, peopleCode, unCode? }，同组合重复报错（后端已就绪） |
 * | POST   | /api/admin/unActivityPeople/activity/{code} | 按活动编码查人员关联记录（空返回 []，不算错误） |
 * | POST   | /api/admin/unActivityPeople/{id}/delete| 删除关联（按关联记录 id，非人员 id）        |
 * | POST   | /api/admin/unActivityProblem                    | 新增题目 { activityCode, problemName, problemSignCode, problemNum, problemNo?, enable? }，编码留空后端生成（UNPR 前缀；标识码不传生成 UNS 前缀）（后端已就绪） |
 * | POST   | /api/admin/unActivityProblem/list               | 题目列表 ?enable=true/false（可省略查全部，按 id 倒序） |
 * | POST   | /api/admin/unActivityProblem/activity/{code}    | 按活动编码查题目列表（按 problemNo 升序，空返回 []） |
 * | POST   | /api/admin/unActivityProblem/code/{code}        | 按问题编码查询                               |
 * | POST   | /api/admin/unActivityProblem/{id}               | 题目详情                                     |
 * | POST   | /api/admin/unActivityProblem/{id}/update        | 更新题目（部分更新；problemCode 传了参与查重；addTime 不可改） |
 * | POST   | /api/admin/unActivityProblem/{id}/delete        | 删除题目                                     |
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

// ==================== 活动管理（✅ 已接真实后端，无 mock；契约见 choujiangDemo/docs/ActivityApi.md） ====================
// 后端约定：基础路径 /api/admin/activity，全部 POST（PUT/DELETE 不经网关），列表 enable 走 URL query，鉴权暂不校验
// 字段为 activityCode/activityName/activityType/beginTime/endTime/enable；时间 ISO 带 T（前端展示自行转空格）；enable/activityType 的枚举约定见 utils/activityEnums.js

/** 活动列表（enable：true 只查生效 / false 只查未生效，不传查全部；enable 在 URL query 上，body 为空；按 id 倒序） */
export function getActivities(enable) {
  return request.post('/admin/activity/list', null, enable != null ? { params: { enable } } : undefined)
}

/** 新增/编辑活动（activityName 必填；activityCode 新增不传由后端生成（前缀 ACT）；时间传 ISO 带 T（YYYY-MM-DDTHH:mm:ss）；编辑为部分更新只覆盖传入字段） */
export function saveActivity(data) {
  if (data.id) {
    const { id, ...rest } = data
    return request.post(`/admin/activity/${id}/update`, rest)
  }
  return request.post('/admin/activity', data)
}

/** 删除活动 */
export function deleteActivity(id) {
  return request.post(`/admin/activity/${id}/delete`)
}

/** 活动详情 */
export function getActivityDetail(id) {
  return request.post(`/admin/activity/${id}`)
}

/** 按活动编码查询（编码含特殊字符时需 encodeURIComponent） */
export function getActivityByCode(code) {
  return request.post(`/admin/activity/code/${encodeURIComponent(code)}`)
}

// ==================== 活动人员关联（✅ 已接真实后端，无 mock；契约见 choujiangDemo/docs/UnActivityPeopleApi.md） ====================
// 后端约定：基础路径 /api/admin/unActivityPeople，全部 POST；活动与人员按 activityCode + peopleCode 关联（组合唯一，重复报「该人员已在活动中」）
// 关联记录字段 { id, unCode, activityCode, peopleCode, enable, sign, createTime }——姓名/部门/openId 不在记录上，前端拿人员列表按 peopleCode 拼接展示

/** 按活动编码查已关联人员记录（sign：true 只查已签到 / false 只查未签到，不传查全部；sign 在 URL query 上，body 为空；无记录返回 []，不算错误） */
export function getActivityMembers(activityCode, sign) {
  return request.post(
    `/admin/unActivityPeople/activity/${encodeURIComponent(activityCode)}`,
    null,
    sign != null ? { params: { sign } } : undefined
  )
}

/** 生成签到二维码 token（✅ 后端已就绪；一人一码，重复生成旧码作废；有效期 3 分钟内存态；扫码方凭 token 调 /sign/byToken 核销） */
export function createSignQrToken(activityCode, peopleCode) {
  return request.post('/admin/unActivityPeople/sign/qrcode', { activityCode, peopleCode })
}

/** 生成微信小程序码（✅ 后端已就绪，契约见 CommonApi.md 第 2 节）：参数整体透传微信 getwxacodeunlimit，不用等后端加字段；
 *  返回 data 为 base64 PNG 字符串，前端拼 data:image/png;base64, 直接展示；
 *  scene 携带业务参数（微信必填，最长 32 个可见字符），扫码进入小程序后从 options.scene 取回 */
export function buildQrCode(params) {
  return request.post('/build/qrCode', params)
}

/** 添加单个活动人员；批量由调用方逐条循环调用（后端无批量接口，重复关联会失败） */
export function addActivityMember(activityCode, peopleCode) {
  return request.post('/admin/unActivityPeople', { activityCode, peopleCode })
}

/** 移除活动人员（按关联记录 id，不是人员 id；换绑活动/人员后端不支持 update，走删除重加） */
export function removeActivityMember(recordId) {
  return request.post(`/admin/unActivityPeople/${recordId}/delete`)
}

// ==================== 问卷题目（✅ 已接真实后端，无 mock；契约见 choujiangDemo/docs/UnActivityProblemApi.md） ====================
// 后端约定：基础路径 /api/admin/unActivityProblem，全部 POST（PUT/DELETE 不经网关），列表 enable 走 URL query，鉴权暂不校验
// 字段：problemCode（新增不传由后端生成，前缀 UNPR）/ problemSignCode（问题标识码，统计用，同码允许多条不查重，不传由后端生成前缀 UNS；页面新建/编辑必填由用户填写）
//       / problemName / problemNum（答案数量，数字 ≥1）
//       / problemNo（问题顺序，可空，按活动查题按它升序）/ enable（JSON 布尔值非 0/1；时间 addTime/updateTime 后端维护前端只读；isRadio 字段已废弃，数据库已删除）

/** 按活动编码查题目列表（按 problemNo 升序；无题目返回 []，不算错误） */
export function getActivityProblems(activityCode) {
  return request.post(`/admin/unActivityProblem/activity/${encodeURIComponent(activityCode)}`)
}

/** 题目列表（enable：true 只查启用 / false 只查禁用，不传查全部；enable 在 URL query 上，body 为空） */
export function getProblems(enable) {
  return request.post('/admin/unActivityProblem/list', null, enable != null ? { params: { enable } } : undefined)
}

/** 新增/编辑题目（problemName/problemSignCode/problemNum 必填、activityCode 新增必传；编辑按 id 定位，problemCode 随 body 回传参与查重） */
export function saveProblem(data) {
  if (data.id) {
    const { id, ...rest } = data
    return request.post(`/admin/unActivityProblem/${id}/update`, rest)
  }
  return request.post('/admin/unActivityProblem', data)
}

/** 删除题目 */
export function deleteProblem(id) {
  return request.post(`/admin/unActivityProblem/${id}/delete`)
}

/** 题目详情 */
export function getProblemDetail(id) {
  return request.post(`/admin/unActivityProblem/${id}`)
}

/** 按问题编码查询（编码含特殊字符时需 encodeURIComponent） */
export function getProblemByCode(code) {
  return request.post(`/admin/unActivityProblem/code/${encodeURIComponent(code)}`)
}

/** 按活动编码查答卷列表（⚠️ 47 号待后端开发：查 un_problem_people 表，problemCode 关联 38 号题目；
 *  无答卷返回空数组 []；投票结果页汇总用——problemAnswer 为 peopleCode 按 || 拼接的字符串，顺序即名次） */
export function getActivityAnswers(activityCode) {
  return request.post(`/admin/unProblemPeople/activity/${encodeURIComponent(activityCode)}`)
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
