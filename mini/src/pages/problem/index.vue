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
const loading = ref(true)
const error = ref('')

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
    // 第二步：按活动编码并行拉题目（38 号）与人员关联记录（27 号）；openid 有值时用 18 号定位答题人
    // 18 号查不到（openid 未在人员池注册）属预期情况，降级为 null 走「未匹配」提示，不算页面错误
    const tasks = [
      api.getProblemsByActivity(activityCode.value),
      api.getActivityMembers(activityCode.value),
      openid.value ? api.getPeopleByOpenid(openid.value).catch(() => null) : Promise.resolve(null)
    ]
    const [problems, records, person] = await Promise.all(tasks)
    questions.value = problems || []
    memberRecords.value = records || []
    currentPerson.value = person || null
  } catch (e) {
    error.value = (e && (e.msg || e.message)) || '问卷信息加载失败，请退出后重新扫码进入'
  } finally {
    loading.value = false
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
          <!-- problemNum = 答案数量：答题端按它渲染选项；选项文案与提交契约（答卷接口）定稿后在此补充答题交互 -->
          <view class="problem__opts">
            <view v-for="n in q.problemNum || 0" :key="n" class="problem__opt">选项 {{ n }}</view>
          </view>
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
  }
}
</style>
