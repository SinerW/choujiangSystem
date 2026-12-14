<template>
  <div class="double-ball">
    <div class="main">
      <el-card shadow="never">
        <template #header>
          <span>年会抽奖（体彩双色球摇号）</span>
        </template>

        <!-- 搜索栏：只展示抽奖活动（activityType=2），选后点「生成参奖号码」开始摇号 -->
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
          <el-button
            type="primary"
            :disabled="!activityId || phase === 'shaking' || phase === 'drawing'"
            @click="handleDraw"
          >
            生成参奖号码
          </el-button>
        </div>

        <!-- 摇号机：玻璃摇桶 + 搅拌轴，点按钮后道具球入场弹跳（摇匀），随后逐球开出 -->
        <div class="machine">
          <div class="drum" :class="{ shaking: phase === 'shaking' || phase === 'drawing' }">
            <div class="axis"></div>
            <span v-for="b in drumBalls" :key="b.id" class="ball-wrap" :style="b.wrapStyle">
              <i class="ball" :class="b.color" :style="b.ballStyle" />
            </span>
          </div>
          <div class="chute"></div>
        </div>

        <!-- 开奖结果：红球 6 个 + 蓝球 1 个逐个弹出（双色球惯例：红球升序、两位补零） -->
        <div class="result-area">
          <transition-group v-if="drawnBalls.length" name="pop" tag="div" class="result-row">
            <span v-for="b in drawnBalls" :key="b.id" class="result-ball" :class="b.color">{{ b.num }}</span>
          </transition-group>
          <div v-else class="empty-tip">
            {{ lotteryActivities.length ? '选择活动后点击「生成参奖号码」开始摇号' : '暂无抽奖活动，请先在活动管理创建（类型=抽奖活动）' }}
          </div>
          <div v-if="phase === 'done'" class="final-line">
            {{ currentActivity ? currentActivity.activityName + ' · ' : '' }}参奖号码：{{ finalText }}
          </div>
          <div class="muted">业务占位：参奖号码为本地按双色球规则随机生成（6 红 1 蓝），后续如需关联真实参奖人员/奖项，在此接入后端接口</div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { getActivities } from '../../api'
import { ACTIVITY_TYPE_OPTIONS } from '../../utils/activityEnums'

// 抽奖活动类型编码（见 utils/activityEnums.js：0 普通 / 1 问卷 / 2 抽奖）
const LOTTERY_TYPE = ACTIVITY_TYPE_OPTIONS.find((o) => o.label === '抽奖活动').value

const activities = ref([])
const activityId = ref(null)
// 摇号状态机：idle 待机 / shaking 摇球入场 / drawing 逐球开出 / done 开完
const phase = ref('idle')
const drumBalls = ref([]) // 摇桶道具球（视觉动画，随机落点 + 随机弹跳节奏）
const drawnBalls = ref([]) // 已开出的号码球（前 6 红后 1 蓝）
const redNums = ref([])
const blueNum = ref(0)
// 摇号轮次序号：期间切换活动/重置时作废在途轮次，避免旧轮次继续往新状态里塞球
let runSeq = 0

// 只保留抽奖活动（与问卷配置页前端过滤 activityType 的做法一致）
const lotteryActivities = computed(() => activities.value.filter((a) => a.activityType === LOTTERY_TYPE))

const currentActivity = computed(() => activities.value.find((a) => a.id === activityId.value) || null)

// 开出的号码文本（红球升序 + 「 + 」+ 蓝球，双色球惯例两位补零）
const finalText = computed(
  () => `${redNums.value.map((n) => String(n).padStart(2, '0')).join(' ')} + ${String(blueNum.value).padStart(2, '0')}`
)

