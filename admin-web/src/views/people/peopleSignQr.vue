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
          <span class="search-label">小程序版本</span>
          <el-select v-model="qrVersion" class="version-select" @change="handleVersionChange">
            <el-option v-for="v in QR_VERSIONS" :key="v.value" :label="v.label" :value="v.value" />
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
          <div class="qr-countdown" :class="{ danger: qrExpired || expireSeconds <= 30 }">
            {{ qrExpired ? '签到码已过期，请重新生成' : `签到码 ${countdownText} 后失效` }}
          </div>
          <el-button type="primary" size="small" @click="refreshQr">重新生成</el-button>
          <div class="muted">真机测试：手机微信扫上方小程序码即拉起小程序签到页（无需再配置公众平台「扫普通链接二维码」URL 规则）；联调时版本选「体验版/开发版」并确保微信公众平台已上传对应版本（体验版需把测试微信加入权限），正式版需已发布上线；详见 mini/README.md</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  getActivities,
  getActivityMembers,
  getPeople,
  createSignQrToken,
  buildQrCode
} from '../../api'
import { peopleComLabel, peopleTypeLabel } from '../../utils/peopleEnums'

const activities = ref([]) // 活动列表（本页只服务普通活动，activityType === 0）
const activityId = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口，拼接姓名/部门/openId）
const memberRecords = ref([]) // 该活动的人员关联记录（只存 peopleCode / sign 等，展示字段靠员工池拼接）
const memberLoading = ref(false)
const peopleCode = ref(null) // 选中的人员编码（人员下拉框值）

// 人员下拉定时刷新（3 分钟，与签到码 180s 有效期同频；见 onMounted 里的定时器）
const MEMBER_REFRESH_MS = 3 * 60 * 1000
let memberTimer = null

const currentActivity = computed(
  () => activities.value.find((a) => a.id === activityId.value) || null
)

/** 员工池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 关联记录 + 员工池拼接出人员下拉选项（人员已删除时兜底显示员工编码）；非员工类型（访客/老板）在文案上标注区分 */
const members = computed(() =>
  memberRecords.value.map((rec) => {
    const p = peopleMap.value.get(rec.peopleCode)
    const name = (p && p.peopleName) || rec.peopleCode
    const type = p ? p.peopleType : 0
    return {
      peopleCode: rec.peopleCode,
      recordId: rec.id, // 关联记录 id（无 openId 时兜底用于二维码内容）
      name,
      department: p ? peopleComLabel(p.peopleCom) : '',
      openId: (p && p.peopleOpenId) || '',
      typeLabel: peopleTypeLabel(type),
      label: type !== 0 ? `${name}（${peopleTypeLabel(type)}）` : name
    }
  })
)

const currentMember = computed(() => members.value.find((m) => m.peopleCode === peopleCode.value) || null)

async function loadData() {
  // 活动列表与员工池并行加载；员工池供关联记录拼接姓名/部门/openId
  try {
    const [list, pool] = await Promise.all([getActivities(), getPeople()])
    activities.value = (list || []).filter((a) => a.activityType === 0)
    peoplePool.value = pool || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(() => {
  loadData()
  // 人员下拉数据定时刷新（每 3 分钟，与签到码有效期同频）：员工扫码签到后未签到名单持续变化，
  // 页面长开时定时拉取保持最新；仅当前已选活动时才拉，无活动静默跳过
  memberTimer = setInterval(() => {
    if (currentActivity.value) loadMembers()
  }, MEMBER_REFRESH_MS)
})

// 切换活动 → 清空已选人员与二维码，按活动编码查该活动的人员关联记录（unActivityPeople 接口）
async function handleActivityChange() {
  peopleCode.value = null
  resetQr()
  await loadMembers()
}

/** 拉取当前活动的未签到人员（人员下拉数据源，活动切换与定时刷新共用） */
async function loadMembers() {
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

// ==================== 签到二维码（43 号签发 token + 46 号生成微信小程序码） ====================
// 契约：43 号 /sign/qrcode 拿 { token, expireSeconds }（一人一码，重复签发旧码作废；有效期 3 分钟、核销即焚）；
// 46 号 /build/qrCode 整体透传微信 getwxacodeunlimit 生成小程序码（返回 base64 PNG），scene 携带 token，
// 扫码直接拉起小程序 pages/checkin/index（无需公众平台 URL 规则），页面从 options.scene 解析 token 调 /sign/byToken 核销
const qrToken = ref('') // 后端签发的一次性签到 token（裸 token，同时是小程序码 scene 内容）
// 目标小程序版本（CommonApi.md 联调注意：页面未发正式版时默认 release 会报 page 不存在，联调选体验版/开发版）
const QR_VERSIONS = [
  { value: 'trial', label: '体验版' },
  { value: 'develop', label: '开发版' },
  { value: 'release', label: '正式版' }
]
const qrVersion = ref('develop')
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
  qrDataUrl.value = ''
  qrExpired.value = false
  expireSeconds.value = 0
}

/** 生成/重新生成：43 号签发 token（人员不在活动中由后端校验并弹错）→ 46 号拿 token 生成小程序码 → 起失效倒计时 */
async function refreshQr() {
  const member = currentMember.value
  const act = currentActivity.value
  if (!member || !act) return
  resetQr()
  qrLoading.value = true
  try {
    const sign = await createSignQrToken(act.activityCode, member.peopleCode)
    qrToken.value = sign.token
    // scene 用裸 token：微信 scene 上限 32 个可见字符，「token=xxx」形式会超长；checkin 页 parseToken 已兼容裸 token
    // 版本未上传 / page 不存在 / scene 超长等失败由后端把微信 errmsg 带回，request 层统一弹错
    const img = await buildQrCode({
      scene: sign.token,
      page: 'pages/checkin/index',
      env_version: qrVersion.value,
      check_path :false,
      width: 430
    })
    qrDataUrl.value = `data:image/png;base64,${img}`
    expireSeconds.value = sign.expireSeconds || 180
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

/** 切换目标版本：已有码时按新版本重新生成（不同版本拉起的小程序不同，码需重出） */
function handleVersionChange() {
  if (qrToken.value && currentMember.value && currentActivity.value) refreshQr()
}

async function handleMemberChange() {
  // 切换/清空人员：作废旧码与倒计时；选中人员后向后端签发新 token
  if (currentMember.value) {
    await refreshQr()
  } else {
    resetQr()
  }
}

onUnmounted(() => {
  stopCountdown()
  clearInterval(memberTimer)
})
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
.version-select { width: 120px; }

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
