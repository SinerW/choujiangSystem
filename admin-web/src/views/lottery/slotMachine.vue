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

      <!-- 开奖主按钮（金色最醒目；首次点击自动生成抽奖号码，中奖停格时机身两侧喷礼花）；
           旁附「展示中奖号码」次按钮：手动重开最近一次成功开奖的中奖卷轴（无中奖记录时置灰） -->
      <div class="action-bar">
        <el-button class="btn-start" :disabled="!activityId || rolling || building" @click="handleStart">
          {{ building ? '生成号码中…' : rolling ? '开奖中…' : '开始抽奖' }}
        </el-button>
        <el-button class="btn-winners" :disabled="!lastWinners.length" @click="handleShowWinners">
          展示中奖号码
        </el-button>
      </div>
    </div>

    <!-- 中奖礼炮礼花层：中奖停格瞬间由 handleEnd → fireConfetti 喷出彩纸（单人机身左右两座、多人机身两侧+屏幕四角共六座分波齐放）；
         fixed 铺满视口 + pointer-events:none 不挡交互，z-index 高于红包雨层与卷轴层（礼花压在卷轴上方延续喜庆氛围） -->
    <div ref="confettiLayerRef" class="confetti-layer"></div>

    <!-- 多人中奖卷轴：一次开出多名中奖时（接口 9 winners 数组长度 > 1）页面正中打开卷轴展示全部中奖号码；
         内容仅号码不带姓名；仅手动关闭（右上角按钮 / 点遮罩空白处）；展开动画纯 CSS transition（无第三方依赖） -->
    <transition name="scroll-fade">
      <div v-if="scrollWinners.length" class="scroll-overlay" @click.self="closeWinScroll">
        <button class="scroll-close" type="button" @click="closeWinScroll">关 闭</button>
        <!-- flex 行布局 [左轴][纸面][右轴]：纸面 width 从 0 过渡展开时两根轴被自然推向两侧，
             即「卷轴从中间向两边展开」，无需给轴单独做位移动画 -->
        <div class="scroll-box" :class="{ open: scrollOpened }">
          <div class="scroll-rod" />
          <div class="scroll-paper">
            <div class="scroll-head">
              <span class="scroll-title">{{ scrollTitle }}</span>
              <span class="scroll-count">共 {{ scrollWinners.length }} 名</span>
            </div>
            <div class="scroll-nums">
              <span v-for="(n, i) in scrollWinners" :key="i" class="num-chip">{{ n }}</span>
            </div>
          </div>
          <div class="scroll-rod" />
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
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
// 多人中奖卷轴：scrollWinners 非空即卷轴打开（仅存号码字符串，卷轴只展示号码不带姓名）；
// scrollOpened 控制纸面展开态（挂载后双 rAF 再置 true，保证 width transition 从 0 起播）
const scrollWinners = ref([])
const scrollOpened = ref(false)
const scrollTitle = ref('') // 卷轴标题：「活动名 · 奖品名」
// 最近一次成功开奖的中奖号码与标题：底部「展示中奖号码」按钮的数据源——手动关闭卷轴后仍可随时重开
//（切活动不清空，标题自带活动名可辨识归属）
const lastWinners = ref([])
const lastTitle = ref('')

// 只保留「奖项还有剩余份数」的抽奖活动（与双色球页前端过滤 activityType 的做法一致）：
// 「一活动一奖项」约定取 prizes[0]，prizeNum 不为 0 才可开奖——抽完（prizeNum=0，后端已自动禁用）
// 或未绑定奖项的活动不进 select（本页唯一用途就是开奖）；prizeNum 为 null 按后端语义视为 1 份、保留
const lotteryActivities = computed(() =>
  activities.value.filter((a) => {
    if (a.activityType !== LOTTERY_TYPE) return false
    const prize = a.prizes && a.prizes[0]
    return !!prize && (prize.prizeNum == null || Number(prize.prizeNum) > 0)
  })
)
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
let drawResult = null // 接口 9 返回的开奖结果 { prizeCode, prizeName, winners, prizeNum }（end 事件不带结果，停稳后按它回显）；null=开奖未成功
let scrollDelayTimer = null // 多人中奖延迟弹卷轴的定时器（切活动/卸载时清理，防上一轮号码延迟弹出）

