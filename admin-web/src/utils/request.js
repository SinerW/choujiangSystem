import axios from 'axios'
import { ElMessage } from 'element-plus'

/**
 * axios 统一封装
 * - baseURL: /api（由 vite.config.js 代理转发到后端，见 vite.config.js）
 * - 请求拦截：自动携带 token（Authorization: Bearer xxx）
 * - 响应拦截：后端统一返回 { code, message, data }，code === 0 视为成功，
 *   成功时直接返回 data，失败时统一弹错并 reject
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
      // 业务失败：统一提示
      ElMessage.error(res.message || '请求失败')
      return Promise.reject(new Error(res.message || 'Error'))
    }
    return res.data
  },
  (error) => {
    if (error.response && error.response.status === 401) {
      // 登录态失效：清 token 回登录页
      sessionStorage.removeItem('token')
      window.location.href = '/login'
    } else {
      ElMessage.error(error.message || '网络异常，请检查后端服务')
    }
    return Promise.reject(error)
  }
)

export default request
