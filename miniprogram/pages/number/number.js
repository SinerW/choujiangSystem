// 号码页（核心）：展示「我的号码」，实时响应服务器三种消息
//   ASSIGN       → 显示当前奖项名 + 我的号码（大号字体居中）
//   DRAW_START   → 进入待开状态（号码呼吸闪烁）
//   DRAW_RESULT  → 中奖：全屏高亮 + 振动 +「恭喜中奖」；未中：显示中奖号码 +「很遗憾未中奖」
const config = require('../../config/config')
const ws = require('../../utils/ws')

// 页面状态机 phase：idle 未分配 → assigned 已分配 → waiting 待开奖（呼吸动画） → result 已开奖
Page({
  data: {
    isMock: config.USE_MOCK,
    phase: 'idle',
    awardName: '',    // 当前奖项名
    myNumber: null,   // 我的号码（服务端 ASSIGN 点对点下发）
    winNumbers: [],   // 中奖号码列表
    isWinner: false   // 我是否中奖
  },

  onLoad() {
    // 消息处理器提为实例方法，便于 onUnload 成对取消订阅
    this.handleOpen = (data) => this.onWsOpen(data)
    this.handleAssign = (data) => this.onAssign(data)
    this.handleDrawStart = (data) => this.onDrawStart(data)
    this.handleDrawResult = (data) => this.onDrawResult(data)

    ws.on('_open', this.handleOpen)
    ws.on('ASSIGN', this.handleAssign)
    ws.on('DRAW_START', this.handleDrawStart)
    ws.on('DRAW_RESULT', this.handleDrawResult)

    ws.connect() // 幂等；未登录时会先跳回登录页
  },

  onUnload() {
    ws.off('_open', this.handleOpen)
    ws.off('ASSIGN', this.handleAssign)
    ws.off('DRAW_START', this.handleDrawStart)
    ws.off('DRAW_RESULT', this.handleDrawResult)
  },

  onShow() {
    // 未登录直接访问本页时踢回登录页
    if (!wx.getStorageSync('token')) {
      wx.reLaunch({ url: '/pages/login/login' })
    }
  },

  // ==================== 消息处理 ====================

  onWsOpen(data) {
    // 连接就绪（真实连接或模拟模式），可在此刷新当前轮次状态
    // 业务占位，后续在此扩展：断线重连后调 REST 拉取当前轮次/我的号码，避免漏消息
  },

  onAssign(data) {
    // ASSIGN：显示当前奖项名 + 我的号码
    this.setData({
      phase: 'assigned',
      awardName: (data && data.awardName) || '未知奖项',
      myNumber: data && data.number != null ? data.number : this.data.myNumber
    })
  },

  onDrawStart(data) {
    // DRAW_START：进入待开状态（呼吸闪烁动画由 waiting 态样式驱动）
    if (data && data.awardName) this.setData({ awardName: data.awardName })
    this.setData({ phase: 'waiting' })
  },

  onDrawResult(data) {
    // DRAW_RESULT：判断自己是否中奖
    const winNumbers = ((data && data.winners) || []).map((w) => w.number)
    const myNumber = this.data.myNumber
    const isWinner = myNumber != null && winNumbers.indexOf(myNumber) > -1
    this.setData({
      phase: 'result',
      winNumbers: winNumbers,
      isWinner: isWinner,
      awardName: (data && data.awardName) || this.data.awardName
    })
    if (isWinner) {
      wx.vibrateLong({})
      wx.showToast({ title: '🎉 恭喜中奖', icon: 'none', duration: 3000 })
    }
  },

  // ==================== 演示控制（仅 mock 模式显示） ====================
  // 模拟服务器推送，验证页面各状态；联调后端后这些按钮不再出现

  handleMockAssign() {
    ws.mockEmit('ASSIGN', {
      awardId: 1,
      awardName: '一等奖（演示）',
      number: Math.floor(Math.random() * 90) + 10,
      assignedCount: 20
    })
  },

  handleMockStart() {
    ws.mockEmit('DRAW_START', {
      awardId: 1,
      awardName: this.data.awardName || '一等奖（演示）'
    })
  },

  handleMockResult() {
    // 30% 概率让自己中奖，方便演示「中奖/未中奖」两种结果
    const winNumbers = []
    if (this.data.myNumber != null && Math.random() < 0.3) {
      winNumbers.push(this.data.myNumber)
    }
    while (winNumbers.length < 2) {
      const n = Math.floor(Math.random() * 90) + 10
      if (n !== this.data.myNumber && winNumbers.indexOf(n) === -1) winNumbers.push(n)
    }
    ws.mockEmit('DRAW_RESULT', {
      awardId: 1,
      awardName: this.data.awardName || '一等奖（演示）',
      winners: winNumbers.map((n) => ({ number: n, name: '用户' + n }))
    })
  },

  handleReset() {
    this.setData({
      phase: 'idle',
      awardName: '',
      myNumber: null,
      winNumbers: [],
      isWinner: false
    })
  }
})
