<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'
import { connectWs, closeWs } from '@/utils/ws'

// 抽奖页（2026-12-25 由「抽奖票号页 + 抽奖记录页」合并，票券样式三态）：票号与开奖结果一体展示，数据双来源：
// ① REST：进页/刷新并行双拉——UnPrizePeopleApi 1 号 /my（body 小写 openid）返回进行中的行（enable=true 且
//    自己未中奖且所属奖品未抽完 prizeEnable 不为 false）→ pending 待开奖卡；2 号 /my/history 返回已定局行混排
//    （winNumber 非 null 中奖行带 winRound / null 且 prizeEnable=false 未中奖行）→ win/miss 定局卡：
//    奖项1开奖后奖项2构建前的空窗期、以及刷新/重进后，开奖结果都由 history 权威恢复，不会丢卡；
// ② WS 实时（推送无补发：掉线窗口期错过的靠顶部「刷新」手动兜底——刷新会同时重建 WS 连接与双拉 REST）：
//    PRIZE_ASSIGN（管理端「构建抽奖人数」逐人定向推，data 含 activityCode/prizeCode/prizeName/numbers）——
//    同奖品覆盖展示（WebSocketPrompt.md 第 5 节行为 8，以最后一次构建为准；重建 = 重新抽奖，旧 win/miss 卡
//    一并作废回 pending，服务端历史已清），先即时更新、再防抖静默重拉一次；
//    PRIZE_WIN（中奖者本人定向推，data 含 number，winRound 待重拉由 history 行补齐）——原卡转「已开奖中奖」态：
//    号码橙色实心高亮 + 🥳 文案；PRIZE_NOT_WIN（本轮参与未中奖者本人定向推，data 无 number，与 PRIZE_WIN 同批、
//    二者不会都收）——原卡转「已开奖未中奖」态：号码正常色 + 😭 文案；win/miss 转态后同 ASSIGN 一样防抖静默重拉，
//    防转态被「开奖前发出的在途旧 REST 响应」覆盖后无人纠偏（只转态不重拉，撞上窗口期就只能手动刷新）。
// 空态：未绑定人员（引导签到）/ 未拿到身份 / 双拉皆空（从未有定局参与且无进行中票）=「管理员并未开始抽奖，请等待」。
// 票号不做 storage 缓存（管理端重复构建会重置票号、旧号作废），每次进页以接口/最新推送为准。

const openid = ref('')
const loading = ref(true)
const notBound = ref(false) // openid 未绑定任何人员（/my 校验返回「人员不存在」）：引导先扫码签到

// 票号卡列表 [{ id, prizeCode, prizeName, activityCode, numbers, status, winNumber, winRound }]
// status：pending=待开奖（/my 行 / PRIZE_ASSIGN）/ win=中奖 / miss=已开奖未中奖（WS 转态或 /my/history 行）；
// winNumber 仅 win 态有值（PRIZE_WIN 带的 number / history 中奖行自带，PRIZE_NOT_WIN 无 number）；
// id 为 history 行主键（pending 卡 null），作卡 key——同奖项多轮中奖是多行，仅 prizeCode 会重复
const tickets = ref([])

let restLoaded = false // REST 首拉是否完成（完成前收到的 PRIZE_ASSIGN 先入暂存区，完成后合并，避免被 REST 结果覆盖旧号）
const wsPending = new Map() // prizeCode → WS 推送 data（restLoaded 前的暂存区；同 prizeCode 后到覆盖先到，即以最后一次构建为准）
let wsReloadTimer = null // WS 收到新数据后触发重拉的防抖定时器（连续推送合并为一次重拉）
let wsGiveUpTimer = null // WS 重连放弃后的低速自恢复定时器（停留本页时断线自愈，见 handleWsGiveUp）

const emptyTip = computed(() => {
  if (notBound.value) return '还未绑定人员身份，请先扫码签到完成绑定'
  if (!openid.value) return '未获取到登录身份，请重新进入小程序'
  // 双拉皆空（无进行中票、无已定局记录）：管理员尚未构建票号
  return '管理员并未开始抽奖，请等待'
})

