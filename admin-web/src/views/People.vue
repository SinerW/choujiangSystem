<template>
  <div class="people-page">
    <!-- ===== 顶栏 ===== -->
    <header class="topbar">
      <div class="topbar-title">👥 员工管理</div>
      <div class="topbar-right">
        <el-button link @click="router.push('/console')">返回控制台</el-button>
      </div>
    </header>

    <div class="main">
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <el-input
              v-model="keyword"
              placeholder="搜索姓名 / 部门"
              clearable
              class="kw-input"
              :prefix-icon="Search"
            />
            <div class="head-btns">
              <el-button size="small" @click="importDialogVisible = true">批量导入</el-button>
              <el-button type="primary" size="small" @click="handleAdd">新增员工</el-button>
            </div>
          </div>
        </template>

        <el-table :data="filteredList" border size="small">
          <el-table-column prop="id" label="ID" width="56" />
          <el-table-column prop="name" label="员工姓名" min-width="100" />
          <el-table-column label="人员类型" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.personType === 'visitor' ? 'warning' : 'primary'" effect="plain">
                {{ row.personType === 'visitor' ? '访客' : '员工' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="department" label="员工部门" min-width="110">
            <template #default="{ row }">{{ row.department || '—' }}</template>
          </el-table-column>
          <el-table-column prop="openId" label="openId" min-width="200" show-overflow-tooltip>
            <template #default="{ row }">{{ row.openId || '—' }}</template>
          </el-table-column>
          <el-table-column label="签到状态" width="150">
            <template #default="{ row }">
              <el-switch
                :model-value="row.checkIn"
                size="small"
                @change="(v) => handleToggleCheckIn(row, v)"
              />
              <el-tag size="small" :type="row.checkIn ? 'success' : 'info'" class="ml8">
                {{ row.checkIn ? '已签到' : '未签到' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="中奖奖项" min-width="110">
            <template #default="{ row }">
              <el-tag v-if="awardNameOf(row)" type="warning" size="small">🎉 {{ awardNameOf(row) }}</el-tag>
              <span v-else class="muted">未中奖</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="180">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="warning" size="small" @click="handleShowQrCode(row)">签到二维码</el-button>
              <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">
          共 {{ filteredList.length }} 人；中奖奖项由开奖结果自动回填（可手动修正）。业务占位，后续在此扩展：分页、按部门统计、与奖项名单联动
        </div>
      </el-card>
    </div>

    <!-- ===== 新增/编辑员工弹窗 ===== -->
    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑员工' : '新增员工'" width="470px">
      <el-form label-width="90px">
        <el-form-item label="员工姓名">
          <el-input v-model="form.name" placeholder="必填" maxlength="20" />
        </el-form-item>
        <el-form-item label="员工部门">
          <el-input v-model="form.department" placeholder="如：研发部（选填）" maxlength="30" />
        </el-form-item>
        <el-form-item label="openId">
          <el-input v-model="form.openId" placeholder="微信 openId（选填，用户端登录后可绑定）" />
        </el-form-item>
        <el-form-item label="人员类型">
          <el-radio-group v-model="form.personType">
            <el-radio value="employee">员工</el-radio>
            <el-radio value="visitor">访客</el-radio>
          </el-radio-group>
        </el-form-item>
        <!-- 中奖奖项：仅编辑时展示（新增后由开奖业务自动回填，新增时始终为「未中奖」） -->
        <el-form-item v-if="form.id" label="中奖奖项">
          <el-select v-model="form.winAwardId" clearable placeholder="未中奖（开奖后自动回填，可手动修正）" class="win-select">
            <el-option v-for="a in awards" :key="a.id" :label="a.name" :value="a.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- ===== 批量导入弹窗 ===== -->
    <el-dialog v-model="importDialogVisible" title="批量导入员工" width="520px">
      <el-input
        v-model="importText"
        type="textarea"
        :rows="6"
        placeholder="每行一条：「姓名,部门,openId」，部门/openId 可省略；自动跳过空行与表头"
      />
      <template #footer>
        <el-button @click="importDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleImport">导入</el-button>
      </template>
    </el-dialog>

    <!-- ===== 员工二维码弹窗（前端本地生成，无接口） ===== -->
    <el-dialog v-model="qrDialogVisible" :title="`员工二维码 · ${qrEmployee ? qrEmployee.name : ''}`" width="320px" align-center>
      <div class="qr-box">
        <img v-if="qrDataUrl" :src="qrDataUrl" class="qr-img" alt="员工二维码" />
        <div class="qr-content">{{ qrContent }}</div>
        <div class="muted">业务占位：扫码内容为员工绑定/签到链接，后续按实际业务调整</div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import QRCode from 'qrcode'
import { getPeople, savePeople, deletePeople, importPeople } from '../api'
import { getAwards } from '../api'

const router = useRouter()

const people = ref([])
const awards = ref([]) // 「中奖奖项」下拉选项
const keyword = ref('')
const dialogVisible = ref(false)
const form = ref({ id: null, name: '', department: '', openId: '', checkIn: false, winAwardId: null, personType: 'employee' })
const importDialogVisible = ref(false)
const importText = ref('')

// 员工二维码弹窗（前端 qrcode 库本地生成，不走接口）
const qrDialogVisible = ref(false)
const qrDataUrl = ref('')
const qrEmployee = ref(null)
const qrContent = ref('')

// 骨架阶段前端本地过滤；后端实现后可改为 getPeople(keyword) 传参查询
const filteredList = computed(() => {
  const kw = keyword.value.trim()
  if (!kw) return people.value
  return people.value.filter(
    (p) => p.name.includes(kw) || (p.department || '').includes(kw)
  )
})

/** 员工的中奖奖项名（按 winAwardId 查奖项列表） */
function awardNameOf(row) {
  const a = awards.value.find((x) => x.id === row.winAwardId)
  return a ? a.name : ''
}

async function loadData() {
  try { people.value = (await getPeople()) || [] } catch (e) { /* 已统一弹错 */ }
  try { awards.value = (await getAwards()) || [] } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增 / 编辑 / 删除 ====================
function handleAdd() {
  form.value = { id: null, name: '', department: '', openId: '', checkIn: false, winAwardId: null, personType: 'employee' }
  dialogVisible.value = true
}
function handleEdit(row) {
  form.value = { ...row }
  dialogVisible.value = true
}
async function handleSave() {
  const f = form.value
  if (!f.name || !f.name.trim()) { ElMessage.warning('请输入员工姓名'); return }
  try {
    await savePeople({ ...f, name: f.name.trim() })
    dialogVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}
async function handleDelete(row) {
  await ElMessageBox.confirm(`确认删除员工「${row.name}」？删除后不可恢复`, '提示', { type: 'warning' })
  await deletePeople(row.id)
  await loadData()
  ElMessage.success('已删除')
}

// ==================== 签到标识行内开关 ====================
async function handleToggleCheckIn(row, checkIn) {
  try {
    await savePeople({ ...row, checkIn })
    row.checkIn = checkIn
    ElMessage.success(checkIn ? '已标记签到' : '已取消签到')
  } catch (e) {
    ElMessage.error(e.message || '操作失败')
  }
}

// ==================== 批量导入 ====================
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

// ==================== 员工二维码 ====================
// 业务占位，后续在此扩展：二维码内容按实际业务调整
// 当前默认：员工绑定/签到链接（带 openId 参数）；若需微信原生小程序码（wxacode），后端需另加接口
function buildQrContent(row) {
  return `${location.origin}/bind?openId=${encodeURIComponent(row.openId || String(row.id))}`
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
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 24px;
  color: #fff;
  background: linear-gradient(90deg, #409eff, #7b5cff);
}
.topbar-title { font-size: 17px; font-weight: 600; }
.topbar-right { display: flex; align-items: center; gap: 16px; }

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
.kw-input { width: 220px; }
.head-btns { display: flex; gap: 10px; }
.mt10 { margin-top: 10px; }
.ml8 { margin-left: 8px; }
.muted { color: #909399; font-size: 12px; }
.win-select { width: 100%; }

/* ===== 员工二维码弹窗 ===== */
.qr-box { text-align: center; }
.qr-img {
  display: block;
  width: 240px;
  height: 240px;
  margin: 0 auto 12px;
}
.qr-content {
  margin-bottom: 8px;
  word-break: break-all;
  font-size: 12px;
  color: #606266;
}
</style>
