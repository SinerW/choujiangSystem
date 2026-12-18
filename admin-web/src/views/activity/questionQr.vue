<template xmlns="http://www.w3.org/1999/html">
  <div class="question-qr">
    <div class="main">
<!--      <el-card shadow="never">-->
<!--        <template #header>-->
<!--          <span>问卷活动二维码（选择问卷活动后，出示给用户微信扫码填写问卷）</span>-->
<!--        </template>-->
<!--        &lt;!&ndash; 未选活动时给引导提示，选中后以活动编码为 scene 生成微信小程序码 &ndash;&gt;-->
<!--        <div v-if="!selected" class="empty-tip">请先选择问卷活动</div>-->
<!--        <div v-else class="qr-box" v-loading="qrLoading">-->
<!--          <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-img" alt="问卷二维码" />-->
<!--          <div class="qr-meta">{{ selected.activityName }}</div>-->
<!--          <div class="qr-content">活动编码：{{ selected.activityCode || '—' }}</div>-->
<!--          <el-button type="primary" size="small" class="qr-regen" @click="refreshQr">重新生成</el-button>-->
<!--          <div v-if="isAuto && !selected.endTime" class="muted">该活动未配置结束时间，无法倒计时；请到问卷配置页补充结束时间</div>-->
<!--          <div class="muted">真机测试：手机微信扫上方小程序码即拉起小程序问卷页（无需再配置公众平台「扫普通链接二维码」URL 规则）；联调时版本选「体验版/开发版」并确保微信公众平台已上传对应版本（体验版需把测试微信加入权限），正式版需已发布上线；详见 mini/README.md</div>-->
<!--        </div>-->
<!--      </el-card>-->
      <!-- 投票结果卡：跟随上方所选问卷活动，按名次位汇总答卷，每个名次位取得票最多的人（行数 = 题目名次数量） -->
      <el-card shadow="never" class="vote-card">
        <template #header>
          <div class="vote-header">
            <span>投票结果（各名次得票最多）</span>
            <div class="vote-header__right">
              <span v-if="voterCount" class="muted">已有 {{ voterCount }} 人参与投票</span>
              <el-button size="small" :disabled="!selected" :loading="voteLoading" @click="loadVoteResults">
                刷新
              </el-button>
            </div>
          </div>
        </template>

        <!-- 搜索栏：选问卷活动 + 小程序版本；活动栏旁按 auto 字段分支展示 —— auto=true 倒计时到结束时间，auto=false 停止按钮 -->
        <div class="search-bar">
          <span class="search-label">活动</span>
          <el-select
              v-model="activityId"
              placeholder="选择问卷活动"
              class="activity-select"
              clearable
              @change="handleActivityChange"
          >
            <el-option v-for="a in activities" :key="a.id" :label="a.activityName" :value="a.id" />
          </el-select>
          <span class="search-label">题目</span>
          <el-select
              v-model="problemCode"
              placeholder="先选活动，再选题目"
              class="problem-select"
              :disabled="!selected"
              :loading="problemLoading"
              clearable
          >
            <el-option v-for="p in problems" :key="p.problemCode" :label="p.problemName" :value="p.problemCode" />
          </el-select>
          <span class="search-label">小程序版本</span>
          <el-select v-model="qrVersion" class="version-select" @change="handleVersionChange">
            <el-option v-for="v in QR_VERSIONS" :key="v.value" :label="v.label" :value="v.value" />
          </el-select>

          <!-- auto=true（或旧数据未配置 auto）：默认从活动结束时间倒计时，到点问卷自动关闭 -->
          <span v-if="selected && isAuto" class="countdown-inline" :class="{ danger: ended }">
            {{ ended ? '活动已结束' : `距问卷结束 ${countdownText}` }}
          </span>
          <!-- auto=false（手动模式）：题目级启停 —— 按所选题目（un_activity_problem.enable）展示 停止/开启，
               两个动作同走 25 号题目部分更新接口，只把要改的 enable 状态传给后端 -->
          <template v-else-if="selected && !isAuto">
            <el-tag size="small" :type="selectedProblem && selectedProblem.enable ? 'success' : 'info'" effect="plain">
              {{ selectedProblem ? (selectedProblem.enable ? '收集中' : '已停止') : '未选题目' }}
            </el-tag>
            <el-button
              v-if="!selectedProblem || selectedProblem.enable"
              type="danger"
              size="small"
              :disabled="!selectedProblem"
              :loading="problemToggling"
              @click="handleToggleProblem(false)"
            >
              停止题目
            </el-button>
            <el-button
              v-else
              type="primary"
              size="small"
              :loading="problemToggling"
              @click="handleToggleProblem(true)"
            >
              开启题目
            </el-button>
          </template>
        </div>

        <div v-if="!selected" class="empty-tip">请先在上方选择问卷活动</div>
        <div v-else-if="!voteResults.length" v-loading="voteLoading" class="empty-tip">
          {{ voteLoading ? '加载中…' : '该活动未配置题目或暂无答卷数据' }}
        </div>
        <template v-else>
          <div v-for="q in voteResults" :key="q.problemCode" class="vote-question">
            <div class="vote-question__title">{{ q.problemName }}</div>
            <el-table :data="q.rows" size="small" border>
              <el-table-column label="名次" width="120" align="center">
                <template #default="{ row }">第 {{ row.rank }} 名</template>
              </el-table-column>
              <el-table-column label="人员" align="center">
                <template #default="{ row }">{{ row.name }}</template>
              </el-table-column>
              <el-table-column label="得票" width="120" align="center">
                <template #default="{ row }">{{ row.count }} 票</template>
              </el-table-column>
            </el-table>
          </div>
          <div class="muted vote-note">统计口径：把每份答卷按「||」拆开，每个名次位上出现最多的人员即该名次得票最多（并列时取先出现者）；投票进行中可点「刷新」拉取最新答卷</div>
        </template>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getActivities, getPeople, getActivityProblems, getActivityAnswers, saveProblem, buildQrCode } from '../../api'

