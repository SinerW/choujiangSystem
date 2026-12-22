<template>
  <div class="activity-page">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>活动列表（新增 / 编辑在抽屉中完成；点「配置人员」从员工池勾选人员加入活动）</span>
            <el-button type="primary" size="small" @click="handleAdd">新增活动</el-button>
          </div>
        </template>

        <el-table :data="activities" border size="small">
          <el-table-column prop="activityCode" label="活动编码" width="170">
            <template #default="{ row }">{{ row.activityCode || '—' }}</template>
          </el-table-column>
          <el-table-column prop="activityName" label="活动名称" width="150" />
          <el-table-column prop="beginTime" label="活动开始时间" width="165">
            <template #default="{ row }">{{ fmtTime(row.beginTime) || '—' }}</template>
          </el-table-column>
          <el-table-column prop="endTime" label="活动结束时间" width="165">
            <template #default="{ row }">{{ fmtTime(row.endTime) || '—' }}</template>
          </el-table-column>
          <el-table-column label="活动类型" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="activityTypeTag(row.activityType)" effect="plain">
                {{ activityTypeLabel(row.activityType) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="是否生效" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.enable ? 'success' : 'info'" effect="plain">
                {{ row.enable ? '生效' : '未生效' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="190">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="warning" size="small" @click="handleOpenMemberDrawer(row)">配置人员</el-button>
              <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">业务占位，后续在此扩展：分页、活动状态自动计算（未开始/进行中/已结束）、与抽奖控制台联动</div>
      </el-card>
    </div>

    <!-- ===== 新增/编辑活动抽屉（新增与编辑共用；对接 /api/admin/activity） ===== -->
    <el-drawer v-model="editDrawerVisible" :title="form.id ? '编辑活动' : '新增活动'" size="480px">
      <el-form label-width="100px">
        <el-form-item label="活动名称">
          <el-input v-model="form.activityName" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="活动类型">
          <el-select v-model="form.activityType" class="w-full">
            <el-option v-for="o in ACTIVITY_TYPE_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
        </el-form-item>
        <!-- 时间格式：后端约定 ISO 带 T，选择器内用空格格式，保存/回显时做边界转换 -->
        <el-form-item label="活动开始时间">
          <el-date-picker v-model="form.beginTime" type="datetime" placeholder="选择开始时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="活动结束时间">
          <el-date-picker v-model="form.endTime" type="datetime" placeholder="选择结束时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="是否生效">
          <el-switch v-model="form.enable" active-text="生效" inactive-text="未生效" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-drawer>

    <!-- ===== 配置人员抽屉：上方已配置名单 + 下方员工池勾选添加（对接 /api/admin/unActivityPeople，按 activityCode + peopleCode 关联） ===== -->
    <el-drawer v-model="memberDrawerVisible" :title="`配置人员 · ${memberActivity ? memberActivity.activityName : ''}`" size="860px">
      <template v-if="memberActivity">
        <div class="drawer-stat">
          本活动已配置 <b>{{ members.length }}</b> 人；在下方员工池勾选后点「添加所选」加入活动
        </div>

        <el-table :data="memberRows" border size="small" max-height="260" class="mt10">
          <el-table-column prop="name" label="姓名" width="110" />
          <el-table-column prop="department" label="部门" width="130">
            <template #default="{ row }">{{ row.department || '—' }}</template>
          </el-table-column>
          <el-table-column prop="openId" label="openId" min-width="200" show-overflow-tooltip>
            <template #default="{ row }">{{ row.openId || '—' }}</template>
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
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import {
  getActivities, saveActivity, deleteActivity,
  getActivityMembers, addActivityMember, removeActivityMember,
  getPeople
} from '../../api'
import { peopleTypeLabel, peopleTypeTag, peopleComLabel } from '../../utils/peopleEnums'
import { ACTIVITY_TYPE_OPTIONS, activityTypeLabel, activityTypeTag } from '../../utils/activityEnums'

const activities = ref([])
const editDrawerVisible = ref(false)
const form = ref({ id: null, activityCode: '', activityName: '', activityType: 0, beginTime: '', endTime: '', enable: true })

// ----- 配置人员抽屉 -----
const memberDrawerVisible = ref(false)
const memberActivity = ref(null)
const members = ref([]) // 该活动的人员关联记录（只存 peopleCode，展示字段靠人员池拼接）
const poolTableRef = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口）
const poolLoaded = ref(false)
const poolKeyword = ref('')
const poolSelection = ref([])

/** 人员池 peopleCode → 人员对象（拼接关联记录的展示字段用） */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 关联记录 + 人员池拼接出展示行；人员已被删除时兜底显示员工编码 */
const memberRows = computed(() =>
  members.value.map((rec) => {
    const p = peopleMap.value.get(rec.peopleCode)
    return {
      id: rec.id, // 关联记录 id，移除按它调删除接口
      name: (p && p.peopleName) || rec.peopleCode,
      department: p ? peopleComLabel(p.peopleCom) : '',
      openId: (p && p.peopleOpenId) || ''
    }
  })
)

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
  try { activities.value = (await getActivities()) || [] } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增 / 编辑 / 删除（抽屉表单，全部走 /api/admin/activity） ====================
function handleAdd() {
  form.value = { id: null, activityCode: '', activityName: '', activityType: 0, beginTime: '', endTime: '', enable: true }
  editDrawerVisible.value = true
}

function handleEdit(row) {
  form.value = {
    id: row.id,
    activityCode: row.activityCode || '',
    activityName: row.activityName,
    activityType: row.activityType != null ? row.activityType : 0,
    beginTime: fmtTime(row.beginTime), // ISO 转 picker 的空格格式回显
    endTime: fmtTime(row.endTime),
    enable: row.enable !== false
  }
  editDrawerVisible.value = true
}

async function handleSave() {
  const f = form.value
  if (!f.activityName || !f.activityName.trim()) { ElMessage.warning('请输入活动名称'); return }
  if (f.beginTime && f.endTime && f.beginTime >= f.endTime) { ElMessage.warning('结束时间须晚于开始时间'); return }
  try {
    // 后端为部分更新：空值不传（undefined 不序列化）即不变更；时间转 ISO 带 T；编码留空由后端生成（前缀 ACT）
    await saveActivity({
      id: f.id || undefined,
      activityName: f.activityName.trim(),
      activityType: f.activityType,
      beginTime: f.beginTime ? f.beginTime.replace(' ', 'T') : undefined,
      endTime: f.endTime ? f.endTime.replace(' ', 'T') : undefined,
      enable: f.enable
    })
    editDrawerVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleDelete(row) {
  // 后端文档未说明删除活动是否级联清理其人员关联记录，如有孤儿记录待后端补充清理策略
  await ElMessageBox.confirm(`确认删除活动「${row.activityName}」？`, '提示', { type: 'warning' })
  await deleteActivity(row.id)
  await loadData()
  ElMessage.success('已删除')
}

// ==================== 配置人员抽屉（全部走 /api/admin/unActivityPeople） ====================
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
  max-width: 1073px;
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
.w-full { width: 100%; }
.drawer-stat {
  margin-bottom: 14px;
  padding: 10px 14px;
  background: #f5f7fa;
  border-radius: 6px;
  font-size: 13px;
  color: #606266;
}
.pool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  color: #303133;
}
.pool-kw { width: 200px; }
</style>
