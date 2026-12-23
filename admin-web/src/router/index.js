import { createRouter, createWebHistory } from 'vue-router'

// 管理端页面：登录页、首页（模块导航）、控制台页、员工管理页、奖品管理页、活动管理页、问卷配置页
const routes = [
  { path: '/', redirect: '/home' },
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/login.vue')
  },
  {
    path: '/home',
    name: 'Home',
    component: () => import('../views/home.vue'),
    meta: { requiresAuth: true, title: '首页' }
  },
  {
    path: '/console',
    name: 'Console',
    component: () => import('../views/lottery/console.vue'),
    meta: { requiresAuth: true, title: '抽奖配置' }
  },
  {
    path: '/people',
    name: 'People',
    component: () => import('../views/people/people.vue'),
    meta: { requiresAuth: true, title: '人员管理' }
  },
  {
    path: '/people/sign',
    name: 'PeopleSign',
    component: () => import('../views/people/peopleSign.vue'),
    meta: { requiresAuth: true, title: '人员签到配置' }
  },
  {
    // 签到二维码独立页：仅从首页卡片以浏览器新标签页打开，不在左侧菜单；bare 跳过布局（无侧边栏/头部）
    path: '/people/sign/qr',
    name: 'PeopleSignQr',
    component: () => import('../views/people/peopleSignQr.vue'),
    meta: { requiresAuth: true, title: '签到二维码', bare: true }
  },
  {
    // 年会抽奖（双色球摇号）独立页：仅从首页卡片以浏览器新标签页打开，不在左侧菜单；bare 跳过布局
    path: '/lottery/double-ball',
    name: 'DoubleBall',
    component: () => import('../views/lottery/doubleBall.vue'),
    meta: { requiresAuth: true, title: '年会抽奖', bare: true }
  },
  {
    // 年会抽奖（老虎机）独立页：仅从首页卡片以浏览器新标签页打开，不在左侧菜单；bare 跳过布局
    path: '/lottery/slot-machine',
    name: 'SlotMachinePage',
    component: () => import('../views/lottery/slotMachine.vue'),
    meta: { requiresAuth: true, title: '老虎机抽奖', bare: true }
  },
  {
    path: '/prize',
    name: 'Prize',
    component: () => import('../views/prize/index.vue'),
    meta: { requiresAuth: true, title: '奖品管理' }
  },
  {
    path: '/activity',
    name: 'Activity',
    component: () => import('../views/activity/index.vue'),
    meta: { requiresAuth: true, title: '活动管理' }
  },
  {
    path: '/activity/question',
    name: 'QuestionIndex',
    component: () => import('../views/activity/questionIndex.vue'),
    meta: { requiresAuth: true, title: '问卷配置' }
  },
  {
    // 问卷二维码独立页：仅从首页卡片以浏览器新标签页打开，不在左侧菜单；bare 跳过布局（无侧边栏/头部）
    path: '/activity/question/qr',
    name: 'QuestionQr',
    component: () => import('../views/activity/questionQr.vue'),
    meta: { requiresAuth: true, title: '问卷二维码', bare: true }
  }
  // 业务占位，后续在此扩展：如「历史开奖记录」等页面
]

const router = createRouter({
  // history 模式须感知部署子路径（vite.config.js base=/lottery/）：
  // 匹配时自动剥离前缀，/lottery/login 直达/刷新才不 404；router.resolve(...).href 也随之自动带前缀
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

// 简易路由守卫：未登录（无 token）一律跳回登录页
router.beforeEach((to) => {
  if (to.meta.requiresAuth && !sessionStorage.getItem('token')) {
    return '/login'
  }
})

export default router
