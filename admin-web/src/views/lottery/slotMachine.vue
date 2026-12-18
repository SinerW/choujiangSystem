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
          <el-button type="primary" :disabled="!activityId || rolling" @click="handleStart">
            {{ rolling ? '转动中…' : '开始' }}
          </el-button>
        </div>

        <!-- 老虎机：lucky-canvas SlotMachine，3 列卷轴（各列滚动顺序错开，同停一格时轨迹也不同，更像老虎机） -->
        <div class="machine">
          <SlotMachine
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

        <!-- 开奖结果：三列停在同一奖项即中奖（经典老虎机规则） -->
        <div class="result-area">
          <div v-if="result" class="final-line" :class="{ win: resultWin }">{{ result }}</div>
          <div v-else class="empty-tip">
            {{ lotteryActivities.length ? '选择活动后点击「开始」转动老虎机' : '暂无抽奖活动，请先在活动管理创建（类型=抽奖活动）' }}
          </div>
          <div class="muted">业务占位：奖项格子与中奖概率均为本地写死（约 35% 中奖，三列同图案即中），后续接入后端参奖池/开奖接口后替换</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { SlotMachine } from '@lucky-canvas/vue'
import { getActivities } from '../../api'
import { ACTIVITY_TYPE_OPTIONS } from '../../utils/activityEnums'

// 抽奖活动类型编码（见 utils/activityEnums.js：0 普通 / 1 问卷 / 2 抽奖）
const LOTTERY_TYPE = ACTIVITY_TYPE_OPTIONS.find((o) => o.label === '抽奖活动').value

const activities = ref([])
const activityId = ref(null)
const rolling = ref(false)
const result = ref('')
const resultWin = ref(false)

// 只保留抽奖活动（与双色球页前端过滤 activityType 的做法一致）
const lotteryActivities = computed(() => activities.value.filter((a) => a.activityType === LOTTERY_TYPE))
const currentActivity = computed(() => activities.value.find((a) => a.id === activityId.value) || null)

// ==================== 老虎机配置（lucky-canvas SlotMachine） ====================
// ⚠️ 业务占位：奖项格子本地写死（一格一奖项），后续接入后端奖项池后替换
const PRIZE_LIST = ['一等奖', '二等奖', '三等奖', '幸运奖', '再来一次', '谢谢参与']
const prizes = PRIZE_LIST.map((text, i) => ({
  fonts: [{ text, top: '32%' }],
  background: i % 2 === 0 ? '#ffe8a3' : '#fff4d6'
}))

// 机身边框（格子为正方形：cell 尺寸 = 内部宽/列数，宽 320 - 左右 padding 48 - 列间距 12 → 格子约 86px）
const blocks = [{ padding: '26px 24px', background: '#fce3b0', borderRadius: '12px' }]

// 3 列卷轴；各列 order 起点轮转错开，转动时层次感更强
const reelSlots = [0, 1, 2].map((col) => ({
  order: Array.from({ length: PRIZE_LIST.length }, (_, i) => (i + col * 2) % PRIZE_LIST.length)
}))

const defaultStyle = { fontSize: '17px', fontColor: '#996a1c', background: '#fffdf5' }
const defaultConfig = { mode: 'vertical', colSpacing: 6, speed: 30, accelerationTime: 2200, decelerationTime: 2200 }

const machineRef = ref(null)
let stopTimer = null // 加速结束后送入停止结果的定时器
let fallbackTimer = null // end 事件异常时的兜底复位定时器

// [min, max] 闭区间取随机整数
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

// 开始：卷轴先转起来（play），加速完成后按预设结果停住（stop：数组 = 每列各自停的奖项下标）
function handleStart() {
  if (!activityId.value || rolling.value) return
  const machine = machineRef.value
  if (!machine || !machine.play) return
  result.value = ''
  rolling.value = true
  // ⚠️ 业务占位：中奖判定本地随机——35% 概率三列停同一奖项（中奖），否则打乱并保证至少一列不同（未中奖）
  const win = Math.random() < 0.35
  let stops
  if (win) {
    const i = randInt(0, PRIZE_LIST.length - 1)
    stops = [i, i, i]
  } else {
    stops = Array.from({ length: reelSlots.length }, () => randInt(0, PRIZE_LIST.length - 1))
    if (stops.every((s) => s === stops[0])) stops[stops.length - 1] = (stops[0] + 1) % PRIZE_LIST.length
  }
  lastStops = stops
  machine.play()
  stopTimer = setTimeout(() => machine.stop(stops), 2400)
  // 兜底：end 事件因异常未触发时也复位按钮，避免「开始」永久置灰
  fallbackTimer = setTimeout(() => {
    if (rolling.value) {
      rolling.value = false
      result.value = result.value || '本轮开奖异常，请重试'
    }
  }, 8000)
}

// 卷轴停稳（lucky end 事件）：按预设结果展示文案并复位按钮
function handleEnd() {
  clearTimeout(stopTimer)
  clearTimeout(fallbackTimer)
  if (!rolling.value) return
  rolling.value = false
  const win = lastStops.length > 1 && lastStops.every((s) => s === lastStops[0])
  resultWin.value = win
  result.value = win
    ? `${currentActivity.value ? currentActivity.value.activityName + ' · ' : ''}恭喜抽中「${PRIZE_LIST[lastStops[0]]}」！`
    : `${currentActivity.value ? currentActivity.value.activityName + ' · ' : ''}很遗憾，未中奖，再接再厉～`
}

// 记录本轮送入 stop 的奖项下标（end 事件不带结果，停稳后按它回显）
let lastStops = []

// 切换活动：清空上一轮结果并复位按钮（在途定时器一并作废）
function handleActivityChange() {
  clearTimeout(stopTimer)
  clearTimeout(fallbackTimer)
  rolling.value = false
  result.value = ''
  resultWin.value = false
}

onMounted(() => {
  lastStops = []
  getActivities()
    .then((list) => {
      activities.value = list || []
    })
    .catch(() => { /* 已统一弹错 */ })
})

onUnmounted(() => {
  clearTimeout(stopTimer)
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
