<template>
  <view class="checkin">
    <button
      class="checkin__btn"
      :loading="signing"
      :disabled="signing || signed || !token"
      @click="handleSign"
    >
      签到
    </button>
    <text v-if="tip" class="checkin__tip" :class="{ 'checkin__tip--error': !!error }">{{ tip }}</text>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import api from '@/api'
import { fetchOpenid } from '@/utils/openid'

const token = ref('') // 扫码得到的签到 token（一次性、3 分钟有效、核销即焚）
const signing = ref(false)
const signed = ref(false)
const error = ref('')
const peopleCode = ref('')

const tip = computed(() => {
  if (signed.value) return '签到成功'
  if (error.value) return error.value
  if (!token.value) return '签到码无效，请重新扫码'
  return ''
})

onLoad((options) => {
  token.value = parseToken(options)
  checkAlreadySigned()
})

/** 进页自检（UnActivityPeopleApi 12 号 checkSign，2026-12-22 起只凭 openid 查、body 不再收 token）：
 *  已签到 → 跳功能导航页（携带 openId/peopleCode），本页不再展示「签到」按钮（避免重复核销报「该人员已签到」错）；
 *  未签到 / 查询失败 → 静默忽略，照常展示「签到」按钮（无 token 时本页本就无从核销，仍拦在自检前） */
async function checkAlreadySigned() {
  const openid = await fetchOpenid()
  if (!token.value || !openid) return
  try {
    const res = await api.checkSign(openid)
    if (res && res.signed) {
      peopleCode.value = res.peopleCode;
      toLink({ peopleCode: res.peopleCode || '', openId: openid })
    }
  } catch (e) { /* 自检失败不阻塞正常签到（http 已 silent，这里再兜底吞掉） */ }
}

/** 已签到跳转：进功能导航页（问卷 / 签到两个入口），redirectTo 替换当前页防止回退重复签到 */
function toLink(obj) {
  const peopleCode = obj.peopleCode
  const openId = obj.openId
  uni.redirectTo({
    url: `/pages/nav/index?openid=${encodeURIComponent(openId || '')}&peopleCode=${encodeURIComponent(peopleCode || '')}`
  })
}

/** 从启动参数中解析签到 token */
function parseToken(options) {
  if (!options) return ''
  if (options.token) return decodeURIComponent(options.token)
  if (options.scene) {
    const scene = decodeURIComponent(options.scene)
    // scene 为「key=value」形式时取 value，裸 token 原样返回
    const pair = scene.split('=')
    return pair.length === 2 ? pair[1] : scene
  }
  if (options.q) {
    try {
      const query = decodeURIComponent(options.q).split('?')[1] || ''
      for (const kv of query.split('&')) {
        const [k, v] = kv.split('=')
        if (k === 'token') return decodeURIComponent(v || '')
      }
    } catch (e) {
      return ''
    }
  }
  return ''
}

/** 核销签到：凭 token 调 /sign/byToken，附 openid 供后端绑定人员身份（成功后按钮置灰；token 无效/过期/已核销由后端报错，request 层统一弹错） */
async function handleSign() {
  if (signing.value || signed.value || !token.value) return
  signing.value = true
  error.value = ''
  try {
    const openid = await fetchOpenid()
    console.log("第一次获取openid"+openid)
    await api.signByToken(token.value, openid)
    signed.value = true
    uni.showToast({ title: '签到成功', icon: 'success' })
    toLink({ peopleCode: peopleCode.value || '', openId: openid })
  } catch (e) {
    error.value = (e && (e.msg || e.message)) || '签到失败，请重新扫码'
  } finally {
    signing.value = false
  }
}
</script>

<style lang="scss" scoped>
.checkin {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 0 120rpx;
  box-sizing: border-box;

  &__btn {
    width: 100%;
    height: 96rpx;
    line-height: 96rpx;
    font-size: 34rpx;
    font-weight: 600;
    color: #ffffff;
    background-color: #3392ff;
    border-radius: 48rpx;

    &[disabled] {
      color: rgba(255, 255, 255, 0.6);
      background-color: rgba(51, 146, 255, 0.4);
    }

    &::after {
      border: none;
    }
  }

  &__tip {
    margin-top: 32rpx;
    font-size: 26rpx;
    color: #999999;
    text-align: center;

    &--error {
      color: #f56c6c;
    }
  }
}
</style>
