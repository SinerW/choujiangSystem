<template>
  <div class="people-page">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <div class="head-left">
              <el-input
                v-model="keyword"
                placeholder="搜索编码 / 姓名"
                clearable
                class="kw-input"
                :prefix-icon="Search"
              />
              <!-- 类型筛选走后端列表接口 ?type= 参数；选项来自 PEOPLE_TYPE_OPTIONS，新增类型自动生效 -->
              <el-select v-model="typeFilter" class="type-select" @change="loadData">
                <el-option label="全部类型" value="" />
                <el-option v-for="o in PEOPLE_TYPE_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
            </div>
            <div class="head-btns">
              <el-button size="small" @click="importDialogVisible = true">批量导入</el-button>
              <el-button type="primary" size="small" @click="handleAdd">新增人员</el-button>
            </div>
          </div>
        </template>

        <el-table :data="filteredList" border size="small">
          <el-table-column prop="id" label="ID" width="56" />
          <el-table-column prop="peopleCode" label="员工编码" width="130" />
          <el-table-column prop="peopleName" label="员工姓名" min-width="100" />
          <el-table-column label="人员类型" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="peopleTypeTag(row.peopleType)" effect="plain">
                {{ peopleTypeLabel(row.peopleType) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="员工部门" min-width="80">
            <template #default="{ row }">{{ peopleComLabel(row.peopleCom) || '—' }}</template>
          </el-table-column>
          <!-- 入职时间（PeopleApi.md startTime）：START 抽奖因子按它分档加票；ISO 转 "YYYY-MM-DD HH:mm" 展示 -->
          <el-table-column label="入职时间" width="140">
            <template #default="{ row }">{{ row.startTime ? row.startTime.replace('T', ' ').slice(0, 16) : '—' }}</template>
          </el-table-column>
          <el-table-column prop="peopleOpenId" label="openId" min-width="200" show-overflow-tooltip>
            <template #default="{ row }">{{ row.peopleOpenId || '—' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="120">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">
          共 {{ filteredList.length }} 人。业务占位，后续在此扩展：分页、按部门统计、与活动人员/签到联动
        </div>
      </el-card>
    </div>

    <!-- ===== 新增/编辑人员弹窗（对接 /api/admin/people，全部 POST） ===== -->
    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑人员' : '新增人员'" width="470px">
      <el-form label-width="90px">
        <!-- 员工编码由后端生成：新增不展示；编辑时只读回显，不可改动 -->
        <el-form-item v-if="form.id" label="员工编码">
          <el-input v-model="form.peopleCode" disabled />
        </el-form-item>
        <el-form-item label="员工姓名">
          <el-input v-model="form.peopleName" placeholder="必填" maxlength="20" />
        </el-form-item>
        <el-form-item label="人员类型">
          <!-- 选项来自 PEOPLE_TYPE_OPTIONS，新增类型自动生效 -->
          <el-radio-group v-model="form.peopleType">
            <el-radio v-for="o in PEOPLE_TYPE_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="员工部门">
          <el-select v-model="form.peopleCom" clearable placeholder="选择部门（选填）" class="com-select">
            <el-option v-for="o in PEOPLE_COM_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="入职时间">
          <!-- PeopleApi.md startTime：ISO 带 T（如 2020-05-01T09:00:00），value-format 直接产出该格式提交零转换；
               [T] 为 dayjs 字面量转义；选填（访客通常不填），清空保存传 null 后端等同未传 -->
          <el-date-picker
            v-model="form.startTime"
            type="datetime"
            placeholder="选择入职时间（选填）"
            value-format="YYYY-MM-DD[T]HH:mm:ss"
            class="w-full"
          />
        </el-form-item>
        <el-form-item label="openId">
          <el-input v-model="form.peopleOpenId" placeholder="小程序 openId（选填，一般由后端登录态绑定）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- ===== 批量导入弹窗（后端暂无导入接口，前端逐行调新增） ===== -->
    <el-dialog v-model="importDialogVisible" title="批量导入人员" width="540px">
      <el-input
        v-model="importText"
        type="textarea"
        :rows="6"
        placeholder="每行一条：「编码,姓名,类型,部门」，如 EMP010,王大,员工,研发部；类型(员工/访客/老板)、部门(研发部/商务部/财务部门/总经办) 可省略；自动跳过空行与表头"
      />
      <template #footer>
        <el-button @click="importDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleImport">导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { getPeople, savePeople, deletePeople, importPeople } from '../../api/index.js'
import { PEOPLE_COM_OPTIONS, PEOPLE_TYPE_OPTIONS, peopleTypeLabel, peopleTypeTag, peopleComLabel } from '../../utils/peopleEnums'

const people = ref([])
const keyword = ref('')
const typeFilter = ref('') // ''=全部 / 0=员工 / 1=访客 / 2=老板（对应列表接口 ?type= 参数）
const dialogVisible = ref(false)
const form = ref({ id: null, peopleCode: '', peopleName: '', peopleType: 0, peopleCom: null, startTime: null, peopleOpenId: '' })
const importDialogVisible = ref(false)
const importText = ref('')

// 关键字前端过滤（列表接口暂只支持 type 筛选）；后端补 keyword 参数后可改为传参查询
const filteredList = computed(() => {
  const kw = keyword.value.trim()
  if (!kw) return people.value
  return people.value.filter(
    (p) => (p.peopleName || '').includes(kw) || (p.peopleCode || '').includes(kw)
  )
})

async function loadData() {
  try {
    people.value = (await getPeople(typeFilter.value === '' ? undefined : typeFilter.value)) || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增 / 编辑 / 删除 ====================
function handleAdd() {
  form.value = { id: null, peopleCode: '', peopleName: '', peopleType: 0, peopleCom: null, startTime: null, peopleOpenId: '' }
  dialogVisible.value = true
}

function handleEdit(row) {
  form.value = {
    id: row.id,
    peopleCode: row.peopleCode || '',
    peopleName: row.peopleName,
    peopleType: row.peopleType != null ? row.peopleType : 0,
    peopleCom: row.peopleCom != null ? row.peopleCom : null,
    startTime: row.startTime || null,
    peopleOpenId: row.peopleOpenId || ''
  }
  dialogVisible.value = true
}

async function handleSave() {
  const f = form.value
  if (!f.peopleName || !f.peopleName.trim()) { ElMessage.warning('请输入员工姓名'); return }
  try {
    // peopleCode 由后端生成：新增不传；编辑为部分更新，编码只读回显，不传即不变更。
    // startTime 为 ISO 带 T 字符串（date-picker value-format 直接产出）；空值传 null 后端等同未传（PeopleApi.md 口径）
    const { peopleCode, ...payload } = f
    await savePeople({ ...payload, peopleName: f.peopleName.trim() })
    dialogVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleDelete(row) {
  await ElMessageBox.confirm(`确认删除「${row.peopleName}」？删除后不可恢复`, '提示', { type: 'warning' })
  await deletePeople(row.id)
  await loadData()
  ElMessage.success('已删除')
}

// ==================== 批量导入（前端逐行调新增接口） ====================
async function handleImport() {
  if (!importText.value.trim()) { ElMessage.warning('请粘贴数据'); return }
  try {
    const count = await importPeople(importText.value)
    importText.value = ''
    importDialogVisible.value = false
    await loadData()
    ElMessage.success(`导入成功，新增 ${count} 人`)
  } catch (e) {
    ElMessage.error(e.message || '导入失败')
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
.head-left { display: flex; gap: 10px; }
.kw-input { width: 220px; }
.type-select { width: 120px; }
.head-btns { display: flex; gap: 10px; }
.mt10 { margin-top: 10px; }
.muted { color: #909399; font-size: 12px; }
.com-select { width: 100%; }
.w-full { width: 100%; }
</style>