// [min, max] 闭区间取随机整数
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

// ==================== 中奖礼炮礼花（DOM 彩纸 + WAAPI，无第三方依赖） ====================
// 中奖停格瞬间（handleEnd）发射彩纸：单人从机身左右两侧各一束（旧版交互不变）；多人（big=true）
// 扩为机身两侧 + 屏幕四角共六座、按 260ms 逐波补射形成齐放。每粒用 element.animate 的三点关键帧
// 近似抛物线（初速朝炮位内侧上抛 + 重力下坠，transform/opacity 走合成器线程不占主线程），播完
// onfinish 自动移除 DOM；彩纸颜色取年会主色系，圆形/长条两种形状随机
const CONFETTI_COLORS = ['#e5383b', '#ffd86e', '#f4a940', '#9a5cff', '#4cc9f0', '#ff70a6']
const frameRef = ref(null) // 机身元素：礼炮发射点取其左右两侧边缘坐标
const confettiLayerRef = ref(null) // 礼花容器（fixed 铺满视口）

/** 单座礼炮发射：从 (x, y) 朝 dir（1 朝右 / -1 朝左）内侧上抛一束 80 粒彩纸 */
function burst(x, y, dir) {
  const layer = confettiLayerRef.value
  if (!layer) return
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
}

/** 发射编排：big=false 单人 2 座（机身左右两侧约 55% 高度处，旧版不变）；big=true 追加屏幕四角
 *  4 座，按 260/520ms 两波补射，与机身两座错峰形成齐放；坐标均以礼花层为参照系，dir 控制抛射朝向 */
function fireConfetti(big) {
  const frame = frameRef.value
  const layer = confettiLayerRef.value
  if (!frame || !layer) return
  const rect = frame.getBoundingClientRect()
  const layerRect = layer.getBoundingClientRect()
  const cannons = [
    { x: rect.left - layerRect.left + 4, y: rect.top - layerRect.top + rect.height * 0.55, dir: 1, delay: 0 },
    { x: rect.right - layerRect.left - 4, y: rect.top - layerRect.top + rect.height * 0.55, dir: -1, delay: 0 }
  ]
  if (big) {
    cannons.push(
      { x: layerRect.width * 0.03, y: layerRect.height * 0.15, dir: 1, delay: 260 },
      { x: layerRect.width * 0.97, y: layerRect.height * 0.15, dir: -1, delay: 260 },
      { x: layerRect.width * 0.03, y: layerRect.height * 0.85, dir: 1, delay: 520 },
      { x: layerRect.width * 0.97, y: layerRect.height * 0.85, dir: -1, delay: 520 }
    )
  }
  cannons.forEach(({ x, y, dir, delay }) => {
    if (delay) setTimeout(() => burst(x, y, dir), delay)
    else burst(x, y, dir)
  })
}

// 开始开奖：滚轮先转起来（play），调接口 9——一次调用抽完整个奖项（服务端逐轮各滚 3 秒、
// 接口同步阻塞约 3 秒 × 份数），返回后按 winners 分流：中奖各列停在最后一轮中奖号码的对应位
// 数字上，失败（开奖互斥中/网络异常等）随机数字停格，具体原因由 request 层统一弹错；
// 剩余份数未开完时重复开奖合法（下一轮接着抽）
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
  drawResult = null
  rolling.value = true
  machine.play()
  try {
    // 一次调用抽完整个奖项（接口 9 新契约）：服务端逐轮各滚 3 秒、接口同步阻塞约 3 秒 × 份数，
    // 按文档建议传请求级超时「3 秒 × 份数 + 5 秒」（份数取 prizes[0].prizeNum、null 按 1 份）——
    // 沿用全局 10s 会在多份开奖时误杀已完成的开奖（后端已落库并推 WS，前端却按失败处理）
    drawResult = (await beginPrize(prize.prizeCode, (Number(prize.prizeNum) || 1) * 3000 + 5000)) || null
  } catch (e) {
    drawResult = null
  }
  // 无论开奖成败都停格（活动已切换时也停，防卷轴空转）；结果回显由 end 事件按 rolling 把关：
  // 中奖各列停在最后一轮中奖号码的对应位数字上（压轴收尾），失败随机数字组合
  let stops
  const winners = (drawResult && drawResult.winners) || []
  if (winners.length) {
    const padded = String(winners[winners.length - 1].number).padStart(digitCount.value, '0')
    stops = Array.from(padded).map((d) => parseInt(d, 10))
    // 号码位数超过当前列数（本会话未构建、列数还是默认 3 的场景）：本轮先按旧列数停格（结果文案
    // 仍展示真实全号），并按最长中奖号码位数调整列数，下一轮重建后即可完整展示
    const maxLen = winners.reduce((m, w) => Math.max(m, String(w.number).length), 0)
    if (maxLen > digitCount.value) digitCount.value = maxLen
  } else {
    stops = Array.from({ length: digitCount.value }, () => randInt(0, DIGITS.length - 1))
  }
  machine.stop(stops)
  // 兜底：end 事件因异常未触发时也复位按钮（定时器在 stop() 之后才启动，12s 远大于滚轮减速
  // 2.2s，与接口耗时/请求超时无关）
  clearTimeout(fallbackTimer)
  fallbackTimer = setTimeout(() => {
    if (rolling.value) {
      rolling.value = false
      result.value = result.value || '本轮开奖异常，请重试'
    }
  }, 12000)
}

