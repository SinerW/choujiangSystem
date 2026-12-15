<template>
  <view class="home">
    <view class="home__header">
      <text class="home__title">uni-app v3 纯净模板</text>
      <text class="home__subtitle">Vue 3 + Vite + Pinia · 无 UI 组件库</text>
    </view>

    <view class="card">
      <view class="card__title">运行环境</view>
      <view class="row">
        <text class="row__label">编译模式</text>
        <text class="row__value">{{ envMode }}</text>
      </view>
      <view class="row">
        <text class="row__label">API 地址</text>
        <text class="row__value row__value--ellipsis">{{ apiBaseUrl || '未配置' }}</text>
      </view>
      <view class="row">
        <text class="row__label">状态栏高度</text>
        <text class="row__value">{{ appStore.statusBarHeight }}px</text>
      </view>
      <view class="row">
        <text class="row__label">设备平台</text>
        <text class="row__value">{{ appStore.platform || '未知' }}</text>
      </view>
    </view>

    <view class="card">
      <view class="card__title">状态管理（Pinia）</view>
      <view class="row">
        <text class="row__label">登录状态</text>
        <text class="row__value">{{ userStore.isLoggedIn ? '已登录' : '未登录' }}</text>
      </view>
      <view class="row">
        <text class="row__label">模拟数据</text>
        <text class="row__value">{{ mockData }}</text>
      </view>
    </view>

    <view class="card">
      <view class="card__title">功能演示</view>
      <button class="btn" @click="handleRequest">发起请求（request 封装）</button>
      <button class="btn btn--ghost" @click="handleStorage">本地存储读写</button>
      <button class="btn btn--ghost" @click="goDetail">跳转分包页面</button>
      <view class="hint">
        <text>请求示例默认指向占位地址，请在 src/api/index.js 与 .env.* 中替换为真实接口</text>
      </view>
    </view>

    <no-data v-if="showEmpty" text="这里是空状态组件示例" />
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useUserStore } from '@/store/modules/user'
import { useAppStore } from '@/store/modules/app'
import { setStorageSync, getStorageSync, removeStorageSync } from '@/utils/storage'
import api from '@/api'

const userStore = useUserStore()
const appStore = useAppStore()

const envMode = import.meta.env.MODE
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL
const mockData = ref('')
const showEmpty = ref(true)

onLoad(() => {
  console.log('首页 onLoad')
})

function handleRequest() {
  api
    .getUserInfo()
    .then((data) => {
      mockData.value = JSON.stringify(data)
      uni.showToast({ title: '请求成功', icon: 'success' })
    })
    .catch((err) => {
      console.log('请求失败（占位接口属预期行为）', err)
    })
}

function handleStorage() {
  const key = 'demo-key'
  setStorageSync(key, { time: Date.now() })
  const value = getStorageSync(key)
  removeStorageSync(key)
  uni.showModal({
    title: '存储读写演示',
    content: `写入后立即读取成功：${JSON.stringify(value)}，随后已清除`,
    showCancel: false,
  })
}

function goDetail() {
  uni.navigateTo({
    url: '/pkg-example/pages/detail/index?id=1&from=home',
  })
}
</script>

<style lang="scss" scoped>
.home {
  min-height: 100vh;
  padding: 24rpx;
  box-sizing: border-box;

  &__header {
    padding: 40rpx 24rpx;
    text-align: center;
  }

  &__title {
    display: block;
    font-size: 40rpx;
    font-weight: 600;
    color: #111111;
  }

  &__subtitle {
    display: block;
    margin-top: 12rpx;
    font-size: 24rpx;
    color: #999999;
  }
}

.card {
  margin-bottom: 24rpx;
  padding: 24rpx;
  background-color: #ffffff;
  border-radius: 16rpx;

  &__title {
    margin-bottom: 16rpx;
    font-size: 30rpx;
    font-weight: 600;
    color: #333333;
  }
}

.row {
  display: flex;
  justify-content: space-between;
  padding: 12rpx 0;
  font-size: 26rpx;

  &__label {
    color: #999999;
  }

  &__value {
    max-width: 60%;
    color: #333333;

    &--ellipsis {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }
}

.btn {
  margin-top: 16rpx;
  height: 80rpx;
  line-height: 80rpx;
  font-size: 28rpx;
  color: #ffffff;
  background-color: #3392ff;
  border-radius: 12rpx;

  &--ghost {
    color: #3392ff;
    background-color: rgba(51, 146, 255, 0.08);
  }

  &::after {
    border: none;
  }
}

.hint {
  margin-top: 20rpx;

  text {
    font-size: 22rpx;
    color: #bbbbbb;
    line-height: 1.6;
  }
}
</style>
