/**
 * 已答/已展示题目去重记忆（2026-12-20 补发机制对齐，契约来源 choujiangDemo/docs/WebSocketPrompt.md 第 5 节行为 7
 * + UnActivityProblemApi.md 第 9 节）：服务端会记住「当前题」，连接建立（含断线重连）时自动补发一次 PROBLEM_START，
 * 客户端必须按 problemCode 去重——已作答/已展示的题不再重复提示，否则答题返回 nav 页触发重连必收补发，
 * 会被反复弹回问卷页甚至引导重复作答。
 * 两级记忆：
 * - 已答（answered）：uni.storage 持久化——问卷页实例答完即销毁，nav 页须跨实例识别「这题我答过了」；
 * - 已展示（seen）：模块级内存（会话级）——手动退出未作答的用户不再被 toast 骚扰，但杀掉小程序重进
 *   仍会收到一次提示（符合「晚登录用户要能看到当前题」的本意）；现场规模 30 人、题目几十道，不做清理策略
 */
const STORAGE_KEY = 'answeredProblems'
const seenCodes = new Set()

/** 已答题目编码列表（storage 同步读，异常兜底空数组） */
export function getAnsweredList() {
  try {
    return uni.getStorageSync(STORAGE_KEY) || []
  } catch (e) {
    return []
  }
}

/** 是否已答过该题（storage 持久，跨小程序运行周期） */
export function hasAnswered(problemCode) {
  return !!problemCode && getAnsweredList().indexOf(problemCode) > -1
}

/** 标记已答（提交成功时调用；幂等） */
export function markAnswered(problemCode) {
  if (!problemCode || hasAnswered(problemCode)) return
  const list = getAnsweredList()
  list.push(problemCode)
  try {
    uni.setStorageSync(STORAGE_KEY, list)
  } catch (e) { /* 存储异常不阻断提交流程，本页内存态仍有 answeredMap 兜底 */ }
}

/** 是否已展示过该题（会话级内存，杀掉小程序重进后清零、重新提示一次） */
export function hasSeen(problemCode) {
  return !!problemCode && seenCodes.has(problemCode)
}

/** 标记已展示（nav 跳转前 / 问卷页首次渲染该题时调用；幂等） */
export function markSeen(problemCode) {
  if (problemCode) seenCodes.add(problemCode)
}

// ==================== 我的得票记忆（2026-12-20 新增，UnActivityProblemApi.md 接口 11 + WS PROBLEM_RESULT） ====================
// 题目关闭统计后后端按人定向推送 PROBLEM_RESULT（votes 数组下标 0 = 第一名）；落 storage 跨页面实例共享：
// 推送到达时人可能停在 nav 页（由 nav 落库），之后重进问卷页展示该题时直接回放得票，不再重复请求

const VOTES_KEY = 'myProblemVotes'

/** 全量得票记忆 map（problemCode -> votes 数组；storage 同步读，异常兜底空对象） */
export function getVotesMap() {
  try {
    return uni.getStorageSync(VOTES_KEY) || {}
  } catch (e) {
    return {}
  }
}

/** 某题的本人得票数组（无记录返回 null；votes[i] = 第 i+1 名得票数） */
export function getVotes(problemCode) {
  return getVotesMap()[problemCode] || null
}

/** 记录某题得票（WS PROBLEM_RESULT / 53 号 REST 兜底时调用；同题覆盖——重复统计以最新为准） */
export function markVotes(problemCode, votes) {
  if (!problemCode || !Array.isArray(votes)) return
  try {
    const map = getVotesMap()
    map[problemCode] = votes
    uni.setStorageSync(VOTES_KEY, map)
  } catch (e) { /* 存储异常不阻断主流程 */ }
}
