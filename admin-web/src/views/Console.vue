<template>
  <div class="console">
    <!-- ===== 顶栏：标题 + 连接状态 + 退出 ===== -->
    <header class="topbar">
      <div class="topbar-title">🎰 实时抽奖系统 · 管理控制台</div>
      <div class="topbar-right">
        <el-tag :type="statusType" effect="dark" size="small">WS：{{ wsStatus }}</el-tag>
        <el-button link @click="router.push('/people')">员工管理</el-button>
        <el-button link type="danger" @click="handleLogout">退出登录</el-button>
      </div>
    </header>

    <div class="main">
      <!-- ===== 区块一：奖项配置（每个奖项独立配置参与人员） ===== -->
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>① 奖项配置（每个奖项独立维护自己的参与人员，点「人员配置」展开抽屉）</span>
            <el-button type="primary" size="small" @click="handleAddAward">新建奖项</el-button>
          </div>
        </template>
        <el-table :data="awards" border size="small">
          <el-table-column prop="id" label="ID" width="56" />
          <el-table-column prop="name" label="奖项名称" min-width="110" />
          <el-table-column prop="prize" label="奖品内容" min-width="140">
            <template #default="{ row }">{{ row.prize || '—' }}</template>
          </el-table-column>
          <el-table-column prop="quota" label="中奖人数" width="90" />
          <el-table-column prop="participantCount" label="参与人数" width="90" />
          <el-table-column label="操作" width="200">
            <template #default="{ row }">
              <el-button link type="warning" size="small" @click="handleOpenDrawer(row)">人员配置</el-button>
              <el-button link type="primary" size="small" @click="handleEditAward(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="handleDeleteAward(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-card>

      <!-- ===== 区块二：抽奖控制 ===== -->
      <el-card shadow="never">
        <template #header><span>② 抽奖控制</span></template>
        <div class="draw-row">
          <el-select
            v-model="currentAwardId"
            placeholder="选择本轮奖项"
            :disabled="phase === 'drawing'"
            class="award-select"
          >
            <el-option v-for="a in awards" :key="a.id" :label="`${a.name}（${a.quota} 名）`" :value="a.id" />
          </el-select>
          <el-button
            type="warning"
            :disabled="!canOpenRound"
            :loading="opening"
            @click="handleOpenRound"
          >开启本轮（分配号码）</el-button>
          <el-button
            type="danger"
            :disabled="phase !== 'assigned'"
            @click="handleStartDraw"
          >开始抽奖</el-button>
        </div>
        <div class="mt10">
          <el-alert
            v-if="phase === 'idle'"
            type="info"
            :closable="false"
            title="等待开始：选择奖项后点「开启本轮」，后端将为该奖项的参与人员分配号码"
          />
          <el-alert
            v-else-if="phase === 'assigned'"
            type="success"
            :closable="false"
            title="号码已分配，该奖项的用户端已实时收到各自号码，可点「开始抽奖」"
          />
          <el-alert
            v-else-if="phase === 'drawing'"
            type="warning"
            :closable="false"
            title="抽奖进行中…等待开奖结果（用户端处于待开状态）"
          />
          <el-alert
            v-else
            type="error"
            :closable="false"
            :title="`已开奖：${resultAwardName}，共 ${winners.length} 名中奖。可重新「开启本轮」进行下一轮`"
          />
        </div>

        <!-- 号码分配情况：开启本轮后，展示该奖项每个人员分配到的号码（中奖高亮） -->
        <div v-if="assignments.length && phase !== 'idle'" class="mt10 assign-box">
          <div class="assign-head">
            <span>号码分配 · {{ resultAwardName }}（{{ assignments.length }} 人）</span>
            <span v-if="phase === 'result'" class="assign-winners">中奖：{{ winnerSummary }}</span>
          </div>
          <div class="assign-grid">
            <div
              v-for="p in assignments"
              :key="p.number"
              class="assign-chip"
              :class="{ 'is-winner': winnerNumberSet.has(p.number) }"
            >
              <span class="chip-no">{{ p.number }} 号</span>
              <span class="chip-name">{{ p.name }}</span>
              <span v-if="winnerNumberSet.has(p.number)" class="chip-mark">🎉</span>
            </div>
          </div>
        </div>
      </el-card>
    </div>

    <!-- ===== 人员配置抽屉：当前奖项独立的参与人员集合 ===== -->
    <el-drawer v-model="drawerVisible" :title="`人员配置 · ${drawerAward ? drawerAward.name : ''}`" size="860px">
      <template v-if="drawerAward">
        <div class="drawer-stat">
          本奖项共 <b>{{ drawerParticipants.length }}</b> 人（中奖 {{ drawerAward.quota }} 名 · {{ drawerAward.prize || '奖品待定' }}），导入顺序即本奖项内的抽奖号码
        </div>

        <el-input
          v-model="drawerImportText"
          type="textarea"
          :rows="4"
          placeholder="批量粘贴：每行一人，格式「姓名,手机号」或仅姓名（也支持上传 CSV）"
        />
        <div class="mt10 import-row">
          <el-upload :auto-upload="false" :show-file-list="false" accept=".csv,.txt" :on-change="handleDrawerFileChange">
            <el-button size="small">上传 CSV</el-button>
          </el-upload>
          <el-button size="small" type="primary" @click="handleDrawerImport">导入名单</el-button>
          <el-button size="small" type="danger" plain @click="handleDrawerClear">清空</el-button>
        </div>

        <div class="mt10 quick-add">
          <el-input v-model="quickAdd.name" placeholder="姓名" class="qa-name" @keyup.enter="handleQuickAdd" />
          <el-input v-model="quickAdd.phone" placeholder="手机号（选填）" class="qa-phone" @keyup.enter="handleQuickAdd" />
          <el-button type="primary" plain @click="handleQuickAdd">添加</el-button>
        </div>

        <el-table :data="drawerParticipants" border size="small" max-height="420" class="mt10">
          <el-table-column type="index" label="号码" width="70" :index="(i) => i + 1" />
          <el-table-column prop="name" label="姓名" />
          <el-table-column prop="phone" label="手机号" />
          <el-table-column label="操作" width="70">
            <template #default="{ $index }">
              <el-button link type="danger" size="small" @click="handleDrawerRemove($index)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </el-drawer>

    <!-- ===== 新建/编辑奖项弹窗 ===== -->
    <el-dialog v-model="awardDialogVisible" :title="awardForm.id ? '编辑奖项' : '新建奖项'" width="440px">
      <el-form label-width="90px">
        <el-form-item label="奖项名称">
          <el-input v-model="awardForm.name" placeholder="如：一等奖" maxlength="20" />
        </el-form-item>
        <el-form-item label="中奖人数">
          <el-input-number v-model="awardForm.quota" :min="1" :max="999" />
        </el-form-item>
        <el-form-item label="奖品内容">
          <el-input v-model="awardForm.prize" placeholder="如：iPhone 一部（选填）" maxlength="50" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="awardDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveAward">保存</el-button>
      </template>
    </el-dialog>

    <!-- ===== 中奖全屏展示：大字滚动（开奖时自动弹出） ===== -->
    <div v-if="showWinnerOverlay" class="winner-overlay">
      <div class="overlay-title">🎉 {{ resultAwardName }} · 中奖名单 🎉</div>
      <div v-if="currentAward && currentAward.prize" class="overlay-prize">奖品：{{ currentAward.prize }}</div>
      <div class="marquee">
        <div class="marquee-inner">
          <span v-for="n in 2" :key="n" class="marquee-seg">
            <span v-for="w in winners" :key="w.number" class="marquee-item">
              {{ w.number }} 号&nbsp;&nbsp;{{ w.name }}&nbsp;&nbsp;🎊
            </span>
          </span>
        </div>
      </div>
      <el-button round @click="showWinnerOverlay = false">关闭展示</el-button>
    </div>

    <!-- 开奖结果弹窗 -->
    <el-dialog v-model="showResultDialog" :title="`开奖结果 · ${resultAwardName}`" width="420px">
      <el-table :data="winners" border size="small">
        <el-table-column prop="number" label="中奖号码" width="100" />
        <el-table-column prop="name" label="中奖用户" />
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getAwards, saveAward, deleteAward,
  getAwardParticipants, importAwardParticipants, addAwardParticipant,
  removeAwardParticipant, clearAwardParticipants,
  openRound, startDraw
} from '../api'
import { connectWs, closeWs, onWs, offWs } from '../utils/ws'

