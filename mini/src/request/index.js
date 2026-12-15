/**
 * 请求封装（基于 uni.request）
 * 约定后端返回结构：{ code: number, message: string, data: any }，code === 0 为成功
 * 兼容说明：人员/活动等管理端接口错误字段名为 msg（见 NEED_API.md 全局约定），失败提示按 message || msg 兜底
 */
import { getToken } from '@/utils/auth'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || ''
const TIMEOUT = Number(import.meta.env.VITE_API_TIMEOUT) || 30000

function buildHeader(header) {
  const token = getToken()
  return {
    'Content-Type': 'application/json;charset=UTF-8',
    ...(token ? { Authorization: token } : {}),
    ...header,
  }
}

function showToast(title, icon = 'none') {
  uni.showToast({ title, icon, duration: 2000, mask: false })
}

/**
 * 发起请求
 * @param {object} options
 * @param {string} options.url 接口地址（相对路径会拼接 BASE_URL）
 * @param {string} options.method 请求方法 GET/POST/PUT/DELETE
 * @param {object} options.data 请求参数
 * @param {object} options.header 额外请求头（会自动携带 token）
 * @param {number} options.timeout 超时时间
 * @param {boolean} options.loading 是否展示 loading
 * @param {string} options.loadingText loading 文案
 * @param {boolean} options.silent 静默模式：失败不弹 toast
 * @returns {Promise<any>} 成功时 resolve 后端 data 字段
 */
export function request(options) {
  const {
    url,
    method = 'GET',
    data = {},
    header = {},
    timeout = TIMEOUT,
    loading = false,
    loadingText = '加载中',
    silent = false,
  } = options

  const fullUrl = /^https?:\/\//.test(url) ? url : BASE_URL + url

  if (loading) {
    uni.showLoading({ title: loadingText, mask: true })
  }

  return new Promise((resolve, reject) => {
    uni.request({
      url: fullUrl,
      method,
      data,
      header: buildHeader(header),
      timeout,
      success: (res) => {
        const statusCode = res.statusCode
        if (statusCode === 200) {
          const body = res.data || {}
          if (body.code === 0) {
            resolve(body.data)
          } else {
            if (!silent) showToast(body.message || body.msg || '请求失败')
            reject(body)
          }
        } else if (statusCode === 401) {
          // 登录态失效，清除 token
          uni.removeStorageSync('token')
          if (!silent) showToast('登录已过期，请重新登录')
          reject({ code: statusCode })
        } else {
          if (!silent) showToast(`网络异常（${statusCode}）`)
          reject({ code: statusCode })
        }
      },
      fail: (err) => {
        if (!silent) showToast('网络连接失败，请稍后重试')
        reject(err)
      },
      complete: () => {
        if (loading) uni.hideLoading()
      },
    })
  })
}

export const http = {
  get: (url, data = {}, options = {}) => request({ url, method: 'GET', data, ...options }),
  post: (url, data = {}, options = {}) => request({ url, method: 'POST', data, ...options }),
  put: (url, data = {}, options = {}) => request({ url, method: 'PUT', data, ...options }),
  delete: (url, data = {}, options = {}) => request({ url, method: 'DELETE', data, ...options }),
}

export default request
