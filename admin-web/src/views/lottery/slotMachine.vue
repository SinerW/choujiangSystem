<template>
  <div class="slot-machine-page">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <span>年会抽奖（老虎机）</span>
        </template>

        <!-- 搜索栏：只展示抽奖活动（activityType=2），选后点「开始」转动卷轴 -->
        <div class="search-bar">
          <span class="search-label">抽奖活动</span>
          <el-select
            v-model="activityId"
            placeholder="选择抽奖活动"
            class="activity-select"
            clearable
            @change="handleActivityChange"
          >
            <el-option v-for="a in lotteryActivities" :key="a.id" :label="a.activityName" :value="a.id" />
          </el-select>
          <!-- 生成抽奖号码：调奖品 8 号接口触发票号分配（算票 → 随机分号落库 → WS PRIZE_ASSIGN 逐人推在线用户） -->
          <el-button type="primary" :disabled="!activityId || rolling || building" @click="buildPrizeNumbers">
            生成抽奖号码
          </el-button>
          <el-button type="primary" :disabled="!activityId || rolling" @click="handleStart">
            {{ rolling ? '开奖中…' : '开始' }}
          </el-button>
        </div>

        <!-- 老虎机：lucky-canvas SlotMachine 数字滚轮——每列 0~9 十格，列数 = 票号位数（默认 3 位，
             「生成抽奖号码」后按号码池总票数位数自动调整，key 变化强制重建组件）；
             开奖结束时各列停在中奖票号的对应位数字上（号码补零，007 效果） -->
        <div class="machine">
          <SlotMachine
            :key="digitCount"
            ref="machineRef"
            class="reel"
            :width="320"
            :height="140"
            :blocks="blocks"
            :prizes="prizes"
            :slots="reelSlots"
            :default-style="defaultStyle"
            :default-config="defaultConfig"
            @end="handleEnd"
          />
        </div>

        <!-- 开奖结果：真实结果以接口返回为准，滚轮仅作号码位数字的停格展示 -->
        <div class="result-area">
          <div v-if="result" class="final-line" :class="{ win: resultWin }">{{ result }}</div>
          <div v-else class="empty-tip">
            {{ lotteryActivities.length ? '选择活动后点击「开始」转动老虎机' : '暂无抽奖活动，请先在活动管理创建（类型=抽奖活动）' }}
          </div>
          <div class="muted">老虎机为数字滚轮（每列 0~9）；开奖走后端接口 9（服务端随机滚动约 3 秒定中奖票号），中奖号码按位数补零停格展示（007 效果），中奖员工小程序端收 WS PRIZE_WIN 推送</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { SlotMachine } from '@lucky-canvas/vue'
import { getActivities, buildPrizeNumber, beginPrize } from '../../api'
import { ACTIVITY_TYPE_OPTIONS } from '../../utils/activityEnums'

// 抽奖活动类型编码（见 utils/activityEnums.js：0 普通 / 1 问卷 / 2 抽奖）
const LOTTERY_TYPE = ACTIVITY_TYPE_OPTIONS.find((o) => o.label === '抽奖活动').value

const activities = ref([])
const activityId = ref(null)
const rolling = ref(false)
const building = ref(false)
const result = ref('')
const resultWin = ref(false)

// 只保留抽奖活动（与双色球页前端过滤 activityType 的做法一致）
const lotteryActivities = computed(() => activities.value.filter((a) => a.activityType === LOTTERY_TYPE))
const currentActivity = computed(() => activities.value.find((a) => a.id === activityId.value) || null)

