<template>
  <div class="question-page">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>问卷活动列表（仅展示「问卷活动」类型；点「配置题目」在抽屉中维护该活动的题目）</span>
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
          <el-table-column label="操作" width="100">
            <template #default="{ row }">
              <el-button link type="warning" size="small" @click="handleOpenDrawer(row)">配置题目</el-button>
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
          <el-table-column label="是否单选" width="90" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.isRadio ? 'primary' : 'warning'" effect="plain">
                {{ row.isRadio ? '单选' : '多选' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="problemNum" label="选项内容" min-width="150" show-overflow-tooltip>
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
          <el-form-item label="是否单选">
            <!-- 后端 isRadio：多选需显式传 false，不传一律按单选处理 -->
            <el-switch v-model="form.isRadio" active-text="单选" inactive-text="多选" />
          </el-form-item>
          <el-form-item label="选项内容">
            <el-input
              v-model="form.problemNum"
              type="textarea"
              :rows="3"
              placeholder="用 | 分隔，如：非常满意|满意|一般|不满意（可空）"
              maxlength="500"
            />
            <div class="muted form-tip">选项配置内容（problemNum 长文本，语义以业务定稿为准），答题端按它渲染选项</div>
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
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getActivities, getActivityProblems, saveProblem, deleteProblem } from '../../api'

const activities = ref([]) // 仅保留问卷活动（activityType === 1）

// ----- 配置题目抽屉 -----
const drawerVisible = ref(false)
const currentActivity = ref(null)
const questions = ref([]) // 该活动已配置题目（后端按 problemNo 升序返回）
const formVisible = ref(false)
// 问题编码不展示：problemCode 为隐藏栏（存储在表单状态里），新增不传由后端生成（前缀 UNPR），编辑保存时回传参与查重
// problemSignCode=问题标识码（统计用）：页面新建/编辑均由用户填写且必填（后端「不传才自动生成前缀 UNS」，页面侧不做兜底）；同码允许多条不查重
const form = ref({ id: null, problemCode: '', problemSignCode: '', problemName: '', isRadio: true, problemNum: '', problemNo: 1, enable: true })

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
  form.value = { id: null, problemCode: '', problemSignCode: '', problemName: '', isRadio: true, problemNum: '', problemNo: questions.value.length + 1, enable: true }
  formVisible.value = true
}

/** 编辑题目：回显原值，problemCode 从行数据存入隐藏栏 */
function handleEditQuestion(row) {
  form.value = {
    id: row.id,
    problemCode: row.problemCode || '',
    problemSignCode: row.problemSignCode || '',
    problemName: row.problemName,
    isRadio: row.isRadio !== false,
    problemNum: row.problemNum || '',
    problemNo: row.problemNo != null ? row.problemNo : 1,
    enable: row.enable !== false
  }
  formVisible.value = true
}

async function handleSave() {
  const f = form.value
  if (!f.problemName || !f.problemName.trim()) { ElMessage.warning('请输入问题名称'); return }
  if (!f.problemSignCode || !f.problemSignCode.trim()) { ElMessage.warning('请输入问题标识码'); return }
  try {
    // activityCode 一并传给后端（题目挂在活动下）；编辑时隐藏栏中的 problemCode 随表单回传参与查重
    await saveProblem({
      id: f.id || undefined,
      activityCode: currentActivity.value.activityCode,
      problemCode: f.problemCode || undefined,
      problemSignCode: f.problemSignCode.trim(), // 统计用标识码，页面必填由用户填写，新增直传（不靠后端 UNS 兜底）、编辑传了即改
      problemName: f.problemName.trim(),
      problemNum: f.problemNum || undefined,
      problemNo: f.problemNo || undefined,
      isRadio: f.isRadio, // 多选显式传 false（后端不传一律按单选处理）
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
</style>
