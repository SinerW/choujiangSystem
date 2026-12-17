<template>
  <view class="result">
    <!-- 身份栏：openId → peopleCode 定位答题人 -->
    <view class="result__meta">
      <text v-if="person && person.peopleName" class="result__person">答题人：{{ person.peopleName }}</text>
      <text v-else-if="openid" class="result__person result__person--warn">身份识别中，结果将按连接身份下发</text>
      <text v-else class="result__person result__person--warn">未携带 openId，结果将按连接身份下发</text>
      <text class="result__sub">答卷已提交，得票结果由现场统一下发，请稍候</text>
    </view>

    <!-- 连接状态：connecting 连接中 / waiting 已连接等推送 / error 重连次数用尽 -->
    <view class="result__status">
      <text v-if="wsStatus === 'connecting'" class="result__status-text">正在连接结果通道…</text>
      <text v-else-if="wsStatus === 'waiting'" class="result__status-text">已连接，等待投票结果推送…</text>
      <template v-else>
        <text class="result__status-text result__status-text--error">结果通道连接失败</text>
        <button class="result__retry" @click="startWs">重新连接</button>
      </template>
    </view>

    <!-- 结果列表：本人每题各名次所选人员的得票数（数字 0 → 真实票数滚动） -->
    <view v-if="results.length" class="result__list">
      <view v-for="q in results" :key="q.problemCode" class="result__item">
        <view class="result__title">{{ q.problemName || '投票题目' }}</view>
        <view v-for="r in q.ranks" :key="r.rank" class="result__row">
          <text class="result__rank">第 {{ r.rank }} 名</text>
          <text class="result__name">{{ nameOf(r) }}</text>
          <view class="result__count">
            <text class="result__num">{{ shown[countKey(q, r)] || 0 }}</text>
            <text class="result__unit">票</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import api from '@/api'
import { connectWs, closeWs } from '@/utils/ws'

const openid = ref('') // 问卷页提交成功后跳转携带的 openId
const person = ref(null) // 18 号按 openId 定位的答题人（openid 未注册人员池时为 null，降级按 WS 连接身份收推送）
const peoplePool = ref([]) // 15 号人员池：推送只带 peopleCode 时兜底拼姓名
const results = ref([]) // WS 推送的本人答卷结果：[{ problemCode, problemName, ranks: [{ rank, peopleCode, peopleName, voteCount }] }]
const shown = reactive({}) // 滚动动画当前展示值：problemCode:rank → 数字（0 起滚到真实票数）
const wsStatus = ref('connecting') // connecting 连接中 / waiting 已连接等推送 / error 连接失败

onLoad((options) => {
  openid.value = decodeURIComponent((options && options.openid) || '')
  init()
})

onUnload(() => {
  stopAnim()
  closeWs()
})

/** 进入页面：优先 openId→peopleCode 定位身份（18 号），随后建立 WS 等待结果推送 */
async function init() {
  // 人员池并行拉取（仅姓名兜底用），失败不影响主流程
  const poolTask = api.getPeopleList().catch(() => [])
  if (openid.value) {
    // 18 号查不到属预期（openid 未注册人员池），降级为 null 走「按连接身份下发」提示，不算页面错误
    person.value = await api.getPeopleByOpenid(openid.value).catch(() => null)
  }
  peoplePool.value = await poolTask
  startWs()
}

function startWs() {
  wsStatus.value = 'connecting'
  connectWs({
    onOpen: () => {
      wsStatus.value = 'waiting'
    },
    onMessage: handleWsMessage,
    onClose: (giveUp) => {
      if (giveUp) wsStatus.value = 'error'
    }
  })
}

/** WS 推送处理：只认 PROBLEM_RESULT（本人各题各名次得票，点对点，契约见 NEED_API.md 第 4 节） */
function handleWsMessage(msg) {
  if (!msg || msg.type !== 'PROBLEM_RESULT') return
  const data = msg.data || {}
  results.value = (data.answers || []).map((a) => ({
    problemCode: a.problemCode || '',
    problemName: a.problemName || '',
    ranks: (a.ranks || []).map((r) => ({
      rank: r.rank,
      peopleCode: r.peopleCode || '',
      peopleName: r.peopleName || '',
      voteCount: Number(r.voteCount) || 0
    }))
  }))
  startCountUp()
}

/** 名次候选人展示名：推送带姓名用推送的，缺了用 15 号人员池拼，再缺用员工编码兜底 */
function nameOf(r) {
  if (r.peopleName) return r.peopleName
  const p = peoplePool.value.find((x) => x.peopleCode === r.peopleCode)
  return (p && p.peopleName) || r.peopleCode || '--'
}

// ==================== 得票数字滚动（0 → 真实票数，easeOut 约 1 秒） ====================

let animTimer = null

function countKey(q, r) {
  return `${q.problemCode}:${r.rank}`
}

/** 数字滚动：所有名次共用一个定时器按进度插值（easeOutCubic 先快后慢），每次新推送都从 0 重滚 */
function startCountUp() {
  stopAnim()
  const targets = []
  results.value.forEach((q) => {
    ;(q.ranks || []).forEach((r) => {
      targets.push({ key: countKey(q, r), target: Number(r.voteCount) || 0 })
    })
  })
  const startAt = Date.now()
  const DURATION = 1000
  animTimer = setInterval(() => {
    const p = Math.min((Date.now() - startAt) / DURATION, 1)
    const eased = 1 - Math.pow(1 - p, 3)
    targets.forEach((t) => {
      shown[t.key] = Math.round(t.target * eased)
    })
    if (p >= 1) stopAnim()
  }, 33)
}

function stopAnim() {
  if (animTimer) {
    clearInterval(animTimer)
    animTimer = null
  }
}
</script>

<style lang="scss" scoped>
.result {
  min-height: 100vh;
  padding: 32rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__meta {
    padding: 24rpx;
    background-color: #ffffff;
    border-radius: 12rpx;
    display: flex;
    flex-direction: column;
    gap: 8rpx;
  }

  &__person {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;

    &--warn {
      color: #e6a23c;
      font-size: 26rpx;
      font-weight: 400;
    }
  }

  &__sub {
    font-size: 24rpx;
    color: #909399;
  }

  &__status {
    margin-top: 24rpx;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16rpx;
  }

  &__status-text {
    font-size: 26rpx;
    color: #909399;

    &--error {
      color: #f56c6c;
    }
  }

  &__retry {
    width: 320rpx;
    height: 72rpx;
    line-height: 72rpx;
    font-size: 28rpx;
    color: #ffffff;
    background-color: #3392ff;
    border-radius: 36rpx;

    &::after {
      border: none;
    }
  }

  &__list {
    margin-top: 24rpx;
    display: flex;
    flex-direction: column;
    gap: 24rpx;
  }

  &__item {
    padding: 24rpx;
    background-color: #ffffff;
    border-radius: 12rpx;
  }

  &__title {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;
    line-height: 1.5;
  }

  &__row {
    display: flex;
    align-items: center;
    margin-top: 20rpx;
  }

  &__rank {
    flex-shrink: 0;
    width: 140rpx;
    font-size: 26rpx;
    color: #909399;
  }

  &__name {
    flex: 1;
    font-size: 28rpx;
    color: #303133;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__count {
    flex-shrink: 0;
    display: flex;
    align-items: baseline;
    gap: 4rpx;
  }

  &__num {
    min-width: 72rpx;
    font-size: 44rpx;
    font-weight: 700;
    color: #3392ff;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  &__unit {
    font-size: 24rpx;
    color: #909399;
  }
}
</style>
