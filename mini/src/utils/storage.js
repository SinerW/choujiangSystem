/**
 * 本地存储封装（同步）
 * 统一处理 undefined / 异常，保持与原 Vue2 项目一致的调用习惯
 */

/**
 * 设置本地存储
 * @param {string} key 存储的键名
 * @param {any} data 存储的数据
 */
export function setStorageSync(key, data) {
  try {
    if (data === undefined) {
      uni.setStorageSync(key, '')
      return
    }
    uni.setStorageSync(key, data)
  } catch (error) {
    console.error('setStorageSync error:', error)
  }
}

/**
 * 获取本地存储
 * @param {string} key 存储的键名
 * @param {any} defaultValue 默认值
 * @returns {any} 存储的数据
 */
export function getStorageSync(key, defaultValue = undefined) {
  try {
    const data = uni.getStorageSync(key)
    if (data === undefined || data === '' || data === null) {
      return defaultValue
    }
    return data
  } catch (error) {
    console.error('getStorageSync error:', error)
    return defaultValue
  }
}

/**
 * 移除本地存储
 * @param {string} key 存储的键名
 */
export function removeStorageSync(key) {
  try {
    uni.removeStorageSync(key)
  } catch (error) {
    console.error('removeStorageSync error:', error)
  }
}

export default {
  setStorageSync,
  getStorageSync,
  removeStorageSync,
}
