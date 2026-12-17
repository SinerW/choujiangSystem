<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'

// 扫码进入（管理端问卷二维码内容为 `${origin}/question?activityCode=ACTxxx`），
// 本页职责：1) 静默获取 openid；2) 按活动编码拉题目（38 号）与人员关联（27 号）；3) 用 18 号按 openid 定位答题人身份
const activityCode = ref('') // 扫码解析出的活动编码
const openid = ref('') // 当前用户 openid（获取失败为空串，页面降级不阻塞题目加载）
const questions = ref([]) // 题目列表（38 号，按 problemNo 升序）
const memberRecords = ref([]) // 活动人员关联记录（27 号，只含 peopleCode 等字段）
const currentPerson = ref(null) // 18 号按 openid 查到的答题人（未注册 openid 时为 null）
const peoplePool = ref([]) // 15 号全量人员池（27 号关联记录只含 peopleCode，姓名靠池拼接）
const answers = ref({}) // 答卷选择：questionId -> 名次数组（元素为 peopleCode，空位为 ''；同题内互斥）
const submitting = ref(false)
const submitted = ref(false) // 整卷提交成功（按钮置灰防重复提交）
const submitError = ref('')
const loading = ref(true)
const error = ref('')

/** 人员池 peopleCode → 人员对象 */
const peopleMap = computed(() => new Map(peoplePool.value.map((p) => [p.peopleCode, p])))

/** 本活动可选人员（27 号关联记录 + 人员池拼接姓名；人员已删除时兜底显示员工编码；剔除答题人自己——答卷不能选自己） */
const memberOptions = computed(() =>
  memberRecords.value
    .filter((rec) => rec.peopleCode !== (currentPerson.value && currentPerson.value.peopleCode))
    .map((rec) => {
      const p = peopleMap.value.get(rec.peopleCode)
      return { peopleCode: rec.peopleCode, name: (p && p.peopleName) || rec.peopleCode }
    })
)

/** 答题人是否在本活动名单中（peopleCode 命中 27 号关联记录；未匹配到身份时为 false） */
const inList = computed(() => {
  if (!currentPerson.value || !currentPerson.value.peopleCode) return false
  return memberRecords.value.some((m) => m.peopleCode === currentPerson.value.peopleCode)
})

onLoad((options) => {
  // 兼容三种进入方式（与 checkin 页 parseToken 同一套约定，参数名换成活动编码）：
  // 1) 扫普通链接二维码（公众平台规则）：原始链接 encodeURIComponent 后放在 options.q
  // 2) 扫小程序码：scene 参数（activityCode 或 activityCode=xxx 形式）
  // 3) 开发调试 / 页面直跳：activityCode 直接挂在 options 上
  activityCode.value = parseActivityCode(options)
  loadData()
})

/** 从启动参数中解析问卷活动编码 */
function parseActivityCode(options) {
  if (!options) return ''
  if (options.activityCode) return decodeURIComponent(options.activityCode)
  if (options.scene) {
    const scene = decodeURIComponent(options.scene)
    // scene 为「key=value」形式时取 value，裸编码原样返回
    const pair = scene.split('=')
    return pair.length === 2 ? pair[1] : scene
  }
  if (options.q) {
    try {
      const query = decodeURIComponent(options.q).split('?')[1] || ''
      for (const kv of query.split('&')) {
        const [k, v] = kv.split('=')
        if (k === 'activityCode') return decodeURIComponent(v || '')
      }
    } catch (e) {
      return ''
    }
  }
  return ''
}

/** 页面数据加载：openid → 并行拉题目 / 人员关联 / 答题人身份 */
async function loadData() {
  if (!activityCode.value) {
    error.value = '未识别到活动编码，请用问卷二维码重新扫码进入'
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    // 第一步：静默获取 openid（命中本地缓存零请求；失败返回空串不阻塞题目加载，答题人身份降级为未匹配）
    openid.value = await fetchOpenid()
    // 第二步：按活动编码并行拉题目（38 号）、人员关联记录（27 号）与全量人员池（15 号，拼姓名）；openid 有值时用 18 号定位答题人
    // 18 号查不到（openid 未在人员池注册）属预期情况，降级为 null 走「未匹配」提示，不算页面错误
    const tasks = [
      api.getProblemsByActivity(activityCode.value),
      api.getActivityMembers(activityCode.value),
      api.getPeopleList(),
      openid.value ? api.getPeopleByOpenid(openid.value).catch(() => null) : Promise.resolve(null)
    ]
    const [problems, records, pool, person] = await Promise.all(tasks)
    questions.value = problems || []
    memberRecords.value = records || []
    peoplePool.value = pool || []
    currentPerson.value = person || null
    initAnswers()
  } catch (e) {
    error.value = (e && (e.msg || e.message)) || '问卷信息加载失败，请退出后重新扫码进入'
  } finally {
    loading.value = false
  }
}

// ==================== 答题交互：名次下拉选择（同题内互斥） ====================

/** 初始化答卷结构：每题按 problemNum 建名次数组，空位为 '' */
function initAnswers() {
  const map = {}
  questions.value.forEach((q) => {
    map[q.id] = new Array(q.problemNum || 0).fill('')
  })
  answers.value = map
}

