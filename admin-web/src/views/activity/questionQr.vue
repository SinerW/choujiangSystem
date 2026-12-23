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
      <!-- 投票结果卡：跟随上方所选问卷活动，逐题调 52 号取「各名次获胜员工」（口径后端算；并列制——同名次可多人共同当选，按 rank 分组渲染；
           0 票名次虚位，前三名次立柱领奖台、第 4 名次起文字列表） -->
      <el-card shadow="never" class="vote-card">
        <template #header>
          <div class="vote-header">
            <span>投票结果（各名次得票最多）</span>
            <div class="vote-header__right">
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
          {{ voteLoading ? '加载中…' : '该活动未配置题目或暂无得票数据' }}
        </div>
        <template v-else>
          <div v-for="q in voteResults" :key="q.problemCode" class="vote-question">
            <div class="vote-question__title">{{ q.problemName }}</div>
            <!-- 领奖台：前三名次立柱（金/银/铜，柱上放人名+票数、柱身放名次；并列制同名次多人竖排展示），0 票名次虚位柱虚化 -->
            <div v-if="!q.podium.pedestals.length" class="empty-tip">暂无得票数据</div>
            <div v-else class="podium">
              <div
                  v-for="p in q.podium.pedestals"
                  :key="p.rank"
                  class="podium__col"
                  :class="[`podium__col--${p.rank}`, { 'podium__col--empty': p.empty }]"
              >
                <div class="podium__info">
                  <template v-if="p.empty">
                    <div class="podium__name">虚位</div>
                  </template>
                  <template v-else>
                    <!-- 并列当选者每人一行（各自省略号兜底长名），姓名经 peopleMap 已拼接 -->
                    <div v-for="(n, ni) in p.names" :key="ni" class="podium__name" :title="n">{{ n }}</div>
                  </template>
                  <div class="podium__count">{{ p.count }} 票</div>
                </div>
                <div class="podium__pillar">{{ p.rank }}</div>
              </div>
            </div>
            <!-- 第 4 名次起立柱放不下，以文字行接续（并列者顿号连接） -->
            <div v-if="q.podium.rest.length" class="podium-rest">
              <span v-for="p in q.podium.rest" :key="p.rank" class="podium-rest__item">
                第 {{ p.rank }} 名：{{ p.empty ? '虚位' : p.names.join('、') }}（{{ p.count }} 票）
              </span>
            </div>
          </div>
          <div class="muted vote-note">统计口径：后端实时计算（投票进行中也可调用）——每个名次取得票最高者，同票并列共同当选（同柱/同行展示多人，按员工编码字典序排列），并列当选者后续名次不再参选（每人最多占一个名次）；某名次剩余候选全员 0 票时该名次虚位（不给 0 票的人「发奖」）</div>
        </template>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getActivities, getPeople, getActivityProblems, saveProblem, pushProblem, getConsoleVotes, buildQrCode } from '../../api'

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

/** 停止/开启题目（enable 传目标状态；成功后本地同步，tag 与按钮随之切换）。
 *  开启时额外调 50 号推送接口：后端回库反查题目并向所有在线小程序 WS 用户广播 PROBLEM_START
 *  （推送成功后该题记为服务端「当前题」，晚连/重连用户由服务端自动补发）；推送失败不回滚开启状态
 *  （收集已生效），提示可重新开启重推；停止只改状态不广播 */
