import { getStorageSync, setStorageSync, removeStorageSync } from './storage'

const TOKEN_KEY = 'token'
const USER_INFO_KEY = 'userInfo'
const OPENID_KEY = 'openid'

export function getToken() {
  return getStorageSync(TOKEN_KEY, '')
}

export function setToken(token) {
  setStorageSync(TOKEN_KEY, token)
}

export function removeToken() {
  removeStorageSync(TOKEN_KEY)
}

export function getUserInfo() {
  return getStorageSync(USER_INFO_KEY, null)
}

export function setUserInfo(userInfo) {
  setStorageSync(USER_INFO_KEY, userInfo)
}

export function removeUserInfo() {
  removeStorageSync(USER_INFO_KEY)
}

export function getOpenid() {
  return getStorageSync(OPENID_KEY, '')
}

export function setOpenid(openid) {
  setStorageSync(OPENID_KEY, openid)
}

export function removeOpenid() {
  removeStorageSync(OPENID_KEY)
}

export function isLoggedIn() {
  return !!getToken()
}

/**
 * 检查登录状态，未登录则跳转登录页
 * @param {boolean} redirect 是否需要回跳 true / false
 * @returns {boolean} 是否已登录
 */
export function checkLogin(redirect = true) {
  if (isLoggedIn()) {
    return true
  }
  uni.navigateTo({
    url: `/pages/login/index?redirect=${redirect}`,
  })
  return false
}

export default {
  getToken,
  setToken,
  removeToken,
  getUserInfo,
  setUserInfo,
  removeUserInfo,
  getOpenid,
  setOpenid,
  removeOpenid,
  isLoggedIn,
  checkLogin,
}
