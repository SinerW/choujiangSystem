<template>
  <div class="people-sign-qr">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <span>签到二维码（选择活动与人员后，出示给员工扫码签到）</span>
        </template>

        <!-- 搜索栏：先选活动，再选该活动绑定的人员 -->
        <div class="search-bar">
          <span class="search-label">活动</span>
          <el-select
            v-model="activityId"
            placeholder="选择活动"
            class="activity-select"
            clearable
            @change="handleActivityChange"
          >
            <el-option v-for="a in activities" :key="a.id" :label="a.activityName" :value="a.id" />
          </el-select>
          <span class="search-label">人员</span>
          <el-select
            v-model="peopleCode"
            placeholder="先选活动，再选人员"
            class="member-select"
            :disabled="!activityId"
            :loading="memberLoading"
            clearable
            @change="handleMemberChange"
          >
            <el-option v-for="m in members" :key="m.peopleCode" :label="m.label" :value="m.peopleCode" />
          </el-select>
        </div>

        <!-- 未选全时给引导提示，选中人员后向后端签发 token 并展示其签到二维码 -->
        <div v-if="!activityId" class="empty-tip">请先选择活动</div>
        <div v-else-if="!peopleCode" class="empty-tip">请选择活动绑定人员</div>
        <div v-else class="qr-box" v-loading="qrLoading">
          <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-img" alt="签到二维码" />
          <div v-else class="qr-img qr-expired">签到码已失效</div>
          <div class="qr-meta">
            {{ currentMember ? currentMember.name : '' }} · {{ currentActivity ? currentActivity.activityName : '' }}
          </div>
          <div class="qr-content">{{ qrToken }}</div>
          <div class="qr-link">
            <span class="qr-link__text">{{ qrLink }}</span>
            <el-button link type="primary" size="small" @click="handleCopyLink">复制链接</el-button>
          </div>
          <div class="qr-countdown" :class="{ danger: qrExpired || expireSeconds <= 30 }">
            {{ qrExpired ? '签到码已过期，请重新生成' : `签到码 ${countdownText} 后失效` }}
          </div>
          <el-button type="primary" size="small" @click="refreshQr">重新生成</el-button>
          <div class="muted">真机测试：把上方链接填入微信公众平台「扫普通链接二维码打开小程序」规则的「测试链接」（自己需加入测试范围），手机微信扫码即拉起小程序签到页；正式启用需全网发布，配置步骤见 mini/README.md</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import QRCode from 'qrcode'
import { getActivities, getActivityMembers, getPeople, createSignQrToken } from '../../api'
import { peopleComLabel, peopleTypeLabel } from '../../utils/peopleEnums'

const activities = ref([])
const activityId = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口，拼接姓名/部门/openId）
const memberRecords = ref([]) // 该活动的人员关联记录（只存 peopleCode / sign 等，展示字段靠员工池拼接）
const memberLoading = ref(false)
const peopleCode = ref(null) // 选中的人员编码（人员下拉框值）

const currentActivity = computed(
  () => activities.value.find((a) => a.id === activityId.value) || null
)

/** 员工池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 关联记录 + 员工池拼接出人员下拉选项（人员已删除时兜底显示员工编码）；访客在文案上标注区分 */
const members = computed(() =>
  memberRecords.value.map((rec) => {
    const p = peopleMap.value.get(rec.peopleCode)
    const name = (p && p.peopleName) || rec.peopleCode
    const isVisitor = p && p.peopleType === 1
    return {
      peopleCode: rec.peopleCode,
      recordId: rec.id, // 关联记录 id（无 openId 时兜底用于二维码内容）
      name,
      department: p ? peopleComLabel(p.peopleCom) : '',
      openId: (p && p.peopleOpenId) || '',
      typeLabel: peopleTypeLabel(p ? p.peopleType : 0),
      label: isVisitor ? `${name}（访客）` : name
    }
  })
)

const currentMember = computed(() => members.value.find((m) => m.peopleCode === peopleCode.value) || null)