// 滚轮停稳（lucky end 事件）：滚轮已停在中奖号码各位数字上（失败为随机数字），按接口返回的
// drawResult.winners 分流回显——单人沿用旧版交互（金色文案 + 机身两侧两座礼炮）；多人先喷六座
// 礼炮、稍候页面正中打开卷轴展示全部中奖号码；开空（无 winners）按失败文案处理
function handleEnd() {
  clearTimeout(fallbackTimer)
  if (!rolling.value) return
  rolling.value = false
  const actName = currentActivity.value ? currentActivity.value.activityName : ''
  const prefix = actName ? `${actName} · ` : ''
  const winners = (drawResult && drawResult.winners) || []
  resultWin.value = winners.length > 0
  if (winners.length) {
    // 记录本轮中奖号码与卷轴标题（单人/多人通用）：供底部「展示中奖号码」按钮随时手动重开；
    // 标题此刻拼好（尾部刷新可能已清掉活动选中，延迟弹出时再取会拿空）
    lastWinners.value = winners.map((w) => String(w.number))
    lastTitle.value = [actName, (drawResult && drawResult.prizeName) || ''].filter(Boolean).join(' · ') || '中奖名单'
  }
  if (winners.length === 1) {
    // 单人中奖：文案与礼炮完全沿用旧版（附轮次/剩余份数，字段缺省不拼接）；卷轴不自动弹，可按底部按钮查看
    const w = winners[0]
    result.value = `${prefix}恭喜，票号 ${w.number} 的小伙伴中奖！`
      + (w.round ? `（第 ${w.round} 轮${drawResult.prizeNum != null ? `，剩余 ${drawResult.prizeNum} 份` : ''}）` : '')
    fireConfetti() // 中奖停格瞬间：机身左右两侧各喷一束彩纸
  } else if (winners.length > 1) {
    // 多人中奖：机身两侧 + 屏幕四角六座礼炮齐放，稍候（让第一波礼炮先飞起来）页面正中打开卷轴
    result.value = `${prefix}恭喜 ${winners.length} 位小伙伴中奖！`
    fireConfetti(true)
    openWinScroll(winners, lastTitle.value)
  } else {
    result.value = `${prefix}本轮开奖未完成，请重试`
  }
  // 本轮展示已全部落定（文案拼好、卷轴标题已捕获），后台刷新活动列表：开奖扣了份数/抽完自动禁用，
  // 刷新后 select 按「prizeNum 不为 0」重新过滤，抽完的活动自动消失（无 await，不阻塞结果回显）
  loadActivities()
}

// ==================== 中奖卷轴（多人开奖自动弹出 + 底部按钮手动重开；纯 CSS transition 展开动画） ====================
// 弹出本体：先填标题与号码（仅号码不带姓名，numbers 为号码字符串数组），nextTick + 双 rAF 后再置
// 展开态——保证纸面先以 width:0 完成首帧渲染，width 过渡才从 0 起播（同一帧挂载即加 open 类不会触发过渡）
function showWinScroll(numbers, title) {
  scrollTitle.value = title
  scrollWinners.value = numbers
  nextTick(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { scrollOpened.value = true })
    })
  })
}

