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
  // 49 号：按 openId 查人员在当前普通活动（activityType=0，后端取最新一条）是否已签到（⚠️ 待后端开发，NEED_API.md 49 号）：
  // nav 功能导航页进页自检用——手上只有登录态 openid 没有 token（48 号要扫码 token，本页没有）；
  // 已签到留守导航页，未签到自动转签到页；silent：自检失败由页面降级处理，不弹错
  checkSignByOpenid: (openid = '') =>
    http.post('api/admin/unActivityPeople/checkSignByOpenid', { openid }, { silent: true }),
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
  // 53 号：单人统计——某员工在本题各名次的得票数（NEED_API.md 53 号，UnActivityProblemApi.md 接口 11）：
  // votes 数组下标 0 = 第一名，没得过票的名次返回 0（不在名单/未作答/未统计也全 0，不报错）。
  // 常规路径订阅 WS PROBLEM_RESULT（题目关闭统计后按人定向推送），本接口作离线兜底——错过推送重进问卷页时主动拉一次；silent：失败不打扰
  getMyVotes: (problemCode, peopleCode) =>
    http.post('api/admin/unProblemPeople/count/people', { problemCode, peopleCode }, { silent: true }),
  // UnPrizePeopleApi 1 号：凭 openid 查本人参与票号（2026-12-21 契约升级：联表返回 UnPrizePeopleDetail，
  // 行自带 prizeName/prizeNum/prizeEnable（false=奖品已开奖），前端无需再按奖品编码反查名称）。
  // 后端只返回 enable=true 且自己未中奖的行——已中奖行不返回（中奖信息走 WS PRIZE_WIN，前端落 storage
  // 回放，见 utils/winRecord.js）；prizeEnable=false 的行即「已开奖未中奖」，由抽奖记录页展示。
  // prizeNumber 为「12||5||33」|| 拼接串需 split；未分配返回 [] 不算错误；openid 是小写字段名；
  // 推送为主（WS PRIZE_ASSIGN）、本接口兜底——管理端重复构建会重置票号，每次进票号页都要重拉，前端勿缓存
  getMyPrizeNumbers: (openid) =>
    http.post('api/admin/unPrizePeople/my', { openid }, { silent: true }),
  // UnPrizePeopleApi 2 号：凭 openid 查本人参与记录（/my/history，与 /my 互补的历史侧；2026-12-22 由 /my/win 改名扩展）：
  // 掉线错过 WS PRIZE_WIN 的 REST 兜底——返回已定局的行混排（按最近动态倒序），前端按字段自辨：
  // 中奖行（winNumber 非 null，winRound=第几轮中的，同奖项多轮是多行）+ 已开奖未中奖行（winNumber=null 且 prizeEnable=false）；
  // 行带 prizeName/prizeNum（剩余份数）/prizeEnable；与 /my 互斥不重叠；没记录返回 [] 不算错误；
  // openid 是小写字段名；推送为主（WS PRIZE_WIN）、本接口兜底，每次进记录页重拉勿缓存（管理端重建会清历史）
  getMyHistoryRecords: (openid) =>
    http.post('api/admin/unPrizePeople/my/history', { openid }, { silent: true }),
  // 按活动编码查活动详情（票号/记录页反查 activityName 展示用；联表行已自带 prizeName 无需反查奖品；silent 失败展示编码兜底）
  getActivityByCode: (activityCode) =>
    http.post(`api/admin/activity/code/${activityCode}`, {}, { silent: true }),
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
