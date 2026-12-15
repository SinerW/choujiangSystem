<template>
  <view class="detail">
    <view class="card">
      <view class="card__title">分包页面参数</view>
      <view class="row" v-for="(value, key) in query" :key="key">
        <text class="row__label">{{ key }}</text>
        <text class="row__value">{{ value }}</text>
      </view>
      <view v-if="!Object.keys(query).length" class="card__empty">未接收到参数</view>
    </view>

    <button class="btn btn--ghost" @click="goBack">返回首页</button>

    <no-data text="分包页面 · 纯净示例" />
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app'

const query = ref({})

onLoad((options) => {
  query.value = options || {}
})

onShareAppMessage(() => ({
  title: 'uni-app v3 纯净模板 · 分包页',
  path: '/pages/index/index',
}))

function goBack() {
  uni.reLaunch({ url: '/pages/index/index' })
}
</script>

<style lang="scss" scoped>
.detail {
  min-height: 100vh;
  padding: 24rpx;
  box-sizing: border-box;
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

  &__empty {
    padding: 16rpx 0;
    font-size: 26rpx;
    color: #999999;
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
    color: #333333;
  }
}

.btn {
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
</style>
