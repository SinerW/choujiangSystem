// 签到页：员工扫管理端出示的二维码进入（链接 /checkin?activityCode=xx&peopleCode=xx&token=xx）
// 流程：先授权（wx.login 换 openId）→ 展示欢迎标题与签到按钮 → 点击签到调后端接口
const config = require('../../config/config')

Page({
  data: {
    // 二维码携带的签到参数
    activityCode: '',
    peopleCode: '',
    qrToken: '',
    openId: '',
    authorizing: true, // 授权换取 openId 中
    canSign: false, // 授权完成且二维码参数齐全后才可签到
    signing: false,
    signed: false, // 签到成功（按钮置灰，展示成功文案）
    stateTip: '',
    signMsg: '',
    isMock: config.USE_MOCK
  },

  onLoad(options) {
    // 扫普通链接二维码进入：原始链接经 encodeURIComponent 后放在 options.q；
    // 开发者工具调试 / 页面直跳：参数直接挂在 options 上。两种来源统一解析
    let params = options || {}
    if (params.q) {
      try {
        const query = decodeURIComponent(params.q).split('?')[1] || ''
        params = {}
        query.split('&').forEach((kv) => {
          const [k, v] = kv.split('=')
          if (k) params[k] = decodeURIComponent(v || '')
        })
      } catch (e) { /* 解析失败按无参处理，走下方参数缺失提示 */ }
    }
    this.setData({
      activityCode: params.activityCode || '',
      peopleCode: params.peopleCode || '',
      qrToken: params.token || ''
    })
    this.authorize()
  },

  /** 授权拿扫码人 openId：本地缓存优先（openId 与用户+小程序绑定，可缓存），否则 wx.login 拿 code 换 */
  authorize() {
    const cached = wx.getStorageSync('openId')
    if (cached) {
      this.authDone(cached)
      return
    }
    wx.login({
      success: (res) => this.exchangeOpenId(res.code),
      fail: () => this.authFail('微信授权失败，请重新扫码进入')
    })
  },

  /**
   * 用 code 换 openId（见 NEED_API.md 13 号，data 需返回 openId）
   */
  exchangeOpenId(code) {
    if (config.USE_MOCK) {
      // ⚠️ 假数据：mock 授权，直接发本地假 openId（开发者工具演示用）
      setTimeout(() => this.authDone('mock-openid-' + Date.now()), 600)
      return
    }
    wx.request({
      url: config.BASE_URL + '/auth/wx-login',
      method: 'POST',
      data: { code },
      success: (res) => {
        const body = res.data || {}
        if (body.code === 0 && body.data && body.data.openId) {
          if (body.data.token) wx.setStorageSync('token', body.data.token)
          this.authDone(body.data.openId)
        } else {
          this.authFail(body.message || '授权失败，请重试')
        }
      },
      fail: () => this.authFail('请求失败，请检查后端地址')
    })
  },

  authDone(openId) {
    wx.setStorageSync('openId', openId)
    const { activityCode, peopleCode, qrToken } = this.data
    const ready = !!(openId && activityCode && peopleCode && qrToken)
    this.setData({
      openId,
      authorizing: false,
      canSign: ready,
      stateTip: ready ? '' : '二维码缺少签到参数，请重新扫码'
    })
  },

  authFail(msg) {
    this.setData({ authorizing: false, canSign: false, stateTip: msg })
  },

  /** 签到：活动编码 + 员工编码 + 扫码人 openId + 二维码 token 调后端（见 NEED_API.md 43 号） */
  handleSign() {
    if (this.data.signing || this.data.signed || !this.data.canSign) return
    this.setData({ signing: true, signMsg: '' })
    const { activityCode, peopleCode, qrToken, openId } = this.data
    if (config.USE_MOCK) {
      // ⚠️ 假数据：mock 签到，直接置成功（开发者工具演示用）
      setTimeout(() => this.signSuccess(), 600)
      return
    }
    wx.request({
      url: config.BASE_URL + '/admin/unActivityPeople/checkin',
      method: 'POST',
      data: { activityCode, peopleCode, openId, qrToken },
      success: (res) => {
        const body = res.data || {}
        if (body.code === 0) {
          this.signSuccess()
        } else {
          // 人员/活动接口错误字段名为 msg（见 NEED_API.md 全局约定），统一兼容
          this.setData({ signing: false, signMsg: body.msg || body.message || '签到失败' })
        }
      },
      fail: () => this.setData({ signing: false, signMsg: '请求失败，请检查后端地址' })
    })
  },

  signSuccess() {
    this.setData({ signing: false, signed: true, signMsg: '签到成功' })
    wx.showToast({ title: '签到成功', icon: 'success' })
  }
})
