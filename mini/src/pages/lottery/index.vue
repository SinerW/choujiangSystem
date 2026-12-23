<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'
import { connectWs, closeWs } from '@/utils/ws'
import { markWin } from '@/utils/winRecord'

// 抽奖票号页：展示本人在各奖项下分到的待开奖票号。数据双来源（UnPrizePeopleApi.md 接入注意 4「推送为主、查询兜底」）：
// ① REST 兜底：每次进页必调 UnPrizePeopleApi 1 号「查自己的参与票号」（body 小写 openid）——2026-12-22 契约收紧：
//    联表返回 UnPrizePeopleDetail（行自带 prizeName/prizeNum/prizeEnable），后端只返回进行中的行
//    （enable=true 且自己未中奖且所属奖品未抽完 prizeEnable 不为 false），前端无需再筛；已中奖行、
//    已开奖未中奖行都归 2 号 /my/history（「抽奖记录」页展示），中奖信息同时有 WS PRIZE_WIN 推送；
// ② WS 实时：管理端「构建抽奖人数」后逐人定向推 PRIZE_ASSIGN（data 含 activityCode/prizeCode/prizeName/numbers），
//    同奖品覆盖展示（WebSocketPrompt.md 第 5 节行为 8，以最后一次构建为准）；开奖时中奖者本人另收 PRIZE_WIN。
//    PRIZE_ASSIGN 先即时更新、再防抖静默重拉一次（loadMyTickets(silent)，以服务端数据为准）；
//    PRIZE_WIN 不重拉（REST /my 只返回未中奖行，重拉会把中奖卡挤掉）——本页进入会话内庆祝态：
//    中奖号码红色高亮 + 整页背景红黄绿三色循环闪烁，持续到中奖卡被移出列表为止。
// 票号不做 storage 缓存（UnPrizePeopleApi.md 注意 6：管理端重复构建会重置票号、旧号作废），每次进页以接口/最新推送为准。
// WS 无 PRIZE_ASSIGN/PRIZE_WIN 补发（WebSocketPrompt.md 第 6 节），掉线窗口期错过的推送靠顶部「刷新」手动兜底。

const openid = ref('')
const loading = ref(true)
const notBound = ref(false) // openid 未绑定任何人员（UnPrizePeopleApi 1 号校验返回「人员不存在」）：引导先扫码签到
const tickets = ref([]) // [{ prizeCode, prizeName, activityCode, activityName, numbers, winNumber }]，每奖项一张卡

let restLoaded = false // REST 首拉是否完成（完成前收到的 WS 推送先入暂存区，完成后合并，避免被 REST 结果覆盖旧号）
const wsPending = new Map() // prizeCode → WS 推送 data（restLoaded 前的暂存区；同 prizeCode 后到覆盖先到，即以最后一次构建为准）
const nameFetched = new Set() // 已反查过名称的活动编码，防重复请求（奖品名行自带无需反查）
let wsReloadTimer = null // WS 收到新数据后触发重拉的防抖定时器（连续推送合并为一次重拉）

const emptyTip = computed(() => {
  if (notBound.value) return '还未绑定人员身份，请先扫码签到完成绑定'
  if (!openid.value) return '未获取到登录身份，请重新进入小程序'
  return '暂无票号，等待管理员生成抽奖号码'
})

// 庆祝态开关：任一奖项卡带会话内中奖标记（winNumber）时整页背景红黄绿闪烁。
// 不设定时器——与列表自洽：手动「刷新」后 /my 不再返回已中奖行、卡被移出，闪烁自然停止
const hasWin = computed(() => tickets.value.some((t) => t.winNumber))

onLoad((options = {}) => {
  openid.value = decodeURIComponent(options.openid || '')
})

// WS 生命周期与 nav 页同一模式：onShow 连接 / onHide、onUnload 断开（ws.js 单例，跳页时序安全）；
// nav 页 onHide 先 closeWs、本页 onShow 再连，返回 nav 页时 nav onShow 重连
onShow(() => {
  connectWs({ onMessage: handleWsMessage })
  ensureOpenidThenLoad()
})

onHide(() => {
  clearTimeout(wsReloadTimer)
  closeWs()
})
onUnload(() => {
  clearTimeout(wsReloadTimer)
  closeWs()
})

/** URL 未带 openid（理论上 nav 入口必带）时降级走登录态换取，拿到后再拉票号 */
async function ensureOpenidThenLoad() {
  if (!openid.value) openid.value = await fetchOpenid()
  loadMyTickets()
}

/** REST 兜底拉票号（UnPrizePeopleApi 1 号）：每个奖项一行，prizeNumber 为「12||5||33」拼接串需 split
 *  （分隔符是两个竖线，过滤空段防空串混入；票号数字排序仅整理展示）；空数组 = 还没构建，不算错误；
 *  openid 未绑定人员时 code=1 msg「人员不存在」，置 notBound 引导先签到（silent 接口不弹 toast，页面自己渲染提示）
 *  silent=true（WS 触发的静默重拉）不置 loading：列表保持可见、数据无感对齐，避免每次推送都闪「加载中」；
 *  手动点「刷新」仍走带 loading 的完整刷新 */
