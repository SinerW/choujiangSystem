



/**
 * REST 接口层（前缀 /api，开发环境由 vite 代理转发，见 vite.config.js）
 * USE_MOCK=true 时登录走本地 mock（见 utils/mock.js）；业务接口均已接真实后端（原 /awards、/rounds mock 契约已下线）
 *
 * 业务占位，后续在此扩展：后端就绪后保持函数签名不变即可无缝切换
 *
 * 与后端约定的最小接口清单：
 * | 方法   | 路径                                   | 说明                                        |
 * | POST   | /api/auth/login                        | 登录 { username, password } -> { token }    |
 * | POST   | /api/admin/people                      | 新增人员 { peopleCode, peopleName, peopleType, peopleCom, peopleOpenId }（后端已就绪） |
 * | POST   | /api/admin/people/list                 | 人员列表 ?type=0员工/1访客/2老板（可省略查全部）  |
 * | POST   | /api/admin/people/{id}                 | 人员详情                                    |
 * | POST   | /api/admin/people/code/{code}          | 按员工编码查询                              |
 * | POST   | /api/admin/people/openid/{openid}      | 按 openId 查询（登录态换人员信息）          |
 * | POST   | /api/admin/people/{id}/update          | 更新人员（部分更新，只覆盖传入字段）        |
 * | POST   | /api/admin/people/{id}/delete          | 删除人员                                    |
 * | POST   | /api/admin/activity                    | 新增活动 { activityName, activityType?, auto?, beginTime?, endTime?, enable? }，auto=true 自动（关联起止时间）/false 手动（不填时间），编码留空后端生成（前缀 ACT）（后端已就绪） |
 * | POST   | /api/admin/activity/list               | 活动列表 ?enable=true/false（可省略查全部，按 id 倒序；抽奖活动带 prizes 数组） |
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
 * | POST   | /api/admin/prize/bind                  | 绑定活动（prizeCode/activityCode 走 query；同奖品同活动幂等；冲突报占用活动） |
 */
import request from '../utils/request'
import { parsePeopleImport } from '../utils/peopleEnums'
import * as mock from '../utils/mock'

/** 登录：后端未实现登录功能（2026-12-23 起固定走本地假登录 mock.mockLogin，与 VITE_USE_MOCK 解耦——
 *  生产构建 mock 开关是关闭的，解耦才能进系统；也不能借 VITE_USE_MOCK 开登录，那会把 WebSocket 一并切成模拟模式）。
 *  账号 admin / admin123 由 mock.js 校验，token 为本地假值（request 层照常带 Authorization，后端鉴权暂不校验）。
 *  后端登录就绪后切回：return request.post('/auth/login', data) */
export function login(data) {
  return mock.mockLogin(data)
}

// ==================== 人员管理（✅ 已接真实后端，无 mock；契约见 D:\workdoc\产品设计\抽奖系统\后端接口\PeopleApi.md） ====================
// 后端约定：基础路径 /api/admin/people，全部 POST（PUT/DELETE 不经网关），鉴权暂不校验，响应字段名为 msg（request 层已兼容）

/** 人员列表（type：0 只查员工 / 1 只查访客 / 2 只查老板，不传查全部；type 在 URL query 上，body 为空） */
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

/** 活动列表（enable：true 只查生效 / false 只查未生效，不传查全部；enable 在 URL query 上，body 为空；按 id 倒序）；
 *  抽奖活动（activityType=2）额外带 prizes 数组（后端组装的绑定奖品，仅 list 接口返回，详情/更新不带，前端只读） */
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

/** 推送当前问卷题（✅ 后端已就绪，契约见 UnActivityProblemApi.md 第 9 节）：body 只需 problemCode，
 *  后端回库反查题目后向所有在线小程序 WS 用户广播 PROBLEM_START（逐题推送）；
 *  补发机制（2026-12-20 后端新增）：推送成功后该题记为服务端「当前题」，晚连/断线重连用户握手成功即自动补发一次，
 *  重复调本接口 = 手动重推（覆盖当前题）；51 号关闭问卷后「当前题」清空、不再补发；
 *  返回 data 为回库反查后的题目完整对象（本次前端未消费）；REST 38 号拉题仍是小程序端掉线双保险 */
export function pushProblem(problemCode) {
  return request.post('/admin/unActivityProblem/push/problem', { problemCode })
}