async function handleToggleProblem(enable) {
  const problem = selectedProblem.value
  if (!problem || problemToggling.value) return
  const action = enable ? '开启' : '停止'
  try {
    await ElMessageBox.confirm(
      enable
        ? `确认开启题目「${problem.problemName}」？开启后将向所有在线小程序用户推送本题`
        : `确认停止题目「${problem.problemName}」？`,
      '提示',
      { type: 'warning' }
    )
  } catch (e) { return } // 用户取消
  problemToggling.value = true
  try {
    await saveProblem({ id: problem.id, enable })
    problem.enable = enable // 本地同步状态，tag 变「收集中/已停止」、按钮随之切换
    if (enable) {
      try {
        await pushProblem(problem.problemCode)
        ElMessage.success('题目已开启并推送给在线用户')
      } catch (e) {
        // 开启已生效只是广播失败：不回滚（已收到推送的用户可正常作答），可再次「开启」重推
        ElMessage.warning('题目已开启，但推送失败：可重新点击「开启题目」重推')
      }
    } else {
      ElMessage.success('题目已停止')
    }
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

// ==================== 投票结果（38 号查题目 + 52 号查「各名次获胜员工」，口径后端算） ====================
// 2026-12-20 起数据源由 47 号答卷前端聚合改为 52 号 count/console（UnActivityProblemApi.md 接口 10，每题一调）：
// 后端口径（2026-12-23 契约改为并列制，旧「同票按 peopleCode 字典序取唯一」作废）——某名次得票并列最高的
// 所有员工共同当选，winners 里同名次返回多条（rank 重复、votes 相同，组内按员工编码字典序），前端按 rank
// 分组渲染；并列当选者（含并列）后续名次不再参选（每人最多占一个名次）；某名次剩余候选全员 0 票时该名次
// peopleCode=null（不给 0 票的人「发奖」，占位保持每名次至少一条）；数据源优先落库（题目禁用时生成），
// 未落库实时计算不写库，投票进行中调用也正确。原 47 号 + aggregateVotes 前端聚合作废；
// 参与人数（answerPeople 去重）随 47 号一起停用——52 号不返回该值，47 号就绪后可恢复
const peoplePool = ref([]) // 全量人员池（投票结果按 peopleCode 拼接姓名）

/** 人员池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

const voteLoading = ref(false)
// 每题一组 { problemCode, problemName, podium }；podium = buildPodium 产物：
// pedestals 为上台的前三名次组（展示顺序 亚-冠-季，同名次并列者竖排），rest 为第 4 名次起的文字列表行
const voteResults = ref([])

/** winners 行（并列制：同名次可多条，rank 重复、votes 相同）→ 按名次分组 → 领奖台数据：
 *  每个名次一组（names 为组内并列当选者姓名数组、empty=true 表示该名次无人获奖虚位），
 *  前三名次上台（不足三名按现有名次布局：2 组=亚-冠、1 组=冠居中），第 4 名次起并入 rest 以文字展示
 *  （立柱放不下）。按「名次」而非「行」切片——并列会让同名次占多行，按行切会把后续名次挤出领奖台；
 *  rows 已是 52 号 winners 顺序，仍按 rank 排序兜底，组内保持后端给的字典序 */
function buildPodium(rows) {
  const byRank = new Map()
  const groups = []
  for (const r of rows) {
    let g = byRank.get(r.rank)
    if (!g) {
      g = { rank: r.rank, names: [], count: r.count || 0, empty: true }
      byRank.set(r.rank, g)
      groups.push(g)
    }
    if (r.peopleCode) {
      g.names.push(r.name)
      g.empty = false
    }
  }
  groups.sort((a, b) => a.rank - b.rank)
  const top = groups.slice(0, 3)
  const order = top.length >= 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0]
  return { pedestals: order.map((i) => top[i]), rest: groups.slice(3) }
}

/** 按上方所选问卷活动拉题目（38 号）后逐题调 52 号取得票结果（「刷新」按钮复用；清空活动时清空结果） */
async function loadVoteResults() {
  voteResults.value = []
  const act = selected.value
  if (!act) return
  voteLoading.value = true
  try {
    const problems = (await getActivityProblems(act.activityCode)) || []
    // 每题一调并行发起；单题失败不拖垮整卡（该题行置空，request 层已统一弹错）
    const results = await Promise.all(
      problems.map((q) => getConsoleVotes(q.problemCode).catch(() => null))
    )
    voteResults.value = problems.map((q, i) => {
      const res = results[i]
      const rows = ((res && res.winners) || []).map((w) => {
        const p = w.peopleCode ? peopleMap.value.get(w.peopleCode) : null
        return {
          rank: w.rank,
          peopleCode: w.peopleCode || '',
          name: w.peopleCode ? (p && p.peopleName) || w.peopleCode : '虚位', // 0 票名次无获胜者，台上虚位以待
          count: w.votes || 0
        }
      })
      return {
        problemCode: q.problemCode,
        problemName: q.problemName,
        podium: buildPodium(rows)
      }
    })
  } catch (e) { /* 已统一弹错 */ } finally {
    voteLoading.value = false
  }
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

/* ===== 领奖台：立柱底边对齐（align-items: flex-end），高度 冠 > 亚 > 季 ===== */
.podium {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 12px;
  padding-top: 8px;
}
.podium__col {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 140px;
}
.podium__info {
  margin-bottom: 8px;
  max-width: 140px;
  text-align: center;
}
.podium__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.podium__count {
  font-size: 12px;
  color: #909399;
}
.podium__pillar {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  width: 100%;
  padding-top: 8px;
  box-sizing: border-box;
  border-radius: 6px 6px 0 0;
  font-size: 22px;
  font-weight: 700;
  color: #ffffff;
}
/* 冠/亚/季：金银铜渐变立柱，高度递减营造「领奖台」层次 */
.podium__col--1 .podium__pillar {
  height: 120px;
  background: linear-gradient(180deg, #f7ba2a, #de9d1c);
}
.podium__col--2 .podium__pillar {
  height: 88px;
  background: linear-gradient(180deg, #c0c4cc, #a8abb2);
}
.podium__col--3 .podium__pillar {
  height: 64px;
  background: linear-gradient(180deg, #d3a07a, #b07d5b);
}
/* 0 票名次：虚位柱灰底虚线，人名/票数同步淡化 */
.podium__col--empty .podium__pillar {
  background: #f5f7fa;
  border: 1px dashed #dcdfe6;
  border-bottom: none;
  color: #c0c4cc;
}
.podium__col--empty .podium__name {
  color: #c0c4cc;
  font-weight: 400;
}
.podium__col--empty .podium__count {
  color: #c0c4cc;
}
/* 第 4 名起：文字行接续展示 */
.podium-rest {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 12px;
}
.podium-rest__item {
  font-size: 13px;
  color: #606266;
}
.vote-note {
  margin-top: 12px;
}
</style>
