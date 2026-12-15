<template>
  <div class="question-page">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>问卷活动列表（仅展示「问卷活动」类型；点「配置题目 / 配置人员」在抽屉中维护）</span>
            <!-- 本页只允许新增问卷活动（activityType 固定 1，不开放类型选择） -->
            <el-button type="primary" size="small" @click="handleAdd">新增问卷活动</el-button>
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
          <el-table-column label="操作" width="150">
            <template #default="{ row }">
              <el-button link type="warning" size="small" @click="handleOpenDrawer(row)">配置题目</el-button>
              <el-button link type="primary" size="small" @click="handleOpenMemberDrawer(row)">配置人员</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">业务占位，后续在此扩展：题目预览（小程序端渲染效果）、答题统计、题目排序拖拽</div>
      </el-card>
    </div>

    <!-- ===== 配置题目抽屉：上方已配置题目列表 + 下方新增/编辑表单（对接 /api/admin/unActivityProblem，题目挂在活动 activityCode 下） ===== -->
    <el-drawer v-model="drawerVisible" :title="`配置题目 · ${currentActivity ? currentActivity.activityName : ''}`" size="760px">
      <template v-if="currentActivity">
        <div class="drawer-stat">
          本活动已配置 <b>{{ questions.length }}</b> 道题；点「新增题目」在下方表单中配置（保存成功后列表自动刷新，抽屉不关闭）
        </div>

        <el-table :data="questions" border size="small" max-height="260">
          <el-table-column prop="problemNo" label="顺序" width="60" align="center">
            <template #default="{ row }">{{ row.problemNo ?? '—' }}</template>
          </el-table-column>
          <el-table-column prop="problemName" label="问题名称" min-width="150" show-overflow-tooltip />
          <el-table-column prop="problemSignCode" label="问题标识码" min-width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ row.problemSignCode || '—' }}</template>
          </el-table-column>
          <el-table-column prop="problemNum" label="答案数量" width="90" align="center">
            <template #default="{ row }">{{ row.problemNum || '—' }}</template>
          </el-table-column>
          <el-table-column label="是否启用" width="90" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.enable !== false ? 'success' : 'info'" effect="plain">
                {{ row.enable !== false ? '启用' : '禁用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEditQuestion(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="handleDeleteQuestion(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="mt16 form-head">
          <span>题目配置</span>
          <!-- 新增：问题顺序默认 = 现有题目数量 + 1（首次新增即为 1） -->
          <el-button v-if="!formVisible" type="primary" size="small" @click="handleAddQuestion">新增题目</el-button>
        </div>

        <el-form v-if="formVisible" label-width="100px" class="mt10">
          <el-form-item label="问题名称">
            <el-input v-model="form.problemName" placeholder="必填" maxlength="50" />
          </el-form-item>
          <el-form-item label="问题标识码">
            <!-- 统计用标识码（problemSignCode），答卷按它关联统计；同码允许多条不做唯一校验 -->
            <el-input v-model="form.problemSignCode" placeholder="必填，用于答卷统计的标识码" maxlength="50" />
          </el-form-item>
          <el-form-item label="答案数量">
            <el-input-number v-model="form.problemNum" :min="1" />
            <div class="muted form-tip">答案数量（problemNum 数字），答题端按它渲染选项数量</div>
          </el-form-item>
          <el-form-item label="问题顺序">
            <el-input-number v-model="form.problemNo" :min="1" />
            <span class="muted form-tip">默认接在现有题目之后，可自行调整（同活动下建议不重号）</span>
          </el-form-item>
          <el-form-item label="是否启用">
            <el-switch v-model="form.enable" active-text="启用" inactive-text="禁用" />
          </el-form-item>
          <el-form-item>
            <el-button @click="formVisible = false">取消</el-button>
            <el-button type="primary" @click="handleSave">保存</el-button>
          </el-form-item>
        </el-form>
      </template>
    </el-drawer>

    <!-- ===== 新增问卷活动抽屉：本页仅允许创建问卷活动（activityType 固定 1，不开放类型选择；编辑/删除去活动管理页） ===== -->
    <el-drawer v-model="addDrawerVisible" title="新增问卷活动" size="480px">
      <el-form label-width="100px">
        <el-form-item label="活动名称">
          <el-input v-model="addForm.activityName" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="是否自动">
          <!-- auto：true=自动（活动按起止时间自动生效），false=手动（不关联时间） -->
          <el-radio-group v-model="addForm.auto">
            <el-radio :value="true">自动</el-radio>
            <el-radio :value="false">手动</el-radio>
          </el-radio-group>
        </el-form-item>
        <!-- 时间格式：后端约定 ISO 带 T，选择器内用空格格式，保存时做边界转换；仅自动模式显示/填写 -->
        <el-form-item v-if="addForm.auto" label="活动开始时间">
          <el-date-picker v-model="addForm.beginTime" type="datetime" placeholder="选择开始时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item v-if="addForm.auto" label="活动结束时间">
          <el-date-picker v-model="addForm.endTime" type="datetime" placeholder="选择结束时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="是否生效">
          <el-switch v-model="addForm.enable" active-text="生效" inactive-text="未生效" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="addDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveActivity">保存</el-button>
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
  getActivities, saveActivity,
  getActivityProblems, saveProblem, deleteProblem,
  getActivityMembers, addActivityMember, removeActivityMember,
  getPeople
} from '../../api'
import { peopleTypeLabel, peopleComLabel } from '../../utils/peopleEnums'

const activities = ref([]) // 仅保留问卷活动（activityType === 1）

// ----- 新增问卷活动抽屉（activityType 固定 1，本页不允许创建其他类型活动） -----
const addDrawerVisible = ref(false)
const addForm = ref({ activityName: '', auto: true, beginTime: '', endTime: '', enable: true })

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

// ----- 配置题目抽屉 -----
const drawerVisible = ref(false)
const currentActivity = ref(null)
const questions = ref([]) // 该活动已配置题目（后端按 problemNo 升序返回）
const formVisible = ref(false)
// 问题编码不展示：problemCode 为隐藏栏（存储在表单状态里），新增不传由后端生成（前缀 UNPR），编辑保存时回传参与查重
// problemSignCode=问题标识码（统计用）：页面新建/编辑均由用户填写且必填（后端「不传才自动生成前缀 UNS」，页面侧不做兜底）；同码允许多条不查重
// problemNum=答案数量（数字 ≥1）；isRadio 字段已废弃（数据库已删除），前后端均不再读写
const form = ref({ id: null, problemCode: '', problemSignCode: '', problemName: '', problemNum: 1, problemNo: 1, enable: true })

/** ISO 时间（2026-12-20T18:00:00）→ 展示（2026-12-20 18:00:00），空值由调用处兜底「—」 */
function fmtTime(t) {
  return t ? String(t).replace('T', ' ') : ''
}

async function loadData() {
  try {
    const list = (await getActivities()) || []
    // 本页只服务问卷活动（activityType === 1）
    activities.value = list.filter((a) => a.activityType === 1)
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增问卷活动（activityType 固定 1，走 /api/admin/activity） ====================
function handleAdd() {
  addForm.value = { activityName: '', auto: true, beginTime: '', endTime: '', enable: true }
  addDrawerVisible.value = true
}

async function handleSaveActivity() {
  const f = addForm.value
  if (!f.activityName || !f.activityName.trim()) { ElMessage.warning('请输入活动名称'); return }
  // 仅自动模式关联起止时间（必填、结束晚于开始）；手动模式不填不校验
  if (f.auto) {
    if (!f.beginTime) { ElMessage.warning('请选择活动开始时间'); return }
    if (!f.endTime) { ElMessage.warning('请选择活动结束时间'); return }
    if (f.beginTime >= f.endTime) { ElMessage.warning('结束时间须晚于开始时间'); return }
  }
  try {
    // 时间转 ISO 带 T；activityType 写死 1（本页仅创建问卷活动）；activityCode 留空由后端生成（前缀 ACT）
    // auto=false（手动）时起止时间不传（undefined 不序列化），避免残留误选时间
    await saveActivity({
      activityName: f.activityName.trim(),
      activityType: 1,
      auto: f.auto,
      beginTime: f.auto && f.beginTime ? f.beginTime.replace(' ', 'T') : undefined,
      endTime: f.auto && f.endTime ? f.endTime.replace(' ', 'T') : undefined,
      enable: f.enable
    })
    addDrawerVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

// ==================== 配置题目抽屉（全部走 /api/admin/unActivityProblem） ====================
async function handleOpenDrawer(row) {
  currentActivity.value = row
  drawerVisible.value = true
  formVisible.value = false
  await refreshQuestions()
}

async function refreshQuestions() {
  try {
    // 无题目时后端返回 []，不算错误
    questions.value = (await getActivityProblems(currentActivity.value.activityCode)) || []
  } catch (e) { /* 已统一弹错 */ }
}

/** 新增题目：问题顺序默认 = 现有题目数量 + 1（首次新增时数量为 0，即默认 1） */
function handleAddQuestion() {
  form.value = { id: null, problemCode: '', problemSignCode: '', problemName: '', problemNum: 1, problemNo: questions.value.length + 1, enable: true }
  formVisible.value = true
}

/** 编辑题目：回显原值，problemCode 从行数据存入隐藏栏 */
function handleEditQuestion(row) {
  form.value = {
    id: row.id,
    problemCode: row.problemCode || '',
    problemSignCode: row.problemSignCode || '',
    problemName: row.problemName,
    problemNum: row.problemNum != null ? row.problemNum : 1, // 数字回显（|| 会误吞 0，这里语义 ≥1 用 != null 判空兜底）
    problemNo: row.problemNo != null ? row.problemNo : 1,
    enable: row.enable !== false
  }
  formVisible.value = true
}

async function handleSave() {
  const f = form.value
  if (!f.problemName || !f.problemName.trim()) { ElMessage.warning('请输入问题名称'); return }
  if (!f.problemSignCode || !f.problemSignCode.trim()) { ElMessage.warning('请输入问题标识码'); return }
  // el-input-number 被手动清空时 v-model 为 null，必须校验兜底
  if (!f.problemNum || f.problemNum < 1) { ElMessage.warning('请输入答案数量'); return }
  try {
    // activityCode 一并传给后端（题目挂在活动下）；编辑时隐藏栏中的 problemCode 随表单回传参与查重
    await saveProblem({
      id: f.id || undefined,
      activityCode: currentActivity.value.activityCode,
      problemCode: f.problemCode || undefined,
      problemSignCode: f.problemSignCode.trim(), // 统计用标识码，页面必填由用户填写，新增直传（不靠后端 UNS 兜底）、编辑传了即改
      problemName: f.problemName.trim(),
      problemNum: f.problemNum, // 答案数量，必填数字 ≥1
      problemNo: f.problemNo || undefined,
      enable: f.enable
    })
    ElMessage.success('保存成功')
    // 不关抽屉：仅收起表单并刷新题目列表（新增保存后表单回到初始态，避免连点保存造成重复建题）
    formVisible.value = false
    await refreshQuestions()
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleDeleteQuestion(row) {
  // 后端文档未说明删除是否影响已提交的答卷数据，如有关联待后端确认
  await ElMessageBox.confirm(`确认删除题目「${row.problemName}」？`, '提示', { type: 'warning' })
  await deleteProblem(row.id)
  await refreshQuestions()
  ElMessage.success('已删除')
}

// ==================== 配置人员抽屉（与活动管理页同一套交互，全部走 /api/admin/unActivityPeople） ====================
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
.form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  color: #303133;
}
.drawer-stat {
  margin-bottom: 14px;
  padding: 10px 14px;
  background: #f5f7fa;
  border-radius: 6px;
  font-size: 13px;
  color: #606266;
}
.form-tip {
  margin-left: 10px;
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
