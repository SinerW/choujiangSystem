// 登录页：wx.login 拿 code 换 token（mock 模式下直接发本地假 token）
const config = require('../../config/config')
const ws = require('../../utils/ws')

Page({
  data: {
    loading: false,
    isMock: config.USE_MOCK
  },

  onLoad() {
    // 已登录（本地有 token）直接进入主页
    if (wx.getStorageSync('token')) {
      wx.switchTab({ url: '/pages/number/number' })
    }
  },

  /** 一键登录：先 wx.login 拿 code，再拿 code 换 token */
  handleLogin() {
    if (this.data.loading) return
    this.setData({ loading: true })
    wx.login({
      success: (res) => this.exchangeToken(res.code),
      fail: () => {
        this.setData({ loading: false })
        wx.showToast({ title: 'wx.login 失败', icon: 'none' })
      }
    })
  },

  /**
   * 用 code 换 token
   * 业务占位，后续在此扩展：真实环境 POST {BASE_URL}/auth/wx-login { code }
   * 后端返回 { code: 0, data: { token } }
   */
  exchangeToken(code) {
    if (config.USE_MOCK) {
      // ⚠️ 假数据：mock 登录，直接发本地 token（开发者工具演示用）
      setTimeout(() => this.loginSuccess('mock-token-' + Date.now()), 600)
      return
    }
    wx.request({
      url: config.BASE_URL + '/auth/wx-login',
      method: 'POST',
      data: { code },
      success: (res) => {
        const body = res.data || {}
        if (body.code === 0 && body.data && body.data.token) {
          this.loginSuccess(body.data.token)
        } else {
          this.setData({ loading: false })
          wx.showToast({ title: body.message || '登录失败', icon: 'none' })
        }
      },
      fail: () => {
        this.setData({ loading: false })
        wx.showToast({ title: '请求失败，请检查后端地址', icon: 'none' })
      }
    })
  },

  loginSuccess(token) {
    wx.setStorageSync('token', token)
    ws.connect() // 建立 WebSocket（mock 模式下为本地模拟）
    wx.switchTab({ url: '/pages/number/number' })
  }
})