async function loadData() {
  // 活动列表与员工池并行加载；员工池供关联记录拼接姓名/部门/openId
  try {
    const [list, pool] = await Promise.all([getActivities(), getPeople()])
    // 本页只服务普通活动（activityType === 0）；问卷/抽奖活动不走此签到流程
    activities.value = (list || []).filter((a) => a.activityType === 0)
    peoplePool.value = pool || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// 切换活动 → 清空已选人员与二维码，按活动编码查该活动的人员关联记录（unActivityPeople 接口）
async function handleActivityChange() {
  peopleCode.value = null
  resetQr()
  const act = currentActivity.value
  if (!act) { memberRecords.value = []; return }
  memberLoading.value = true
  try {
    // 本页只给未签到人员出示二维码，固定只查未签到（sign=false）
    memberRecords.value = (await getActivityMembers(act.activityCode, false)) || []
  } catch (e) { /* 已统一弹错 */ } finally {
    memberLoading.value = false
  }
}

// ==================== 签到二维码（后端签发 token，前端渲染图片） ====================
// 契约见 UnActivityPeopleApi.md 第 9 节：调 /sign/qrcode 拿 { token, expireSeconds }，二维码内容即 token；
// 一人一码（重复签发旧码作废）、有效期 3 分钟、核销即焚；扫码方凭 token 调 /sign/byToken 完成签到
const qrToken = ref('') // 后端签发的一次性签到 token（裸 token，快速比对用）
const qrLink = ref('') // 签到链接（二维码内容，含 token；可复制到公众平台「测试链接」真机联调）
const qrDataUrl = ref('')
const qrLoading = ref(false)
const qrExpired = ref(false)
const expireSeconds = ref(0) // 剩余有效秒数（后端返回 expireSeconds，前端起倒计时）
let expireTimer = null

// 倒计时展示 mm:ss
const countdownText = computed(() => {
  const s = Math.max(expireSeconds.value, 0)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})

function stopCountdown() {
  if (expireTimer) { clearInterval(expireTimer); expireTimer = null }
}

/** 作废当前码与倒计时（切换活动/人员、重新生成前调用） */
function resetQr() {
  stopCountdown()
  qrToken.value = ''
  qrLink.value = ''
  qrDataUrl.value = ''
  qrExpired.value = false
  expireSeconds.value = 0
}

/** 生成/重新生成：向后端签发 token（人员不在活动中/参数缺失由后端校验并弹错），拿 token 渲染二维码并起失效倒计时 */
async function refreshQr() {
  const member = currentMember.value
  const act = currentActivity.value
  if (!member || !act) return
  resetQr()
  qrLoading.value = true
  try {
    const data = await createSignQrToken(act.activityCode, member.peopleCode)
    qrToken.value = data.token
    // 二维码内容为签到链接（携带一次性 token）：微信「扫普通链接二维码打开小程序」要求码内容为 URL，
    // 规则前缀映射到小程序 pages/checkin/index，扫码后由 options.q 解析出 token 调 /sign/byToken 核销
    // （本地 localhost 开发环境扫不出小程序，需部署到已配置规则的正式域名；详见 mini/README.md）
    qrLink.value = `${location.origin}/checkin?token=${data.token}`
    qrDataUrl.value = await QRCode.toDataURL(qrLink.value, { width: 240, margin: 2 })
    expireSeconds.value = data.expireSeconds || 180
    // 倒计时到 0：token 已作废，清掉二维码图片并提示重新生成
    expireTimer = setInterval(() => {
      expireSeconds.value--
      if (expireSeconds.value <= 0) {
        stopCountdown()
        qrDataUrl.value = ''
        qrExpired.value = true
      }
    }, 1000)
  } catch (e) { /* 已统一弹错 */ } finally {
    qrLoading.value = false
  }
}

async function handleMemberChange() {
  // 切换/清空人员：作废旧码与倒计时；选中人员后向后端签发新 token
  if (currentMember.value) {
    await refreshQr()
  } else {
    resetQr()
  }
}

// 复制签到链接（用于公众平台「测试链接」等真机联调场景；非 https/localhost 环境走 execCommand 兜底）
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
    ElMessage.success('签到链接已复制')
  } catch (e) {
    ElMessage.error('复制失败，请手动选中复制')
  }
}

onUnmounted(stopCountdown)
</script>

<style scoped>
/* 独立全屏页（无侧边栏/头部），窄卡片居中展示 */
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
.member-select { width: 240px; }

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
/* 签到链接行：展示 + 复制（公众平台「测试链接」联调用） */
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
/* token 失效后的占位框（与二维码同尺寸，避免布局跳动） */
.qr-expired {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;
  border-radius: 8px;
  box-sizing: border-box;
  color: #909399;
  font-size: 14px;
}
.qr-countdown {
  margin: 2px 0 12px;
  font-size: 13px;
  color: #67c23a;
}
.qr-countdown.danger {
  color: #f56c6c;
  font-weight: 600;
}
</style>
