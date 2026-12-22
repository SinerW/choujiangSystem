<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'
import { connectWs, closeWs } from '@/utils/ws'
import { removeWin } from '@/utils/winRecord'

// 抽奖记录页：展示本人的已定局参与记录（2026-12-22 起数据源为 UnPrizePeopleApi 2 号 /my/history，由 /my/win 改名扩展）：
// ① REST /my/history 兜底（每次 onShow 重拉，服务端权威）：返回已定局的行、按最近动态倒序，两类行混排前端按 win 自辨——
//    中奖行（winNumber 非 null，winRound=第几轮）：红字「您中奖了，中奖号码是 N」+ 票号网格红色高亮中奖号码；
//    已开奖未中奖行（winNumber=null 且 prizeEnable=false）：标「该奖项未中奖」，票号网格正常色展示；
// ② WS PRIZE_WIN 实时插卡（推送为主，仅中奖者本人、无补发）：中奖信息后端已落库，本页不再走 storage 回放
//    （utils/winRecord.js 由 nav/票号页继续落库，本页仅在 PRIZE_ASSIGN 到达时顺手清理残留记忆）。
// WS 生命周期同 nav/票号页：onShow 连接 / onHide、onUnload 断开；
// PRIZE_ASSIGN（重新构建 = 重新抽奖，接口 8 已清空该奖品历史中奖记录）到达即清除该奖品本地卡片。

const openid = ref('')
const loading = ref(true)
const notBound = ref(false) // openid 未绑定任何人员（接口校验「人员不存在」）：引导先扫码签到
const records = ref([]) // [{ id, prizeCode, prizeName, activityCode, activityName, numbers, win, winRound, winNumber }]
const nameFetched = new Set() // 已反查过名称的活动编码，防重复请求（奖品名行自带无需反查）

const emptyTip = computed(() => {
  if (notBound.value) return '还未绑定人员身份，请先扫码签到完成绑定'
  if (!openid.value) return '未获取到登录身份，请重新进入小程序'
  return '暂无抽奖记录，参与抽奖并等开奖后来看看'
})

onLoad((options = {}) => {
  openid.value = decodeURIComponent(options.openid || '')
})

// URL 未带 openid（理论上 nav 入口必带）时降级走登录态换取，拿到后再拉记录
onShow(() => {
  connectWs({ onMessage: handleWsMessage })
  ensureOpenidThenLoad()
})

onHide(() => closeWs())
onUnload(() => closeWs())

async function ensureOpenidThenLoad() {
  if (!openid.value) openid.value = await fetchOpenid()
  loadRecords()
}

/** 拉取参与记录（UnPrizePeopleApi 2 号 /my/history，body 小写 openid）；openid 未绑定人员置 notBound 引导先签到 */
async function loadRecords() {
  loading.value = true
  notBound.value = false
  try {
    const rows = (await api.getMyHistoryRecords(openid.value)) || []
    records.value = rows.map(rowToCard)
  } catch (e) {
    if (e && e.msg && String(e.msg).includes('人员不存在')) {
      notBound.value = true
      records.value = []
    }
    // 其余失败（网络等）保留旧列表展示，不打扰用户
  } finally {
    loading.value = false
    resolveNames()
  }
}

/** 行 → 记录卡（/my/history 中奖行与已开奖未中奖行混排，win 标记二分；接口已按最近动态倒序，前端不重排）：
 *  prizeName 行自带（联表字段）；同奖项多轮中奖是多行（winRound 区分，卡片按行铺开）；
 *  winNumber 判 null（开奖前 null 语义，null 即未中奖行）；prizeNumber 为「12||5||33」拼接串需 split
 *  （过滤空段防空串混入，数字排序仅整理展示），网格中命中 winNumber 的票号红色高亮 */
function rowToCard(row) {
  const winNumber = row.winNumber == null ? '' : String(row.winNumber)
  return {
    id: row.id,
    prizeCode: row.prizeCode,
    prizeName: row.prizeName || '',
    activityCode: row.activityCode || '',
    activityName: '',
    numbers: String(row.prizeNumber || '')
      .split('||')
      .filter((n) => n !== '')
      .sort((a, b) => a - b),
    win: !!winNumber,
    winRound: row.winRound == null ? null : row.winRound,
    winNumber
  }
}

/** WS 消息分派两类：
 *  PRIZE_WIN（中奖者本人定向推送，无补发）：中奖卡插到最前 + success 图标报喜——服务端已落库（下次拉取
 *  /my/history 即含此条），本地不再落 storage；同奖品同号码防御去重，多轮中奖同奖品允许多张卡共存；
 *  PRIZE_ASSIGN（重新构建 = 重新抽奖）：该奖品历史中奖记录已被后端清空（接口 8），本地卡片移除，
 *  并顺手清掉 nav/票号页落库的 storage 记忆，避免残留已被服务端重置的中奖 */