onLoad((options = {}) => {
  openid.value = decodeURIComponent(options.openid || '')
})

// WS 生命周期与 nav 页同一模式：onShow 连接 / onHide、onUnload 断开（ws.js 单例，跳页时序安全）；
// nav 页 onHide 先 closeWs、本页 onShow 再连，返回 nav 页时 nav onShow 重连
onShow(() => {
  connectWs({ onMessage: handleWsMessage, onClose: handleWsGiveUp })
  ensureOpenidThenLoad()
})

onHide(() => {
  clearTimeout(wsReloadTimer)
  clearTimeout(wsGiveUpTimer)
  closeWs()
})
onUnload(() => {
  clearTimeout(wsReloadTimer)
  clearTimeout(wsGiveUpTimer)
  closeWs()
})

/** WS 重连放弃后的低速自恢复：发号/开奖推送都无补发，页面停留期间必须尽量保持长连——旧版重连次数耗尽后
 *  长连就此死掉（后端重启令牌失效自愈期最易烧完 5 次），用户不重进页面就永远收不到推送，恰是
 *  「必须刷新/重进才有数据改动」的成因之一；这里 15s 后静默重试（connectWs 重置计数从头连，
 *  token 失效由 ws.js 的自愈逻辑换新），页面隐藏/卸载即取消；等价于把「重进页面 onShow 重连」自动化 */
function handleWsGiveUp(giveUp) {
  if (!giveUp) return
  clearTimeout(wsGiveUpTimer)
  wsGiveUpTimer = setTimeout(() => {
    wsGiveUpTimer = null
    connectWs({ onMessage: handleWsMessage, onClose: handleWsGiveUp })
  }, 15000)
}

/** 手动刷新：WS 重新建连（connectWs 先断旧连再连并重置重连计数，等价「重进页面」的恢复效果）+ REST 双拉；
 *  顺带清掉挂着的自恢复定时器（立即重连若再失败会重新走 giveUp → 再排程，不会丢恢复能力） */
function refreshAll() {
  clearTimeout(wsGiveUpTimer)
  connectWs({ onMessage: handleWsMessage, onClose: handleWsGiveUp })
  loadMyTickets(false)
}

/** URL 未带 openid（理论上 nav 入口必带）时降级走登录态换取，拿到后再拉票号 */
async function ensureOpenidThenLoad() {
  if (!openid.value) openid.value = await fetchOpenid()
  loadMyTickets()
}

/** 「12||5||33」拼接串 → 号码数组（分隔符两个竖线，过滤空段防空串混入；数字排序仅整理展示） */
function splitNumbers(str) {
  return String(str || '')
    .split('||')
    .filter((n) => n !== '')
    .sort((a, b) => a - b)
}

/** REST 并行双拉（silent=true 由 WS 触发的静默重拉，不置 loading 列表无感对齐；手动点「刷新」走带 loading 的完整刷新）：
 *  /my → pending 待开奖卡（进行中行），/my/history → win/miss 定局卡（已定局行混排，按最近动态倒序，前端不重排）；
 *  待开奖卡排前、定局卡排后；openid 未绑定人员置 notBound 引导先签到（silent 接口不弹 toast，页面自己渲染提示）；
 *  其余失败（网络等）保留旧列表展示，不打扰用户；赋值前快照本地定局卡按 prizeCode+winNumber 去重补回——
 *  WS 刚转态而 /my/history 尚未含此行时（服务端落库毫秒级延迟）避免卡被冲掉，history 已含同号码行时以服务端为准 */
