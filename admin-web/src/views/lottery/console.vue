<template>
  <div class="console">
    <div class="main">
      <!-- ===== 抽奖活动列表（仅 activityType=2；活动在「活动管理」页新增/编辑，本页只做名单与奖项配置入口） ===== -->
      <el-card shadow="never">
        <template #header>
          <span>抽奖活动（仅展示「抽奖活动」类型；点「人员配置」维护抽奖名单，点「奖项配置」维护该活动的唯一奖项）</span>
        </template>

        <el-table :data="activities" border size="small">
          <el-table-column prop="id" label="ID" width="56" />
          <el-table-column prop="activityCode" label="活动编码" width="190">
            <template #default="{ row }">{{ row.activityCode || '—' }}</template>
          </el-table-column>
          <el-table-column prop="activityName" label="活动名称" min-width="120" />
          <!-- 奖项列读 localStorage 占位数据（awardMap），后端奖项契约未定稿 -->
          <el-table-column label="奖项" min-width="140">
            <template #default="{ row }">
              <span v-if="awardInfo(row.activityCode)">
                {{ awardInfo(row.activityCode).name }}（{{ awardInfo(row.activityCode).quota }} 名）
              </span>
              <span v-else class="muted">未配置</span>
            </template>
          </el-table-column>
          <el-table-column label="开奖方式" width="90" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.auto ? 'success' : 'info'" effect="plain">
                {{ row.auto ? '自动' : '手动' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="起止时间" width="220">
            <template #default="{ row }">
              <div>{{ fmtTime(row.beginTime) || '—' }}</div>
              <div>{{ fmtTime(row.endTime) || '—' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="160">
            <template #default="{ row }">
              <el-button link type="warning" size="small" @click="handleOpenMemberDrawer(row)">人员配置</el-button>
              <el-button link type="primary" size="small" @click="handleOpenAwardDrawer(row)">奖项配置</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="muted mt10">
          业务占位：开启抽奖 / 开奖控制待后端抽奖模块契约定稿后接入（原 mock 轮次控制已下线）；奖项配置暂存本机浏览器（localStorage，按活动编码一活动一奖项），后端奖项接口就绪后切换为接口保存
        </div>
      </el-card>
    </div>

    <!-- ===== 人员配置抽屉：抽奖名单走活动人员关联（un_activity_people），签到状态即抽奖候选（与人员签到页同一套交互） ===== -->
    <el-drawer
      v-model="memberDrawerVisible"
      :title="`人员配置 · ${memberActivity ? memberActivity.activityName : ''}`"
      size="860px"
    >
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
        <div class="muted mt10">签到人员即抽奖候选；名单与人员签到页同一套数据（un_activity_people），按 activityCode 隔离互不影响</div>
      </template>
    </el-drawer>

    <!-- ===== 奖项配置抽屉：一个抽奖活动只配一个奖项（⚠️ 奖项后端契约未定稿，暂存本机 localStorage） ===== -->
    <el-drawer
      v-model="awardDrawerVisible"
      :title="`奖项配置 · ${awardActivity ? awardActivity.activityName : ''}`"
      size="480px"
    >
      <template v-if="awardActivity">
        <div class="drawer-stat">
          每个抽奖活动仅配置一个奖项；当前{{ awardForm.configured ? '已配置' : '未配置' }}，保存即覆盖
        </div>
        <el-form label-width="100px">
          <el-form-item label="奖项名称">
            <el-input v-model="awardForm.name" placeholder="必填，如：一等奖" maxlength="20" />
          </el-form-item>
          <el-form-item label="中奖人数">
            <el-input-number v-model="awardForm.quota" :min="1" :max="999" />
          </el-form-item>
          <el-form-item label="奖品内容">
            <el-input v-model="awardForm.prize" placeholder="如：iPhone 一部（选填）" maxlength="50" />
          </el-form-item>
        </el-form>
        <div class="muted">
          ⚠️ 奖项后端契约未定稿：配置暂存本机浏览器（localStorage），换机器 / 清缓存不保留；后端奖项模块就绪后切换为接口保存
        </div>
      </template>
      <template #footer>
        <el-button @click="awardDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveAward">保存</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import {
  getActivities, getActivityMembers, addActivityMember, removeActivityMember, getPeople
} from '../../api'
import { peopleTypeLabel, peopleComLabel } from '../../utils/peopleEnums'

// ==================== 抽奖活动列表（activityType=2；数据同活动管理页，本页只过滤展示） ====================
const activities = ref([]) // 仅抽奖活动（activityType === 2）；新增/编辑/删除在「活动管理」页完成

/** ISO 时间（2026-12-20T18:00:00）→ 展示（2026-12-20 18:00:00），空值由调用处兜底「—」 */
function fmtTime(t) {
  return t ? String(t).replace('T', ' ') : ''
}

async function loadData() {
  try {
    const list = (await getActivities()) || []
    // 本页只服务抽奖活动（activityType === 2）；普通活动在人员签到页、问卷活动在问卷配置页，同一过滤口径
    activities.value = list.filter((a) => a.activityType === 2)
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 人员配置抽屉（抽奖名单 = un_activity_people 活动人员关联，与人员签到页同一套交互） ====================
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

// ==================== 奖项配置（⚠️ 后端奖项契约未定稿，暂存本机 localStorage；一活动一奖项，键=activityCode） ====================
const AWARD_STORAGE_KEY = 'lotteryActivityAwards'
const awardDrawerVisible = ref(false)
const awardActivity = ref(null)
const awardForm = ref({ configured: false, name: '', quota: 1, prize: '' })
const awardMap = ref(readAwardMap()) // 主表「奖项」列展示用（保存后同步刷新）

/** 从 localStorage 读全量奖项 map（activityCode -> { name, quota, prize }），异常兜底空对象 */
function readAwardMap() {
  try {
    return JSON.parse(localStorage.getItem(AWARD_STORAGE_KEY)) || {}
  } catch (e) {
    return {}
  }
}

/** 主表「奖项」列取某活动的奖项配置（未配置返回 null） */
function awardInfo(activityCode) {
  return awardMap.value[activityCode] || null
}

function handleOpenAwardDrawer(row) {
  awardActivity.value = row
  awardDrawerVisible.value = true
  const saved = awardMap.value[row.activityCode]
  awardForm.value = saved
    ? { configured: true, name: saved.name || '', quota: saved.quota || 1, prize: saved.prize || '' }
    : { configured: false, name: '', quota: 1, prize: '' }
}

function handleSaveAward() {
  const f = awardForm.value
  if (!f.name || !f.name.trim()) { ElMessage.warning('请输入奖项名称'); return }
  if (!f.quota || f.quota < 1) { ElMessage.warning('中奖人数须 ≥ 1'); return }
  try {
    // 一活动一奖项：map 以 activityCode 为键单条覆盖，结构上保证不出现多奖项
    const map = readAwardMap()
    map[awardActivity.value.activityCode] = { name: f.name.trim(), quota: f.quota, prize: (f.prize || '').trim() }
    localStorage.setItem(AWARD_STORAGE_KEY, JSON.stringify(map))
    awardMap.value = map // 刷新主表「奖项」列
    awardDrawerVisible.value = false
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error('保存失败：浏览器本地存储不可用')
  }
}
</script>

<style scoped>
.main {
  max-width: 960px;
  margin: 16px auto;
  padding: 0 16px;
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
.pool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  color: #303133;
}
.pool-kw { width: 200px; }
</style>