const router = useRouter()

// ----- 抽奖状态机：idle 未开启 → assigned 已分配 → drawing 抽奖中 → result 已开奖 -----
// 业务占位，后续在此扩展：如多奖项并行、中途撤回号码等
const phase = ref('idle')

const wsStatus = ref('连接中…')
const awards = ref([])
const currentAwardId = ref(null)
const winners = ref([])
const assignments = ref([]) // 当前轮次该奖项的号码分配 [{ number, name, phone }]（收到 ASSIGN 后加载）
const resultAwardName = ref('')
const showWinnerOverlay = ref(false)
const showResultDialog = ref(false)
const opening = ref(false)
const awardDialogVisible = ref(false)
const awardForm = ref({ id: null, name: '', quota: 1, prize: '' })

// ----- 人员配置抽屉（当前奖项独立的参与人员集合） -----
const drawerVisible = ref(false)
const drawerAward = ref(null)
const drawerParticipants = ref([])
const drawerImportText = ref('')
const quickAdd = ref({ name: '', phone: '' })

const statusType = computed(() =>
  wsStatus.value === '已连接' ? 'success' : wsStatus.value === '模拟模式' ? 'warning' : 'info'
)
const currentAward = computed(() => awards.value.find((a) => a.id === currentAwardId.value) || null)
const canOpenRound = computed(() => !!currentAwardId.value && (phase.value === 'idle' || phase.value === 'result'))
// 中奖号码集合（用于号码分配区高亮）+ 中奖摘要
const winnerNumberSet = computed(() => new Set(winners.value.map((w) => w.number)))
const winnerSummary = computed(() => winners.value.map((w) => `${w.number}号 ${w.name}`).join('、'))

