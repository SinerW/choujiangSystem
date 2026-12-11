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
          <el-table-column label="操作" width="140">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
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
      </el-form>
      <template #footer>
        <el-button @click="editDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { getPrizes, savePrize, deletePrize } from '../../api'

const prizes = ref([])
const keyword = ref('')
const enableFilter = ref('') // ''=全部 / true=只查启用 / false=只查停用（对应列表接口 ?enable= 参数）
const editDrawerVisible = ref(false)
const form = ref({ id: null, prizeCode: '', prizeName: '', prizeNum: 1, enable: true })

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
  form.value = { id: null, prizeCode: '', prizeName: '', prizeNum: 1, enable: true }
  editDrawerVisible.value = true
}

function handleEdit(row) {
  form.value = {
    id: row.id,
    prizeCode: row.prizeCode || '',
    prizeName: row.prizeName,
    prizeNum: row.prizeNum != null ? row.prizeNum : 0,
    enable: !!row.enable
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
</style>