/** 当前名次已选的人员编码（空位返回 ''） */
function answerCode(q, idx) {
  return (answers.value[q.id] || [])[idx] || ''
}

/** 第 idx 个名次的可选项：剔除其他名次已选人员（同题互斥），保留本名次已选项以便回显 */
function optionsFor(q, idx) {
  const selected = answers.value[q.id] || []
  return memberOptions.value.filter((o) => {
    const i = selected.indexOf(o.peopleCode)
    return i === -1 || i === idx
  })
}

/** 名次已选人员的显示名（人员已删除时兜底员工编码） */
function answerLabel(q, idx) {
  const code = answerCode(q, idx)
  if (!code) return ''
  const o = memberOptions.value.find((m) => m.peopleCode === code)
  return o ? o.name : code
}

/** picker 当前选中项在可选项里的下标（picker :value 需要） */
function pickerIndex(q, idx) {
  const code = answerCode(q, idx)
  if (!code) return 0
  const i = optionsFor(q, idx).findIndex((o) => o.peopleCode === code)
  return i === -1 ? 0 : i
}

/** 下拉选择：按可选项数组把下标换算成人员编码，写入本名次（选人后自动从其他名次的选项里消失） */
function handlePick(q, idx, e) {
  const picked = optionsFor(q, idx)[Number(e.detail && e.detail.value)]
  if (!picked) return
  const list = answers.value[q.id] || (answers.value[q.id] = [])
  list.splice(idx, 1, picked.peopleCode)
}

/** 清除某名次已选人员（选错重选）：该名次回到待选态，人员自动回到其他名次的可选项 */
function handleClear(q, idx) {
  const list = answers.value[q.id] || (answers.value[q.id] = [])
  list.splice(idx, 1, '')
}

// ==================== 提交答卷（45 号：存 un_problem_people 表，每题一行） ====================

/** 提交前校验：答题人须在活动名单内；每题所有可填名次（可选人员已用完的名次除外）都要选完 */
function validateAnswers() {
  if (!currentPerson.value || !currentPerson.value.peopleCode || !inList.value) {
    return '未识别到答题人身份或不在本活动名单中，无法提交'
  }
  for (const q of questions.value) {
    const slots = q.problemNum || 0
    for (let idx = 0; idx < slots; idx++) {
      if (!answerCode(q, idx) && optionsFor(q, idx).length) {
        return `第 ${q.problemNo || idx + 1} 题「${q.problemName}」还有名次未选择`
      }
    }
  }
  return ''
}

/**
 * 提交答卷：每题一行调 45 号接口，ProblemAnswer 为该题全部名次答案（peopleCode）按「||」拼接（顺序即名次）
 * 多题逐条顺序提交；中途失败即中止（request 层已弹具体原因），已成功的行保留——后端幂等策略确认后再补防重
 */
