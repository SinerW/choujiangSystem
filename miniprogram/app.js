// 应用入口：全局登录态 + WebSocket 初始化
const ws = require('./utils/ws')

App({
  globalData: {
    // 业务占位，后续在此扩展：用户信息（昵称/头像等，登录接口返回后填充）
    userInfo: null
  },

  onLaunch() {
    // 此前登录过（本地有 token）则启动时直接建立 WebSocket
    // mock 模式下 connect() 为本地模拟，不发起真实连接
    if (wx.getStorageSync('token')) {
      ws.connect()
    }
  }
})