async function loadMyTickets(silent = false) {
  if (!silent) loading.value = true
  notBound.value = false
  restLoaded = false
  // 先记下会话内已中奖的卡：/my 只返回未中奖行，静默重拉需要把它们补回（保住庆祝态）
  const wonBefore = tickets.value.filter((t) => t.winNumber)
  try {
    const rows = (await api.getMyPrizeNumbers(openid.value)) || []
    // 2026-12-22 契约收紧：后端只返回进行中的行（enable=true 且未中奖且所属奖品未抽完 prizeEnable 不为 false），
    // 前端无需再筛；已中奖行、已开奖未中奖行归 /my/history「抽奖记录」页。
    // prizeName 行自带（联表字段），仅活动名仍需按 code 反查。winNumber 为 WS PRIZE_WIN 到达时的会话内中奖标记
    tickets.value = rows
      .map((row) => ({
        prizeCode: row.prizeCode,
        prizeName: row.prizeName || '',
        activityCode: row.activityCode || '',
        activityName: '',
        numbers: String(row.prizeNumber || '')
          .split('||')
          .filter((n) => n !== '')
          .sort((a, b) => a - b),
        winNumber: ''
      }))
    // 静默重拉（WS 触发）补回已中奖卡：不补回的话其他奖项的构建推送会把中奖卡挤掉、庆祝中断；
    // 手动「刷新」（silent=false）不补回——以服务端为准，主动刷新即视为结束庆祝，中奖信息看「抽奖记录」页
    if (silent) {
      wonBefore.forEach((w) => {
        if (!tickets.value.some((t) => t.prizeCode === w.prizeCode)) tickets.value.push(w)
      })
    }
  } catch (e) {
    if (e && e.msg && String(e.msg).includes('人员不存在')) {
      notBound.value = true
      tickets.value = []
    }
    // 其余失败（网络等）保留旧列表展示，不打扰用户
  } finally {
    loading.value = false
    restLoaded = true
    // 合并拉取期间已到达的 WS 推送（以推送为准：推送代表最新一次构建，REST 可能是旧数据）
    wsPending.forEach((data) => upsertFromWs(data))
    wsPending.clear()
    resolveNames()
  }
}

/** WS 消息分派两类，行为分叉：
 *  PRIZE_WIN（仅中奖者本人定向推送，无补发）：只做会话内庆祝、不重拉——落 storage 供「抽奖记录」页回放
 *  （/my 不返回中奖行），本页把对应奖项卡转为中奖态（winNumber 红字展示在票号下方）+ success 图标报喜，
 *  卡带标记后整页背景红黄绿闪烁（hasWin）；一旦重拉中奖卡会被 /my 挤掉，庆祝态全丢，故此分支绝不调 loadMyTickets；
 *  PRIZE_ASSIGN（奖项票号分配推送）：REST 未完成先暂存（完成后由 loadMyTickets 统一合并），
 *  已完成先 upsert 对应奖项卡（即时反馈），随后防抖重拉对齐服务端 */
