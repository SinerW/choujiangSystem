<template>
  <div class="people-sign">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>人员签到（仅展示「普通活动」类型；选择活动后查看该活动人员的签到情况，点「签到二维码」出示给员工扫码）</span>
            <el-select
              v-model="activityId"
              placeholder="选择活动"
              class="activity-select"
              @change="handleActivityChange"
            >
              <el-option v-for="a in activities" :key="a.id" :label="a.activityName" :value="a.id" />
            </el-select>
          </div>
        </template>

        <el-table v-loading="loading" :data="members" border size="small">
          <el-table-column prop="name" label="员工名称" width="230" />
          <el-table-column prop="department" label="员工部门" width="230">
            <template #default="{ row }">{{ row.department || '—' }}</template>
          </el-table-column>
          <el-table-column prop="activityCode" label="活动编码" width="230" />
          <el-table-column prop="activityName" label="活动名称" width="230" />
          <el-table-column label="员工类型" width="120">
            <template #default="{ row }">
              <el-tag size="small" :type="row.personType === 'visitor' ? 'warning' : 'primary'" effect="plain">
                {{ row.personType === 'visitor' ? '访客' : '员工' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="是否签到" width="120">
            <template #default="{ row }">
              <el-tag size="small" :type="row.checkIn ? 'success' : 'info'" effect="plain">
                {{ row.checkIn ? '已签到' : '未签到' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="120">
            <template #default="{ row }">
              <!-- 已签到的员工无需再出示二维码，按钮置灰禁用 -->
              <el-button link type="warning" size="small" :disabled="row.checkIn" @click="handleShowQrCode(row)">签到二维码</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div v-if="!activityId" class="muted mt10">请先在右上角选择活动</div>
        <div v-else class="muted mt10">
          共 {{ members.length }} 人，已签到 {{ checkedCount }} 人。业务占位，后续在此扩展：扫码签到实时刷新（WS 推送）、签到统计
        </div>
      </el-card>
    </div>

    <!-- ===== 签到二维码弹窗（80% 模糊遮罩） ===== -->
    <el-dialog
      v-model="qrDialogVisible"
      :title="qrEmployee ? `签到二维码 · ${qrEmployee.name}` : '签到二维码'"
      width="340px"
      align-center
      modal-class="sign-qr-mask"
    >
      <div class="qr-box">
        <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-img" alt="签到二维码" />
        <div class="qr-meta">
          {{ qrEmployee ? qrEmployee.name : '' }} · {{ currentActivity ? currentActivity.activityName : '' }}
        </div>
        <div class="qr-content">{{ qrContent }}</div>
        <div class="muted">业务占位：扫码内容为签到链接（员工扫码后由小程序端发起签到），后续按实际业务调整</div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import QRCode from 'qrcode'
import { getActivities, getActivityMembers, getPeople } from '../../api'
import { peopleComLabel } from '../../utils/peopleEnums'

const activities = ref([])
const activityId = ref(null)
const memberRecords = ref([]) // 该活动的人员关联记录（只存 peopleCode / sign 等，展示字段靠员工池拼接）
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口）
const loading = ref(false)

const currentActivity = computed(
  () => activities.value.find((a) => a.id === activityId.value) || null
)

/** 员工池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 关联记录 + 员工池拼接出展示行（用 computed 保持响应：员工池后到时行数据自动补全）；人员已删除时兜底显示员工编码 */
const members = computed(() =>
  memberRecords.value.map((rec) => {
    const p = peopleMap.value.get(rec.peopleCode)
    return {
      id: rec.id, // 关联记录 id
      name: (p && p.peopleName) || rec.peopleCode,
      department: p ? peopleComLabel(p.peopleCom) : '',
      openId: (p && p.peopleOpenId) || '',
      personType: p && p.peopleType === 1 ? 'visitor' : 'employee',
      checkIn: !!rec.sign, // 后端字段名为 sign
      activityCode: rec.activityCode,
      activityName: currentActivity.value ? currentActivity.value.activityName : ''
    }
  })
)

const checkedCount = computed(() => members.value.filter((m) => m.checkIn).length)

async function loadData() {
  // 活动列表与员工池并行加载；员工池供关联记录拼接姓名/部门/openId
  try {
    const [list, pool] = await Promise.all([getActivities(), getPeople()])
    // 本页只服务普通活动（activityType === 0）；问卷活动在问卷管理页维护，不走此签到流程
    activities.value = (list || []).filter((a) => a.activityType === 0)
    peoplePool.value = pool || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// 切换活动 → 按活动编码查该活动的人员关联记录（unActivityPeople 接口）
async function handleActivityChange() {
  const act = currentActivity.value
  if (!act) { memberRecords.value = []; return }
  loading.value = true
  try {
    memberRecords.value = (await getActivityMembers(act.activityCode)) || []
  } catch (e) { /* 已统一弹错 */ } finally {
    loading.value = false
  }
}

// ==================== 签到二维码弹窗 ====================
const qrDialogVisible = ref(false)
const qrDataUrl = ref('')
const qrEmployee = ref(null)
const qrContent = ref('')

// 业务占位，后续在此扩展：二维码内容按实际业务调整
// 当前默认：签到链接（带活动 id + openId 参数）；员工扫码后由小程序端发起签到
function buildQrContent(row) {
  const openId = encodeURIComponent(row.openId || String(row.id))
  const actId = currentActivity.value ? currentActivity.value.id : ''
  return `${location.origin}/checkin?activityId=${actId}&openId=${openId}`
}

async function handleShowQrCode(row) {
  qrEmployee.value = row
  qrContent.value = buildQrContent(row)
  try {
    qrDataUrl.value = await QRCode.toDataURL(qrContent.value, { width: 240, margin: 2 })
    qrDialogVisible.value = true
  } catch (e) {
    ElMessage.error('二维码生成失败')
  }
}
</script>

<style scoped>
.main {
  max-width: 80%;
  margin: 16px auto;
  padding: 0 16px;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.activity-select { width: 240px; }
.mt10 { margin-top: 10px; }
.muted { color: #909399; font-size: 12px; }

/* ===== 签到二维码弹窗 ===== */
.qr-box { text-align: center; }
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

<style>
/* 签到二维码弹窗遮罩：80% 黑色遮罩 + 背景模糊（modal-class 挂在 overlay 上，需全局样式） */
.sign-qr-mask {
  background: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(8px);
}
</style>