// ==================== 生成抽奖号码（PrizeApi.md 接口 8：/admin/prize/build/prizeNumber） ====================
// prizeCode 取活动行自带 prizes[0]——「一活动只配一个奖项」约定（绑定关系在「抽奖控制台」奖项配置维护，
// 列表接口对抽奖活动后端组装 prizes 数组）；前置校验未绑奖项不发请求；重复构建会先删旧分配再重新分配
// （全员旧票号作废重排），影响面大故 ElMessageBox 二次确认后才调接口
async function buildPrizeNumbers() {
  const activity = currentActivity.value
  if (!activity || !activity.activityCode) return
  const prize = (activity.prizes && activity.prizes[0]) || null
  if (!prize) {
    ElMessage.warning('该活动还未绑定奖项，请先在「抽奖控制台」完成奖项配置')
    return
  }
  await ElMessageBox.confirm(
    `将为活动「${activity.activityName}」按奖项「${prize.prizeName}」重新分配抽奖票号，已分出的旧票号将作废；若该奖项已开过奖，历史中奖记录将一并清空（重新抽奖语义），确认生成？`,
    '提示',
    { type: 'warning' }
  )
  building.value = true
  try {
    const data = await buildPrizeNumber(activity.activityCode, prize.prizeCode)
    // 分配落库后服务端已通过 WS 向在线用户逐人推送 PRIZE_ASSIGN（不在线不推，不影响接口返回）；
    // 错过推送的用户由小程序票号页进页调「查自己的参与票号」兜底。
    // 号码池总票数 N = 各人票数之和（票号范围 1~N）：据此调整老虎机列数（位数），中奖号码按此位数补零停格
    const totalVotes = Object.values((data && data.peopleVotes) || {}).reduce((sum, v) => sum + (Number(v) || 0), 0)
    if (totalVotes > 0) digitCount.value = Math.max(3, String(totalVotes).length)
    const peopleCount = (data && data.people && data.people.length) || 0
    ElMessage.success(`票号已生成（${peopleCount} 人参与分配，票号池 ${totalVotes} 个），在线用户已实时收到推送`)
  } catch (e) { /* 已统一弹错（未绑活动/奖品编码为空等 msg） */ } finally {
    building.value = false
  }
}

// ==================== 老虎机配置（lucky-canvas SlotMachine 数字滚轮） ====================
// 每列一个数字滚轮（0~9 十格），开奖结束时各列停在中奖票号的对应位数字上（号码按位数补零，007 效果，
// 展示约定见 UnPrizePeopleApi.md 字段说明）；列数 = 票号位数：默认 3 位，「生成抽奖号码」后按号码池
// 总票数（各人票数之和，票号范围 1~N）位数自动调整（30 人 × 上限 40 票可达 4 位），
// digitCount 变化经模板 :key 强制重建组件；真实开奖结果以接口 9 返回为准，滚轮只作停格展示
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
const digitCount = ref(3)
const prizes = DIGITS.map((d, i) => ({
  fonts: [{ text: d, top: '30%' }],
  background: i % 2 === 0 ? '#ffe8a3' : '#fff4d6'
}))

// 机身边框（格子为正方形：cell 尺寸 = 内部宽/列数，宽 320 - 左右 padding 48 - 列间距 12 → 3 列格子约 86px）
const blocks = [{ padding: '26px 24px', background: '#fce3b0', borderRadius: '12px' }]

// 列数 = 票号位数；每列都含 0~9 十格，各列 order 起点轮转错开，转动时层次感更强
const reelSlots = computed(() =>
  Array.from({ length: digitCount.value }, (_, col) => ({
    order: Array.from({ length: DIGITS.length }, (_, i) => (i + col * 3) % DIGITS.length)
  }))
)

const defaultStyle = { fontSize: '20px', fontColor: '#996a1c', background: '#fffdf5' }
const defaultConfig = { mode: 'vertical', colSpacing: 6, speed: 30, accelerationTime: 2200, decelerationTime: 2200 }

const machineRef = ref(null)
let fallbackTimer = null // end 事件异常时的兜底复位定时器
let winInfo = null // 接口 9 返回的本轮中奖信息（end 事件不带结果，停稳后按它回显）；null=开奖未成功

// [min, max] 闭区间取随机整数
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

