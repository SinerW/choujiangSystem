/**
 * openid 获取（NEED_API.md 13 号 wx-login，返回体含 openid 字段）
 * 微信体系内前端拿不到 openid，链路：uni.login 换 code → 后端 code2Session → 返回 openid
 * 缓存策略：openid 对同一用户在同一小程序下恒定不变，命中缓存直接返回，未命中才走换取流程
 */
import { getOpenid, setOpenid, getToken, setToken } from './auth'
import api from '@/api'

/**
 * 静默获取 openid：优先读缓存，未缓存时 uni.login + wx-login 换取并缓存
 * 全程静默，任何一步失败返回 ''（不打断签到主流程，openid 是否必传由后端裁决）
 * @returns {Promise<string>} openid，失败为空串
 */
export async function fetchOpenid() {
  try {
    const cached = getOpenid()
    if (cached) return cached

    const loginRes = await new Promise((resolve, reject) => {
      uni.login({ provider: 'weixin', success: resolve, fail: reject })
    })
    const res = await api.wxLogin(loginRes.code)
    if (res && res.openid) {
      setOpenid(res.openid)
      return res.openid
    }
    return ''
  } catch (e) {
    return ''
  }
}

/**
 * 确保 WS 握手 token 可用（NEED_API.md 第 4 节：/ws?token=xxx，token 即 13 号 wx-login 返回体里的 token）
 * 已缓存直接复用；未缓存（如只缓存过 openid 的老用户）重新 uni.login 换取一次（openid 恒定不变，重取只为拿 token）
 * 失败返回 ''，由调用方降级（连不上 WS 时页面展示重试入口）
 * @returns {Promise<string>} token，失败为空串
 */
export async function fetchWsToken() {
  try {
    const cached = getToken()
    if (cached) return cached

    const loginRes = await new Promise((resolve, reject) => {
      uni.login({ provider: 'weixin', success: resolve, fail: reject })
    })
    const res = await api.wxLogin(loginRes.code)
    if (res && res.openid) {
      setOpenid(res.openid)
      if (res.token) setToken(res.token)
    }
    return (res && res.token) || ''
  } catch (e) {
    return ''
  }
}