async function loadData() {
  try {
    activities.value = (await getActivities()) || []
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(() => {
  drumBalls.value = makeDrumBalls() // 待机道具球（静止铺在桶底，摇号时才开始弹跳）
  loadData()
})

// 摇桶道具球：红蓝混合，随机落点 + 随机弹跳节奏（duration 随机、负延迟错开相位）；ballStyle 控制依次入场
function makeDrumBalls() {
  const balls = []
  for (let i = 0; i < 12; i++) {
    balls.push({
      id: `b${i}-${Math.random().toString(36).slice(2, 8)}`,
      color: i % 4 === 3 ? 'blue' : 'red',
      wrapStyle: {
        left: 12 + Math.random() * 62 + '%',
        top: 12 + Math.random() * 62 + '%',
        animationDuration: 0.5 + Math.random() * 0.6 + 's',
        animationDelay: -Math.random().toFixed(2) + 's'
      },
      ballStyle: { animationDelay: 0.06 * i + 's' }
    })
  }
  return balls
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// [min, max] 闭区间取随机整数
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

// 双色球号码规则：红球 6 个（1-33 不重复，升序）+ 蓝球 1 个（1-16）
function pickNums() {
  const pool = new Set()
  while (pool.size < 6) pool.add(randInt(1, 33))
  return { reds: [...pool].sort((a, b) => a - b), blue: randInt(1, 16) }
}

// 生成参奖号码：球入场摇匀 → 摇拌轴转 → 逐球开出（6 红后 1 蓝）
async function handleDraw() {
  if (!activityId.value || phase.value === 'shaking' || phase.value === 'drawing') return
  const seq = ++runSeq
  redNums.value = []
  blueNum.value = 0
  drawnBalls.value = []
  drumBalls.value = makeDrumBalls() // 重建道具球 → 球依次入场落桶并开始弹跳
  phase.value = 'shaking'
  await sleep(2600) // 摇匀
  if (seq !== runSeq) return
  phase.value = 'drawing'
  const { reds, blue } = pickNums()
  for (const n of reds) {
    await sleep(750)
    if (seq !== runSeq) return
    drumBalls.value.shift() // 桶内走一球，结果区弹出一球
    drawnBalls.value.push({ id: 'r' + n, num: String(n).padStart(2, '0'), color: 'red' })
  }
  await sleep(750)
  if (seq !== runSeq) return
  drumBalls.value.shift()
  drawnBalls.value.push({ id: 'b' + blue, num: String(blue).padStart(2, '0'), color: 'blue' })
  redNums.value = reds
  blueNum.value = blue
  phase.value = 'done'
}

// 切换活动：作废在途轮次，复位到待机并清空上一轮结果
function handleActivityChange() {
  runSeq++
  phase.value = 'idle'
  drawnBalls.value = []
  redNums.value = []
  blueNum.value = 0
  drumBalls.value = makeDrumBalls()
}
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

/* ===== 摇号机 ===== */
.machine {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 28px;
}
.drum {
  position: relative;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  overflow: hidden;
  background: radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.92), rgba(222, 233, 252, 0.4) 45%, rgba(163, 184, 219, 0.3));
  border: 3px solid #b9c6dd;
  box-shadow: inset 0 0 40px rgba(64, 110, 200, 0.18), 0 10px 24px rgba(31, 56, 120, 0.18);
}
/* 摇匀时整个桶体轻微晃动 */
.drum.shaking {
  animation: wobble 0.16s infinite;
}
@keyframes wobble {
  0%, 100% { transform: rotate(-1.6deg); }
  50% { transform: rotate(1.6deg); }
}
/* 中心搅拌轴（十字叶片），摇号时旋转 */
.axis {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 56px;
  height: 56px;
  margin: -28px 0 0 -28px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #f4f7fc, #9fb0cc 70%);
  box-shadow: 0 2px 6px rgba(31, 56, 120, 0.35);
}
.axis::before,
.axis::after {
  content: '';
  position: absolute;
  background: #8ea3c4;
  border-radius: 3px;
}
.axis::before {
  left: 50%;
  top: -46px;
  width: 6px;
  height: 148px;
  margin-left: -3px;
}
.axis::after {
  top: 50%;
  left: -46px;
  width: 148px;
  height: 6px;
  margin-top: -3px;
}
.drum.shaking .axis {
  animation: spin 0.9s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 桶内道具球：外层负责位置 + 弹跳（摇号时），内层负责入场缩放 */
.ball-wrap {
  position: absolute;
  width: 26px;
  height: 26px;
}
.drum.shaking .ball-wrap {
  animation: bounce 0.8s infinite; /* duration/delay 由内联样式随机控制 */
}
@keyframes bounce {
  0%, 100% { transform: translate(0, 0); }
  20% { transform: translate(16px, -22px); }
  45% { transform: translate(-13px, 9px); }
  70% { transform: translate(9px, 15px); }
}
.ball {
  display: block;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  animation: enter 0.45s both;
}
.ball.red {
  background: radial-gradient(circle at 32% 28%, #ffb3b3, #e53939 55%, #b71c1c);
}
.ball.blue {
  background: radial-gradient(circle at 32% 28%, #9dc3ff, #2f6bff 55%, #1a46c0);
}
@keyframes enter {
  0% { transform: scale(0); }
  70% { transform: scale(1.25); }
  100% { transform: scale(1); }
}

/* 出球口 */
.chute {
  width: 120px;
  height: 18px;
  background: linear-gradient(180deg, #c6d2e6, #9fb0cc);
  border-radius: 0 0 10px 10px;
  box-shadow: 0 4px 8px rgba(31, 56, 120, 0.2);
}

/* ===== 开奖结果 ===== */
.result-area {
  margin-top: 18px;
  min-height: 90px;
  text-align: center;
}
.result-row {
  display: flex;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
}
.result-ball {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  color: #fff;
  font-size: 18px;
  font-weight: 700;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.22);
}
.result-ball.red {
  background: radial-gradient(circle at 32% 28%, #ff8a80, #e53939 60%, #b71c1c);
}
.result-ball.blue {
  background: radial-gradient(circle at 32% 28%, #82b1ff, #2f6bff 60%, #1a46c0);
}
/* 开出的球逐个弹入 */
.pop-enter-active {
  animation: pop-in 0.4s both;
}
@keyframes pop-in {
  0% { transform: scale(0); }
  70% { transform: scale(1.25); }
  100% { transform: scale(1); }
}
.empty-tip {
  padding: 30px 0;
  color: #909399;
  font-size: 13px;
}
.final-line {
  margin-top: 16px;
  font-size: 15px;
  font-weight: 700;
  color: #303133;
  letter-spacing: 1px;
}
</style>