// ==================== WebSocket 消息订阅 ====================
const onWsOpen = ({ mock }) => { wsStatus.value = mock ? '模拟模式' : '已连接' }

const onAssign = async (data) => {
  phase.value = 'assigned'
  if (data && data.awardName) resultAwardName.value = data.awardName
  else if (currentAward.value) resultAwardName.value = currentAward.value.name
  const count = data && data.assignedCount != null ? `，共 ${data.assignedCount} 个号码` : ''
  ElMessage.success(`本轮已开启${count}`)
  // 加载该奖项人员名单（顺序即号码），在「抽奖控制」区展示号码分配
  // 业务占位，后续在此扩展：真实后端若改为随机发号，需由 ASSIGN 推送完整号码映射或另加查询接口
  const awardId = (data && data.awardId) != null ? data.awardId : currentAwardId.value
  if (awardId != null) {
    try {
      const list = (await getAwardParticipants(awardId)) || []
      assignments.value = list.map((p, i) => ({ ...p, number: i + 1 }))
    } catch (e) { /* 已统一弹错 */ }
  }
}

const onDrawStart = () => {
  phase.value = 'drawing'
  ElMessage.info('抽奖开始！')
}

const onDrawResult = (data) => {
  phase.value = 'result'
  winners.value = (data && data.winners) || []
  if (data && data.awardName) resultAwardName.value = data.awardName
  else if (currentAward.value) resultAwardName.value = currentAward.value.name
  // 大字滚动 + 弹窗双展示
  showWinnerOverlay.value = true
  showResultDialog.value = true
}

onMounted(() => {
  connectWs()
  onWs('_open', onWsOpen)
  onWs('ASSIGN', onAssign)
  onWs('DRAW_START', onDrawStart)
  onWs('DRAW_RESULT', onDrawResult)
  loadData()
})

onBeforeUnmount(() => {
  // 与订阅成对取消，避免重复回调
  offWs('_open', onWsOpen)
  offWs('ASSIGN', onAssign)
  offWs('DRAW_START', onDrawStart)
  offWs('DRAW_RESULT', onDrawResult)
})

// ==================== 数据加载 ====================
async function loadData() {
  try { awards.value = (await getAwards()) || [] } catch (e) { /* 已统一弹错 */ }
}