function handleWsMessage(msg) {
  if (!msg || !msg.type || !msg.data) return
  if (msg.type === 'PRIZE_WIN' && msg.data.prizeCode) {
    const winNumber = msg.data.number == null ? '' : String(msg.data.number)
    records.value = [
      {
        id: null,
        prizeCode: msg.data.prizeCode,
        prizeName: msg.data.prizeName || '',
        activityCode: msg.data.activityCode || '',
        activityName: '',
        numbers: [], // PRIZE_WIN 只带中奖号码、无完整票号列表，网格不渲染（以红字号码展示）；下次拉取 /my/history 即有完整网格
        win: true,
        winRound: msg.data.winRound == null ? null : msg.data.winRound,
        winNumber
      },
      ...records.value.filter((r) => !(r.prizeCode === msg.data.prizeCode && r.winNumber === winNumber))
    ]
    resolveNames()
    uni.showToast({ title: '恭喜中奖！', icon: 'success' })
    return
  }
  if (msg.type === 'PRIZE_ASSIGN' && msg.data.prizeCode) {
    removeWin(msg.data.prizeCode)
    records.value = records.value.filter((r) => r.prizeCode !== msg.data.prizeCode)
  }
}

/** 反查活动名（行自带 prizeName 无需反查奖品，仅 activityName 无联表字段）：
 *  silent 接口失败留空，展示层兜底显示编码；同编码只查一次（nameFetched 去重） */
async function resolveNames() {
  const needActivity = new Set()
  records.value.forEach((r) => {
    if (!r.activityName && r.activityCode && !nameFetched.has(r.activityCode)) needActivity.add(r.activityCode)
  })
  needActivity.forEach((code) => {
    nameFetched.add(code)
    api.getActivityByCode(code).then((a) => {
      if (!a || !a.activityName) return
      records.value.forEach((r) => {
        if (r.activityCode === code) r.activityName = a.activityName
      })
    }).catch(() => {})
  })
}
</script>

<template>
  <view class="record">
    <view class="record__title">抽奖记录</view>

    <!-- 加载中 -->
    <view v-if="loading" class="record__tip">加载中…</view>

    <!-- 空态三分支：未绑定人员（引导签到）/ 没拿到身份 / 还没有抽奖记录 -->
    <view v-else-if="notBound || !openid || !records.length" class="record__tip">{{ emptyTip }}</view>

    <!-- 记录卡片（/my/history 已按最近动态倒序返回，前端不重排）：中奖卡红字号码+网格高亮、未中奖卡灰字标状态 -->
    <view v-else class="record__list">
      <view v-for="r in records" :key="r.id ?? r.prizeCode + '-' + r.winNumber" class="record__card">
        <view class="record__card-head">
          <view class="record__prize-row">
            <text class="record__prize">{{ r.prizeName || r.prizeCode }}</text>
            <text v-if="r.win && r.winRound > 1" class="record__round">第{{ r.winRound }}轮</text>
          </view>
          <text class="record__activity">{{ r.activityName || r.activityCode }}</text>
        </view>
        <!-- 票号网格：REST 行自带该次参与全部票号，中奖卡命中号码红色高亮、未中奖卡正常色展示；
             WS 实时插卡 numbers 为空不渲染（下次拉取即有完整网格） -->
        <view v-if="r.numbers.length" class="record__nums">
          <view
            v-for="n in r.numbers"
            :key="n"
            class="record__num"
            :class="{ 'record__num--hit': n === r.winNumber }"
          >{{ n }}</view>
        </view>
        <!-- 状态二分（接口契约保证）：win=中奖行（winNumber 非 null）/ 已开奖未中奖行（winNumber=null 且 prizeEnable=false） -->
        <view v-if="r.win" class="record__status record__status--win">
          您中奖了，中奖号码是
          <!-- 号码红色加粗放大两个字号（26rpx → 34rpx） -->
          <text class="record__win-number">{{ r.winNumber }}</text>
        </view>
        <view v-else class="record__status">该奖项未中奖</view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.record {
  min-height: 100vh;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__title {
    margin-bottom: 32rpx;
    font-size: 34rpx;
    font-weight: 600;
    color: #303133;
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

  &__prize-row {
    display: flex;
    align-items: center;
    gap: 12rpx;
  }

  &__prize {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;
  }

  // 多轮中奖轮次小标签（winRound>1 才渲染，区分同奖项的多张卡）
  &__round {
    padding: 2rpx 12rpx;
    border-radius: 8rpx;
    background-color: rgba(230, 162, 60, 0.12);
    font-size: 22rpx;
    color: #e6a23c;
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

  // 中奖票号红色高亮（命中该行 winNumber；与下方中奖号码文案同色系）
  &__num--hit {
    background-color: rgba(229, 77, 66, 0.12);
    color: #e54d42;
  }

  &__status {
    margin-top: 20rpx;
    font-size: 26rpx;
    color: #999999;

    // 中奖行文字提为正文色，与灰色「未中奖」区分
    &--win {
      color: #303133;
    }
  }

  &__win-number {
    color: #e54d42; // 红色
    font-weight: 700; // 加粗
    font-size: 34rpx; // 放大两个字号（26rpx → 30 → 34）
  }
}
</style>