// 开始开奖：卷轴先转起来（play），调接口 9——服务端随机滚动约 3 秒定中奖票号（接口同步阻塞约 3 秒，
// request 全局 timeout 10s 满足文档 ≥5s 建议），返回后按结果停格：中奖各列停在中奖号码的对应位数字上，
// 失败（未构建票号/开奖互斥中/网络异常）随机数字停格，具体原因由 request 层统一弹错；重复开奖合法（多份逐个抽）
async function handleStart() {
  if (!activityId.value || rolling.value) return
  const activity = currentActivity.value
  const prize = activity && activity.prizes && activity.prizes[0]
  if (!prize) {
    ElMessage.warning('该活动还未绑定奖项，请先在「抽奖控制台」完成奖项配置')
    return
  }
  const machine = machineRef.value
  if (!machine || !machine.play) return
  result.value = ''
  resultWin.value = false
  winInfo = null
  rolling.value = true
  machine.play()
  try {
    winInfo = (await beginPrize(prize.prizeCode)) || null
  } catch (e) {
    winInfo = null
  }
  // 无论开奖成败都停格（活动已切换时也停，防卷轴空转）；结果回显由 end 事件按 rolling 把关：
  // 中奖按中奖号码逐位停格（各列停在对应位数字上），失败随机数字组合
  let stops
  if (winInfo) {
    const padded = String(winInfo.number).padStart(digitCount.value, '0')
    stops = Array.from(padded).map((d) => parseInt(d, 10))
    // 号码位数超过当前列数（本会话未构建、列数还是默认 3 的场景）：本轮先按旧列数停格（结果文案
    // 仍展示真实全号），并按真实位数调整列数，下一轮重建后即可完整展示
    if (padded.length > digitCount.value) digitCount.value = padded.length
  } else {
    stops = Array.from({ length: digitCount.value }, () => randInt(0, DIGITS.length - 1))
  }
  machine.stop(stops)
  // 兜底：end 事件因异常未触发时也复位按钮（12s > 接口 timeout 10s，避免在途请求被提前复位）
  clearTimeout(fallbackTimer)
  fallbackTimer = setTimeout(() => {
    if (rolling.value) {
      rolling.value = false
      result.value = result.value || '本轮开奖异常，请重试'
    }
  }, 12000)
}

// 卷轴停稳（lucky end 事件）：滚轮已停在中奖号码各位数字上（失败为随机数字），按接口返回的
// winInfo 回显中奖文案并复位按钮
function handleEnd() {
  clearTimeout(fallbackTimer)
  if (!rolling.value) return
  rolling.value = false
  const prefix = currentActivity.value ? `${currentActivity.value.activityName} · ` : ''
  resultWin.value = !!winInfo
  result.value = winInfo
    ? `${prefix}恭喜，票号 ${winInfo.number} 的小伙伴中奖！`
    : `${prefix}本轮开奖未完成，请重试`
}

// 切换活动：清空上一轮结果并复位按钮（在途兜底定时器作废；在途开奖接口返回后 end 事件因 rolling 已复位不回显）
function handleActivityChange() {
  clearTimeout(fallbackTimer)
  rolling.value = false
  result.value = ''
  resultWin.value = false
}

onMounted(() => {
  getActivities()
    .then((list) => {
      activities.value = list || []
    })
    .catch(() => { /* 已统一弹错 */ })
})

onUnmounted(() => {
  clearTimeout(fallbackTimer)
})
</script>

<style scoped>
/* 独立全屏页（无侧边栏/头部），卡片居中展示 */
.main {
  max-width: 720px;
  margin: 48px auto 0;
  padding: 0 16px;
}
.muted {
  margin-top: 14px;
  color: #909399;
  font-size: 12px;
  text-align: center;
}

/* ===== 搜索栏 ===== */
.search-bar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.search-label {
  font-size: 14px;
  color: #606266;
}
.activity-select {
  width: 240px;
}

/* ===== 老虎机 ===== */
.machine {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 28px;
}
.reel {
  border-radius: 12px;
  box-shadow: 0 10px 24px rgba(31, 56, 120, 0.18);
}

/* ===== 开奖结果 ===== */
.result-area {
  margin-top: 18px;
  min-height: 60px;
  text-align: center;
}
.empty-tip {
  padding: 20px 0;
  color: #909399;
  font-size: 13px;
}
.final-line {
  font-size: 15px;
  font-weight: 700;
  color: #303133;
  letter-spacing: 1px;
}
.final-line.win {
  color: #e6a23c;
  font-size: 18px;
}
</style>