/** 按活动编码查答卷列表（⚠️ 47 号待后端开发：查 un_problem_people 表，problemCode 关联 38 号题目；
 *  无答卷返回空数组 []；投票结果页汇总用——problemAnswer 为 peopleCode 按 || 拼接的字符串，顺序即名次） */
export function getActivityAnswers(activityCode) {
  return request.post(`/admin/unProblemPeople/activity/${encodeURIComponent(activityCode)}`)
}

/** 大屏看板：本题各名次得票最多员工（✅ 后端已就绪，契约见 UnActivityProblemApi.md 接口 10，注意基路径是 unProblemPeople）：
 *  口径由后端定——前一名次获胜者在后续名次不再参选（每人最多占一个名次）、同票按 peopleCode 字典序取先、
 *  某名次全员 0 票时该名次 peopleCode=null（不给 0 票的人「发奖」）；
 *  数据源优先读落库统计（题目禁用/接口 6 enable=false 时生成），未落库实时计算返回不写库，投票进行中调用也正确；
 *  questionQr.vue 投票结果卡数据源（2026-12-20 起替代 47 号前端聚合，每题一调，姓名由 15 号池前端拼接） */
export function getConsoleVotes(problemCode) {
  return request.post('/admin/unProblemPeople/count/console', { problemCode })
}

// ==================== 奖品管理（✅ 已接真实后端，无 mock；契约见 D:\workdoc\产品设计\抽奖系统\后端接口\PrizeApi.md） ====================
// 后端约定：基础路径 /api/admin/prize，全部 POST（PUT/DELETE 不经网关），鉴权暂不校验，响应字段名为 msg（request 层已兼容）
// 奖项配置约定（lottery/console.vue 用）：抽奖活动与奖品按 prize.activityCode 绑定，建立只走 7 号绑定接口 /bind
// （普通 update 传 activityCode 会被后端忽略）；约束：一奖品同时只挂一个活动（后端校验，冲突 data 带占用活动）、
// 一活动只配一个奖项（后端只校验奖品侧，活动侧由前端把守；暂无解绑接口，更换奖项需先删除原奖品）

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

/** 绑定活动（✅ 后端已就绪，契约见 PrizeApi.md 接口 7）：奖项配置用——把奖品挂到活动下，prizeCode/activityCode 走 URL query（body 为空）；
 *  同奖品同活动重复提交幂等成功（重试安全）；奖品已绑其他活动时 code=1，msg 已含占用活动名（request 层统一弹错），data 另带占用活动对象（本次未消费） */
export function bindPrizeActivity(prizeCode, activityCode) {
  return request.post('/admin/prize/bind', null, { params: { prizeCode, activityCode } })
}

// 后端约定：基础路径 /api/admin/prizeFactor，全部 POST（契约见 choujiangDemo/docs/PrizeFactorApi.md）：
// prizeCode 关联奖品（新增必填、不支持更新换绑）；factorType 0 时间类型 / 1 数字类型（数字非字符串）；
// factorContent 为 || 分割的占比梯度（如 30||40||30），后端暂只校验每段非空，占比消费语义待抽奖流程接入

/** 因子全量列表（enable 在 URL query：true 只查启用 / false 只查停用 / 不传查全部，body 为空；按 id 倒序） */
export function getPrizeFactorList(enable) {
  return request.post('/admin/prizeFactor/list', null, enable != null ? { params: { enable } } : undefined)
}

/** 按奖品查因子列表（未配置返回空数组不算错误；按 id 升序） */
export function getPrizeFactors(prizeCode) {
  return request.post(`/admin/prizeFactor/prize/${prizeCode}`)
}

/** 按因子编码查询（不存在返回 code:1 由 request 层统一弹错） */
export function getPrizeFactorByCode(factorCode) {
  return request.post(`/admin/prizeFactor/code/${factorCode}`)
}

/** 因子详情（id 不存在返回 code:1） */
export function getPrizeFactorDetail(id) {
  return request.post(`/admin/prizeFactor/${id}`)
}

/** 新增/编辑抽奖因子（factorName 必填；factorCode 由后端生成（前缀 PZF），表单不传；
 *  编辑为部分更新——prizeCode 关联键不支持换绑（传了被后端忽略），只传名称/类型/占比等可变字段） */
export function savePrizeFactor(data) {
  if (data.id) {
    const { id, prizeCode, ...rest } = data
    return request.post(`/admin/prizeFactor/${id}/update`, rest)
  }
  return request.post('/admin/prizeFactor', data)
}

