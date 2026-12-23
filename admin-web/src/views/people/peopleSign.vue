<template>
  <div class="people-sign">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>签到活动列表（仅展示「普通活动」类型；点「配置人员」在抽屉中维护活动名单）</span>
            <!-- 本页只允许新增普通活动（activityType 固定 0，不开放类型选择） -->
            <el-button type="primary" size="small" @click="handleAdd">新增活动</el-button>
          </div>
        </template>

        <el-table :data="activities" border size="small">
          <el-table-column prop="activityCode" label="活动编码" width="170">
            <template #default="{ row }">{{ row.activityCode || '—' }}</template>
          </el-table-column>
          <el-table-column prop="activityName" label="活动名称" min-width="150" />
          <el-table-column prop="beginTime" label="活动开始时间" width="165">
            <template #default="{ row }">{{ fmtTime(row.beginTime) || '—' }}</template>
          </el-table-column>
          <el-table-column prop="endTime" label="活动结束时间" width="165">
            <template #default="{ row }">{{ fmtTime(row.endTime) || '—' }}</template>
          </el-table-column>
          <el-table-column label="是否生效" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.enable ? 'success' : 'info'" effect="plain">
                {{ row.enable ? '生效' : '未生效' }}
              </el-tag>
            </template>
          </el-table-column>
          <!-- 操作：编辑活动信息 + 配置人员 + 开启/关闭（一键切换 enable）；删除活动与问卷配置不在本页 -->
          <el-table-column label="操作" width="190">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="primary" size="small" @click="handleOpenMemberDrawer(row)">配置人员</el-button>
              <el-button
                link
                :type="row.enable ? 'danger' : 'success'"
                size="small"
                :disabled="togglingId === row.id"
                @click="handleToggleEnable(row)"
              >
                {{ row.enable ? '关闭' : '开启' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">业务占位，后续在此扩展：扫码签到实时刷新（WS 推送）、签到统计报表</div>
      </el-card>
    </div>

    <!-- ===== 新增/编辑活动抽屉（同一抽屉按 editForm.id 区分，表单与问卷配置页一致；activityType 固定 0，本页仅普通活动） ===== -->
    <el-drawer v-model="editDrawerVisible" :title="editForm.id ? '编辑活动' : '新增活动'" size="480px">
      <el-form label-width="100px">
        <el-form-item label="活动名称">
          <el-input v-model="editForm.activityName" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="是否自动">
          <!-- auto：true=自动（活动按起止时间自动生效），false=手动（不关联时间） -->
          <el-radio-group v-model="editForm.auto">
            <el-radio :value="true">自动</el-radio>
            <el-radio :value="false">手动</el-radio>
          </el-radio-group>
        </el-form-item>
        <!-- 时间格式：后端约定 ISO 带 T，选择器内用空格格式，保存时做边界转换；仅自动模式显示/填写 -->
        <el-form-item v-if="editForm.auto" label="活动开始时间">
          <el-date-picker v-model="editForm.beginTime" type="datetime" placeholder="选择开始时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item v-if="editForm.auto" label="活动结束时间">
          <el-date-picker v-model="editForm.endTime" type="datetime" placeholder="选择结束时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="是否生效">
          <el-switch v-model="editForm.enable" active-text="生效" inactive-text="未生效" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveActivity">保存</el-button>
      </template>
    </el-drawer>

    <!-- ===== 配置人员抽屉：上方已配置名单（含签到状态） + 下方员工池勾选添加（对接 /api/admin/unActivityPeople，按 activityCode + peopleCode 关联） ===== -->
    <el-drawer v-model="memberDrawerVisible" :title="`配置人员 · ${memberActivity ? memberActivity.activityName : ''}`" size="860px">
      <template v-if="memberActivity">
        <div class="drawer-stat">
          本活动已配置 <b>{{ members.length }}</b> 人，已签到 <b>{{ checkedCount }}</b> 人；在下方员工池勾选后点「添加所选」加入活动
        </div>

        <el-table :data="memberRows" border size="small" max-height="260" class="mt10">
          <el-table-column prop="name" label="姓名" width="110" />
          <el-table-column prop="department" label="部门" width="130">
            <template #default="{ row }">{{ row.department || '—' }}</template>
          </el-table-column>
          <el-table-column prop="openId" label="openId" min-width="180" show-overflow-tooltip>
            <template #default="{ row }">{{ row.openId || '—' }}</template>
          </el-table-column>
          <el-table-column label="是否签到" width="90" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.checkIn ? 'success' : 'info'" effect="plain">
                {{ row.checkIn ? '已签到' : '未签到' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="70">
            <template #default="{ row }">
              <el-button link type="danger" size="small" @click="handleRemoveMember(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="mt16 pool-head">
          <span>员工池（勾选后添加，已在名单中的不可勾选）</span>
          <el-input v-model="poolKeyword" placeholder="搜索姓名 / 部门" clearable class="pool-kw" :prefix-icon="Search" />
        </div>
        <el-table
          ref="poolTableRef"
          :data="filteredPool"
          border
          size="small"
          max-height="300"
          class="mt10"
          @selection-change="poolSelection = $event"
        >
          <el-table-column type="selection" width="42" :selectable="(row) => !memberCodeSet.has(row.peopleCode)" />
          <el-table-column prop="peopleName" label="姓名" width="110" />
          <el-table-column label="类型" width="80">
            <template #default="{ row }">
              <el-tag size="small" :type="peopleTypeTag(row.peopleType)" effect="plain">
                {{ peopleTypeLabel(row.peopleType) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="部门" width="130">
            <template #default="{ row }">{{ peopleComLabel(row.peopleCom) || '—' }}</template>
          </el-table-column>
          <el-table-column prop="peopleOpenId" label="openId" min-width="180" show-overflow-tooltip>
            <template #default="{ row }">{{ row.peopleOpenId || '—' }}</template>
          </el-table-column>
        </el-table>
        <div class="mt10">
          <el-button type="primary" size="small" :disabled="!poolSelection.length" @click="handleAddMembers">
            添加所选（{{ poolSelection.length }}）
          </el-button>
        </div>
        <div class="muted mt10">签到二维码在独立页出示（首页「人员签到」卡片新标签页打开）</div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import {
  getActivities, saveActivity,
  getActivityMembers, addActivityMember, removeActivityMember,
  getPeople
} from '../../api'
import { peopleTypeLabel, peopleTypeTag, peopleComLabel } from '../../utils/peopleEnums'

const activities = ref([]) // 仅保留普通活动（activityType === 0）

// ----- 新增/编辑活动抽屉（同一抽屉按 id 区分；activityType 固定 0，本页不允许创建其他类型活动） -----
const editDrawerVisible = ref(false)
const editForm = ref({ id: null, activityName: '', auto: true, beginTime: '', endTime: '', enable: true })

// ----- 配置人员抽屉 -----
const memberDrawerVisible = ref(false)
const memberActivity = ref(null)
const members = ref([]) // 该活动的人员关联记录（只存 peopleCode / sign，展示字段靠人员池拼接）
const poolTableRef = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口）
const poolLoaded = ref(false)
const poolKeyword = ref('')
const poolSelection = ref([])

/** 人员池 peopleCode → 人员对象（拼接关联记录的展示字段用） */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 关联记录 + 人员池拼接出展示行（含签到状态）；人员已被删除时兜底显示员工编码 */
const memberRows = computed(() =>
  members.value.map((rec) => {
    const p = peopleMap.value.get(rec.peopleCode)
    return {
      id: rec.id, // 关联记录 id，移除按它调删除接口
      name: (p && p.peopleName) || rec.peopleCode,
      department: p ? peopleComLabel(p.peopleCom) : '',
      openId: (p && p.peopleOpenId) || '',
      checkIn: !!rec.sign // 后端字段名为 sign
    }
  })
)

const checkedCount = computed(() => memberRows.value.filter((m) => m.checkIn).length)

/** 已关联人员的编码集合（员工池中已在名单的行禁止勾选；后端约束 activityCode + peopleCode 组合唯一） */
const memberCodeSet = computed(() => new Set(members.value.map((m) => m.peopleCode)))

/** 员工池按关键字前端过滤 */
const filteredPool = computed(() => {
  const kw = poolKeyword.value.trim()
  if (!kw) return peoplePool.value
  return peoplePool.value.filter(
    (p) => (p.peopleName || '').includes(kw) || peopleComLabel(p.peopleCom).includes(kw)
  )
})

/** ISO 时间（2026-12-20T18:00:00）→ 展示（2026-12-20 18:00:00），空值由调用处兜底「—」 */
function fmtTime(t) {
  return t ? String(t).replace('T', ' ') : ''
}

async function loadData() {
  try {
    const list = (await getActivities()) || []
    // 本页只服务普通活动（activityType === 0）；问卷活动在问卷配置页维护，不走此签到流程
    activities.value = list.filter((a) => a.activityType === 0)
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增/编辑活动（走 /api/admin/activity，api 层按 id 分流新增/24 号部分更新） ====================
function handleAdd() {
  editForm.value = { id: null, activityName: '', auto: true, beginTime: '', endTime: '', enable: true }
  editDrawerVisible.value = true
}

/** 编辑回显：Activity 行不带 auto 字段，按起止时间是否有值推断（手动活动无时间、自动活动有时间）；
 *  ISO 带 T 转「YYYY-MM-DD HH:mm:ss」匹配选择器 value-format（保存时再转回 ISO） */
function handleEdit(row) {
  editForm.value = {
    id: row.id,
    activityName: row.activityName || '',
    auto: !!(row.beginTime || row.endTime),
    beginTime: row.beginTime ? String(row.beginTime).replace('T', ' ') : '',
    endTime: row.endTime ? String(row.endTime).replace('T', ' ') : '',
    enable: !!row.enable
  }
  editDrawerVisible.value = true
}

async function handleSaveActivity() {
  const f = editForm.value
  if (!f.activityName || !f.activityName.trim()) { ElMessage.warning('请输入活动名称'); return }
  // 仅自动模式关联起止时间（必填、结束晚于开始）；手动模式不填不校验
  if (f.auto) {
    if (!f.beginTime) { ElMessage.warning('请选择活动开始时间'); return }
    if (!f.endTime) { ElMessage.warning('请选择活动结束时间'); return }
    if (f.beginTime >= f.endTime) { ElMessage.warning('结束时间须晚于开始时间'); return }
  }
  try {
    // 时间转 ISO 带 T；activityCode 留空由后端生成（前缀 ACT）
    // auto=false（手动）时起止时间不传（undefined 不序列化）——新增避免残留误选时间；编辑为部分更新即不变更
    // （部分更新无法置空已存时间，但 auto=false 时后端不消费时间，无业务影响）
    const payload = {
      activityName: f.activityName.trim(),
      auto: f.auto,
      beginTime: f.auto && f.beginTime ? f.beginTime.replace(' ', 'T') : undefined,
      endTime: f.auto && f.endTime ? f.endTime.replace(' ', 'T') : undefined,
      enable: f.enable
    }
    // 编辑走 24 号 /update 部分更新（api 层按 id 分流）：不传 activityType/activityCode——活动类型与编码均不允许变更
    if (f.id) payload.id = f.id
    else payload.activityType = 0 // 新增写死普通活动（本页仅创建普通活动）
    await saveActivity(payload)
    editDrawerVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

// ==================== 活动开启/关闭（走 24 号 /update 部分更新，只覆盖 enable 字段） ====================
const togglingId = ref(null) // 正在切换生效状态的活动 id（防连点重复提交）

async function handleToggleEnable(row) {
  if (togglingId.value) return
  togglingId.value = row.id
  const next = !row.enable
  try {
    // saveActivity 带 id 走 24 号 /update 部分更新：只传 enable，其余字段不受影响；row.id 为活动 id（非 activityCode）
    await saveActivity({ id: row.id, enable: next })
    row.enable = next // 本地改行引用，「是否生效」标签即时联动，免整表刷新
    ElMessage.success(next ? '已开启' : '已关闭')
  } catch (e) {
    ElMessage.error(e.message || '操作失败')
  } finally {
    togglingId.value = null
  }
}

// ==================== 配置人员抽屉（与问卷配置页同一套交互，全部走 /api/admin/unActivityPeople） ====================
async function handleOpenMemberDrawer(row) {
  memberActivity.value = row
  memberDrawerVisible.value = true
  poolKeyword.value = ''
  poolSelection.value = []
  try {
    // 员工池只在首次打开时拉取，后续复用缓存；关联记录按活动编码查询（无记录返回 []）
    const tasks = [getActivityMembers(row.activityCode)]
    if (!poolLoaded.value) tasks.push(getPeople())
    const [list, pool] = await Promise.all(tasks)
    members.value = list || []
    if (!poolLoaded.value) {
      peoplePool.value = pool || []
      poolLoaded.value = true
    }
  } catch (e) { /* 已统一弹错 */ }
}

async function handleAddMembers() {
  const list = poolSelection.value
  const activityCode = memberActivity.value.activityCode
  let ok = 0
  // 后端只有单条新增接口（activityCode+peopleCode 组合唯一），批量由前端逐条调；失败即中止（request 层已弹具体原因），已成功的保留
  try {
    for (const p of list) {
      await addActivityMember(activityCode, p.peopleCode)
      ok++
    }
    ElMessage.success(`已添加 ${ok} 人`)
  } catch (e) {
    if (ok > 0) ElMessage.warning(`前 ${ok} 人已添加成功，后续人员未加入`)
  } finally {
    poolTableRef.value && poolTableRef.value.clearSelection()
    poolSelection.value = []
    await refreshMembers()
  }
}

async function handleRemoveMember(row) {
  try {
    // row.id 为关联记录 id（不是人员 id）
    await removeActivityMember(row.id)
    await refreshMembers()
    ElMessage.success('已移除')
  } catch (e) {
    ElMessage.error(e.message || '移除失败')
  }
}

async function refreshMembers() {
  members.value = (await getActivityMembers(memberActivity.value.activityCode)) || []
}
</script>

<style scoped>
.main {
  max-width: 960px;
  margin: 16px auto;
  padding: 0 16px;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.mt10 { margin-top: 10px; }
.mt16 { margin-top: 16px; }
.muted { color: #909399; font-size: 12px; }
.drawer-stat {
  margin-bottom: 14px;
  padding: 10px 14px;
  background: #f5f7fa;
  border-radius: 6px;
  font-size: 13px;
  color: #606266;
}
.w-full { width: 100%; }
.pool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  color: #303133;
}
.pool-kw { width: 200px; }
</style>
