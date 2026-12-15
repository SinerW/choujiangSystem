<template>
  <view class="no-data">
    <view class="no-data__box">
      <view class="no-data__line no-data__line--1"></view>
      <view class="no-data__line no-data__line--2"></view>
      <view class="no-data__line no-data__line--3"></view>
    </view>
    <text class="no-data__text">{{ text }}</text>
  </view>
</template>

<script setup>
defineProps({
  text: {
    type: String,
    default: '暂无数据',
  },
})
</script>

<style lang="scss" scoped>
.no-data {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 80rpx 0;

  &__box {
    position: relative;
    width: 120rpx;
    height: 90rpx;
    border: 4rpx solid #d8d8d8;
    border-radius: 8rpx;
    box-sizing: border-box;
  }

  &__line {
    position: absolute;
    left: 20rpx;
    height: 6rpx;
    border-radius: 3rpx;
    background-color: #e5e5e5;

    &--1 {
      top: 20rpx;
      width: 60rpx;
    }

    &--2 {
      top: 42rpx;
      width: 44rpx;
    }

    &--3 {
      top: 64rpx;
      width: 52rpx;
    }
  }

  &__text {
    margin-top: 24rpx;
    font-size: 26rpx;
    color: #999999;
  }
}
</style>
