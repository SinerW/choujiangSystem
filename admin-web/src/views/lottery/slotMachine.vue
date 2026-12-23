<template>
  <div class="slot-machine-page">
    <!-- 红包雨装饰层：纯 CSS keyframes 无限循环下落（16 个红包随机位置/大小/时长/负延迟），
         fixed 铺满视口 + pointer-events:none 不挡任何交互；z-index 高于内容形成前景氛围，
         弹窗/下拉面板挂 body（z-index 2000+）仍在其上 -->
    <div class="rain-layer">
      <span
        v-for="e in envelopes"
        :key="e.id"
        class="red-envelope"
        :style="{
          left: e.left,
          fontSize: e.fontSize,
          animationDuration: e.duration,
          animationDelay: e.delay,
          '--drift': e.drift,
          '--spin': e.spin
        }"
      />
    </div>

    <div class="page-inner">
      <!-- 顶部配置行：置于背景图自带标题横幅下方（背景已含页头，不再重复做大标题），仅保留活动选择；
           生成抽奖号码（接口 8 分配票号）已并入底部「开始抽奖」：首次开奖前自动触发生成 -->
      <div class="config-bar">
        <el-select
          v-model="activityId"
          placeholder="选择抽奖活动"
          class="activity-select"
          clearable
          :disabled="rolling || building"
          @change="handleActivityChange"
        >
          <el-option v-for="a in lotteryActivities" :key="a.id" :label="a.activityName" :value="a.id" />
        </el-select>
      </div>

      <!-- 老虎机：机身背景图为 slot-machine-bg.png（668×448，白色滚轮窗口区外接矩形 (75,80)~(593,374) 即 519×295），
           lucky-canvas 滚轮画布 519×295 绝对定位盖住窗口区——列数（票号位数）变化时只压缩每列宽度、
           画布总尺寸不变，机身图与滚轮始终精准对位；blocks 背景取图上深紫、列间距 21px 与图上间隔条融合。
           每列 0~9 十格，「开始抽奖」首次点击自动生成票号后按号码池总票数位数自动调整列数，key 变化强制重建组件；
           开奖结束时各列停在中奖票号的对应位数字上（号码补零，007 效果） -->
      <div class="machine-frame" ref="frameRef">
        <SlotMachine
          :key="digitCount"
          ref="machineRef"
          class="reel"
          :width="519"
          :height="295"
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
      </div>

      <!-- 开奖主按钮（金色最醒目；首次点击自动生成抽奖号码，中奖停格时机身两侧喷礼花） -->
      <div class="action-bar">
        <el-button class="btn-start" :disabled="!activityId || rolling || building" @click="handleStart">
          {{ building ? '生成号码中…' : rolling ? '开奖中…' : '开始抽奖' }}
        </el-button>
      </div>
    </div>

    <!-- 中奖礼炮礼花层：中奖停格瞬间由 handleEnd → fireConfetti 从机身左右两侧喷出彩纸；
         fixed 铺满视口 + pointer-events:none 不挡交互，z-index 高于红包雨层 -->
    <div ref="confettiLayerRef" class="confetti-layer"></div>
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

// ==================== 红包雨装饰（纯 CSS 动画，背景图上方的节日氛围层） ====================
// 固定 16 个红包：随机横向位置 / 大小 / 下落时长 / 负延迟（animation-delay 为负 = 进页即处于下落中段，
// 无需等首轮从顶落地）/ 横向漂移与旋转角，animation infinite 循环；参数仅初始化一次，非响应式
const envelopes = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  left: `${(Math.random() * 96 + 2).toFixed(1)}%`,       // 横向位置 2%~98%
  fontSize: `${(Math.random() * 6 + 10).toFixed(0)}px`,  // 基准字号 10~16px（红包本体 em 缩放，约 26~42px 宽）
  duration: `${(Math.random() * 5 + 6).toFixed(1)}s`,    // 单程下落 6~11s
  delay: `${(-Math.random() * 14).toFixed(1)}s`,         // 负延迟打散循环相位
  drift: `${(Math.random() * 160 - 80).toFixed(0)}px`,   // 落地累计横向漂移 ±80px
  spin: `${(Math.random() * 300 - 150).toFixed(0)}deg`   // 落地累计旋转 ±150°
}))

