// 投票页（业务占位骨架）
// 用途：创建参与抽奖人员名单和抽奖因子，具体业务后续在此扩展
const config = require('../../config/config')

Page({
  data: {
    isMock: config.USE_MOCK,
    // 业务占位：空数据结构，字段名仅为示意，按实际业务调整
    form: {
      title: '',   // 活动/投票标题（示意）
      names: ''    // 参与人员名单（每行一个，示意）
    },
    voteList: []   // 已创建的名单列表（示意）
  },

  // 业务占位，后续在此扩展：加载名单数据，对接 GET {BASE_URL}/vote/xxx
  loadData() {
    // TODO: 业务实现后替换
  },

  onTitleInput(e) {
    this.setData({ 'form.title': e.detail.value })
  },

  onNamesInput(e) {
    this.setData({ 'form.names': e.detail.value })
  },

  // 业务占位，后续在此扩展：提交创建名单/抽奖因子，对接 POST {BASE_URL}/vote/xxx
  handleSubmit() {
    if (!this.data.form.title || !this.data.form.names) {
      wx.showToast({ title: '标题和名单不能为空', icon: 'none' })
      return
    }
    wx.showToast({ title: '业务开发中（占位）', icon: 'none' })
  }
})
