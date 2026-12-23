/**
 * 中奖记录记忆（契约来源 choujiangDemo/docs/PrizeApi.md 接口 9 + WebSocketPrompt.md 第 4 节 PRIZE_WIN，
 * 2026-12-21 新增；2026-12-22 起抽奖记录页改走 UnPrizePeopleApi 2 号 /my/history 查询，本 storage 不再是记录页数据源）：
 * 开奖后服务端只向中奖员工本人定向推一次 PRIZE_WIN（无补发），且「查自己的参与票号」/my 不返回已中奖的行——
 * nav / 票号页监听推送时仍调 markWin 落库（实时报喜与本地即时状态用）；记录页以 /my/history 为权威兜底；
 * 管理端重新构建（接口 8）清空服务端历史后，各监听页收到 PRIZE_ASSIGN 调 removeWin 同步作废本地记忆。
 */
const STORAGE_KEY = 'prizeWinRecords'

/** 全量中奖记录 map（prizeCode -> 记录；storage 同步读，异常兜底空对象） */
export function getWinMap() {
  try {
    return uni.getStorageSync(STORAGE_KEY) || {}
  } catch (e) {
    return {}
  }
}

/** 中奖记录列表（按记录时间倒序，记录页中奖卡展示用） */
export function getWinList() {
  return Object.values(getWinMap()).sort((a, b) => (b.time || 0) - (a.time || 0))
}

/** 记录一次中奖（WS PRIZE_WIN 到达时调用；同奖品覆盖——PrizeApi.md 接口 9 约定同一员工多次中奖只保留最后一次） */
export function markWin(data) {
  if (!data || !data.prizeCode) return
  try {
    const map = getWinMap()
    map[data.prizeCode] = {
      prizeCode: data.prizeCode,
      prizeName: data.prizeName || '',
      activityCode: data.activityCode || '',
      winNumber: data.number == null ? '' : String(data.number),
      time: Date.now()
    }
    uni.setStorageSync(STORAGE_KEY, map)
  } catch (e) { /* 存储异常不阻断主流程 */ }
}

/** 移除某奖品的中奖记忆（收到该奖品 PRIZE_ASSIGN 重新构建推送时调用——PrizeApi.md 接口 8 约定
 *  重建会清空历史中奖记录（重新抽奖语义），本地记忆同步作废，否则记录页会展示已被服务端重置的中奖） */
export function removeWin(prizeCode) {
  if (!prizeCode) return
  try {
    const map = getWinMap()
    if (!map[prizeCode]) return
    delete map[prizeCode]
    uni.setStorageSync(STORAGE_KEY, map)
  } catch (e) { /* 存储异常不阻断主流程 */ }
}
