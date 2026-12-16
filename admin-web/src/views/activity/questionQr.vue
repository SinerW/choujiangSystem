<template>
  <div class="question-qr">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <span>问卷活动二维码（选择问卷活动后，出示给用户微信扫码填写问卷）</span>
        </template>

        <!-- 搜索栏：选问卷活动；活动栏旁按 auto 字段分支展示 —— auto=true 倒计时到结束时间，auto=false 停止按钮 -->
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

          <!-- auto=true（或旧数据未配置 auto）：默认从活动结束时间倒计时，到点问卷自动关闭 -->
          <span v-if="selected && isAuto" class="countdown-inline" :class="{ danger: ended }">
            {{ ended ? '活动已结束' : `距问卷结束 ${countdownText}` }}
          </span>
          <!-- auto=false（手动模式）：活动栏旁提供停止按钮，点击告知后端停止接受答卷 -->
          <template v-else-if="selected && !isAuto">
            <el-tag size="small" :type="selected.enable ? 'success' : 'info'" effect="plain">
              {{ selected.enable ? '收集中' : '已停止' }}
            </el-tag>
            <el-button
              v-if="selected.enable"
              type="danger"
              size="small"
              :loading="stopping"
              @click="handleStop"
            >
              停止问卷
            </el-button>
          </template>
        </div>

        <!-- 未选活动时给引导提示，选中后以活动编码生成问卷二维码 -->
        <div v-if="!selected" class="empty-tip">请先选择问卷活动</div>
        <div v-else class="qr-box" v-loading="qrLoading">
          <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-img" alt="问卷二维码" />
          <div class="qr-meta">{{ selected.activityName }}</div>
          <div class="qr-content">活动编码：{{ selected.activityCode || '—' }}</div>
          <div class="qr-link">
            <span class="qr-link__text">{{ qrLink }}</span>
            <el-button link type="primary" size="small" @click="handleCopyLink">复制链接</el-button>
          </div>
          <div v-if="isAuto && !selected.endTime" class="muted">该活动未配置结束时间，无法倒计时；请到问卷配置页补充结束时间</div>
          <div class="muted">真机测试：把上方链接填入微信公众平台「扫普通链接二维码打开小程序」规则的「测试链接」（规则前缀需映射到小程序问卷页），手机微信扫码即拉起问卷页并携带活动编码；配置步骤参考 mini/README.md</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import QRCode from 'qrcode'
import { getActivities, saveActivity } from '../../api'

const activities = ref([]) // 仅问卷活动（activityType === 1）
const activityId = ref(null)
const stopping = ref(false) // 停止问卷请求进行中（防连点）

const selected = computed(() => activities.value.find((a) => a.id === activityId.value) || null)
// auto 字段语义（questionIndex.vue 新增活动时约定）：true=按起止时间自动生效，false=手动（不关联时间）
// 旧数据可能无 auto 字段，按自动处理（有 endTime 则倒计时，无则提示补充）
const isAuto = computed(() => (selected.value ? selected.value.auto !== false : true))

async function loadData() {
  try {
    const list = (await getActivities()) || []
    // 本页只服务问卷活动（activityType === 1），与问卷配置页 questionIndex.vue 同一过滤口径
    activities.value = list.filter((a) => a.activityType === 1)
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// 切换/清空活动：作废旧二维码与倒计时，选中后按活动编码重新出码并起倒计时
function handleActivityChange() {
  resetQr()
  stopCountdown()
  if (selected.value) {
    refreshQr()
    startCountdown()
  }
}

// ==================== 问卷二维码（内容为 URL，携带活动编码） ====================
// 契约约定（NEED_API.md 3.4）：码内容为 `${origin}/question?activityCode=ACTxxx`，
// 公众平台「扫普通链接二维码打开小程序」要求码内容为 URL，规则前缀映射到小程序问卷页；
// 小程序问卷页从启动参数 options.q 解析出 activityCode（解析逻辑参考 mini checkin 页 parseToken）。
// 注意：小程序问卷页路径/域名以公众平台实际配置的规则为准，两端需保持一致
const qrLink = ref('') // 问卷链接（二维码内容，可复制到公众平台「测试链接」真机联调）
const qrDataUrl = ref('')
const qrLoading = ref(false)

/** 以活动编码生成问卷链接并渲染二维码 */
async function refreshQr() {
  const act = selected.value
  if (!act || !act.activityCode) return
  qrLoading.value = true
  try {
    qrLink.value = `${location.origin}/question?activityCode=${act.activityCode}`
    qrDataUrl.value = await QRCode.toDataURL(qrLink.value, { width: 240, margin: 2 })
  } catch (e) { /* 已统一弹错 */ } finally {
    qrLoading.value = false
  }
}

function resetQr() {
  qrLink.value = ''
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

// ==================== 停止问卷（auto=false 手动模式） ====================
// 约定（NEED_API.md 3.4）：停止走 24 号 /admin/activity/{id}/update 部分更新（enable=false），
// 后端问卷提交接口按活动 enable 校验，enable=false 时小程序端不再接受答卷数据（后端硬化点）
async function handleStop() {
  const act = selected.value
  if (!act || stopping.value) return
  try {
    await ElMessageBox.confirm(
      `确认停止问卷「${act.activityName}」？停止后小程序端将不再接受答卷提交`,
      '提示',
      { type: 'warning' }
    )
  } catch (e) { return } // 用户取消
  stopping.value = true
  try {
    await saveActivity({ id: act.id, enable: false })
    act.enable = false // 本地同步状态，tag 变「已停止」
    ElMessage.success('问卷已停止')
  } catch (e) {
    ElMessage.error((e && (e.msg || e.message)) || '停止失败')
  } finally {
    stopping.value = false
  }
}

// 复制问卷链接（用于公众平台「测试链接」等真机联调场景；非 https/localhost 环境走 execCommand 兜底）
async function handleCopyLink() {
  const text = qrLink.value
  if (!text) return
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    ElMessage.success('问卷链接已复制')
  } catch (e) {
    ElMessage.error('复制失败，请手动选中复制')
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
  margin-bottom: 4px;
  word-break: break-all;
  font-size: 12px;
  color: #606266;
}
/* 问卷链接行：展示 + 复制（公众平台「测试链接」联调用） */
.qr-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin-bottom: 4px;
  font-size: 12px;
  color: #606266;
}
.qr-link__text {
  word-break: break-all;
}
</style>
