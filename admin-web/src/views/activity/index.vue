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
          <el-table-column prop="activityCode" label="活动编码" width="150">
            <template #default="{ row }">{{ row.code || '—' }}</template>
          </el-table-column>
          <el-table-column prop="activityName" label="活动名称" min-width="150" />
          <el-table-column prop="startTime" label="活动开始时间" width="165">
            <template #default="{ row }">{{ row.startTime || '—' }}</template>
          </el-table-column>
          <el-table-column prop="endTime" label="活动结束时间" width="165">
            <template #default="{ row }">{{ row.endTime || '—' }}</template>
          </el-table-column>
          <el-table-column label="是否生效" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.enabled ? 'success' : 'info'" effect="plain">
                {{ row.enabled ? '生效' : '未生效' }}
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

    <!-- ===== 新增/编辑活动抽屉（新增与编辑共用） ===== -->
    <el-drawer v-model="editDrawerVisible" :title="form.id ? '编辑活动' : '新增活动'" size="480px">
      <el-form label-width="100px">
        <el-form-item label="活动编码">
          <el-input v-model="form.code" placeholder="留空自动生成（如 ACT20261210001）" maxlength="30" />
        </el-form-item>
        <el-form-item label="活动名称">
          <el-input v-model="form.name" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="活动开始时间">
          <el-date-picker v-model="form.startTime" type="datetime" placeholder="选择开始时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="活动结束时间">
          <el-date-picker v-model="form.endTime" type="datetime" placeholder="选择结束时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="是否生效">
          <el-switch v-model="form.enabled" active-text="生效" inactive-text="未生效" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-drawer>

    <!-- ===== 配置人员抽屉：上方已配置名单 + 下方员工池勾选添加 ===== -->
    <el-drawer v-model="memberDrawerVisible" :title="`配置人员 · ${memberActivity ? memberActivity.name : ''}`" size="860px">
      <template v-if="memberActivity">
        <div class="drawer-stat">
          本活动已配置 <b>{{ members.length }}</b> 人；在下方员工池勾选后点「添加所选」加入活动
        </div>

        <el-table :data="members" border size="small" max-height="260" class="mt10">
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
          <el-table-column type="selection" width="42" :selectable="(row) => !memberIdSet.has(row.id)" />
          <el-table-column prop="peopleName" label="姓名" width="110" />
          <el-table-column label="类型" width="80">
            <template #default="{ row }">
              <el-tag size="small" :type="row.peopleType === 1 ? 'warning' : 'primary'" effect="plain">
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
  getActivityMembers, addActivityMembers, removeActivityMember,
  getPeople
} from '../../api'
import { peopleTypeLabel, peopleComLabel } from '../../utils/peopleEnums'

const activities = ref([])
const editDrawerVisible = ref(false)
const form = ref({ id: null, code: '', name: '', startTime: '', endTime: '', enabled: true })

// ----- 配置人员抽屉 -----
const memberDrawerVisible = ref(false)
const memberActivity = ref(null)
const members = ref([]) // 该活动已配置人员
const poolTableRef = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口）
const poolLoaded = ref(false)
const poolKeyword = ref('')
const poolSelection = ref([])

/** 员工池按关键字前端过滤 */
const filteredPool = computed(() => {
  const kw = poolKeyword.value.trim()
  if (!kw) return peoplePool.value
  return peoplePool.value.filter(
    (p) => (p.peopleName || '').includes(kw) || peopleComLabel(p.peopleCom).includes(kw)
  )
})

/** 已配置人员的 id 集合（员工池中已在名单的行禁止勾选） */
const memberIdSet = computed(() => new Set(members.value.map((m) => m.id)))

async function loadData() {
  try { activities.value = (await getActivities()) || [] } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增 / 编辑 / 删除（抽屉表单） ====================
function handleAdd() {
  form.value = { id: null, code: '', name: '', startTime: '', endTime: '', enabled: true }
  editDrawerVisible.value = true
}

function handleEdit(row) {
  form.value = {
    id: row.id,
    code: row.code || '',
    name: row.name,
    startTime: row.startTime || '',
    endTime: row.endTime || '',
    enabled: !!row.enabled
  }
  editDrawerVisible.value = true
}

async function handleSave() {
  const f = form.value
  if (!f.name || !f.name.trim()) { ElMessage.warning('请输入活动名称'); return }
  if (f.startTime && f.endTime && f.startTime >= f.endTime) { ElMessage.warning('结束时间须晚于开始时间'); return }
  try {
    await saveActivity({ ...f, name: f.name.trim() })
    editDrawerVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleDelete(row) {
  await ElMessageBox.confirm(`确认删除活动「${row.name}」？其人员配置将一并删除`, '提示', { type: 'warning' })
  await deleteActivity(row.id)
  await loadData()
  ElMessage.success('已删除')
}

// ==================== 配置人员抽屉 ====================
async function handleOpenMemberDrawer(row) {
  memberActivity.value = row
  memberDrawerVisible.value = true
  poolKeyword.value = ''
  poolSelection.value = []
  try {
    // 员工池只在首次打开时拉取，后续复用缓存
    const tasks = [getActivityMembers(row.id)]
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
  const ids = poolSelection.value.map((p) => p.id)
  try {
    // personList 一并传给 mock 分支构造成员展示字段（真实后端只用 personIds）
    const added = await addActivityMembers(memberActivity.value.id, ids, poolSelection.value)
    await refreshMembers()
    poolTableRef.value && poolTableRef.value.clearSelection()
    poolSelection.value = []
    ElMessage.success(added > 0 ? `已添加 ${added} 人` : '所选人员均已在名单中')
  } catch (e) {
    ElMessage.error(e.message || '添加失败')
  }
}

async function handleRemoveMember(row) {
  try {
    await removeActivityMember(memberActivity.value.id, row.id)
    await refreshMembers()
    ElMessage.success('已移除')
  } catch (e) {
    ElMessage.error(e.message || '移除失败')
  }
}

async function refreshMembers() {
  members.value = (await getActivityMembers(memberActivity.value.id)) || []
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