async function loadMyTickets(silent = false) {
  if (!silent) loading.value = true
  notBound.value = false
  restLoaded = false
  const localFinished = tickets.value.filter((t) => t.status !== 'pending')
  try {
    const [rows, history] = await Promise.all([
      api.getMyPrizeNumbers(openid.value),
      api.getMyHistoryRecords(openid.value)
    ])
    const pendingCards = (rows || []).map((row) => ({
      id: null,
      prizeCode: row.prizeCode,
      prizeName: row.prizeName || '',
      activityCode: row.activityCode || '',
      numbers: splitNumbers(row.prizeNumber),
      status: 'pending',
      winNumber: '',
      winRound: null
    }))
    const finishedCards = (history || []).map(rowToCard)
    localFinished.forEach((w) => {
      if (!finishedCards.some((c) => c.prizeCode === w.prizeCode && c.winNumber === w.winNumber)) {
        finishedCards.push(w)
      }
    })
    // 奖项互斥：已有定局卡（win/miss）的奖项不再保留 pending 卡——开奖前发出的旧 REST 响应会把已被 WS
    // 转态奖项的旧 pending 行带回来，不滤会与定局卡重复展示（WS 转态在前、在途 REST 后到即此情形）
    tickets.value = [
      ...pendingCards.filter((p) => !finishedCards.some((c) => c.prizeCode === p.prizeCode)),
      ...finishedCards
    ]
  } catch (e) {
    if (e && e.msg && String(e.msg).includes('人员不存在')) {
      notBound.value = true
      tickets.value = []
    }
    // 其余失败（网络等）保留旧列表展示，不打扰用户
  } finally {
    loading.value = false
    restLoaded = true
    // 合并拉取期间已到达的 PRIZE_ASSIGN 推送（以推送为准：推送代表最新一次构建，REST 可能是旧数据）
    wsPending.forEach((data) => upsertFromWs(data))
    wsPending.clear()
  }
}

/** /my/history 行 → 定局卡：winNumber 非 null 中奖行（winRound=第几轮中的）/ null 即已开奖未中奖行；
 *  prizeName 行自带（联表字段）；未中奖行无开出号码数据，网格正常色不高亮（与原记录页处理一致） */
function rowToCard(row) {
  const winNumber = row.winNumber == null ? '' : String(row.winNumber)
  return {
    id: row.id,
    prizeCode: row.prizeCode,
    prizeName: row.prizeName || '',
    activityCode: row.activityCode || '',
    numbers: splitNumbers(row.prizeNumber),
    status: winNumber ? 'win' : 'miss',
    winNumber,
    winRound: row.winRound == null ? null : row.winRound
  }
}

/** WS 消息分派三类（开奖结果推送无补发，掉线窗口期错过只能靠刷新后的双拉兜底）：
 *  PRIZE_WIN（仅中奖者本人定向推送）：success 图标报喜，同奖项 pending 卡原位转 win 态——号码网格沿用
 *  已有完整票号（PRIZE_WIN 只带中奖号码 number，轮次 winRound 待重拉由 history 行补齐），随后防抖重拉兜底：
 *  转态可能被「开奖前发出的在途旧 REST 响应」覆盖（loadMyTickets 完成时会把旧 pending 卡重建回来），
 *  不重拉就永远停在旧态只能手动刷新；卡不在列表（REST 未回先收到推送）时插一张无网格 win 卡兜底；
 *  PRIZE_NOT_WIN（本轮参与未中奖者本人定向推送，data 无 number，与 PRIZE_WIN 同批、二者不会都收）：
 *  pending 卡转 miss「已开奖未中奖」态（号码正常色 + 😭 文案），不 toast（卡转态已有明显视觉反馈），同样防抖重拉；
 *  PRIZE_ASSIGN（奖项票号分配推送 = 重新发号）：REST 未完成先暂存（完成后由 loadMyTickets 统一合并），
 *  已完成先重建对应卡回 pending 态置顶（即时反馈，该奖品此前的 win/miss 卡一并作废），随后防抖重拉对齐服务端 */
function handleWsMessage(msg) {
  if (!msg || !msg.type || !msg.data) return
  // 联调诊断：到达的每条业务推送打一行（DEV 构建生效，生产剔除）——「收没收到推送」控制台一眼可辨
  if (import.meta.env.DEV) console.log('[lottery] WS <-', msg.type, msg.data)
  if (msg.type === 'PRIZE_WIN' && msg.data.prizeCode) {
    uni.showToast({ title: '恭喜中奖！', icon: 'success' })
    upsertFinished(msg.data.prizeCode, 'win', msg.data.number == null ? '' : String(msg.data.number), msg.data)
    scheduleWsReload()
    return
  }
  if (msg.type === 'PRIZE_NOT_WIN' && msg.data.prizeCode) {
    upsertFinished(msg.data.prizeCode, 'miss', '', msg.data)
    scheduleWsReload()
    return
  }
  if (msg.type !== 'PRIZE_ASSIGN' || !msg.data.prizeCode) return
  if (!restLoaded) {
    wsPending.set(msg.data.prizeCode, msg.data)
    return
  }
  upsertFromWs(msg.data)
  scheduleWsReload()
}

