<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'

// 功能导航页：进页自检（48 号）发现已签到的人员由 checkin 页 redirectTo 进入，
// 提供 问卷 / 签到 两个入口栏；身份参数由 checkin 页携带（后续页面处理待需求确认）
const openid = ref('')
const peopleCode = ref('')

onLoad((options) => {
  openid.value = decodeURIComponent(options.openid || '')
  peopleCode.value = decodeURIComponent(options.peopleCode || '')
})

// ⚠️ 业务占位：两个入口的落地处理待需求确认后补充（跳问卷需活动编码，来源/传参待定）
function handleQuestion() {
  uni.showToast({ title: '问卷入口待实现', icon: 'none' })
}

function handleCheckin() {
  uni.showToast({ title: '签到入口待实现', icon: 'none' })
}
</script>

<template>
  <view class="nav">
    <view class="nav__title">请选择服务</view>

    <view class="nav__opts">
      <!-- 问卷入口栏 -->
      <view class="nav__opt" @click="handleQuestion">
        <text class="nav__opt-icon nav__opt-icon--question">📝</text>
        <view class="nav__opt-body">
          <text class="nav__opt-name">问卷</text>
          <text class="nav__opt-desc">参与投票，选出你心中的最佳人选</text>
        </view>
        <text class="nav__opt-arrow">›</text>
      </view>

      <!-- 签到入口栏 -->
      <view class="nav__opt" @click="handleCheckin">
        <text class="nav__opt-icon nav__opt-icon--checkin">✅</text>
        <view class="nav__opt-body">
          <text class="nav__opt-name">签到</text>
          <text class="nav__opt-desc">扫码签到，确认到场</text>
        </view>
        <text class="nav__opt-arrow">›</text>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.nav {
  min-height: 100vh;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  background-color: #f7f7f7;

  &__title {
    margin: 24rpx 0 32rpx;
    font-size: 34rpx;
    font-weight: 600;
    color: #303133;
  }

  &__opts {
    display: flex;
    flex-direction: column;
    gap: 24rpx;
  }

  &__opt {
    display: flex;
    align-items: center;
    gap: 24rpx;
    padding: 32rpx;
    background-color: #ffffff;
    border-radius: 16rpx;
    box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.04);
  }

  &__opt-icon {
    flex-shrink: 0;
    width: 88rpx;
    height: 88rpx;
    line-height: 88rpx;
    border-radius: 50%;
    font-size: 40rpx;
    text-align: center;

    &--question {
      background-color: rgba(51, 146, 255, 0.1);
    }

    &--checkin {
      background-color: rgba(103, 194, 58, 0.12);
    }
  }

  &__opt-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8rpx;
  }

  &__opt-name {
    font-size: 30rpx;
    font-weight: 600;
    color: #303133;
  }

  &__opt-desc {
    font-size: 24rpx;
    color: #999999;
  }

  &__opt-arrow {
    font-size: 44rpx;
    color: #c0c4cc;
  }
}
</style>
