import { createRouter, createWebHistory } from 'vue-router'

// 管理端页面：登录页、控制台页、员工管理页
const routes = [
  { path: '/', redirect: '/console' },
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/Login.vue')
  },
  {
    path: '/console',
    name: 'Console',
    component: () => import('../views/Console.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/people',
    name: 'People',
    component: () => import('../views/People.vue'),
    meta: { requiresAuth: true }
  }
  // 业务占位，后续在此扩展：如「历史开奖记录」等页面
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

// 简易路由守卫：未登录（无 token）一律跳回登录页
router.beforeEach((to) => {
  if (to.meta.requiresAuth && !sessionStorage.getItem('token')) {
    return '/login'
  }
})

export default router