/** 开奖结果（win/miss）统一落卡：定局卡不在 /my 返回内（enable=false 被后端滤掉），转态在本地列表长久生效、
 *  不被后续 REST 刷新冲掉（loadMyTickets 的本地定局快照补回）；只找 pending 卡转态——同奖项多轮中奖是
 *  多行多卡，旧 win/miss 卡不动；找不到 pending 卡则插一张无网格定局卡兜底（「共 0 个」+ 结果文案） */
function upsertFinished(prizeCode, status, winNumber, data) {
  const winRound = data.winRound == null ? null : data.winRound
  const row = tickets.value.find((t) => t.prizeCode === prizeCode && t.status === 'pending')
  if (row) {
    row.status = status
    row.winNumber = winNumber
    row.winRound = winRound
    if (data.prizeName) row.prizeName = data.prizeName
    return
  }
  tickets.value.push({
    id: null,
    prizeCode,
    prizeName: data.prizeName || '',
    activityCode: data.activityCode || '',
    numbers: [],
    status,
    winNumber,
    winRound
  })
}

/** 三类 PRIZE 推送（ASSIGN / WIN / NOT_WIN）共用的兜底重拉：300ms 防抖合并连续推送
 *  （逐人构建/开奖批量逐人推送的连发只重拉一次）；重拉期间新到的 ASSIGN 推送走 wsPending 暂存、
 *  完成后统一合并（restLoaded 开关保证不被旧响应覆盖）；刚转态的定局卡由 localFinished 快照保护不被冲掉 */
function scheduleWsReload() {
  clearTimeout(wsReloadTimer)
  wsReloadTimer = setTimeout(() => loadMyTickets(true), 300)
}

/** PRIZE_ASSIGN 重建落卡（以最后一次构建为准，覆盖不累加——WebSocketPrompt.md 第 5 节行为 8）：
 *  重建 = 重新抽奖，该奖品本地全部卡（含旧 win/miss 多张，服务端历史已同步清空）一并移除，
 *  换新 pending 卡置顶，保持「待开奖在前、已定局在后」的排序约定 */
function upsertFromWs(data) {
  const rest = tickets.value.filter((t) => t.prizeCode !== data.prizeCode)
  tickets.value = [
    {
      id: null,
      prizeCode: data.prizeCode,
      prizeName: data.prizeName || '',
      activityCode: data.activityCode || '',
      numbers: (data.numbers || []).slice().sort((a, b) => a - b),
      status: 'pending',
      winNumber: '',
      winRound: null
    },
    ...rest
  ]
}
</script>