async function handleSubmit() {
  if (submitting.value || submitted.value) return
  const invalid = validateAnswers()
  if (invalid) {
    submitError.value = invalid
    return
  }
  submitError.value = ''
  submitting.value = true
  const answerPeople = currentPerson.value.peopleCode
  let ok = 0 // 已成功提交的题数（多题逐条提交，中途失败即中止）
  try {
    for (const q of questions.value) {
      const problemAnswer = (answers.value[q.id] || []).filter(Boolean).join('||')
      await api.submitAnswer({
        activityCode:activityCode.value,
        problemCode: q.problemCode,
        answerPeople: answerPeople,
        problemAnswer: problemAnswer
      })
      ok++
    }
    submitted.value = true
    uni.showToast({ title: '提交成功', icon: 'success' })
    // 提交成功 → 跳投票结果页（redirectTo 替换当前页，防回退重复提交；携带 openId 供结果页定位身份并等待 WS 推送个人得票）
    setTimeout(() => {
      uni.redirectTo({ url: `/pages/result/index?openid=${encodeURIComponent(openid.value)}` })
    }, 600)
  } catch (e) {
    submitError.value =
      (ok > 0 ? `前 ${ok} 题已提交成功，后续题目未提交，请重试` : '') ||
      (e && (e.msg || e.message)) ||
      '提交失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <view class="problem">
    <!-- 加载态 -->
    <view v-if="loading" class="problem__tip">问卷加载中…</view>

    <!-- 错误态：链接无效 / 接口失败 -->
    <view v-else-if="error" class="problem__tip problem__tip--error">{{ error }}</view>

    <!-- 数据态 -->
    <view v-else class="problem__body">
      <view class="problem__meta">
        <text class="problem__code">活动编码：{{ activityCode }}</text>
        <text v-if="currentPerson && inList" class="problem__person">答题人：{{ currentPerson.peopleName }}</text>
        <text v-else-if="currentPerson" class="problem__person problem__person--warn">你不在本活动名单中，暂不能提交答卷</text>
        <text v-else class="problem__person problem__person--warn">未识别到答题人身份</text>
      </view>

      <view v-if="!questions.length" class="problem__tip">该活动暂未配置题目</view>
      <view v-else class="problem__list">
        <view v-for="q in questions" :key="q.id" class="problem__item">
          <view class="problem__title">{{ q.problemNo }}. {{ q.problemName }}</view>
          <!-- problemNum = 答案数量：每个名次一个人员下拉（picker）；同题内互斥——已选人员从其他名次的选项里剔除，本名次保留以便回显；选项不含答题人自己 -->
          <view class="problem__opts">
            <template v-for="(n, idx) in q.problemNum || 0" :key="q.id + '-' + idx">
              <!-- 有可选人员：picker 选择；已选时右侧悬浮清除按钮，选错可清掉重选（按钮是 picker 的兄弟节点，点击不会误触选择器） -->
              <view v-if="optionsFor(q, idx).length" class="problem__opt-wrap">
                <picker
                  mode="selector"
                  :range="optionsFor(q, idx).map((o) => o.name)"
                  :value="pickerIndex(q, idx)"
                  @change="(e) => handlePick(q, idx, e)"
                >
                  <view class="problem__opt" :class="answerCode(q, idx) ? 'problem__opt--filled' : 'problem__opt--placeholder'">
                    {{ answerCode(q, idx) ? `排名第 ${n} 位：${answerLabel(q, idx)}` : `请选择排名第 ${n} 位的人员` }}
                  </view>
                </picker>
                <view v-if="answerCode(q, idx)" class="problem__opt-clear" @click="handleClear(q, idx)">×</view>
              </view>
              <!-- 名次数超过活动人数时，剩余名次无可选人员，渲染禁用态占位 -->
              <view v-else class="problem__opt problem__opt--disabled">排名第 {{ n }} 位（可选人员已用完）</view>
            </template>
          </view>
        </view>

        <!-- 提交答卷：每题一行存 un_problem_people（ProblemCode / AnswerPeople / ProblemAnswer）；全部可填名次选完才可提交 -->
        <view class="problem__footer">
          <button
            class="problem__submit"
            :loading="submitting"
            :disabled="submitting || submitted || !inList"
            @click="handleSubmit"
          >
            {{ submitted ? '已提交' : '提交答卷' }}
          </button>
          <text v-if="submitError" class="problem__submit-error">{{ submitError }}</text>
          <text v-else-if="submitted" class="problem__submit-ok">答卷已提交，感谢参与</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.problem {
  min-height: 100vh;
  padding: 32rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__tip {
    padding: 120rpx 0;
    font-size: 28rpx;
    color: #999999;
    text-align: center;

    &--error {
      color: #f56c6c;
    }
  }

  &__meta {
    padding: 24rpx;
    background-color: #ffffff;
    border-radius: 12rpx;
    display: flex;
    flex-direction: column;
    gap: 8rpx;
  }

  &__code {
    font-size: 24rpx;
    color: #909399;
  }

  &__person {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;

    &--warn {
      color: #e6a23c;
      font-size: 26rpx;
      font-weight: 400;
    }
  }

  &__list {
    margin-top: 24rpx;
    display: flex;
    flex-direction: column;
    gap: 24rpx;
  }

  &__item {
    padding: 24rpx;
    background-color: #ffffff;
    border-radius: 12rpx;
  }

  &__title {
    font-size: 30rpx;
    color: #303133;
    line-height: 1.5;
  }

  &__opts {
    margin-top: 16rpx;
    display: flex;
    flex-direction: column;
    gap: 12rpx;
  }

  &__opt {
    padding: 16rpx 24rpx;
    border: 1rpx solid #dcdfe6;
    border-radius: 8rpx;
    font-size: 26rpx;
    color: #606266;

    &--placeholder {
      color: #c0c4cc;
    }

    /* 已选态右侧给清除按钮让位，避免人名被盖住 */
    &--filled {
      padding-right: 76rpx;
      color: #303133;
      border-color: #3392ff;
      background-color: rgba(51, 146, 255, 0.06);
    }

    &--disabled {
      color: #c0c4cc;
      background-color: #fafafa;
    }
  }

  &__opt-wrap {
    position: relative;
  }

  &__opt-clear {
    position: absolute;
    top: 50%;
    right: 16rpx;
    width: 44rpx;
    height: 44rpx;
    transform: translateY(-50%);
    border-radius: 50%;
    background-color: #c0c4cc;
    color: #ffffff;
    font-size: 28rpx;
    line-height: 44rpx;
    text-align: center;
  }

  &__footer {
    margin-top: 40rpx;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16rpx;
  }

  &__submit {
    width: 100%;
    height: 88rpx;
    line-height: 88rpx;
    font-size: 32rpx;
    font-weight: 600;
    color: #ffffff;
    background-color: #3392ff;
    border-radius: 44rpx;

    &[disabled] {
      color: rgba(255, 255, 255, 0.6);
      background-color: rgba(51, 146, 255, 0.4);
    }

    &::after {
      border: none;
    }
  }

  &__submit-error {
    font-size: 24rpx;
    color: #f56c6c;
    text-align: center;
  }

  &__submit-ok {
    font-size: 24rpx;
    color: #67c23a;
  }
}
</style>