// 多人开奖自动弹出：延迟 600ms（先让第一波礼炮飞起来，卷轴随后压场）；标题由调用方拼好随参传入
//（不能在定时器里现取 currentActivity——期间 handleEnd 尾部的 loadActivities 刷新可能已把抽完的活动清掉选中）
function openWinScroll(winners, title) {
  clearTimeout(scrollDelayTimer)
  scrollDelayTimer = setTimeout(() => showWinScroll(winners.map((w) => String(w.number)), title), 600)
}

// 底部「展示中奖号码」按钮：手动重开最近一次成功开奖的中奖卷轴（lastWinners 已是字符串数组，直接弹出）
function handleShowWinners() {
  if (!lastWinners.value.length) return
  showWinScroll(lastWinners.value, lastTitle.value)
}

/** 收起卷轴：仅手动关闭（右上角按钮 / 点遮罩空白处）；弹出前的延迟期也可取消（切活动等场景） */
function closeWinScroll() {
  clearTimeout(scrollDelayTimer)
  scrollWinners.value = []
  scrollOpened.value = false
}

// 切换活动：清空上一轮结果并复位按钮（在途兜底定时器作废；在途开奖接口返回后 end 事件因 rolling 已复位不回显）；
// 同时收起多人中奖卷轴 / 取消未弹出的延迟弹出，避免上一活动的号码残留展示
function handleActivityChange() {
  clearTimeout(fallbackTimer)
  rolling.value = false
  result.value = ''
  resultWin.value = false
  closeWinScroll()
}

// 拉取活动列表（进页 + 每轮开奖结束后各调一次）：开奖扣减奖品份数、抽完自动禁用，只有刷新后
// 「prizeNum 不为 0」的过滤才能把抽完的活动从 select 移除
async function loadActivities() {
  try {
    activities.value = (await getActivities()) || []
    // 刷新后当前选中活动若已不在候选里（奖项抽完被过滤）则清掉选中：select 不展示孤儿值，
    // 也避免拿已抽完的活动继续点「开始抽奖」（后端会以 code:1「该奖项已抽完」拒绝）
    if (activityId.value && !lotteryActivities.value.some((a) => a.id === activityId.value)) {
      activityId.value = null
    }
  } catch (e) { /* 已统一弹错 */ }
}

onMounted(loadActivities)

