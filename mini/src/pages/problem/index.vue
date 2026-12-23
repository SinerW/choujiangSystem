<script setup>
import { ref, computed } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'
import { connectWs, closeWs } from '@/utils/ws'
import { getAnsweredList, markAnswered, markSeen, getVotesMap, markVotes } from '@/utils/answered'

// 进入方式（2026-12-20 逐题推送改造，契约来源 choujiangDemo/docs/WebSocketPrompt.md + UnActivityProblemApi.md 第 9 节）：
// 仅功能导航页「问卷」入口跳入（URL 携带 openid/peopleCode），扫码进入废弃。问卷模型 = 管理端逐题广播
// （50 号 push/problem → WS PROBLEM_START，data 携带 { activityCode, problemCode, problemName, problemNo, problemNum }）：
// 本页只展示「当前广播的这道题」，不再一次性拉全量题单。到达路径：
// ① nav 页点「问卷」进来：连 WS，服务端把「当前题」补发过来（连接建立即发，晚进用户也能拿到）；
// ② nav 页收到广播/补发跳转进来：URL 直带题目信息，进页即渲染。
// 补发去重（后端 2026-12-20 新增补发机制，客户端必做）：连接建立（含断线重连）都会补发当前题，
// 按 problemCode 去重——同题重发不重置作答、已答的题不再重答（answered.js storage 记忆跨页面实例）；
// 38 号 REST 拉题保留为双保险（URL 字段不全时按题补齐）。
// 答完一题原地等下一题广播（每题一行调 45 号），不做整卷提交，也不跳结果页；
// 本人得票展示（2026-12-20 新增）：题目关闭统计后后端按人定向推送 WS PROBLEM_RESULT（votes 数组下标 0 = 第一名，
// UnActivityProblemApi.md 接口 11），本页内联展示「我的得票」卡——收到推送先用推送数据展示、随即调
// 53 号 count/people 主动拉一次校准（落库统计为准）；错过推送（离线）重进已答题时也主动调 53 号兜底拉一次；
// 得票落 storage（answered.js）跨页面实例回放；
// WS 握手 token 由 ws.js 内部 fetchWsToken 解决（缓存 → uni.login + wx-login）
const openid = ref('') // nav 页直传的 openid（极端缺省时本地换取兜底）
const passedPeopleCode = ref('') // nav 页直传的 peopleCode（答题人身份，有值则免 18 号反查）
const activityCode = ref('') // 当前问卷活动编码（广播/URL 携带）
const currentProblem = ref(null) // 当前广播的题目 { activityCode, problemCode, problemName, problemNo, problemNum }
const answeredMap = ref({}) // 已提交题集合：problemCode -> true（重复广播/再推同题不再重答、不冲掉已提交态）
const answerSlots = ref([]) // 本题名次答案数组（元素为 peopleCode，空位为 ''；互斥由 optionsFor 保证）
const membersLoadedCode = ref('') // 名单已加载成功的活动编码（同活动连播多题只拉一次，换活动才重拉）
const memberRecords = ref([]) // 活动人员关联记录（27 号，答题人 inList 校验 + 下拉选项）
const currentPerson = ref(null) // 答题人（直传 peopleCode 构造或 18 号反查，姓名靠人员池补拼）
const peoplePool = ref([]) // 15 号全量人员池（27 号关联记录只含 peopleCode，姓名靠池拼接）
const submitting = ref(false)
const submitError = ref('')
const loadError = ref('') // 名单/补题失败提示（题目本身已就绪仍可看，提交会被 inList 拦住）
const wsStatus = ref('connecting') // connecting 连接中 / waiting 已连接等广播 / error 连接失败

/** 人员池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 本活动可选人员（27 号关联记录 + 人员池拼接姓名；人员已删除时兜底显示员工编码；剔除答题人自己——答卷不能选自己） */
const memberOptions = computed(() =>
  memberRecords.value
    .filter((rec) => rec.peopleCode !== (currentPerson.value && currentPerson.value.peopleCode))
    .map((rec) => {
      const p = peopleMap.value.get(rec.peopleCode)
      return { peopleCode: rec.peopleCode, name: (p && p.peopleName) || rec.peopleCode }
    })
)

