<script setup>
import { ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'
import { connectWs, closeWs } from '@/utils/ws'
import { hasAnswered, hasSeen, markSeen, markVotes } from '@/utils/answered'
import { markWin } from '@/utils/winRecord'

// 功能导航页：提供 问卷 / 抽奖 / 抽奖记录 三个入口栏；进页自检按 openid 查该员工在当前普通活动
// （activityType=0，后端取最新一条）的签到状态——已签到留守本页，未签到自动转签到页走签到流程
const openid = ref('')
const peopleCode = ref('')

onLoad((options = {}) => {
  openid.value = decodeURIComponent(options.openid || '')
  peopleCode.value = decodeURIComponent(options.peopleCode || '')
  checkSigned(options)
})

/** 进页自检：openid 取 URL 参数（checkin 页 redirectTo 带入），缺省降级走登录态换取
 *  （fetchOpenid：缓存 → uni.login + wx-login）；两处都拿不到无法查询，直接转签到页。
 *  调 UnActivityPeopleApi 12 号 checkSign（body 只收小写 openid，查「当前进行中的活动」签到状态）：
 *  已签到留守本页（补齐后端返回的 peopleCode）；未签到转签到页；
 *  查询失败（http 已 silent 这里兜底）——URL 带全 openid+peopleCode
 *  （checkin 页自检通过才会带全，可信）留守，否则也转签到页 */
async function checkSigned(options = {}) {
  if (!openid.value) openid.value = await fetchOpenid()
  if (!openid.value) {
    toCheckin(options)
    return
  }
  try {
    const res = await api.checkSign(openid.value)
    if (res && res.signed) {
      peopleCode.value = res.peopleCode || peopleCode.value
      return
    }
    toCheckin(options)
  } catch (e) {
    if (!peopleCode.value) toCheckin(options)
  }
}

/** 未签到兜底：redirectTo 替换本页，防止回退退回无服务的导航页；
 *  扫码直达本页时把 token/scene/q 原样透传（再编码一道，签到页 onLoad 里统一解码），
 *  签到页据此继续解析签到码，避免扫码参数丢失后一直提示「签到码无效」 */
function toCheckin(options = {}) {
  const query = ['token', 'scene', 'q']
    .filter((key) => options[key])
    .map((key) => `${key}=${encodeURIComponent(options[key])}`)
    .join('&')
  uni.redirectTo({ url: `/pages/checkin/index${query ? `?${query}` : ''}` })
}

/** 问卷入口：跳问卷填写页并携带身份参数（openid + peopleCode，均已经进页自检确认，可信）——
 *  问卷页有直传身份时免 18 号反查 openid 未注册导致的「未识别答题人」；navigateTo 保留返回本页切换「抽奖」入口的能力。
 *  ⚠️ 活动编码本页没有，问卷页仍从扫码参数解析（入口直跳暂会提示「未识别到活动编码」，来源待需求定稿） */
function handleQuestion() {
  uni.navigateTo({
    url: `/pages/problem/index?openid=${encodeURIComponent(openid.value)}&peopleCode=${encodeURIComponent(peopleCode.value)}`
  })
}

/** 抽奖入口：跳抽奖票号页并携带身份参数（openid + peopleCode，同问卷入口传参）——
 *  票号页进页凭 openid 调 UnPrizePeopleApi「查自己的参与票号」兜底拉号，停留时靠 WS PRIZE_ASSIGN 实时刷新；
 *  navigateTo 保留返回本页切换「问卷」入口的能力 */
function handleLottery() {
  uni.navigateTo({
    url: `/pages/lottery/index?openid=${encodeURIComponent(openid.value)}&peopleCode=${encodeURIComponent(peopleCode.value)}`
  })
}

/** 抽奖记录入口：跳开奖记录页（enable=false 历史分配行 + winPrize 中奖状态），
 *  与「抽奖」入口同源接口（UnPrizePeopleApi 1 号）按 enable 过滤分流，传参同问卷/抽奖入口 */
function handleLotteryRecord() {
  uni.navigateTo({
    url: `/pages/lotteryResult/index?openid=${encodeURIComponent(openid.value)}&peopleCode=${encodeURIComponent(peopleCode.value)}`
  })
}

// ==================== WS 开题广播/得票推送监听（WebSocketPrompt.md 第 4/5 节；管理端 50 号逐题推送） ====================
// 用户停留在导航页时收到 PROBLEM_START（单题广播，data 含 activityCode/problemCode/problemName/problemNo/problemNum）
// → toast 题干提示并自动带入问卷页；另会收到 PROBLEM_RESULT（题目关闭统计后按人定向推送的本人得票，
// data 只有 problemCode/votes 无题干上下文）→ 落 storage + 轻提示，完整展示在问卷页内。
// ws.js 为单例连接：跳问卷页时本页 onHide 先 closeWs、问卷页 onLoad 再连，时序安全，回本页 onShow 重连。
// 注意重连必触发服务端「当前题」补发（2026-12-20 新增补发机制），handleWsMessage 按 problemCode 去重防反复弹跳
onShow(() => {
  connectWs({
    onMessage: handleWsMessage
    // onClose 静默：导航页不是唯一等待场景，断线重连由 ws.js 兜底，失败不打扰用户
  })
})

onHide(() => closeWs())
onUnload(() => closeWs())

/** WS 消息分派：PROBLEM_RESULT（本人得票定向推送）与 PROBLEM_START（开题广播/补发）两类。
 *  得票：落 storage（问卷页重进回放「我的得票」），本页只轻提示不跳转——payload 只有 problemCode/votes，
 *  无题干/名次上下文，问卷页展示才是完整体验。
 *  开题：跳问卷页并透传广播里的题目信息（activityCode + problemCode/problemName/problemNo/problemNum，
 *  问卷页凭 problemCode/problemNum 进页即渲染单题，不掉进等待态也不必再调 38 号补题）。
 *  去重（WebSocketPrompt.md 第 5 节行为 7，必做）：已作答（storage 持久记忆）或本会话已展示过的题
 *  不再 toast/跳转——答题返回本页必触发重连补发，不去重会把用户反复弹回问卷页 */
function handleWsMessage(msg) {
  if (!msg || !msg.type || !msg.data) return
  if (msg.type === 'PROBLEM_RESULT') {
    const votes = Array.isArray(msg.data.votes)
      ? msg.data.votes
      : String(msg.data.resultCount || '').split('||').map((n) => parseInt(n, 10) || 0)
    markVotes(msg.data.problemCode, votes)
    uni.showToast({ title: '有题目的得票结果已出，可进「问卷」查看', icon: 'none' })
    return
  }
  if (msg.type === 'PRIZE_ASSIGN') {
    // 票号分配推送（管理端「构建抽奖人数」后逐人定向推，WebSocketPrompt.md 第 4 节）：本页不消费数据只轻提示
    // 引导进「抽奖」查看——票号页进页必调 REST 兜底接口，与推送数据一致（UnPrizePeopleApi.md 接入注意 4）；
    // 无补发机制（WebSocketPrompt.md 第 6 节）不会因重连反复弹跳，无需去重
    const name = (msg.data && msg.data.prizeName) || '抽奖'
    uni.showToast({ title: `${name}票号已分配，可进「抽奖」查看`, icon: 'none' })
    return
  }
  if (msg.type === 'PRIZE_WIN') {
    // 中奖推送（仅中奖员工本人收到，无补发；data 含 activityCode/prizeCode/prizeName/number/peopleCode）：
    // 先落 storage（utils/winRecord.js）再报喜——/my 不返回中奖行、中奖信息无 REST 兜底，不落库刷新即丢，
    // 「抽奖记录」页靠它回放中奖卡；用户停留本页时 toast 即时感知，号码详情进记录页看
    markWin(msg.data)
    uni.showToast({ title: '恭喜中奖！', icon: 'success' })
    return
  }
  if (msg.type !== 'PROBLEM_START' || !msg.data.problemCode) return
  const d = msg.data
  if (hasAnswered(d.problemCode) || hasSeen(d.problemCode)) return
  markSeen(d.problemCode)
  uni.showToast({
    title: d.problemName ? `新题目：${d.problemName}` : '新题目已开启',
    icon: 'none'
  })
  uni.navigateTo({
    url: `/pages/problem/index?openid=${encodeURIComponent(openid.value)}`
      + `&peopleCode=${encodeURIComponent(peopleCode.value)}`
      + `&activityCode=${encodeURIComponent(d.activityCode || '')}`
      + `&problemCode=${encodeURIComponent(d.problemCode || '')}`
      + `&problemName=${encodeURIComponent(d.problemName || '')}`
      + `&problemNo=${d.problemNo || ''}`
      + `&problemNum=${d.problemNum || ''}`
  })
}
</script>

<template>
  <view class="nav">
    <view class="nav__title">请选择服务</view>

    <view class="nav__opts">
      <!-- 问卷入口栏 -->
      <view class="nav__opt" @click="handleQuestion">
        <text class="nav__opt-icon nav__opt-icon--question">📝</text>
        <view class="nav__opt-body">
          <text class="nav__opt-name">问卷</text>
          <text class="nav__opt-desc">参与投票，选出你心中的最佳人选</text>
        </view>
        <text class="nav__opt-arrow">›</text>
      </view>

      <!-- 抽奖入口栏 -->
      <view class="nav__opt" @click="handleLottery">
        <text class="nav__opt-icon nav__opt-icon--lottery">🎁</text>
        <view class="nav__opt-body">
          <text class="nav__opt-name">抽奖</text>
          <text class="nav__opt-desc">参与抽奖，赢取幸运好礼</text>
        </view>
        <text class="nav__opt-arrow">›</text>
      </view>
      <!-- 参与过的抽奖记录入口：开奖/重建后失效的历史分配行（enable=false）含中奖状态，
           与上方「抽奖」入口的当前有效票号页（enable=true）同源接口按 enable 过滤分流 -->
      <view class="nav__opt" @click="handleLotteryRecord">
        <text class="nav__opt-icon nav__opt-icon--record">🏆</text>
        <view class="nav__opt-body">
          <text class="nav__opt-name">抽奖记录</text>
          <text class="nav__opt-desc">查看参与过的抽奖与中奖结果</text>
        </view>
        <text class="nav__opt-arrow">›</text>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.nav {
  min-height: 100vh;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__title {
    margin: 24rpx 0 32rpx;
    font-size: 34rpx;
    font-weight: 600;
    color: #303133;
  }

  &__opts {
    display: flex;
    flex-direction: column;
    gap: 24rpx;
  }

  &__opt {
    display: flex;
    align-items: center;
    gap: 24rpx;
    padding: 32rpx;
    background-color: #ffffff;
    border-radius: 16rpx;
    box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.04);
  }

  &__opt-icon {
    flex-shrink: 0;
    width: 88rpx;
    height: 88rpx;
    line-height: 88rpx;
    border-radius: 50%;
    font-size: 40rpx;
    text-align: center;

    &--question {
      background-color: rgba(51, 146, 255, 0.1);
    }

    &--lottery {
      background-color: rgba(230, 162, 60, 0.15);
    }

    &--record {
      background-color: rgba(103, 194, 58, 0.15);
    }
  }

  &__opt-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8rpx;
  }

  &__opt-name {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;
  }

  &__opt-desc {
    font-size: 24rpx;
    color: #999999;
  }

  &__opt-arrow {
    font-size: 44rpx;
    color: #c0c4cc;
  }
}
</style>