// ==================== 奖项配置 ====================
function handleAddAward() {
  awardForm.value = { id: null, name: '', quota: 1, prize: '' }
  awardDialogVisible.value = true
}
function handleEditAward(row) {
  awardForm.value = { id: row.id, name: row.name, quota: row.quota, prize: row.prize || '' }
  awardDialogVisible.value = true
}
async function handleSaveAward() {
  const { id, name, quota, prize } = awardForm.value
  if (!name || !name.trim()) { ElMessage.warning('请输入奖项名称'); return }
  if (!quota || quota < 1) { ElMessage.warning('中奖人数须 ≥ 1'); return }
  try {
    await saveAward({ id, name: name.trim(), quota, prize: (prize || '').trim() })
    awardDialogVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}
async function handleDeleteAward(row) {
  await ElMessageBox.confirm(
    `确认删除「${row.name}」？该奖项下的 ${row.participantCount} 名参与人员配置将一并删除`,
    '提示',
    { type: 'warning' }
  )
  await deleteAward(row.id)
  if (currentAwardId.value === row.id) currentAwardId.value = null
  await loadData()
  ElMessage.success('已删除')
}

// ==================== 人员配置抽屉 ====================
async function handleOpenDrawer(row) {
  drawerAward.value = row
  drawerImportText.value = ''
  quickAdd.value = { name: '', phone: '' }
  drawerParticipants.value = (await getAwardParticipants(row.id)) || []
  drawerVisible.value = true
}

/** 刷新抽屉列表 + 主表「参与人数」列 */
async function refreshDrawer() {
  if (!drawerAward.value) return
  drawerParticipants.value = (await getAwardParticipants(drawerAward.value.id)) || []
  await loadData()
}

async function handleDrawerImport() {
  if (!drawerImportText.value.trim()) { ElMessage.warning('请粘贴名单或上传 CSV'); return }
  try {
    const count = await importAwardParticipants(drawerAward.value.id, drawerImportText.value)
    drawerImportText.value = ''
    await refreshDrawer()
    ElMessage.success(`导入成功，新增 ${count} 人`)
  } catch (e) {
    ElMessage.error(e.message || '导入失败')
  }
}

/** CSV/文本文件选择后读入文本框，走同一导入逻辑 */
function handleDrawerFileChange(uploadFile) {
  const raw = uploadFile && uploadFile.raw
  if (!raw) return
  const reader = new FileReader()
  reader.onload = () => {
    drawerImportText.value = String(reader.result || '')
    handleDrawerImport()
  }
  reader.readAsText(raw, 'utf-8')
}

async function handleQuickAdd() {
  if (!quickAdd.value.name.trim()) { ElMessage.warning('请输入姓名'); return }
  try {
    await addAwardParticipant(drawerAward.value.id, { name: quickAdd.value.name, phone: quickAdd.value.phone })
    quickAdd.value = { name: '', phone: '' }
    await refreshDrawer()
    ElMessage.success('已添加')
  } catch (e) {
    ElMessage.error(e.message || '添加失败')
  }
}

async function handleDrawerRemove(index) {
  // 删除后其余人员号码自动前移（顺序即号码）
  await removeAwardParticipant(drawerAward.value.id, index + 1)
  await refreshDrawer()
  ElMessage.success('已删除')
}

async function handleDrawerClear() {
  await ElMessageBox.confirm(`确认清空「${drawerAward.value.name}」的全部参与人员？`, '提示', { type: 'warning' })
  await clearAwardParticipants(drawerAward.value.id)
  await refreshDrawer()
  ElMessage.success('已清空')
}

// ==================== 抽奖控制 ====================
async function handleOpenRound() {
  if (!currentAward.value) { ElMessage.warning('请先选择奖项'); return }
  opening.value = true
  try {
    await openRound(currentAward.value.id) // 后端分配号码并广播 ASSIGN
  } catch (e) {
    ElMessage.error(e.message || '开启失败')
  } finally {
    opening.value = false
  }
}

async function handleStartDraw() {
  try {
    await startDraw(currentAward.value.id) // 后端广播 DRAW_START → DRAW_RESULT
  } catch (e) {
    ElMessage.error(e.message || '抽奖失败')
  }
}

function handleLogout() {
  closeWs()
  sessionStorage.removeItem('token')
  router.push('/login')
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
  max-width: 960px;
  margin: 16px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.card-head { display: flex; align-items: center; justify-content: space-between; }
.mt10 { margin-top: 10px; }
.import-row { display: flex; align-items: center; gap: 10px; }
.quick-add { display: flex; gap: 10px; }
.qa-name { width: 160px; }
.qa-phone { width: 220px; }
.drawer-stat {
  margin-bottom: 14px;
  padding: 10px 14px;
  background: #f5f7fa;
  border-radius: 6px;
  font-size: 13px;
  color: #606266;
}
.draw-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.award-select { width: 260px; }

/* ===== 号码分配展示 ===== */
.assign-box {
  border-top: 1px solid #ebeef5;
  padding-top: 12px;
}
.assign-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  color: #303133;
  margin-bottom: 10px;
}
.assign-winners {
  font-size: 13px;
  font-weight: 600;
  color: #d4380d;
}
.assign-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.assign-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  background: #f5f7fa;
  border: 1px solid #e4e7ed;
  border-radius: 16px;
  font-size: 13px;
}
.chip-no { font-weight: 700; color: #409eff; }
.chip-name { color: #303133; }
.assign-chip.is-winner {
  background: #fff7e6;
  border-color: #ffc53d;
}
.assign-chip.is-winner .chip-no { color: #d4380d; }

/* ===== 中奖全屏展示：大字滚动 ===== */
.winner-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 28px;
  background: radial-gradient(circle at center, #a8070a 0%, #4d0100 100%);
}
.overlay-title {
  font-size: 36px;
  font-weight: 800;
  color: #fff;
  letter-spacing: 4px;
}
.overlay-prize {
  font-size: 18px;
  color: rgba(255, 255, 255, 0.85);
}
.marquee {
  width: 100vw;
  overflow: hidden;
}
.marquee-inner {
  display: inline-flex;
  white-space: nowrap;
  animation: marquee-scroll 14s linear infinite;
}
.marquee-seg { display: inline-flex; gap: 56px; padding-right: 56px; }
.marquee-item {
  font-size: 56px;
  font-weight: 800;
  color: #ffe27a;
  text-shadow: 0 0 18px rgba(255, 180, 0, 0.8);
}
@keyframes marquee-scroll {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
</style>