onUnmounted(() => {
  clearTimeout(fallbackTimer)
  clearTimeout(scrollDelayTimer)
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
  gap: 16px; /* 主按钮与「展示中奖号码」次按钮的间距 */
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
/* 次按钮：幽灵样式弱于金色主按钮，避免分散开奖焦点；无中奖记录置灰 */
.btn-winners {
  min-width: 150px;
  padding: 13px 30px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 3px;
  color: #ffe9b8;
  border: 1px solid rgba(255, 224, 138, 0.7);
  border-radius: 12px;
  background: rgba(255, 224, 138, 0.12);
  box-shadow: 0 4px 14px rgba(120, 60, 0, 0.3);
}
.btn-winners:hover {
  color: #fff3c4;
  background: rgba(255, 224, 138, 0.22);
  border-color: #ffe08a;
}
.btn-winners:disabled {
  cursor: not-allowed;
}

/* ===== 中奖礼炮礼花层（中奖停格瞬间喷彩纸；多人时压在卷轴上方延续喜庆氛围） ===== */
.confetti-layer {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 5; /* 高于红包雨层(2)与多人中奖卷轴层(4)：中奖礼花是最高优先级动效 */
}

/* ===== 多人中奖卷轴（页面正中展开；仅手动关闭：右上角按钮 / 点遮罩空白处） ===== */
.scroll-overlay {
  position: fixed;
  inset: 0;
  z-index: 4; /* 高于红包雨(2)、低于礼花层(5)：礼花压在卷轴上方继续飞 */
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 4, 36, 0.62);
}
/* 遮罩出现/消失淡入淡出（transition 组件钩子类） */
.scroll-fade-enter-active,
.scroll-fade-leave-active {
  transition: opacity 0.3s ease;
}
.scroll-fade-enter-from,
.scroll-fade-leave-to {
  opacity: 0;
}
/* 关闭按钮：固定在遮罩右上角（大屏远处也看得见），金色描边呼应底部主按钮 */
.scroll-close {
  position: absolute;
  top: 26px;
  right: 34px;
  padding: 9px 26px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 3px;
  color: #ffe9b8;
  background: rgba(122, 42, 29, 0.55);
  border: 1px solid #ffe08a;
  border-radius: 10px;
  cursor: pointer;
}
.scroll-close:hover {
  background: rgba(160, 60, 40, 0.75);
}
/* 卷轴整体与纸面共用一个高度变量：纸面定高，轴杆同高、上下金帽各出头 16px 形成轴端 */
.scroll-box {
  --paper-h: min(62vh, 540px);
  display: flex;
  align-items: center;
  max-width: 94vw;
}
.scroll-paper {
  width: 0;
  height: var(--paper-h);
  overflow: hidden;
  background: linear-gradient(180deg, #f8eed8, #efdcba);
  box-shadow: inset 0 0 26px rgba(122, 42, 29, 0.18), 0 18px 50px rgba(6, 2, 30, 0.65);
  transition: width 0.9s cubic-bezier(0.22, 0.61, 0.36, 1); /* 展开动画本体：width 0 → 目标宽 */
}
.scroll-box.open .scroll-paper {
  width: min(1000px, 86vw);
}
/* 轴杆：深红木质感圆柱（横向高光渐变），上下金帽用 ::before/::after 伪元素；z-index 压住纸面边缘，
   纸像从轴里长出来 */
.scroll-rod {
  position: relative;
  z-index: 1;
  flex: none;
  width: 30px;
  height: var(--paper-h);
  border-radius: 15px;
  background: linear-gradient(90deg, #7d1a26, #c0392b 32%, #e2604f 50%, #c0392b 68%, #7d1a26);
  box-shadow: 0 10px 30px rgba(6, 2, 30, 0.55);
}
.scroll-rod::before,
.scroll-rod::after {
  content: '';
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: radial-gradient(circle at 34% 32%, #ffedbd, #e9b34c 45%, #b07614);
  box-shadow: 0 4px 12px rgba(80, 20, 10, 0.5);
}
.scroll-rod::before { top: -16px; }
.scroll-rod::after { bottom: -16px; }
/* 纸面内容：等展开完成（0.9s）再淡入上浮，标题在前、号码墙随后 */
.scroll-head,
.scroll-nums {
  opacity: 0;
  animation: scroll-content-in 0.5s ease-out forwards;
}
.scroll-head {
  animation-delay: 0.95s;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 16px;
  padding: 26px 30px 6px;
}
.scroll-title {
  font-size: 30px;
  font-weight: 800;
  letter-spacing: 3px;
  color: #7a2a1d;
}
.scroll-count {
  font-size: 16px;
  color: #a0522d;
}
@keyframes scroll-content-in {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
/* 号码墙：wrap 换行 + 内部滚动（中奖人数极多时兜底），票号大字红棕 + 细金描边 */
.scroll-nums {
  animation-delay: 1.1s;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-content: flex-start;
  gap: 14px 18px;
  height: calc(var(--paper-h) - 76px);
  padding: 16px 34px 26px;
  overflow-y: auto;
  box-sizing: border-box;
}
.num-chip {
  min-width: 132px;
  padding: 10px 20px;
  box-sizing: border-box;
  text-align: center;
  font-size: 32px;
  font-weight: 800;
  letter-spacing: 4px;
  color: #8c2f1f;
  background: rgba(192, 57, 43, 0.08);
  border: 2px solid rgba(192, 57, 43, 0.55);
  border-radius: 12px;
  text-shadow: 0 1px 0 rgba(255, 240, 200, 0.8);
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
/* 尊重系统「减弱动态效果」设置：直接关闭红包雨；卷轴不播展开/淡入动画，直接呈完全展开态 */
@media (prefers-reduced-motion: reduce) {
  .red-envelope {
    animation: none;
    display: none;
  }
  .scroll-paper {
    transition: none;
  }
  .scroll-head,
  .scroll-nums {
    animation: none;
    opacity: 1;
  }
}
</style>