/** 答题人是否在本活动名单中（peopleCode 命中 27 号关联记录；未匹配到身份时为 false） */
const inList = computed(() => {
  if (!currentPerson.value || !currentPerson.value.peopleCode) return false
  return memberRecords.value.some((m) => m.peopleCode === currentPerson.value.peopleCode)
})

/** 本题是否已提交（命中当前题编码；提交后展示等待下一题态，重复广播被守卫忽略不会冲掉） */
const answered = computed(
  () => !!(currentProblem.value && answeredMap.value[currentProblem.value.problemCode])
)

/** 本人得票记忆 map（problemCode -> votes 数组，下标 0 = 第一名；storage 播种 + WS 推送/53 号兜底更新） */
const myVotesMap = ref({})

/** 当前题的本人得票（有记录即收起答题区、只展示得票柱状图；全 0 也展示——结果已出 0 票是真实结果） */
const myVotes = computed(
  () => (currentProblem.value ? myVotesMap.value[currentProblem.value.problemCode] || null : null)
)

/** 得票柱宽百分比：以本题最高得票为满格（全 0 时柱宽 0，只看数字） */
function votePercent(v) {
  const list = myVotes.value || []
  const max = list.length ? Math.max(...list) : 0
  return max > 0 ? Math.round((v / max) * 100) : 0
}

onLoad((options) => {
  // 入参：身份两项 + 题目四项（编码约定同 nav/checkin 页，进页先解码；nav 收到广播跳转时全带）
  options = options || {}
  openid.value = decodeURIComponent(options.openid || '')
  passedPeopleCode.value = decodeURIComponent(options.peopleCode || '')
  // 已答记忆从 storage 播种（问卷页实例随返回销毁，重进新实例要能识别「这题答过了」直接展示已提交态）
  getAnsweredList().forEach((code) => { answeredMap.value[code] = true })
  // 得票记忆从 storage 播种（PROBLEM_RESULT 推送 / 53 号兜底落库过，重进本页直接回放「我的得票」）
  myVotesMap.value = getVotesMap()
  init()
  // URL 直带题目信息（nav 广播跳转路径）：进页即渲染单题，不等下一帧广播
  if (options.problemCode) {
    openProblem({
      activityCode: decodeURIComponent(options.activityCode || ''),
      problemCode: decodeURIComponent(options.problemCode || ''),
      problemName: decodeURIComponent(options.problemName || ''),
      problemNo: parseInt(decodeURIComponent(options.problemNo || ''), 10) || 0,
      problemNum: parseInt(decodeURIComponent(options.problemNum || ''), 10) || 0
    })
  }
})

onUnload(() => {
  closeWs()
})

