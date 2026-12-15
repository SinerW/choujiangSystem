/**
 * 常用格式化工具
 */

/**
 * 日期格式化
 * @param {number|string|Date} date 日期
 * @param {string} type 日期分隔符
 * @param {string} timeType 时间分隔符
 * @returns {{date: string, time: string}}
 */
export function getDate(date, type = '-', timeType = ':') {
  const d = date ? new Date(date) : new Date()
  const fill = (n) => (n < 10 ? '0' + n : '' + n)
  return {
    date: `${d.getFullYear()}${type}${fill(d.getMonth() + 1)}${type}${fill(d.getDate())}`,
    time: `${fill(d.getHours())}${timeType}${fill(d.getMinutes())}${timeType}${fill(d.getSeconds())}`,
  }
}

/**
 * 手机号脱敏：138****8000
 */
export function hidePhone(value) {
  const phone = String(value || '')
  if (phone.length < 7) return phone
  return phone.slice(0, 3) + '****' + phone.slice(-4)
}

/**
 * 身份证脱敏：前4后4
 */
export function hideIdCard(value) {
  const card = String(value || '')
  if (card.length < 8) return card
  return card.slice(0, 4) + '**********' + card.slice(-4)
}

/**
 * 姓名脱敏：最后一个字替换为 *
 */
export function hideName(value) {
  const name = String(value || '').trim()
  if (!name) return ''
  if (name.length === 1) return '*'
  return name.slice(0, -1) + '*'
}

/**
 * 金额格式化（分转元，保留两位小数）
 */
export function formatMoney(amount, divide = 100) {
  const num = Number(amount) || 0
  return (num / divide).toFixed(2)
}
