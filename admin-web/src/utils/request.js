import axios from 'axios'
import { ElMessage } from 'element-plus'

/**
 * axios 统一封装
 * - baseURL: /api（由 vite.config.js 代理转发到后端，见 vite.config.js）
 * - 请求拦截：自动携带 token（Authorization: Bearer xxx）
 * - 响应拦截：后端统一返回 { code, data }，code === 0 视为成功，
 *   成功时直接返回 data，失败时统一弹错并 reject（错误文案兼容 msg / message 两种字段名）
 */
const request = axios.create({
  baseURL: '/api',
  timeout: 10000
})

request.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

request.interceptors.response.use(
  (response) => {
    const res = response.data
    if (res.code !== 0) {
      // 业务失败：统一提示（人员管理后端返回字段名为 msg，这里做 msg/message 兼容）
      const msg = res.msg || res.message || '请求失败'
      ElMessage.error(msg)
      return Promise.reject(new Error(msg))
    }
    return res.data
  },
  (error) => {
    if (error.response && error.response.status === 401) {
      // 登录态失效：清 token 回登录页（子路径部署：BASE_URL=/lottery/，拼 login = /lottery/login）
      sessionStorage.removeItem('token')
      window.location.href = import.meta.env.BASE_URL + 'login'
    } else {
      ElMessage.error(error.message || '网络异常，请检查后端服务')
    }
    return Promise.reject(error)
  }
)

export default request