function handleWsMessage(msg) {
  if (!msg || !msg.type || !msg.data) return
  if (msg.type === 'PRIZE_WIN' && msg.data.prizeCode) {
    // 中奖只做会话内庆祝、不重拉：REST /my 只返回未中奖行，重拉会把中奖卡挤掉、高亮与背景闪烁全消失
    markWin(msg.data)
    uni.showToast({ title: '恭喜中奖！', icon: 'success' })
    const row = tickets.value.find((t) => t.prizeCode === msg.data.prizeCode)
    if (row) row.winNumber = msg.data.number == null ? '' : String(msg.data.number)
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

/** PRIZE_ASSIGN 专用的兜底重拉（PRIZE_WIN 不走这里——中奖不刷新页面，见 handleWsMessage）：
 *  300ms 防抖合并连续推送（如逐人构建后的连发推送只重拉一次）；
 *  重拉期间新到的推送走 wsPending 暂存、完成后统一合并（restLoaded 开关保证不被旧响应覆盖） */
function scheduleWsReload() {
  clearTimeout(wsReloadTimer)
  wsReloadTimer = setTimeout(() => loadMyTickets(true), 300)
}

/** 按 prizeCode 定位奖项卡 upsert（重复构建后重收推送即覆盖旧号，卡不存在则新增）；
 *  2026-12-22 新契约下已中奖行保留、中奖者不参与重新发号，winNumber 中奖标记保留不清（庆祝态兜底保护） */
function upsertFromWs(data) {
  const row = tickets.value.find((t) => t.prizeCode === data.prizeCode)
  const patch = {
    prizeCode: data.prizeCode,
    prizeName: data.prizeName || '',
    activityCode: data.activityCode || '',
    numbers: (data.numbers || []).slice().sort((a, b) => a - b),
    winNumber: row && row.winNumber ? row.winNumber : ''
  }
  if (row) Object.assign(row, patch)
  else tickets.value.push(patch)
  resolveNames()
}

/** 反查活动名（REST 行自带 prizeName 无需反查奖品，仅 activityName 无联表字段）：
 *  silent 接口失败留空，展示层兜底显示编码；同编码只查一次（nameFetched 去重） */
async function resolveNames() {
  const needActivity = new Set()
  tickets.value.forEach((t) => {
    if (!t.activityName && t.activityCode && !nameFetched.has(t.activityCode)) needActivity.add(t.activityCode)
  })
  needActivity.forEach((code) => {
    nameFetched.add(code)
    api.getActivityByCode(code).then((a) => {
      if (!a || !a.activityName) return
      tickets.value.forEach((t) => {
        if (t.activityCode === code) t.activityName = a.activityName
      })
    }).catch(() => {})
  })
}
</script>

<template>
  <view class="lottery" :class="{ 'lottery--win-flash': hasWin }">
    <view class="lottery__header">
      <view class="lottery__title">我的抽奖票号</view>
      <!-- 手动刷新：WS 无 PRIZE_ASSIGN 补发，掉线窗口期错过的推送靠它兜底（UnPrizePeopleApi 注意 6：以接口/最新推送为准） -->
      <text class="lottery__refresh" @click="loadMyTickets">刷新</text>
    </view>

    <!-- 加载中 -->
    <view v-if="loading" class="lottery__tip">加载中…</view>

    <!-- 空态三分支：未绑定人员（引导签到）/ 没拿到身份 / 还未分配票号（空数组不算错误） -->
    <view v-else-if="notBound || !openid || !tickets.length" class="lottery__tip">{{ emptyTip }}</view>

    <!-- 票号卡片：每奖项一张（REST 行按 prizeCode 区分；WS PRIZE_ASSIGN 按 prizeCode upsert 同卡） -->
    <view v-else class="lottery__list">
      <view v-for="t in tickets" :key="t.prizeCode" class="lottery__card">
        <view class="lottery__card-head">
          <text class="lottery__prize">{{ t.prizeName || t.prizeCode }}</text>
          <text class="lottery__activity">{{ t.activityName || t.activityCode }}</text>
        </view>
        <view class="lottery__nums">
          <!-- 票号全局不重复（UnPrizePeopleApi.md：1~N 恰好分完），可直接作 key；数字字符串原样展示，如需 007 补零效果后续再加；
               中奖票号红色高亮（WS PRIZE_WIN 会话内标记命中），未中奖保持默认橙色 -->
          <view
            v-for="n in t.numbers"
            :key="n"
            class="lottery__num"
            :class="{ 'lottery__num--hit': n === t.winNumber }"
          >{{ n }}</view>
        </view>
        <!-- 中奖态（WS PRIZE_WIN 到达时的会话内标记，刷新后该行不再出现在 /my）：号码红色加粗放大两个字号 -->
        <view v-if="t.winNumber" class="lottery__status lottery__status--win">
          您中奖了，中奖号码是
          <text class="lottery__win-number">{{ t.winNumber }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.lottery {
  min-height: 100vh;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 32rpx;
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

  &__card {
    padding: 32rpx;
    background-color: #ffffff;
    border-radius: 16rpx;
    box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.04);
  }

  &__card-head {
    display: flex;
    flex-direction: column;
    gap: 8rpx;
    margin-bottom: 24rpx;
  }

  &__prize {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;
  }

  &__activity {
    font-size: 24rpx;
    color: #999999;
  }

  &__nums {
    display: flex;
    flex-wrap: wrap;
    gap: 16rpx;
  }

  &__num {
    min-width: 104rpx;
    padding: 12rpx 0;
    text-align: center;
    background-color: rgba(230, 162, 60, 0.12);
    border-radius: 8rpx;
    font-size: 32rpx;
    font-weight: 600;
    color: #e6a23c;
  }

  // 中奖票号红色高亮（WS PRIZE_WIN 会话内标记命中；与下方中奖号码文案同色系）
  &__num--hit {
    background-color: rgba(229, 77, 66, 0.12);
    color: #e54d42;
  }

  &__status {
    margin-top: 20rpx;
    font-size: 26rpx;
    color: #999999;

    // 中奖行文字提为正文色
    &--win {
      color: #303133;
    }
  }

  &__win-number {
    color: #e54d42; // 红色
    font-weight: 700; // 加粗
    font-size: 34rpx; // 放大两个字号（26rpx → 30 → 34）
  }

  // 中奖庆祝态（hasWin：任一卡带会话内 winNumber）：整页背景红黄绿三色循环闪烁；
  // 手动「刷新」后中奖卡被 /my 移出、hasWin 变 false，类名随之摘除闪烁停止
  &--win-flash {
    animation: lottery-win-flash 1.2s infinite;
  }
}

// 三色硬切关键帧（关键帧内成对百分比锁色，色块间不做渐变过渡才有「闪烁」感）：红 → 黄 → 绿，单周期 1.2s
@keyframes lottery-win-flash {
  0%, 32% { background-color: #e54d42; }
  33%, 65% { background-color: #ffd86e; }
  66%, 100% { background-color: #67c23a; }
}
</style>
