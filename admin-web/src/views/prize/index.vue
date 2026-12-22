<template>
  <div class="prize-page">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <div class="head-left">
              <el-input
                v-model="keyword"
                placeholder="搜索编码 / 名称"
                clearable
                class="kw-input"
                :prefix-icon="Search"
              />
              <!-- 启用状态筛选走后端列表接口 ?enable= 参数 -->
              <el-select v-model="enableFilter" class="enable-select" @change="loadData">
                <el-option label="全部状态" value="" />
                <el-option label="启用" :value="true" />
                <el-option label="停用" :value="false" />
              </el-select>
            </div>
            <el-button type="primary" size="small" @click="handleAdd">新增奖品</el-button>
          </div>
        </template>

        <el-table :data="filteredList" border size="small">
          <el-table-column prop="prizeCode" label="奖品编码" width="190" />
          <el-table-column prop="prizeName" label="奖品名称" min-width="140" />
          <el-table-column prop="prizeNum" label="奖品数量" width="100" align="center" />
          <el-table-column label="是否启用" width="100" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.enable ? 'success' : 'info'" effect="plain">
                {{ row.enable ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <!-- 抽奖方式（PrizeApi.md factor 字段）：true=因子抽奖（走 prize_factor 明细配置）/ false=普通 -->
          <el-table-column label="抽奖方式" width="100" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.factor ? 'warning' : 'info'" effect="plain">
                {{ row.factor ? '因子抽奖' : '普通' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="240">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
              <!-- 抽奖因子配置：因子明细按 prizeCode 配置（PrizeFactorApi.md）；不按 factor 开关隐藏入口——
                   明细可以先配好再开「抽奖方式」开关，开关关闭时配置保留不丢失 -->
              <el-button link type="primary" size="small" @click="openFactorDrawer(row)">抽奖因子配置</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">
          共 {{ filteredList.length }} 件。业务占位，后续在此扩展：分页、与奖项（Award.prize 文本字段）的关联、抽中扣减库存、奖品图片
        </div>
      </el-card>
    </div>

    <!-- ===== 新增/编辑奖品抽屉（对接 /api/admin/prize，全部 POST） ===== -->
    <el-drawer v-model="editDrawerVisible" :title="form.id ? '编辑奖品' : '新增奖品'" size="480px">
      <el-form label-width="100px">
        <!-- 奖品编码由后端生成（前缀 PZ）：新增不展示；编辑时只读回显，不可改动 -->
        <el-form-item v-if="form.id" label="奖品编码">
          <el-input v-model="form.prizeCode" disabled />
        </el-form-item>
        <el-form-item label="奖品名称">
          <el-input v-model="form.prizeName" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="奖品数量">
          <el-input-number v-model="form.prizeNum" :min="0" :max="9999" />
        </el-form-item>
        <el-form-item label="是否启用">
          <el-switch v-model="form.enable" active-text="启用" inactive-text="停用" />
        </el-form-item>
        <!-- 因子抽奖开关（PrizeApi.md factor 字段，默认 false）：true 走 prize_factor 因子配置抽奖 / false 普通抽奖；
             开启后到列表操作列「抽奖因子配置」里配因子明细，只配因子不开开关不会生效 -->
        <el-form-item label="抽奖方式">
          <el-switch v-model="form.factor" active-text="因子抽奖" inactive-text="普通抽奖" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-drawer>

    <!-- ===== 抽奖因子配置抽屉（PrizeFactorApi.md：上方列表=按奖品查因子，下方表单=新增/部分更新） ===== -->
    <el-drawer
      v-model="factorDrawerVisible"
      :title="`抽奖因子配置 - ${factorPrize.prizeName || ''}`"
      size="760px"
    >
      <el-table v-loading="factorLoading" :data="factorList" size="small" border>
        <el-table-column prop="factorCode" label="因子编码" width="160" show-overflow-tooltip />
        <el-table-column prop="factorName" label="因子名称" min-width="110" show-overflow-tooltip />
        <el-table-column label="因子类型" width="90" align="center">
          <template #default="{ row }">{{ factorTypeText(row.factorType) }}</template>
        </el-table-column>
        <el-table-column label="因子占比" min-width="100" show-overflow-tooltip>
          <template #default="{ row }">{{ row.factorContent || '—' }}</template>
        </el-table-column>
        <!-- 因子业务（PrizeFactorApi.md）：START=入职时间 / All=总票数 / PEOPLE=个人得票数，决定人数构建取哪类数据 -->
        <el-table-column label="因子业务" width="90" align="center">
          <template #default="{ row }">{{ factorBusinessText(row.factorBusiness) }}</template>
        </el-table-column>
        <!-- 因子来源活动编码：投票类业务（All/PEOPLE）关联的活动，编码太长折叠展示 -->
        <el-table-column label="来源活动" width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.formActivityCode || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="110">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="handleFactorEdit(row)">编辑</el-button>
            <el-button link type="danger" size="small" @click="handleFactorDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="muted mt10">
        同一奖品可配多条因子；占比段语义由抽奖流程消费（后端暂只校验每段非空）；因子与奖品的关联（prizeCode）不支持换绑，换绑需删除后重建
      </div>

      <el-divider content-position="left">
        {{ factorForm.id ? '编辑因子' : '新增因子' }}
        <el-button v-if="factorForm.id" link type="primary" size="small" class="ml8" @click="resetFactorForm">
          取消编辑
        </el-button>
      </el-divider>
      <el-form label-width="100px">
        <el-form-item label="因子名称">
          <el-input v-model="factorForm.factorName" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="因子类型">
          <!-- 契约：factorType 为数字 0/1 非字符串，:value 绑定数字 -->
          <el-select v-model="factorForm.factorType" class="w-full">
            <el-option label="时间类型" :value="0" />
            <el-option label="数字类型" :value="1" />
          </el-select>
        </el-form-item>
        <el-form-item label="因子业务">
          <!-- PrizeFactorApi.md：决定人数构建（buildPrizeNumber）取数来源；value 大小写为后端约定（All 首字母大写）；
               可清空 = 不指定（后端可空仅透传，空值保存时不传） -->
          <el-select v-model="factorForm.factorBusiness" class="w-full" clearable placeholder="不指定">
            <el-option label="入职时间" value="START" />
            <el-option label="总票数" value="All" />
            <el-option label="个人得票数" value="PEOPLE" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="needFactorActivity" label="来源活动">
          <!-- 投票类业务（All/PEOPLE）依赖活动编码关联投票数据，仅此类业务显示且必选；START 只取入职时间用不到活动 -->
          <el-select
            v-model="factorForm.formActivityCode"
            class="w-full"
            filterable
            :loading="activityLoading"
            placeholder="选择问卷活动（Enable=true 且 ActivityType=1）"
          >
            <el-option
              v-for="a in activityOptions"
              :key="a.activityCode"
              :label="`${a.activityName}（${a.activityCode}）`"
              :value="a.activityCode"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="因子占比">
          <el-input v-model="factorForm.factorContent" placeholder="可多填，用 || 分割，如：30||40||30" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="factorDrawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="factorSubmitting" @click="handleFactorSave">保存</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import {
  getPrizes,
  savePrize,
  deletePrize,
  getPrizeFactors,
  savePrizeFactor,
  deletePrizeFactor,
  getActivities
} from '../../api'

const prizes = ref([])
const keyword = ref('')
const enableFilter = ref('') // ''=全部 / true=只查启用 / false=只查停用（对应列表接口 ?enable= 参数）
const editDrawerVisible = ref(false)
// factor：是否走因子抽奖（PrizeApi.md，默认 false=普通抽奖；开启后到操作列「抽奖因子配置」配明细）
const form = ref({ id: null, prizeCode: '', prizeName: '', prizeNum: 1, enable: true, factor: false })

// 关键字前端过滤（列表接口暂只支持 enable 筛选）；后端补 keyword 参数后可改为传参查询
const filteredList = computed(() => {
  const kw = keyword.value.trim()
  if (!kw) return prizes.value
  return prizes.value.filter(
    (p) => (p.prizeName || '').includes(kw) || (p.prizeCode || '').includes(kw)
  )
})

async function loadData() {
  try {
    prizes.value = (await getPrizes(enableFilter.value === '' ? undefined : enableFilter.value)) || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增 / 编辑 / 删除（抽屉表单） ====================
function handleAdd() {
  form.value = { id: null, prizeCode: '', prizeName: '', prizeNum: 1, enable: true, factor: false }
  editDrawerVisible.value = true
}

function handleEdit(row) {
  form.value = {
    id: row.id,
    prizeCode: row.prizeCode || '',
    prizeName: row.prizeName,
    prizeNum: row.prizeNum != null ? row.prizeNum : 0,
    enable: !!row.enable,
    factor: !!row.factor
  }
  editDrawerVisible.value = true
}

async function handleSave() {
  const f = form.value
  if (!f.prizeName || !f.prizeName.trim()) { ElMessage.warning('请输入奖品名称'); return }
  if (f.prizeNum == null || f.prizeNum < 0) { ElMessage.warning('奖品数量不能为负数'); return }
  try {
    // prizeCode 由后端生成：新增不传；编辑为部分更新，编码只读回显，不传即不变更
    const { prizeCode, ...payload } = f
    await savePrize({ ...payload, prizeName: f.prizeName.trim() })
    editDrawerVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleDelete(row) {
  await ElMessageBox.confirm(`确认删除奖品「${row.prizeName}」？`, '提示', { type: 'warning' })
  await deletePrize(row.id)
  await loadData()
  ElMessage.success('已删除')
}

// ==================== 抽奖因子配置（PrizeFactorApi.md：prize.factor=true 的奖品走因子抽奖，明细按 prizeCode 配置） ====================
const factorDrawerVisible = ref(false)
const factorPrize = ref({}) // 因子抽屉当前关联的奖品行（取 prizeCode / prizeName）
const factorList = ref([])
const factorLoading = ref(false)
const factorSubmitting = ref(false)
const EMPTY_FACTOR_FORM = { id: null, factorName: '', factorType: 1, factorContent: '', factorBusiness: '', formActivityCode: '' }
const factorForm = ref({ ...EMPTY_FACTOR_FORM })

/** 因子业务 value → 文案（PrizeFactorApi.md：START=入职时间 / All=总票数 / PEOPLE=个人得票数，注意 All 首字母大写；空显示 —） */
const FACTOR_BUSINESS_TEXT = { START: '入职时间', All: '总票数', PEOPLE: '个人得票数' }
function factorBusinessText(b) {
  return FACTOR_BUSINESS_TEXT[b] || '—'
}

// 来源活动下拉数据源：enable=true 走后端筛选，activityType=1 前端过滤（活动列表接口无类型参数，只能前端筛）
// 1=问卷活动（PrizeFactorApi.md：formActivityCode 关联问卷投票数据，All/PEOPLE 取票数靠它）
const activityOptions = ref([])
const activityLoading = ref(false)

async function loadActivityOptions() {
  activityLoading.value = true
  try {
    const list = (await getActivities(true)) || []
    activityOptions.value = list.filter((a) => a.activityType === 1)
  } catch (e) { /* 已统一弹错 */ } finally {
    activityLoading.value = false
  }
}

// 投票类业务（All/PEOPLE）需要来源活动：控制「来源活动」表单项显隐（START 只取入职时间，用不到活动）
const needFactorActivity = computed(() => ['All', 'PEOPLE'].includes(factorForm.value.factorBusiness))

/** 因子类型 0/1 → 文案（契约：数字非字符串；空值显示 —） */
function factorTypeText(t) {
  if (t === 0) return '时间类型'
  if (t === 1) return '数字类型'
  return '—'
}

/** 打开因子抽屉：记录关联奖品、重置表单为新增态并拉取该奖品的因子列表（接口 3，空数组=未配置）；
 *  同时刷新来源活动下拉（每次打开重拉，保证活动 Enable=true 状态最新） */
function openFactorDrawer(row) {
  factorPrize.value = row
  factorDrawerVisible.value = true
  resetFactorForm()
  loadFactorList()
  loadActivityOptions()
}

/** 拉取当前奖品的因子列表（保存/删除后复用刷新） */
async function loadFactorList() {
  factorLoading.value = true
  try {
    factorList.value = (await getPrizeFactors(factorPrize.value.prizeCode)) || []
  } catch (e) { /* 已统一弹错 */ } finally {
    factorLoading.value = false
  }
}

function resetFactorForm() {
  factorForm.value = { ...EMPTY_FACTOR_FORM }
}

function handleFactorEdit(row) {
  factorForm.value = {
    id: row.id,
    factorName: row.factorName || '',
    factorType: row.factorType === 0 || row.factorType === 1 ? row.factorType : 1,
    factorContent: row.factorContent || '',
    factorBusiness: row.factorBusiness || '',
    formActivityCode: row.formActivityCode || ''
  }
}

async function handleFactorDelete(row) {
  await ElMessageBox.confirm(`确认删除因子「${row.factorName}」？`, '提示', { type: 'warning' })
  await deletePrizeFactor(row.id)
  if (factorForm.value.id === row.id) resetFactorForm() // 删掉的正是编辑中的那条，退回新增态
  await loadFactorList()
  ElMessage.success('已删除')
}

async function handleFactorSave() {
  const f = factorForm.value
  if (!f.factorName || !f.factorName.trim()) { ElMessage.warning('请输入因子名称'); return }
  // 投票类业务依赖来源活动取投票数据，前端先拦一道（后端对 factorBusiness/formActivityCode 仅透传不校验）
  if (needFactorActivity.value && !f.formActivityCode) {
    ElMessage.warning('该因子业务需选择来源活动')
    return
  }
  const content = (f.factorContent || '').trim()
  // 后端校验「|| 分割后每段不能为空」，前端先拦一道给出更友好的提示（如 30||40|| 的结尾空段）
  if (content && content.split('||').some((s) => !s.trim())) {
    ElMessage.warning('因子占比格式不正确：|| 分割的每段都不能为空')
    return
  }
  factorSubmitting.value = true
  try {
    // factorContent 为空不传：新增时后端「传了才校验分段」、编辑部分更新不传即不变更（后端不支持清空为空串）
    const payload = {
      prizeCode: factorPrize.value.prizeCode,
      factorName: f.factorName.trim(),
      factorType: f.factorType
    }
    if (content) payload.factorContent = content
    // 因子业务/来源活动为空不传（部分更新不变更；后端仅透传存储，不支持置空，换值传新值直接覆盖）
    if (f.factorBusiness) payload.factorBusiness = f.factorBusiness
    if (f.formActivityCode) payload.formActivityCode = f.formActivityCode
    await savePrizeFactor(f.id ? { ...payload, id: f.id } : payload)
    ElMessage.success('保存成功')
    resetFactorForm()
    await loadFactorList()
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  } finally {
    factorSubmitting.value = false
  }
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
.head-left { display: flex; gap: 10px; }
.kw-input { width: 200px; }
.enable-select { width: 120px; }
.mt10 { margin-top: 10px; }
.muted { color: #909399; font-size: 12px; }
.w-full { width: 100%; }
.ml8 { margin-left: 8px; }
</style>
