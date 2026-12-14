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

        <!-- 未选全时给引导提示，选中人员后展示其签到二维码 -->
        <div v-if="!activityId" class="empty-tip">请先选择活动</div>
        <div v-else-if="!peopleCode" class="empty-tip">请选择活动绑定人员</div>
        <div v-else class="qr-box">
          <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-img" alt="签到二维码" />
          <div class="qr-meta">
            {{ currentMember ? currentMember.name : '' }} · {{ currentActivity ? currentActivity.activityName : '' }}
          </div>
          <div class="qr-content">{{ qrContent }}</div>
          <div class="muted">业务占位：扫码内容为签到链接（活动编码 + 员工编码 + 二维码token），员工扫码后小程序授权并发起签到</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import QRCode from 'qrcode'
import { getActivities, getActivityMembers, getPeople } from '../../api'
import { peopleComLabel, peopleTypeLabel } from '../../utils/peopleEnums'

const activities = ref([])
const activityId = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口，拼接姓名/部门/openId）
const memberRecords = ref([]) // 该活动的人员关联记录（只存 peopleCode / sign 等，展示字段靠员工池拼接）
const memberLoading = ref(false)
const peopleCode = ref(null) // 选中的人员编码（人员下拉框值）
const qrDataUrl = ref('')
const qrContent = ref('')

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
    activities.value = list || []
    peoplePool.value = pool || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// 切换活动 → 清空已选人员与二维码，按活动编码查该活动的人员关联记录（unActivityPeople 接口）
async function handleActivityChange() {
  peopleCode.value = null
  qrDataUrl.value = ''
  qrContent.value = ''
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

// ==================== 签到二维码生成 ====================

// 业务占位，后续在此扩展：二维码内容按实际业务调整
// 员工扫码后由小程序端授权换取「扫码人」openId 并发起签到，故二维码携带活动编码 + 员工编码 + 二维码 token
// ⚠️ 假数据：token 为前端随机生成占位，待后端提供签发/校验约定后替换（见 NEED_API.md 43 号接口）
// 注意：与 peopleSign.vue 弹窗的旧占位格式（activityId + openId）不一致，旧页后续统一时再同步
function buildQrContent(member) {
  const token = Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  const act = currentActivity.value
  const actCode = encodeURIComponent((act && act.activityCode) || '')
  return `${location.origin}/checkin?activityCode=${actCode}&peopleCode=${encodeURIComponent(member.peopleCode)}&token=${token}`
}

async function handleMemberChange() {
  const member = currentMember.value
  if (!member) { qrDataUrl.value = ''; qrContent.value = ''; return }
  qrContent.value = buildQrContent(member)
  try {
    qrDataUrl.value = await QRCode.toDataURL(qrContent.value, { width: 240, margin: 2 })
  } catch (e) {
    ElMessage.error('二维码生成失败')
  }
}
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
  margin-bottom: 8px;
  word-break: break-all;
  font-size: 12px;
  color: #606266;
}
</style>