// ==================== 生成抽奖号码（PrizeApi.md 接口 8：/admin/prize/build/prizeNumber） ====================
// 原独立按钮已并入「开始抽奖」：首次对某活动开奖前自动触发。builtActivityCodes 记录本会话内已生成过的
// 活动，同一活动不重复生成——重复生成只重排「未中奖」人员的旧票号（已中奖行保留、中奖者不参与重新
// 发号，号码池按未中奖人员票数总和构建，见 PrizeApi.md 接口 8 2026-12-22 契约）。prizeCode 取活动行自带 prizes[0]——「一活动只配一个奖项」约定（绑定关系在「抽奖控制台」
// 奖项配置维护，列表接口对抽奖活动后端组装 prizes 数组）；影响面大故生成前 ElMessageBox 二次确认，
// 用户取消或接口失败返回 false，由 handleStart 中断本次开奖
const builtActivityCodes = new Set() // 本会话已成功生成过票号的活动编码（非响应式：仅作流程闸门，页面刷新重置）
async function ensurePrizeNumbers(activity, prize) {
  if (builtActivityCodes.has(activity.activityCode)) return true
  try {
    await ElMessageBox.confirm(
      `将为活动「${activity.activityName}」按奖项「${prize.prizeName}」分配抽奖票号，已分出且未中奖的旧票号将作废重排（已中奖记录保留、中奖者不参与重新发号），确认生成？`,
      '提示',
      { type: 'warning' }
    )
  } catch (e) {
    return false // 用户取消生成，中断本次开奖
  }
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
    builtActivityCodes.add(activity.activityCode)
    return true
  } catch (e) {
    return false // 已统一弹错（未绑活动/奖品编码为空等 msg）
  } finally {
    building.value = false
  }
}

// ==================== 老虎机配置（lucky-canvas SlotMachine 数字滚轮） ====================
// 每列一个数字滚轮（0~9 十格），开奖结束时各列停在中奖票号的对应位数字上（号码按位数补零，007 效果，
// 展示约定见 UnPrizePeopleApi.md 字段说明）；列数 = 票号位数：默认 3 位，「开始抽奖」首次生成票号后按号码池
// 总票数（各人票数之和，票号范围 1~N）位数自动调整（30 人 × 上限 40 票可达 4 位），
// digitCount 变化经模板 :key 强制重建组件；真实开奖结果以接口 9 返回为准，滚轮只作停格展示
// 画布固定 519×295（机身图窗口区尺寸，见模板注释）：列数增加时每列宽度收窄、画布总尺寸不变，机身对位不受影响
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
const digitCount = ref(3)
const prizes = DIGITS.map((d, i) => ({
  fonts: [{ text: d, top: '32%' }],
  background: i % 2 === 0 ? '#ffffff' : '#f6effd'
}))

// 机身边框：画布背景取机身图上的间隔条深紫色（#79139a），列间距 21px 与图上间隔条逐像素对齐融合，
// 视觉上即「深紫间隔条分隔三扇白色滚轮窗」；padding 置 0（画布已按白色窗口区精确裁齐），
// 窗口圆角由机身图自带，画布圆角仅弱化四角生硬感
const blocks = [{ padding: '0', background: '#79139a', borderRadius: '16px' }]

// 列数 = 票号位数；每列都含 0~9 十格且首格固定为 0——组件初始停格显示首格，进页/列数重建后
// 各列均显示「0」，即默认号码「000」；偶数列升序、奇数列降序排布，转动时相邻列滚向相反层次感更强
const reelSlots = computed(() =>
  Array.from({ length: digitCount.value }, (_, col) => ({
    order: Array.from({ length: DIGITS.length }, (_, i) =>
      col % 2 === 0 ? i : i === 0 ? 0 : DIGITS.length - i
    )
  }))
)

const defaultStyle = { fontSize: '60px', fontColor: '#6a1b9a', background: '#ffffff' }
const defaultConfig = { mode: 'vertical', colSpacing: 21, speed: 30, accelerationTime: 2200, decelerationTime: 2200 }

