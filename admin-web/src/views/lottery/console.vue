<template>
  <div class="console">
    <div class="main">
      <!-- ===== 抽奖活动列表（仅 activityType=2；本页新增/编辑抽奖活动 + 名单与奖项配置，删除仍在「活动管理」页） ===== -->
      <el-card shadow="never">
        <template #header>
          <div class="card-head">
            <span>抽奖活动（仅展示「抽奖活动」类型；点「人员配置」维护抽奖名单，点「奖项配置」维护该活动的唯一奖项）</span>
            <!-- 本页只允许新增抽奖活动（activityType 固定 2，不开放类型选择）；抽屉与签到活动页同一套 -->
            <el-button type="primary" size="small" @click="handleAdd">新增活动</el-button>
          </div>
        </template>

        <el-table :data="activities" border size="small">
          <el-table-column prop="id" label="ID" width="56" />
          <el-table-column prop="activityCode" label="活动编码" width="190">
            <template #default="{ row }">{{ row.activityCode || '—' }}</template>
          </el-table-column>
          <el-table-column prop="activityName" label="活动名称" min-width="120" />
          <!-- 奖项列直接读接口 2 号返回的 prizes 数组（抽奖活动后端组装，见 ActivityApi.md；配置入口见奖项配置抽屉） -->
          <el-table-column label="奖项" min-width="140">
            <template #default="{ row }">
              <span v-if="row.prizes && row.prizes.length">
                {{ row.prizes.map((p) => `${p.prizeName}（${p.prizeNum}）`).join('、') }}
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
          <el-table-column label="操作" width="200">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="handleEdit(row)">编辑</el-button>
              <el-button link type="warning" size="small" @click="handleOpenMemberDrawer(row)">人员配置</el-button>
              <el-button link type="primary" size="small" @click="handleOpenAwardDrawer(row)">奖项配置</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-card>
    </div>

    <!-- ===== 新增/编辑活动抽屉（同一抽屉按 editForm.id 区分，表单与签到活动页一致；activityType 固定 2，本页仅抽奖活动） ===== -->
    <el-drawer v-model="editDrawerVisible" :title="editForm.activityName ? '编辑活动' : '新增活动'" size="480px">
      <el-form label-width="100px">
        <el-form-item label="活动名称">
          <el-input v-model="editForm.activityName" placeholder="必填" maxlength="30" />
        </el-form-item>
        <el-form-item label="是否自动">
          <!-- auto：true=自动（活动按起止时间自动生效），false=手动（不关联时间） -->
          <el-radio-group v-model="editForm.auto">
            <el-radio :value="true">自动</el-radio>
            <el-radio :value="false">手动</el-radio>
          </el-radio-group>
        </el-form-item>
        <!-- 时间格式：后端约定 ISO 带 T，选择器内用空格格式，保存时做边界转换；仅自动模式显示/填写 -->
        <el-form-item v-if="editForm.auto" label="活动开始时间">
          <el-date-picker v-model="editForm.beginTime" type="datetime" placeholder="选择开始时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item v-if="editForm.auto" label="活动结束时间">
          <el-date-picker v-model="editForm.endTime" type="datetime" placeholder="选择结束时间" value-format="YYYY-MM-DD HH:mm:ss" class="w-full" />
        </el-form-item>
        <el-form-item label="是否生效">
          <el-switch v-model="editForm.enable" active-text="生效" inactive-text="未生效" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDrawerVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveActivity">保存</el-button>
      </template>
    </el-drawer>

    <!-- ===== 人员配置抽屉：抽奖名单走活动人员关联（un_activity_people），签到状态即抽奖候选（与人员签到页同一套交互） ===== -->
    <el-drawer
      v-model="memberDrawerVisible"
      :title="`人员配置 · ${memberActivity ? memberActivity.activityName : ''}`"
      size="860px"
    >
      <template v-if="memberActivity">
        <div class="drawer-stat">
          本活动已配置 <b>{{ members.length }}</b> 人，已中出 <b>{{ winCount }}</b> 人；在下方员工池勾选后点「添加所选」加入活动
        </div>

        <el-table :data="memberRows" border size="small" max-height="260" class="mt10">
          <el-table-column prop="name" label="姓名" width="110" />
          <el-table-column prop="department" label="部门" width="130">
            <template #default="{ row }">{{ row.department || '—' }}</template>
          </el-table-column>
          <el-table-column prop="openId" label="openId" min-width="180" show-overflow-tooltip>
            <template #default="{ row }">{{ row.openId || '—' }}</template>
          </el-table-column>
          <!-- 中奖奖项（替代原「是否签到」列）：中奖后的人员跨活动禁用不再参与后续抽奖（PrizeApi.md 接口 9），
               标记其已中奖项便于现场解释「为什么TA不参抽」；未中奖显示「—」。数据来自 54 号接口（⚠️ 待后端开发，
               就绪前该列恒为「—」） -->
          <el-table-column label="中奖奖项" width="120" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.winPrizeName" size="small" type="warning" effect="light">{{ row.winPrizeName }}</el-tag>
              <span v-else class="muted">—</span>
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
        <div class="muted mt10">中奖后的人员不再参与后续抽奖（跨活动禁用，奖项列可见）；名单与人员签到页同一套数据（un_activity_people），按 activityCode 隔离互不影响</div>
      </template>
    </el-drawer>

    <!-- ===== 奖项配置抽屉：从奖品池选一个奖品绑到本活动（保存 = 调奖品 update 接口写 activityCode，一活动一奖项） ===== -->
    <el-drawer
      v-model="awardDrawerVisible"
      :title="`奖项配置 · ${awardActivity ? awardActivity.activityName : ''}`"
      size="480px"
    >
      <template v-if="awardActivity">
        <div class="drawer-stat">
          每个抽奖活动仅配置一个奖项；当前{{ boundPrize ? `已绑定「${boundPrize.prizeName}」` : '未配置' }}，保存即绑定
        </div>
        <el-form label-width="100px">
          <el-form-item label="选择奖品">
            <el-select v-model="awardForm.prizeId" placeholder="从奖品池选择" class="w-full" filterable>
              <!-- 一奖品同时只挂一个活动（后端 7 号接口校验）：已绑其他活动的奖品置灰不可选，选本活动已绑定的为幂等保存 -->
              <el-option
                v-for="p in prizePool"
                :key="p.id"
                :label="`${p.prizeName}（${p.prizeNum}）`"
                :value="p.id"
                :disabled="!!p.activityCode && p.activityCode !== awardActivity.activityCode"
              >
                <span>{{ p.prizeName }}（{{ p.prizeNum }}）</span>
                <el-tag v-if="!p.enable" size="small" type="info" effect="plain" class="ml8">停用</el-tag>
                <span v-else-if="p.activityCode && p.activityCode !== awardActivity.activityCode" class="bound-hint">
                  已绑其他活动
                </span>
              </el-option>
            </el-select>
          </el-form-item>
        </el-form>
        <div class="muted">
          绑定走奖品 7 号接口（/prize/bind，query 传 prizeCode + activityCode）；奖品的新增 / 编辑 / 删除在「奖品管理」页维护
        </div>
      </template>
      <template #footer>
        <el-button @click="awardDrawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="awardSaving" @click="handleSaveAward">保存</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import {
  getActivities, saveActivity, getActivityMembers, addActivityMember, removeActivityMember, getPeople,
  getPrizes, bindPrizeActivity, getUnPrizePeopleByActivity
} from '../../api'
import { peopleTypeLabel, peopleTypeTag, peopleComLabel } from '../../utils/peopleEnums'

