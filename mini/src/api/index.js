/**
 * 接口定义（示例，替换为实际后端接口）
 */
import { http } from '@/request'
import { getToken } from '@/utils/auth'

export default {
  // 示例：登录
  login: (data) => http.post('api/login', data, { loading: true, loadingText: '登录中' }),
  // 示例：获取用户信息
  getUserInfo: () => http.get('api/user/info', {}, { silent: true }),
  // 13 号：wx.login 的 code 换 openid（NEED_API.md 13 号；入参 code，openid 由后端调微信 code2Session 真实换取；silent：作为签到/问卷前置步骤，失败不打扰用户，由 openid.js 降级为空串）
  wxLogin: (code) =>
    http.post('api/wx/getOpenId', { code }, { silent: true }),
  // 扫码核销签到（NEED_API.md 44 号：token 一次性、核销即焚；后端校验无效/过期/已核销并返回 msg；openid 供后端绑定人员身份，获取失败传空串由后端裁决）
  signByToken: (token, openid = '') =>
    http.post('api/admin/unActivityPeople/sign/byToken', { token, openid }, { loading: true, loadingText: '签到中' }),
  // 48 号：查询人员在本活动是否已签到（⚠️ 待后端开发，NEED_API.md 48 号）：token（扫码得到，后端由此定位活动）+ openid；
  // 已签到时 checkin 页直接跳功能导航页，不展示「签到」按钮（避免重复核销报「该人员已签到」错）；silent：自检失败不打扰正常签到流程
  checkSign: (token, openid = '') =>
    http.post('api/admin/unActivityPeople/checkSign', { token, openid }, { silent: true }),
  // 38 号：按活动编码查题目列表（NEED_API.md 38 号；按 problemNo 升序，无题目返回 []；silent：页面级加载失败由页面自己渲染错误态，不重复弹 toast）
  getProblemsByActivity: (activityCode) =>
    http.post(`api/admin/unActivityProblem/activity/${activityCode}`, {}, { silent: true }),
  // 27 号：按活动编码查人员关联记录（NEED_API.md 27 号；无记录返回 []；记录只含 peopleCode，姓名/openId 不在记录上）
  getActivityMembers: (activityCode) =>
    http.post(`api/admin/unActivityPeople/activity/${activityCode}`, {}, { silent: true }),
  // 18 号：按 openId 查询人员（NEED_API.md 18 号，用途即「登录态换人员信息」）；比 15 号全量人员池轻，且不暴露他人 openId
  getPeopleByOpenid: (openid) =>
    http.post(`api/admin/people/openid/${openid}`, {}, { silent: true }),
  // 15 号：人员列表（NEED_API.md 15 号；type 走 URL query 可省略查全部；问卷答题页拼活动人员选项姓名用）
  getPeopleList: () => http.post('api/admin/people/list', {}, { silent: true }),
  // 45 号：提交问卷答卷（NEED_API.md 45 号；存 un_problem_people 表，每题一行：ProblemCode=问题编码 / AnswerPeople=答题人员工编码 / ProblemAnswer=名次答案按 || 拼接的字符串）
  submitAnswer: (data) => http.post('api/admin/unProblemPeople', data, { loading: true, loadingText: '提交中' }),
  // 示例：上传文件
  uploadFile: (filePath) => {
    return new Promise((resolve, reject) => {
      uni.uploadFile({
        url: (import.meta.env.VITE_API_BASE_URL || '') + 'api/upload',
        filePath,
        name: 'file',
        header: { Authorization: getToken() || '' },
        success: (res) => {
          try {
            const body = JSON.parse(res.data)
            body.code === 0 ? resolve(body.data) : reject(body)
          } catch (e) {
            reject(e)
          }
        },
        fail: reject,
      })
    })
  },
}