/** 删除抽奖因子（换绑奖品走删除 + 重新创建） */
export function deletePrizeFactor(id) {
  return request.post(`/admin/prizeFactor/${id}/delete`)
}

/** 按奖品编码查询（编码含特殊字符时需 encodeURIComponent） */
export function getPrizeByCode(code) {
  return request.post(`/admin/prize/code/${encodeURIComponent(code)}`)
}

/** 构建抽奖人数（✅ 后端已就绪，契约见 choujiangDemo/docs/PrizeApi.md 接口 8）：slotMachine.vue「生成抽奖号码」用——
 *  按奖项因子算每人票数后随机分配票号落库 un_prize_people，并 WS 向在线用户逐人定向推送 PRIZE_ASSIGN；
 *  activityCode/prizeCode 走 URL query（body 为空，同绑定活动接口）；2026-12-22 契约更新：重复构建只删
 *  「未中奖」的旧分配重新发号，已中奖行保留（多轮开奖历史不会被清掉），已中奖者不参与重新发号、
 *  号码池按未中奖人员票数总和构建；
 *  与开奖互斥：开奖滚动期（约 3 秒）内调用返回 code:1「该奖品正在分配或开奖中，请稍候」（request 层统一弹错）；
 *  返回 data 为 { prize, factors, people, peopleVotes }（本次仅消费 people 长度做成功提示） */
export function buildPrizeNumber(activityCode, prizeCode) {
  return request.post('/admin/prize/build/prizeNumber', null, { params: { activityCode, prizeCode } })
}

/** 开奖（✅ 后端已就绪，契约见 choujiangDemo/docs/PrizeApi.md 接口 9，2026-12-24 契约更新）：slotMachine.vue「开始」用——
 *  一次调用抽完整个奖项：prizeNum 有几份就逐轮抽几轮（每轮服务端随机滚动 3 秒定中奖票号，
 *  接口同步阻塞约 3 秒 × 份数）；prizeCode 走 URL query；返回 data 为
 *  { prizeCode, prizeName, winners, prizeNum }：winners 为本次开出的全部中奖信息数组（每项
 *  { number, peopleCode, peopleName, round }，round=第几轮 1 起、按轮升序；大屏展示含姓名，
 *  员工端每轮走 WS PRIZE_WIN 一条报文一个中奖者，协议未变小程序无需发版）；prizeNum=抽后剩余
 *  份数，0 即已抽完（自动禁用奖品）、>0 即参与人数少于份数提前收场；同一员工同一奖品不会重复
 *  中奖（中奖者整行出局 + 跨活动禁用 un_activity_people / un_prize_people）；票抽完再调返回
 *  code:1「该奖项已抽完」；同奖品分配/开奖期重复调用返回 code:1 互斥提示。
 *  timeout：接口阻塞随时长线性增长，全局 10s 会在多份开奖时误杀已完成的开奖（后端已落库并推
 *  WS、前端却按失败处理），调用方按文档建议传「3 秒 × 份数 + 5 秒」；不传回落全局默认 */
export function beginPrize(prizeCode, timeout) {
  return request.post('/admin/prize/begin/prize', null, { params: { prizeCode }, timeout })
}

/** 按活动查票号分配/中奖记录（⚠️ 待后端开发，NEED_API.md 54 号；契约建议：POST /admin/unPrizePeople/activity/{activityCode}，
 *  与「按活动查人员关联记录」同构；返回 data 为 UnPrizePeopleDetail 数组 = un_prize_people 行 + 联表
 *  prizeName/prizeNum/prizeEnable，按 id 倒序，无记录返回 []，数据模型见 choujiangDemo/docs/UnPrizePeopleApi.md）：
 *  console.vue「人员配置」抽屉用——前端只取 winNumber 非空的中奖行，按 peopleCode 把中奖奖项标记到
 *  成员行（中奖者跨活动禁用不再参与后续抽奖，见 PrizeApi.md 接口 9）；同一人可能多行（每奖项一行），
 *  「一活动一奖项」约定下通常一人一行；接口就绪前调用失败由调用方降级（中奖列恒显示「—」） */
export function getUnPrizePeopleByActivity(activityCode) {
  return request.post(`/admin/unPrizePeople/activity/${encodeURIComponent(activityCode)}`)
}

// ==================== 抽奖控制（⚠️ 待后端开发：开启抽奖/开奖接口契约未定稿，原 mock 轮次接口 /rounds/* 已随控制台改版下线） ====================