// ==================== 抽奖活动列表（activityType=2；数据同活动管理页，本页只过滤展示） ====================
const activities = ref([]) // 仅抽奖活动（activityType === 2）；本页可直接新增/编辑，删除仍在「活动管理」页

/** ISO 时间（2026-12-20T18:00:00）→ 展示（2026-12-20 18:00:00），空值由调用处兜底「—」 */
function fmtTime(t) {
  return t ? String(t).replace('T', ' ') : ''
}

async function loadData() {
  try {
    const list = (await getActivities()) || []
    // 本页只服务抽奖活动（activityType === 2）；普通活动在人员签到页、问卷活动在问卷配置页，同一过滤口径
    // 抽奖活动行自带 prizes 数组（后端组装的绑定奖品），主表「奖项」列直接读它，不再前端反查
    activities.value = list.filter((a) => a.activityType === 2)
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadData)

// ==================== 新增/编辑抽奖活动（走 /api/admin/activity，api 层按 id 分流新增/24 号部分更新；activityType 固定 2） ====================
const editDrawerVisible = ref(false)
const editForm = ref({ id: null, activityName: '', auto: true, beginTime: '', endTime: '', enable: true })

function handleAdd() {
  editForm.value = { id: null, activityName: '', auto: true, beginTime: '', endTime: '', enable: true }
  editDrawerVisible.value = true
}

/** 编辑回显：Activity 行不带 auto 字段，按起止时间是否有值推断（手动活动无时间、自动活动有时间）；
 *  ISO 带 T 转「YYYY-MM-DD HH:mm:ss」匹配选择器 value-format（保存时再转回 ISO） */
function handleEdit(row) {
  editForm.value = {
    id: row.id,
    activityName: row.activityName || '',
    auto: !!(row.beginTime || row.endTime),
    beginTime: row.beginTime ? String(row.beginTime).replace('T', ' ') : '',
    endTime: row.endTime ? String(row.endTime).replace('T', ' ') : '',
    enable: !!row.enable
  }
  editDrawerVisible.value = true
}

async function handleSaveActivity() {
  const f = editForm.value
  if (!f.activityName || !f.activityName.trim()) { ElMessage.warning('请输入活动名称'); return }
  // 仅自动模式关联起止时间（必填、结束晚于开始）；手动模式不填不校验
  if (f.auto) {
    if (!f.beginTime) { ElMessage.warning('请选择活动开始时间'); return }
    if (!f.endTime) { ElMessage.warning('请选择活动结束时间'); return }
    if (f.beginTime >= f.endTime) { ElMessage.warning('结束时间须晚于开始时间'); return }
  }
  try {
    // 时间转 ISO 带 T；activityCode 留空由后端生成（前缀 ACT）
    // auto=false（手动）时起止时间不传（undefined 不序列化）——新增避免残留误选时间；编辑为部分更新即不变更
    const payload = {
      activityName: f.activityName.trim(),
      auto: f.auto,
      beginTime: f.auto && f.beginTime ? f.beginTime.replace(' ', 'T') : undefined,
      endTime: f.auto && f.endTime ? f.endTime.replace(' ', 'T') : undefined,
      enable: f.enable
    }
    // 编辑走 24 号 /update 部分更新（api 层按 id 分流）：不传 activityType/activityCode——活动类型与编码均不允许变更
    if (f.id) payload.id = f.id
    else payload.activityType = 2 // 新增写死抽奖活动（本页仅维护抽奖活动）
    await saveActivity(payload)
    editDrawerVisible.value = false
    await loadData()
    ElMessage.success('保存成功')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

// ==================== 人员配置抽屉（抽奖名单 = un_activity_people 活动人员关联，与人员签到页同一套交互） ====================
const memberDrawerVisible = ref(false)
const memberActivity = ref(null)
const members = ref([]) // 该活动的人员关联记录（只存 peopleCode，展示字段靠人员池拼接）
const winRows = ref([]) // 本活动的中奖记录（un_prize_people 中奖行，54 号接口 ⚠️ 待后端开发；winNumber 非空才入列）
const poolTableRef = ref(null)
const peoplePool = ref([]) // 全局员工池（复用员工管理 getPeople 接口）
const poolLoaded = ref(false)
const poolKeyword = ref('')
const poolSelection = ref([])

/** 人员池 peopleCode → 人员对象（拼接关联记录的展示字段用） */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** peopleCode → 中奖奖项名（同一人多奖项顿号拼接；仅消费 winNumber 非空的中奖行） */
const winMap = computed(() => {
  const map = {}
  for (const r of winRows.value) {
    const name = r.prizeName || '未命名奖项'
    map[r.peopleCode] = map[r.peopleCode] ? `${map[r.peopleCode]}、${name}` : name
  }
  return map
})

/** 关联记录 + 人员池拼接出展示行（含中奖奖项）；人员已被删除时兜底显示员工编码 */
const memberRows = computed(() =>
  members.value.map((rec) => {
    const p = peopleMap.value.get(rec.peopleCode)
    return {
      id: rec.id, // 关联记录 id，移除按它调删除接口
      name: (p && p.peopleName) || rec.peopleCode,
      department: p ? peopleComLabel(p.peopleCom) : '',
      openId: (p && p.peopleOpenId) || '',
      winPrizeName: winMap.value[rec.peopleCode] || '' // 中奖奖项名，空串=未中奖（列内展示「—」）
    }
  })
)

const winCount = computed(() => memberRows.value.filter((m) => m.winPrizeName).length)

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
  winRows.value = [] // 清上一活动的中奖记录，防闪烁旧数据
  // 中奖记录独立拉取（54 号 ⚠️ 待后端开发，fire-and-forget）：单独 catch 保证其失败（接口就绪前必失败）
  // 不拖垮成员列表渲染——就绪前中奖列恒显示「—」，仅多弹一条统一错误提示
  getUnPrizePeopleByActivity(row.activityCode)
    .then((rows) => { winRows.value = (rows || []).filter((r) => r.winNumber != null) })
    .catch(() => { /* 已统一弹错；接口就绪前该列恒为「—」 */ })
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

// ==================== 奖项配置（配置 = 调奖品 7 号绑定接口 /prize/bind，把奖品挂到活动下；一奖品一活动、一活动一奖项） ====================
const awardDrawerVisible = ref(false)
const awardActivity = ref(null)
const awardForm = ref({ prizeId: null }) // prizeId=所选奖品 id，保存按它调 update
const awardSaving = ref(false)
const prizePool = ref([]) // 全局奖品池（复用奖品管理 getPrizes 接口，仅抽屉下拉选项用；绑定状态以活动行 prizes 数组为准）
const prizeLoaded = ref(false)

/** 当前抽屉活动已绑定的奖品：读活动行自带的 prizes 数组（接口 2 号对抽奖活动后端组装；多个时取首条，未配置为 null）。
 *  按 activityCode 从 activities 反查而非直接持行引用，保存后 loadData 刷新即自动同步，无需重指 */
const boundPrize = computed(() => {
  const code = awardActivity.value && awardActivity.value.activityCode
  const row = activities.value.find((a) => a.activityCode === code)
  return (row && row.prizes && row.prizes[0]) || null
})

/** select 当前选中的奖品行（保存按它调绑定接口；未选为 undefined） */
const selectedPrize = computed(() => prizePool.value.find((p) => p.id === awardForm.value.prizeId))

async function handleOpenAwardDrawer(row) {
  awardActivity.value = row
  awardDrawerVisible.value = true
  try {
    // 奖品池只在首次打开时拉取，后续复用缓存；不筛 enable——停用奖品可先绑后启（同抽奖因子的习惯）
    if (!prizeLoaded.value) {
      prizePool.value = (await getPrizes()) || []
      prizeLoaded.value = true
    }
  } catch (e) { /* 已统一弹错 */ }
  // 回显当前绑定的奖品（换绑场景 select 先定位到旧奖品）
  awardForm.value = { prizeId: boundPrize.value ? boundPrize.value.id : null }
}

async function handleSaveAward() {
  const target = selectedPrize.value
  if (!target) { ElMessage.warning('请选择要绑定的奖品'); return }
  const activityCode = awardActivity.value.activityCode
  // 本地先拦两道，避免注定失败的请求（接口约束见 PrizeApi.md 7 号）：
  // 1) 奖品已绑其他活动 → 后端必拒冲突；下拉项已置灰，能走到这多为奖品池数据过期，提示后刷新即可
  if (target.activityCode && target.activityCode !== activityCode) {
    const other = activities.value.find((a) => a.activityCode === target.activityCode)
    ElMessage.warning(`奖品「${target.prizeName}」已绑定活动「${other ? other.activityName : target.activityCode}」，一个奖品同时只能挂在一个活动下`)
    return
  }
  // 2) 后端 bind 只校验奖品侧，「一活动一奖项」由前端把守：本活动已绑其他奖品时不放行（暂无解绑接口，不能自动换绑）
  if (boundPrize.value && boundPrize.value.id !== target.id) {
    ElMessage.warning(`本活动已绑定「${boundPrize.value.prizeName}」，一个活动仅能配置一个奖项；更换请先在「奖品管理」删除原奖品`)
    return
  }
  awardSaving.value = true
  try {
    // 7 号绑定接口：query 传 prizeCode + activityCode；同奖品同活动重复提交幂等成功（重试安全）
    await bindPrizeActivity(target.prizeCode, activityCode)
    awardDrawerVisible.value = false
    ElMessage.success('绑定成功')
  } catch (e) { /* 已统一弹错（含后端冲突时带占用活动名的 msg） */ } finally {
    awardSaving.value = false
    try {
      // 无论成败都刷两份数据：活动列表（行内 prizes → 主表奖项列 + 抽屉回显）、奖品池（下拉置灰状态）
      await Promise.all([
        loadData(),
        getPrizes().then((list) => { prizePool.value = list || [] })
      ])
    } catch (e) { /* 已统一弹错 */ }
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
.w-full { width: 100%; }
.ml8 { margin-left: 8px; }
.bound-hint { float: right; color: #909399; font-size: 12px; }
</style>