const machineRef = ref(null)
let fallbackTimer = null // end 事件异常时的兜底复位定时器
let winInfo = null // 接口 9 返回的本轮中奖信息（end 事件不带结果，停稳后按它回显）；null=开奖未成功

// [min, max] 闭区间取随机整数
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

// ==================== 中奖礼炮礼花（DOM 彩纸 + WAAPI，无第三方依赖） ====================
// 中奖停格瞬间（handleEnd）从机身左右两侧各发射一束彩纸：每粒用 element.animate 的三点关键帧近似
// 抛物线（初速朝机身内侧上抛 + 重力下坠，transform/opacity 走合成器线程不占主线程），播完
// onfinish 自动移除 DOM；彩纸颜色取年会主色系，圆形/长条两种形状随机
const CONFETTI_COLORS = ['#e5383b', '#ffd86e', '#f4a940', '#9a5cff', '#4cc9f0', '#ff70a6']
const frameRef = ref(null) // 机身元素：礼炮发射点取其左右两侧边缘坐标
const confettiLayerRef = ref(null) // 礼花容器（fixed 铺满视口）

function fireConfetti() {
  const frame = frameRef.value
  const layer = confettiLayerRef.value
  if (!frame || !layer) return
  const rect = frame.getBoundingClientRect()
  const layerRect = layer.getBoundingClientRect()
  // 两座礼炮位：机身左右两侧、约 55% 高度处；dir 控制抛射朝向（左炮朝右、右炮朝左）
  const cannons = [
    { x: rect.left - layerRect.left + 4, y: rect.top - layerRect.top + rect.height * 0.55, dir: 1 },
    { x: rect.right - layerRect.left - 4, y: rect.top - layerRect.top + rect.height * 0.55, dir: -1 }
  ]
  cannons.forEach(({ x, y, dir }) => {
    for (let i = 0; i < 80; i++) {
      const size = 6 + Math.random() * 6
      const round = Math.random() < 0.3 // 三成圆点、七成长条彩纸
      const el = document.createElement('i')
      el.className = 'confetti-particle'
      el.style.left = `${x}px`
      el.style.top = `${y}px`
      el.style.width = `${(round ? size : size * 0.55).toFixed(1)}px`
      el.style.height = `${size.toFixed(1)}px`
      el.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length]
      layer.appendChild(el)
      // 初速：扇形朝内上抛；重力 g 让轨迹呈抛物线（三点关键帧采样近似），结尾淡出
      const angle = ((-90 + dir * (20 + Math.random() * 45)) * Math.PI) / 180
      const speed = 320 + Math.random() * 380 // 初速 320~700 px/s
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed
      const g = 950 // 重力加速度 px/s²
      const dur = 1.4 + Math.random() * 0.9 // 单粒飞行 1.4~2.3s
      const spin = Math.random() * 900 - 450 // 累计自旋 ±450°
      const pos = (k) => {
        const time = dur * k
        return `translate(${(vx * time).toFixed(1)}px, ${(vy * time + 0.5 * g * time * time).toFixed(1)}px) rotate(${(spin * k).toFixed(1)}deg)`
      }
      el.animate(
        [
          { transform: pos(0), opacity: 1 },
          { transform: pos(0.35), opacity: 1, offset: 0.35 },
          { transform: pos(0.8), opacity: 1, offset: 0.8 },
          { transform: pos(1), opacity: 0 }
        ],
        { duration: dur * 1000, easing: 'linear', fill: 'both' }
      ).onfinish = () => el.remove()
    }
  })
}