<template>
  <view class="lottery">
    <view class="lottery__header">
      <view class="lottery__title">抽奖</view>
      <!-- 手动刷新：重建 WS 连接 + REST 双拉。不直接 @click="loadMyTickets"——uni-app 会把事件对象
           传成 silent 参数（truthy → 静默刷新不显示 loading）；且只刷 REST 不重连 WS，推送无补发，
           断线放弃后必须重连长连才能恢复实时 -->
      <text class="lottery__refresh" @click="refreshAll">刷新</text>
    </view>

    <!-- 加载中 -->
    <view v-if="loading" class="lottery__tip">加载中…</view>

    <!-- 空态：未绑定人员（引导签到）/ 没拿到身份 / 双拉皆空（管理员未开始抽奖） -->
    <view v-else-if="notBound || !openid || !tickets.length" class="lottery__tip">{{ emptyTip }}</view>

    <!-- 票号卡（票券壳三态共用）：pending 待开奖 / win 中奖 / miss 已开奖未中奖，按 status 换徽章/高亮/结果区；
         key 用 history 行主键（多轮中奖同奖品多卡）兜底 prizeCode+winNumber 组合 -->
    <view v-else class="lottery__list">
      <view v-for="t in tickets" :key="t.id ?? (t.prizeCode + '-' + t.winNumber)" class="lottery__card">
        <!-- 橙色票头：「本期抽奖」标签 + 开奖状态徽章（多轮中奖另带轮次标签）+ 奖品名；底部撕纸虚线 + 左右缺口圆 -->
        <view class="lottery__banner">
          <view class="lottery__banner-tags">
            <text class="lottery__banner-label">本期抽奖</text>
            <text class="lottery__banner-status">{{ t.status === 'pending' ? '待开奖' : '已开奖' }}</text>
            <text v-if="t.winRound > 1" class="lottery__banner-round">第{{ t.winRound }}轮</text>
          </view>
          <view class="lottery__banner-title">{{ t.prizeName || t.activityCode }}</view>
          <view class="lottery__notch lottery__notch--left"></view>
          <view class="lottery__notch lottery__notch--right"></view>
        </view>
        <!-- 票身：本期奖项（奖品名居中盒）→ 撕纸分隔线 → 号码网格 → 结果区（仅已开奖卡渲染） -->
        <view class="lottery__body">
          <view class="lottery__section-label">本期奖项</view>
          <view class="lottery__prize-box">{{ t.prizeName || t.prizeCode }}</view>
          <view class="lottery__divider">
            <view class="lottery__notch lottery__notch--left"></view>
            <view class="lottery__notch lottery__notch--right"></view>
          </view>
          <view class="lottery__nums-head">
            <text class="lottery__section-label">抽奖号码</text>
            <text class="lottery__nums-count">共{{ t.numbers.length }}个</text>
          </view>
          <!-- 号码网格 5 列：win 态命中号码橙色实心高亮（WS PRIZE_WIN 会话转态 / history 中奖行命中）；
               pending/miss 正常色（PRIZE_NOT_WIN 无 number，未中奖不做号码高亮）；
               REST 未回先收到推送的兜底卡 numbers 为空不渲染网格（「共 0 个」+ 结果文案仍展示） -->
          <view v-if="t.numbers.length" class="lottery__nums">
            <view
              v-for="n in t.numbers"
              :key="n"
              class="lottery__num"
              :class="{ 'lottery__num--hit': t.status === 'win' && n === t.winNumber }"
            >{{ n }}</view>
          </view>
          <!-- 结果区：中奖 🥳 / 未中奖 😭（待开奖卡不渲染） -->
          <view v-if="t.status === 'win'" class="lottery__result">
            <text class="lottery__result-emoji">🥳</text>
            <text class="lottery__result-text lottery__result-text--win">恭喜你，奖项落入囊中啦！</text>
          </view>
          <view v-else-if="t.status === 'miss'" class="lottery__result">
            <text class="lottery__result-emoji">😭</text>
            <text class="lottery__result-text">很遗憾，奖项悄悄溜走了～</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.lottery {
  min-height: 100vh;
  padding: 24rpx 32rpx 48rpx;
  box-sizing: border-box;
  // 暖米色页面底（票券风设计稿），缺口圆与之同色才能「咬」出撕纸缺口
  background-color: #f2efe9;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24rpx;
  }

  &__title {
    font-size: 34rpx;
    font-weight: 600;
    color: #303133;
  }

  &__refresh {
    font-size: 26rpx;
    color: #3392ff;
  }

  &__tip {
    padding: 160rpx 0;
    text-align: center;
    color: #999999;
    font-size: 26rpx;
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 24rpx;
  }

  // 票券壳：overflow hidden 裁掉缺口圆的外半圆，形成票券撕纸缺口
  &__card {
    overflow: hidden;
    background-color: #ffffff;
    border-radius: 32rpx;
    box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.06);
  }

  // 橙色票头：渐变橙底 + 撕纸虚线底边（缺口圆由 __notch 绝对定位在底边两侧）
  &__banner {
    position: relative;
    padding: 32rpx;
    background: linear-gradient(180deg, #f7a44c 0%, #f0851e 100%);
    border-bottom: 2rpx dashed rgba(255, 255, 255, 0.6);
  }

  &__banner-tags {
    display: flex;
    align-items: center;
    gap: 12rpx;
    margin-bottom: 16rpx;
  }

  // 「本期抽奖」白底橙字小标签
  &__banner-label {
    padding: 4rpx 20rpx;
    border-radius: 999rpx;
    background-color: #ffffff;
    font-size: 22rpx;
    color: #e07b12;
  }

  // 「待开奖 / 已开奖」半透明白底白字状态徽章（按卡 status 切文案）
  &__banner-status {
    padding: 4rpx 20rpx;
    border-radius: 999rpx;
    background-color: rgba(255, 255, 255, 0.3);
    font-size: 22rpx;
    color: #ffffff;
  }

  // 多轮中奖轮次小标签（winRound>1 渲染，原抽奖记录页信息随合并迁入）
  &__banner-round {
    padding: 4rpx 20rpx;
    border-radius: 999rpx;
    background-color: rgba(255, 255, 255, 0.3);
    font-size: 22rpx;
    color: #ffffff;
  }

  &__banner-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 40rpx;
    font-weight: 700;
    color: #ffffff;
  }

  // 票券撕纸缺口圆（页面底色圆压在分界线上，卡片 overflow hidden 裁掉外半圆）：
  // 票头处圆心对齐底边虚线（bottom -10rpx）；分隔线处由 __divider 嵌套覆盖为 top 定位
  &__notch {
    position: absolute;
    width: 20rpx;
    height: 20rpx;
    border-radius: 50%;
    background-color: #f2efe9;

    &--left {
      left: -10rpx;
    }

    &--right {
      right: -10rpx;
    }
  }

  &__body {
    padding: 32rpx;
  }

  &__section-label {
    font-size: 30rpx;
    font-weight: 600;
    color: #333333;
  }

  // 奖品名称盒：浅黄底金棕字居中（设计稿奖品区样式）
  &__prize-box {
    margin-top: 20rpx;
    padding: 28rpx 24rpx;
    background-color: #fbf3e3;
    border: 2rpx solid #e8d5a8;
    border-radius: 16rpx;
    text-align: center;
    font-size: 32rpx;
    font-weight: 500;
    color: #c9962e;
  }

  // 撕纸分隔线：负 margin 抵消票身左右 padding 撑满卡宽 + 两侧缺口圆（top -11rpx 使圆心对齐虚线）
  &__divider {
    position: relative;
    margin: 32rpx -32rpx;
    border-top: 2rpx dashed #e5e0d8;

    .lottery__notch {
      top: -11rpx;
      bottom: auto;
    }
  }

  &__nums-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20rpx;
  }

  &__nums-count {
    font-size: 26rpx;
    color: #999999;
  }

  // 号码网格 5 列（flex wrap，小程序兼容性比 display:grid 稳）
  &__nums {
    display: flex;
    flex-wrap: wrap;
    gap: 12rpx;
  }

  &__num {
    box-sizing: border-box;
    width: calc((100% - 48rpx) / 5);
    padding: 20rpx 0;
    text-align: center;
    background-color: #fbf0dc;
    border-radius: 20rpx;
    font-size: 36rpx;
    font-weight: 600;
    color: #e8933b;

    // 中奖号码高亮（仅 win 态命中号码）：实心琥珀底白字（设计稿中奖卡样式）
    &--hit {
      background-color: #f7b24d;
      color: #ffffff;
    }
  }

  // 已开奖结果区：emoji + 文案居中（win 🥳 / miss 😭；pending 不渲染）
  &__result {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12rpx;
    margin-top: 32rpx;
  }

  &__result-emoji {
    font-size: 76rpx;
    line-height: 1;
  }

  &__result-text {
    font-size: 28rpx;
    color: #999999;

    &--win {
      color: #e10d0d;
      font-size: 32rpx; // 比未中奖文案（28rpx）大一级
      font-weight: 700; // 加粗突出中奖结果
    }
  }
}
</style>