/** 进入页面：确定答题人身份 → 建立 WS 连接等广播（题目渲染由 openProblem 负责，URL 直带题目时已先行渲染） */
async function init() {
  // openid 兜底本地换取（nav 自检失败降级进来的极端情况；WS 握手 token 由 ws.js 内部解决，与此无关）
  if (!openid.value) openid.value = await fetchOpenid()
  // 答题人身份：nav 直传 peopleCode 优先（免 18 号反查，姓名等人员池加载后补拼）；
  // 无直传时按 openid 反查兜底（查不到属预期情况，降级 null 走「未匹配」提示，不算页面错误）
  if (passedPeopleCode.value) {
    currentPerson.value = { peopleCode: passedPeopleCode.value }
  } else if (openid.value) {
    currentPerson.value = await api.getPeopleByOpenid(openid.value).catch(() => null)
  }
  patchPersonName()
  // 身份就绪后补一次得票兜底：进页时已展示的题若已答且无得票记录（错过 PROBLEM_RESULT 推送，离线场景），
  // 53 号主动拉一次——openProblem 时身份可能还没就绪（各自有 await，时序不定），这里兜住
  if (currentPerson.value && currentPerson.value.peopleCode && currentProblem.value) {
    const code = currentProblem.value.problemCode
    if (answeredMap.value[code] && !myVotesMap.value[code]) fetchMyVotes(code)
  }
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

/** WS 推送处理：PROBLEM_START（开题广播/补发，服务端记「当前题」）与 PROBLEM_RESULT（本人得票定向推送）两类 */
function handleWsMessage(msg) {
  if (!msg || !msg.type || !msg.data) return
  if (msg.type === 'PROBLEM_START') {
    openProblem(msg.data)
    return
  }
  if (msg.type === 'PROBLEM_RESULT') handleProblemResult(msg.data)
}

/** 本人得票推送（题目关闭统计后按人下发，UnActivityProblemApi.md 接口 11）：votes 下标 0 = 第一名，
 *  resultCount 为同数据的「||」拼接串（votes 缺失时解析兜底）。推送数据先行落库展示（不等请求往返），
 *  随即调 53 号按落库统计主动拉一次校准——fetchMyVotes 成功会无条件覆盖 myVotesMap/storage，以 REST 为准；
 *  推送 votes 异常为空时不展示，直接靠这次拉取兜底 */
function handleProblemResult(data) {
  if (!data || !data.problemCode) return
  const votes = Array.isArray(data.votes)
    ? data.votes
    : String(data.resultCount || '').split('||').map((n) => parseInt(n, 10) || 0)
  if (votes.length) {
    myVotesMap.value = { ...myVotesMap.value, [data.problemCode]: votes }
    markVotes(data.problemCode, votes)
    uni.showToast({ title: '本题得票结果已出', icon: 'none' })
  }
  // 题目已关闭（PROBLEM_RESULT 即关闭统计的信号）：53 号再拉一次权威数据，防推送缺字段/解析失真；
  // 身份未就绪时其内部守卫跳过，由 init 尾部兜底补拉
  fetchMyVotes(data.problemCode)
}

/** 本人得票拉取（53 号 count/people）：① 收到 PROBLEM_RESULT 推送后调一次，以落库统计校准推送数据；
 *  ② 离线错过推送重进已答题时兜底拉一次。没得过票的名次返回 0（未统计/不在名单也全 0 不报错），
 *  成功无条件覆盖 myVotesMap + storage；失败静默不打扰 */
async function fetchMyVotes(problemCode) {
  if (!currentPerson.value || !currentPerson.value.peopleCode) return
  try {
    const res = await api.getMyVotes(problemCode, currentPerson.value.peopleCode)
    const votes = res && Array.isArray(res.votes) ? res.votes : null
    if (!votes || !votes.length) return
    myVotesMap.value = { ...myVotesMap.value, [problemCode]: votes }
    markVotes(problemCode, votes)
  } catch (e) { /* 静默：兜底失败不打扰，重进本页会再拉 */ }
}

/** 展示广播题目（WS 广播/补发、nav URL 直带多条路径共用）。守卫：
 *  ① 无 problemCode 忽略；② 同题补发/重复广播忽略（答题中不重置已选，已提交态也不重置）；
 *  ③ 已答过的题：正在答其他题时忽略（防旧题补发冲掉新题作答），页面空闲时展示「已提交」态
 *  （重进同题能看到提交结果而非无限等待）；④ 换活动清空名单重拉（27 号按活动编码查）。
 *  problemNum 缺失/非法时降级 38 号补齐（REST 双保险，防 URL 传参丢字段） */
function openProblem(data) {
  if (!data || !data.problemCode) return
  const code = data.problemCode
  if (currentProblem.value && currentProblem.value.problemCode === code) return
  if (answeredMap.value[code]) {
    if (currentProblem.value) return
    activityCode.value = data.activityCode || activityCode.value
    currentProblem.value = { ...data }
    // 已答题无得票记录（错过 PROBLEM_RESULT 推送）：53 号兜底拉一次（身份未就绪时由 init 尾部补拉）
    if (!myVotesMap.value[code]) fetchMyVotes(code)
    if (!(data.problemNum > 0)) hydrateProblem(code)
    loadMembers()
    return
  }
  if (activityCode.value && data.activityCode && activityCode.value !== data.activityCode) {
    memberRecords.value = []
    membersLoadedCode.value = ''
  }
  activityCode.value = data.activityCode || activityCode.value
  currentProblem.value = { ...data }
  answerSlots.value = data.problemNum > 0 ? new Array(data.problemNum).fill('') : []
  submitError.value = ''
  loadError.value = ''
  markSeen(code) // 会话级去重：本题已向用户展示过，返回 nav 后再收补发不再 toast/弹跳（answered.js）
  if (!(data.problemNum > 0)) hydrateProblem(code)
  loadMembers()
}

/** 题目字段补齐（38 号掉线补偿同款接口）：problemNum 非法时按 activityCode 拉题单，
 *  找到同 problemCode 的题目回填名次数并重建答案槽（problemName/problemNo 缺失也顺带补） */
async function hydrateProblem(problemCode) {
  if (!activityCode.value) return
  try {
    const problems = await api.getProblemsByActivity(activityCode.value)
    const hit = (problems || []).find((p) => p.problemCode === problemCode)
    if (!hit || !currentProblem.value || currentProblem.value.problemCode !== problemCode) return
    currentProblem.value = {
      ...currentProblem.value,
      problemName: currentProblem.value.problemName || hit.problemName,
      problemNo: currentProblem.value.problemNo || hit.problemNo,
      problemNum: parseInt(hit.problemNum, 10) || 0
    }
    answerSlots.value = currentProblem.value.problemNum > 0
      ? new Array(currentProblem.value.problemNum).fill('')
      : []
  } catch (e) {
    loadError.value = '题目信息不完整且补齐失败，请重新进入或等待主持人重推'
  }
}

/** 拉答卷人员名单（27 号）与人员池（15 号）：同活动连播多题只拉一次（membersLoadedCode 标记）；
 *  失败置 loadError：题目仍展示，提交会被 inList 拦住提示身份异常 */
async function loadMembers() {
  if (!activityCode.value || membersLoadedCode.value === activityCode.value) return
  try {
    const [records, pool] = await Promise.all([
      api.getActivityMembers(activityCode.value),
      api.getPeopleList()
    ])
    memberRecords.value = records || []
    peoplePool.value = pool || []
    membersLoadedCode.value = activityCode.value
    patchPersonName()
  } catch (e) {
    loadError.value = (e && (e.msg || e.message)) || '答卷名单加载失败，无法选择人员'
  }
}

/** 直传 peopleCode 时记录无姓名（18 号返回体才带 peopleName），人员池加载后补拼；
 *  init 与 loadMembers 完成时序不定（各自有 await），两处都调一遍兜底；池中查不到时展示处有员工编码兜底 */
function patchPersonName() {
  if (currentPerson.value && !currentPerson.value.peopleName) {
    const p = peopleMap.value.get(currentPerson.value.peopleCode)
    if (p) currentPerson.value = { ...currentPerson.value, peopleName: p.peopleName }
  }
}

// ==================== 答题交互：本题名次下拉选择（同题内互斥） ====================

/** 当前名次已选的人员编码（空位返回 ''） */
function answerCode(idx) {
  return answerSlots.value[idx] || ''
}

/** 第 idx 个名次的可选项：剔除其他名次已选人员（同题互斥），保留本名次已选项以便回显 */
function optionsFor(idx) {
  return memberOptions.value.filter((o) => {
    const i = answerSlots.value.indexOf(o.peopleCode)
    return i === -1 || i === idx
  })
}

/** 名次已选人员的显示名（人员已删除时兜底员工编码） */
function answerLabel(idx) {
  const code = answerCode(idx)
  if (!code) return ''
  const o = memberOptions.value.find((m) => m.peopleCode === code)
  return o ? o.name : code
}

/** picker 当前选中项在可选项里的下标（picker :value 需要） */
function pickerIndex(idx) {
  const code = answerCode(idx)
  if (!code) return 0
  const i = optionsFor(idx).findIndex((o) => o.peopleCode === code)
  return i === -1 ? 0 : i
}

/** 下拉选择：按可选项数组把下标换算成人员编码，写入本名次（选人后自动从其他名次的选项里消失） */
function handlePick(idx, e) {
  const picked = optionsFor(idx)[Number(e.detail && e.detail.value)]
  if (!picked) return
  answerSlots.value.splice(idx, 1, picked.peopleCode)
}

/** 清除某名次已选人员（选错重选）：该名次回到待选态，人员自动回到其他名次的可选项 */
function handleClear(idx) {
  answerSlots.value.splice(idx, 1, '')
}

// ==================== 提交本题（45 号：存 un_problem_people 表，每题一行） ====================

/** 提交前校验：答题人须在活动名单内；所有可填名次（可选人员已用完的名次除外）都要选完 */
function validateAnswers() {
  if (!currentPerson.value || !currentPerson.value.peopleCode || !inList.value) {
    return '未识别到答题人身份或不在本活动名单中，无法提交'
  }
  const slots = currentProblem.value.problemNum || 0
  for (let idx = 0; idx < slots; idx++) {
    if (!answerCode(idx) && optionsFor(idx).length) {
      return '还有名次未选择，请选完再提交'
    }
  }
  return ''
}

/** 提交本题：一行调 45 号接口，ProblemAnswer 为本题全部名次答案（peopleCode）按「||」拼接（顺序即名次）。
 *  逐题模型：一题一提交，成功后记入 answeredMap 原地等下一题广播；失败可改可重提（request 层已弹具体原因）。
 *  ⚠️ 结果页跳转时机属业务待定点（何时算「问卷结束」后端未定），本题提交后不跳转 */
async function handleSubmit() {
  const p = currentProblem.value
  if (!p || submitting.value || answeredMap.value[p.problemCode]) return
  const invalid = validateAnswers()
  if (invalid) {
    submitError.value = invalid
    return
  }
  submitError.value = ''
  submitting.value = true
  try {
    await api.submitAnswer({
      activityCode: activityCode.value,
      problemCode: p.problemCode,
      answerPeople: currentPerson.value.peopleCode,
      problemAnswer: answerSlots.value.filter(Boolean).join('||')
    })
    answeredMap.value = { ...answeredMap.value, [p.problemCode]: true }
    // 落 storage（answered.js）：本页实例返回 nav 后即销毁，nav 收到同题补发（重连必触发）
    // 要凭这条持久记忆静默跳过，不再 toast/弹跳、更不能引导重复作答
    markAnswered(p.problemCode)
    uni.showToast({ title: '提交成功', icon: 'success' })
  } catch (e) {
    submitError.value = (e && (e.msg || e.message)) || '提交失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <view class="problem">
    <!-- 连接状态：题目未就绪时才顶掉内容（connecting 连接中 / waiting 已连接等广播 / error 重连次数用尽） -->
    <view v-if="!currentProblem && wsStatus === 'connecting'" class="problem__tip">正在连接问卷通道…</view>
    <view v-else-if="!currentProblem && wsStatus === 'error'" class="problem__tip problem__tip--error">
      问卷通道连接失败
      <button class="problem__retry" @click="startWs">重新连接</button>
    </view>
    <view v-else-if="!currentProblem" class="problem__tip">
      <template v-if="loadError">{{ loadError }}</template>
      <template v-else>已连接，等待主持人开启题目…</template>
    </view>

    <!-- 题目态：当前广播题渲染（每题一行调 45 号，答完原地等下一题广播） -->
    <view v-else class="problem__body">
      <view class="problem__meta">
        <text class="problem__code">活动编码：{{ activityCode }}</text>
        <text class="problem__title">第 {{ currentProblem.problemNo || '-' }} 题　{{ currentProblem.problemName }}</text>
        <text v-if="currentPerson && inList" class="problem__person">答题人：{{ currentPerson.peopleName || currentPerson.peopleCode }}</text>
        <text v-else-if="currentPerson" class="problem__person problem__person--warn">你不在本活动名单中，暂不能提交答卷</text>
        <text v-else class="problem__person problem__person--warn">未识别到答题人身份</text>
        <text v-if="loadError" class="problem__person problem__person--warn">{{ loadError }}</text>
      </view>

      <!-- 得票榜：题目结束（WS PROBLEM_RESULT 推送 / 53 号兜底有记录）即收起答题区，只展示本人各名次得票横向柱状图 -->
      <view v-if="myVotes" class="problem__votes">
        <view class="problem__votes-title">我的得票</view>
        <view v-for="(v, i) in myVotes" :key="i" class="problem__votes-row">
          <text class="problem__votes-rank">第 {{ i + 1 }} 名</text>
          <view class="problem__votes-track">
            <view class="problem__votes-fill" :style="{ width: votePercent(v) + '%' }"></view>
          </view>
          <text class="problem__votes-num">{{ v }} 票</text>
        </view>
        <view class="problem__votes-hint">等待主持人开启下一题…</view>
      </view>

      <!-- 已答本题但结果未出：等待统计/下一题（重复广播已被守卫忽略，不会冲掉本状态） -->
      <view v-else-if="answered" class="problem__tip problem__tip--done">本题已提交，等待主持人开启下一题…</view>

      <!-- 答题区：本题结果已出即整体隐藏（题目已关闭不能再作答，得票榜顶替） -->
      <template v-else>
        <view class="problem__opts">
          <!-- problemNum = 本题答案数量：每个名次一个人员下拉（picker）；同题互斥——已选人员从其他名次的选项里剔除，
               本名次保留以便回显；选项不含答题人自己 -->
          <template v-for="(n, idx) in currentProblem.problemNum || 0" :key="idx">
            <!-- 有可选人员：picker 选择；已选时右侧悬浮清除按钮，选错可清掉重选（按钮是 picker 的兄弟节点，点击不会误触选择器） -->
            <view v-if="optionsFor(idx).length" class="problem__opt-wrap">
              <picker
                mode="selector"
                :range="optionsFor(idx).map((o) => o.name)"
                :value="pickerIndex(idx)"
                @change="(e) => handlePick(idx, e)"
              >
                <view class="problem__opt" :class="answerCode(idx) ? 'problem__opt--filled' : 'problem__opt--placeholder'">
                  {{ answerCode(idx) ? `排名第 ${n} 位：${answerLabel(idx)}` : `请选择排名第 ${n} 位的人员` }}
                </view>
              </picker>
              <view v-if="answerCode(idx)" class="problem__opt-clear" @click="handleClear(idx)">×</view>
            </view>
            <!-- 名次数超过活动人数时，剩余名次无可选人员，渲染禁用态占位 -->
            <view v-else class="problem__opt problem__opt--disabled">排名第 {{ n }} 位（可选人员已用完）</view>
          </template>
        </view>

        <!-- 提交本题：可填名次选完才可提交 -->
        <view class="problem__footer">
          <button
            class="problem__submit"
            :loading="submitting"
            :disabled="submitting || !inList || !(currentProblem.problemNum > 0)"
            @click="handleSubmit"
          >
            提交本题
          </button>
          <text v-if="submitError" class="problem__submit-error">{{ submitError }}</text>
        </view>
      </template>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.problem {
  min-height: 100vh;
  padding: 32rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__tip {
    padding: 120rpx 0;
    font-size: 28rpx;
    color: #999999;
    text-align: center;

    &--error {
      color: #f56c6c;
    }

    &--done {
      margin-top: 24rpx;
      padding: 48rpx 0;
      color: #67c23a;
      background-color: #ffffff;
      border-radius: 12rpx;
    }
  }

  /* 通道重试按钮（重连次数用尽后展示，与结果页 result__retry 同款） */
  &__retry {
    margin-top: 24rpx;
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

  &__meta {
    padding: 24rpx;
    background-color: #ffffff;
    border-radius: 12rpx;
    display: flex;
    flex-direction: column;
    gap: 8rpx;
  }

  &__code {
    font-size: 24rpx;
    color: #909399;
  }

  &__title {
    font-size: 30rpx;
    color: #303133;
    line-height: 1.5;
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

  &__opts {
    margin-top: 24rpx;
    display: flex;
    flex-direction: column;
    gap: 12rpx;
  }

  /* 我的得票卡（PROBLEM_RESULT 推送/53 号兜底后展示，与当前题匹配） */
  &__votes {
    margin-top: 24rpx;
    padding: 24rpx;
    background-color: #ffffff;
    border-radius: 12rpx;
  }

  &__votes-title {
    font-size: 28rpx;
    font-weight: 600;
    color: #303133;
    margin-bottom: 16rpx;
  }

  /* 横向柱状图行：左名次（定宽）+ 中轨道（自适应）+ 右票数（定宽右对齐），
     宽度不用 space-between——轨道要随行伸缩，票数列宽度固定才能对齐 */
  &__votes-row {
    display: flex;
    align-items: center;
    padding: 10rpx 0;
  }

  &__votes-rank {
    width: 130rpx;
    flex-shrink: 0;
    font-size: 26rpx;
    color: #606266;
  }

  &__votes-track {
    flex: 1;
    height: 20rpx;
    margin: 0 16rpx;
    background-color: #f0f2f5;
    border-radius: 10rpx;
    overflow: hidden;
  }

  /* 填充宽度由模板按「本人该名次票数 / 本人最高名次票数」百分比驱动（votePercent） */
  &__votes-fill {
    height: 100%;
    background: linear-gradient(90deg, #79bbff, #3392ff);
    border-radius: 10rpx;
    transition: width 0.6s ease;
  }

  &__votes-num {
    width: 110rpx;
    flex-shrink: 0;
    text-align: right;
    font-size: 30rpx;
    font-weight: 600;
    color: #3392ff;
  }

  &__votes-hint {
    margin-top: 16rpx;
    font-size: 24rpx;
    color: #999999;
    text-align: center;
  }

  &__opt {
    padding: 16rpx 24rpx;
    border: 1rpx solid #dcdfe6;
    border-radius: 8rpx;
    font-size: 26rpx;
    color: #606266;

    &--placeholder {
      color: #c0c4cc;
    }

    /* 已选态右侧给清除按钮让位，避免人名被盖住 */
    &--filled {
      padding-right: 76rpx;
      color: #303133;
      border-color: #3392ff;
      background-color: rgba(51, 146, 255, 0.06);
    }

    &--disabled {
      color: #c0c4cc;
      background-color: #fafafa;
    }
  }

  &__opt-wrap {
    position: relative;
  }

  &__opt-clear {
    position: absolute;
    top: 50%;
    right: 16rpx;
    width: 44rpx;
    height: 44rpx;
    transform: translateY(-50%);
    border-radius: 50%;
    background-color: #c0c4cc;
    color: #ffffff;
    font-size: 28rpx;
    line-height: 44rpx;
    text-align: center;
  }

  &__footer {
    margin-top: 40rpx;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16rpx;
  }

  &__submit {
    width: 100%;
    height: 88rpx;
    line-height: 88rpx;
    font-size: 32rpx;
    font-weight: 600;
    color: #ffffff;
    background-color: #3392ff;
    border-radius: 44rpx;

    &[disabled] {
      color: rgba(255, 255, 255, 0.6);
      background-color: rgba(51, 146, 255, 0.4);
    }

    &::after {
      border: none;
    }
  }

  &__submit-error {
    font-size: 24rpx;
    color: #f56c6c;
    text-align: center;
  }
}
</style>
