import { defineStore } from 'pinia'

/**
 * 读取系统信息（新 API 优先，兼容旧 API）
 */
function readSystemInfo() {
  let windowInfo = {}
  let deviceInfo = {}
  // #ifdef MP-WEIXIN
  windowInfo = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync()
  deviceInfo = uni.getDeviceInfo ? uni.getDeviceInfo() : uni.getSystemInfoSync()
  // #endif
  // #ifndef MP-WEIXIN
  windowInfo = uni.getSystemInfoSync()
  deviceInfo = windowInfo
  // #endif
  return { windowInfo, deviceInfo }
}

/**
 * 系统信息 store：状态栏高度 / 安全区 / 平台等
 * 自定义导航栏场景常用于适配刘海屏与底部安全区
 */
export const useAppStore = defineStore('app', {
  state: () => {
    const { windowInfo, deviceInfo } = readSystemInfo()
    return {
      statusBarHeight: windowInfo.statusBarHeight || 0,
      windowWidth: windowInfo.windowWidth || 375,
      windowHeight: windowInfo.windowHeight || 667,
      safeAreaBottom: (windowInfo.safeArea && windowInfo.safeArea.bottom) || 0,
      platform: deviceInfo.platform || '',
    }
  },
  getters: {
    // 自定义导航栏总高度：状态栏 + 44px 导航内容
    customNavBarHeight: (state) => state.statusBarHeight + 44,
    // 底部安全区高度（iPhone X 及以上为 34px，其余为 0）
    safeAreaInsetsBottom() {
      const { windowHeight, safeAreaBottom } = this
      return windowHeight && safeAreaBottom ? windowHeight - safeAreaBottom : 0
    },
  },
  actions: {
    refreshSystemInfo() {
      const { windowInfo, deviceInfo } = readSystemInfo()
      this.statusBarHeight = windowInfo.statusBarHeight || 0
      this.windowWidth = windowInfo.windowWidth || 375
      this.windowHeight = windowInfo.windowHeight || 667
      this.safeAreaBottom = (windowInfo.safeArea && windowInfo.safeArea.bottom) || 0
      this.platform = deviceInfo.platform || ''
    },
  },
})
