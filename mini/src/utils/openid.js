/**
 * openid 获取（NEED_API.md 13 号 wx-login，返回体含 openid 字段）
 * 微信体系内前端拿不到 openid，链路：uni.login 换 code → 后端 code2Session → 返回 openid
 * 缓存策略：openid 对同一用户在同一小程序下恒定不变，命中缓存直接返回，未命中才走换取流程
 */
import { getOpenid, setOpenid } from './auth'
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