// 开始开奖：卷轴先转起来（play），调接口 9——服务端随机滚动约 3 秒定中奖票号（接口同步阻塞约 3 秒，
// request 全局 timeout 10s 满足文档 ≥5s 建议），返回后按结果停格：中奖各列停在中奖号码的对应位数字上，
// 失败（开奖互斥中/网络异常等）随机数字停格，具体原因由 request 层统一弹错；重复开奖合法（多份逐个抽）
async function handleStart() {
  if (!activityId.value || rolling.value || building.value) return
  const activity = currentActivity.value
  const prize = activity && activity.prizes && activity.prizes[0]
  if (!prize) {
    ElMessage.warning('该活动还未绑定奖项，请先在「抽奖控制台」完成奖项配置')
    return
  }
  // 开奖前置（原「生成抽奖号码」按钮逻辑）：本会话未给该活动生成过票号时先二次确认并生成，
  // 生成成功才继续转轮；用户取消或生成失败则中断（卷轴不动）。注意 machineRef 必须在此之后获取——
  // 生成会调整列数触发 :key 重建组件，提前拿到的是旧实例
  const built = await ensurePrizeNumbers(activity, prize)
  if (!built) return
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
// winInfo 回显中奖文案并复位按钮；中奖时同时触发机身两侧礼炮礼花
function handleEnd() {
  clearTimeout(fallbackTimer)
  if (!rolling.value) return
  rolling.value = false
  const prefix = currentActivity.value ? `${currentActivity.value.activityName} · ` : ''
  resultWin.value = !!winInfo
  // 中奖文案附轮次/剩余份数（接口 9 2026-12-22 新增 round=第几轮 / prizeNum=抽后剩余份数；字段缺省时不拼接）
  result.value = winInfo
    ? `${prefix}恭喜，票号 ${winInfo.number} 的小伙伴中奖！`
      + (winInfo.round ? `（第 ${winInfo.round} 轮${winInfo.prizeNum != null ? `，剩余 ${winInfo.prizeNum} 份` : ''}）` : '')
    : `${prefix}本轮开奖未完成，请重试`
  if (winInfo) fireConfetti() // 中奖停格瞬间：机身左右两侧各喷一束彩纸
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
/* ===== 页面整体：年会抽奖大屏背景图整页铺满（深紫→深蓝渐变，自带顶部标题横幅与节日元素） ===== */
/* 独立全屏页（bare 路由，无侧边栏/头部），内容透明叠加在背景上，不再套白色卡片 */
.slot-machine-page {
  min-height: 100vh;
  background: #241a4a url('../../assets/lottery-page-bg.jpg') center / cover no-repeat fixed;
}
/* 内容容器：顶部让位给背景图自带的标题横幅（约占视口 17%），flex 纵向布局把按钮区推到底部 */
.page-inner {
  position: relative;
  z-index: 1;
  min-height: 100vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 17vh 16px 4vh;
}

/* ===== 顶部配置行 ===== */
.config-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}
.activity-select {
  width: 163px;
  margin-top: 30px;
}
/* 下拉框控件融入页面背景图：本体透明直接露出背景（背景 cover 缩放，取固定色值会随视口错位，
   透明才是任何分辨率下都「和背景图一样」），去掉 EP 默认白底/灰边，仅留一圈浅白描边标识可交互；
   文字/箭头用浅色保证深色背景上可读；下拉选项面板 popper 传送到 body，保持白底可读，不处理 */
.activity-select :deep(.el-select__wrapper) {
  background: transparent;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.4) inset;
}
.activity-select :deep(.el-select__wrapper.is-hovered),
.activity-select :deep(.el-select__wrapper.is-focused) {
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.9) inset;
}
.activity-select :deep(.el-select__placeholder) {
  color: rgba(255, 255, 255, 0.65);
}
.activity-select :deep(.el-select__selected-item) {
  color: rgba(255, 255, 255, 0.95);
}
.activity-select :deep(.el-select__caret) {
  color: rgba(255, 255, 255, 0.85);
}