const activities = ref([]) // 仅问卷活动（activityType === 1）
const activityId = ref(null)

const selected = computed(() => activities.value.find((a) => a.id === activityId.value) || null)
// auto 字段语义（questionIndex.vue 新增活动时约定）：true=按起止时间自动生效，false=手动（不关联时间）
// 旧数据可能无 auto 字段，按自动处理（有 endTime 则倒计时，无则提示补充）
const isAuto = computed(() => (selected.value ? selected.value.auto !== false : true))

async function loadData() {
  try {
    // 活动列表与人员池并行加载；人员池供投票结果按 peopleCode 拼接姓名
    const [list, pool] = await Promise.all([getActivities(), getPeople()])
    // 本页只服务问卷活动（activityType === 1），与问卷配置页 questionIndex.vue 同一过滤口径
    activities.value = list.filter((a) => a.activityType === 1)
    peoplePool.value = pool || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// 切换/清空活动：作废旧二维码与倒计时，选中后按活动编码重新出码、起倒计时并加载题目/投票结果
function handleActivityChange() {
  resetQr()
  stopCountdown()
  loadProblems()
  loadVoteResults()
  if (selected.value) {
    refreshQr()
    startCountdown()
  }
}

// ==================== 问卷二维码（46 号生成微信小程序码，scene 携带活动编码；与人员签到页同一通道） ====================
// 契约：46 号 /build/qrCode 整体透传微信 getwxacodeunlimit（返回 base64 PNG 直接展示）；
// scene 携带问卷活动编码（裸值，微信 scene 上限 32 个可见字符），扫码直接拉起小程序 pages/problem/index，
// 问卷页从 options.scene 解析 activityCode（parseActivityCode 已兼容裸值 / activityCode=xxx 两种形式）后加载题目
// 目标小程序版本（与签到页同一约定：页面未发正式版时默认 release 会报 page 不存在，联调选体验版/开发版）
const QR_VERSIONS = [
  { value: 'trial', label: '体验版' },
  { value: 'develop', label: '开发版' },
  { value: 'release', label: '正式版' }
]
const qrVersion = ref('trial')
const qrDataUrl = ref('')
const qrLoading = ref(false)

/** 以活动编码为 scene 生成微信小程序码 */
async function refreshQr() {
  const act = selected.value
  if (!act || !act.activityCode) return
  qrLoading.value = true
  try {
    // scene 用裸活动编码（「activityCode=xxx」形式对超长编码有超限风险）；版本未上传 / page 不存在等失败由后端把微信 errmsg 带回，request 层统一弹错
    const img = await buildQrCode({
      scene: act.activityCode,
      page: 'pages/problem/index',
      env_version: qrVersion.value,
      check_path :false,
      width: 430
    })
    qrDataUrl.value = `data:image/png;base64,${img}`
  } catch (e) { /* 已统一弹错 */ } finally {
    qrLoading.value = false
  }
}

/** 切换目标版本：已选活动时按新版本重新生成（不同版本拉起的小程序不同，码需重出） */
function handleVersionChange() {
  if (selected.value) refreshQr()
}

function resetQr() {
  qrDataUrl.value = ''
}

// ==================== 倒计时（auto=true：默认从结束时间倒计时，到点问卷自动关闭） ====================
const remainSeconds = ref(0)
let countdownTimer = null

/** endTime（ISO 带 T）→ Date；空值/非法值返回 null */
const endTimeDate = computed(() => {
  const t = selected.value && selected.value.endTime
  if (!t) return null
  const d = new Date(String(t).replace(' ', 'T'))
  return isNaN(d.getTime()) ? null : d
})

const ended = computed(() => !!endTimeDate.value && remainSeconds.value <= 0)

const countdownText = computed(() => {
  const s = Math.max(remainSeconds.value, 0)
  const d = Math.floor(s / 86400)
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, '0')
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return d > 0 ? `${d}天 ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`
})

function tick() {
  remainSeconds.value = Math.max(0, Math.floor((endTimeDate.value.getTime() - Date.now()) / 1000))
  if (remainSeconds.value <= 0) stopCountdown()
}

function startCountdown() {
  stopCountdown()
  if (!endTimeDate.value) return // 未配置结束时间：不起倒计时，页面提示补充
  tick()
  countdownTimer = setInterval(tick, 1000)
}

function stopCountdown() {
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
}

// ==================== 题目启停（25 号部分更新：auto=false 手动模式下按题目 enable 停止/开启） ====================
// 按钮字样按所选题目的 enable（un_activity_problem 表）切换：true 展示「停止题目」、false 展示「开启题目」；
// 开启与停止调同一个接口（/admin/unActivityProblem/{id}/update），只把要改的 enable 状态传给后端
const selectedProblem = computed(() => problems.value.find((p) => p.problemCode === problemCode.value) || null)
const problemToggling = ref(false) // 启停请求进行中（防连点）

/** 停止/开启题目（enable 传目标状态；成功后本地同步，tag 与按钮随之切换） */
async function handleToggleProblem(enable) {
  const problem = selectedProblem.value
  if (!problem || problemToggling.value) return
  const action = enable ? '开启' : '停止'
  try {
    await ElMessageBox.confirm(`确认${action}题目「${problem.problemName}」？`, '提示', { type: 'warning' })
  } catch (e) { return } // 用户取消
  problemToggling.value = true
  try {
    await saveProblem({ id: problem.id, enable })
    problem.enable = enable // 本地同步状态，tag 变「收集中/已停止」、按钮随之切换
    ElMessage.success(`题目已${action}`)
  } catch (e) {
    ElMessage.error((e && (e.msg || e.message)) || `${action}失败`)
  } finally {
    problemToggling.value = false
  }
}

// ==================== 题目下拉（38 号：所选活动下的题目列表，按 problemNo 升序） ====================
const problems = ref([]) // 所选活动下的题目
const problemCode = ref(null) // 选中的题目编码
const problemLoading = ref(false)

/** 拉取所选活动下的题目（切换/清空活动时重置已选题目；未选活动时清空列表） */
async function loadProblems() {
  problemCode.value = null
  problems.value = []
  const act = selected.value
  if (!act) return
  problemLoading.value = true
  try {
    problems.value = (await getActivityProblems(act.activityCode)) || []
  } catch (e) { /* 已统一弹错 */ } finally {
    problemLoading.value = false
  }
}

// ==================== 投票结果（38 号查题目 + 47 号查答卷，前端按名次位汇总得票） ====================
// 统计口径：每份答卷的 problemAnswer 为 peopleCode 按「||」拼接（顺序即名次）；
// 每个名次位统计各人员编码出现次数，取得票最多者展示；行数 = 题目 problemNum（名次数量，非数字时兜底答卷最大名次数）
const peoplePool = ref([]) // 全量人员池（投票结果按 peopleCode 拼接姓名）

/** 人员池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

const voteLoading = ref(false)
const voteResults = ref([]) // 每题一组 { problemCode, problemName, rows: [{ rank, peopleCode, name, count }] }
const voterCount = ref(0) // 参与投票人数（答卷按 answerPeople 去重）

/** 按上方所选问卷活动并行拉题目（38 号）与答卷（47 号）后汇总（「刷新」按钮复用；清空活动时清空结果） */
async function loadVoteResults() {
  voteResults.value = []
  voterCount.value = 0
  const act = selected.value
  if (!act) return
  voteLoading.value = true
  try {
    const [problems, answers] = await Promise.all([
      getActivityProblems(act.activityCode),
      getActivityAnswers(act.activityCode)
    ])
    voteResults.value = aggregateVotes(problems || [], answers || [])
    voterCount.value = new Set((answers || []).map((a) => a.answerPeople).filter(Boolean)).size
  } catch (e) { /* 已统一弹错 */ } finally {
    voteLoading.value = false
  }
}

/** 汇总答卷：每题按名次位统计各 peopleCode 出现次数，该位得票最多者即该名次结果（并列取先出现） */
function aggregateVotes(problems, answers) {
  return problems.map((q) => {
    const splitLists = answers
      .filter((a) => a.problemCode === q.problemCode)
      .map((a) => (a.problemAnswer || '').split('||').filter(Boolean))
    // 名次数量：problemNum 为数字时用它；非数字（选项配置文本等历史格式）兜底用答卷里出现的最大名次数
    const parsed = parseInt(q.problemNum, 10)
    const maxLen = splitLists.reduce((m, l) => Math.max(m, l.length), 0)
    const slots = parsed > 0 ? parsed : maxLen
    const tally = Array.from({ length: slots }, () => new Map())
    splitLists.forEach((codes) => {
      codes.forEach((code, idx) => {
        if (idx < slots) tally[idx].set(code, (tally[idx].get(code) || 0) + 1)
      })
    })
    const rows = tally.map((map, idx) => {
      let best = null
      map.forEach((count, code) => {
        if (!best || count > best.count) best = { peopleCode: code, count }
      })
      const p = best ? peopleMap.value.get(best.peopleCode) : null
      return {
        rank: idx + 1,
        peopleCode: best ? best.peopleCode : '',
        name: best ? (p && p.peopleName) || best.peopleCode : '',
        count: best ? best.count : 0
      }
    })
    return { problemCode: q.problemCode, problemName: q.problemName, rows }
  })
}

onUnmounted(stopCountdown)
</script>

<style scoped>
/* 独立全屏页（无侧边栏/头部），窄卡片居中展示（与人员签到二维码页同一布局模式） */
.main {
  max-width: 1240px;
  margin: 48px auto 0;
  padding: 0 16px;
}
.muted { color: #909399; font-size: 12px; }

/* ===== 搜索栏 ===== */
.search-bar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.search-label {
  font-size: 14px;
  color: #606266;
}
.activity-select { width: 240px; }
.problem-select { width: 220px; }
.version-select { width: 120px; }
/* auto=true 时活动栏旁的倒计时文本 */
.countdown-inline {
  font-size: 14px;
  color: #67c23a;
  font-weight: 600;
}
.countdown-inline.danger {
  color: #f56c6c;
}

/* ===== 二维码展示区 ===== */
.empty-tip {
  padding: 60px 0;
  text-align: center;
  color: #909399;
  font-size: 13px;
}
.qr-box {
  padding: 20px 0 10px;
  text-align: center;
}
.qr-img {
  display: block;
  width: 240px;
  height: 240px;
  margin: 0 auto 12px;
}
.qr-meta {
  margin-bottom: 6px;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.qr-content {
  margin-bottom: 10px;
  word-break: break-all;
  font-size: 12px;
  color: #606266;
}
.qr-regen {
  margin-bottom: 10px;
}

/* ===== 投票结果卡 ===== */
.vote-card {
  margin-top: 16px;
}
.vote-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.vote-header__right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.vote-question {
  margin-bottom: 16px;
}
.vote-question__title {
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.vote-note {
  margin-top: 12px;
}
</style>