/* ===== 红包雨装饰层（前景氛围，不挡交互） ===== */
.rain-layer {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 2; /* 高于内容(z-index:1)形成前景雨；弹窗/下拉 popper 挂 body、z-index 2000+ 仍在其上 */
}
/* 红包本体：尺寸全部用 em（跟随行内 fontSize 缩放，实现每个红包大小不一），红底 + 内描金边 */
.red-envelope {
  position: absolute;
  top: -6em;
  width: 2.6em;
  height: 3.4em;
  border-radius: 0.45em;
  background: linear-gradient(180deg, #e5383b, #b91c1c);
  box-shadow: inset 0 0 0 1px rgba(255, 214, 130, 0.35), 0 2px 10px rgba(150, 10, 30, 0.5);
  opacity: 0;
  animation: envelope-fall linear infinite;
  will-change: transform;
}
/* 封口金色半圆 */
.red-envelope::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 1.5em;
  height: 0.95em;
  border-radius: 0 0 0.8em 0.8em;
  background: linear-gradient(180deg, #ffe08a, #f4a940);
}
/* 封口下方的福字 */
.red-envelope::after {
  content: '福';
  position: absolute;
  top: 58%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 1.05em;
  line-height: 1;
  font-weight: 700;
  color: #ffd86e;
}
/* 下落：从视口上方落到底部之外，途中按 --drift 横漂、--spin 旋转（各红包行内注入，角度/幅度不同），首尾淡入淡出 */
@keyframes envelope-fall {
  0% {
    transform: translate3d(0, 0, 0) rotate(-12deg);
    opacity: 0;
  }
  8%,
  85% {
    opacity: 0.95;
  }
  100% {
    transform: translate3d(var(--drift, 0px), 112vh, 0) rotate(var(--spin, 160deg));
    opacity: 0;
  }
}

/* ===== 老虎机机身：机身图为 668×448（白色滚轮窗口区 (75,80)~(593,374)），滚轮画布按窗口区坐标绝对定位 ===== */
.machine-frame {
  position: relative;
  width: 668px;
  height: 448px;
  /* 机身图四角有近白残留像素（JPEG 无透明通道），圆角+裁剪切掉方角，与深色页面背景衔接更柔和 */
  border-radius: 24px;
  overflow: hidden;
  background: url('../../assets/slot-machine-bg.png') no-repeat center / 100% 100%;
  filter: drop-shadow(0 26px 46px rgba(8, 3, 36, 0.6));
  margin-top: 75px;
  margin-left: 50px;
}
.reel {
  position: absolute;
  left: 75px;
  top: 80px;
}

/* ===== 开奖结果 ===== */
.result-area {
  margin-top: 22px;
  min-height: 64px;
  text-align: center;
}
.final-line {
  font-size: 16px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.92);
  letter-spacing: 1px;
}
.final-line.win {
  color: #ffd86e;
  font-size: 24px;
  text-shadow: 0 0 18px rgba(255, 216, 110, 0.8);
}

/* ===== 开奖主按钮（margin-top:auto 推到视口底部） ===== */
.action-bar {
  margin-top: auto;
  padding: 10px 0 6px;
  display: flex;
  justify-content: center;
}
/* 主按钮：金色渐变 + 发光，页面视觉焦点 */
.btn-start {
  min-width: 190px;
  padding: 13px 46px;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 4px;
  color: #7a3c00;
  border: 1px solid #ffe08a;
  border-radius: 12px;
  background: linear-gradient(180deg, #ffe27a, #ffb830);
  box-shadow: 0 0 26px rgba(255, 190, 60, 0.6), 0 8px 20px rgba(120, 60, 0, 0.35);
}
.btn-start:hover {
  color: #603000;
  background: linear-gradient(180deg, #ffeb96, #ffc44d);
  border-color: #fff3c4;
}
.btn-start:disabled {
  cursor: not-allowed; /* 禁用态保持完全不透明、不变色，仅用光标提示不可点 */
}

/* ===== 中奖礼炮礼花层（中奖停格瞬间从机身两侧喷彩纸） ===== */
.confetti-layer {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 3; /* 高于红包雨层(2)：中奖礼花是瞬时最高优先级动效 */
}
/* 单粒彩纸：位置/尺寸/颜色由 fireConfetti 行内注入，飞行轨迹走 WAAPI 不占 CSS 类 */
.confetti-particle {
  position: absolute;
  border-radius: 1px;
  will-change: transform, opacity;
}

/* 小屏兜底：机身整体等比缩小（transform 不改布局占位，用负 margin 补偿），避免横向溢出 */
@media (max-width: 800px) {
  .machine-frame {
    transform: scale(0.6);
    transform-origin: top center;
    margin-bottom: -179px;
  }
  .config-bar {
    flex-wrap: wrap;
    justify-content: center;
  }
}
/* 尊重系统「减弱动态效果」设置：直接关闭红包雨 */
@media (prefers-reduced-motion: reduce) {
  .red-envelope {
    animation: none;
    display: none;
  }
}
</style>
