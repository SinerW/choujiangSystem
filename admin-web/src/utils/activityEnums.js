/**
 * 活动相关枚举（活动管理 / 签到页 / 抽奖控制台共用）
 * 活动类型（activityType）：存数值编码，展示经 activityTypeLabel 转文案
 */

// 活动类型下拉选项（value 与后端存储一致；tag 为列表展示的标签色，新页面复用可保持全站色彩一致）
// 后续新增类型只需在此加一行，label 函数 / 下拉 / 标签色自动生效
export const ACTIVITY_TYPE_OPTIONS = [
  { value: 0, label: '普通活动', tag: 'primary' },
  { value: 1, label: '问卷活动', tag: 'warning' },
  { value: 2, label: '抽奖活动', tag: 'success' }
]

// 编码 → 文案 / 标签色 映射（由 OPTIONS 派生，避免两处维护）
const ACTIVITY_TYPE_MAP = Object.fromEntries(ACTIVITY_TYPE_OPTIONS.map((o) => [o.value, o.label]))
const ACTIVITY_TYPE_TAG_MAP = Object.fromEntries(ACTIVITY_TYPE_OPTIONS.map((o) => [o.value, o.tag]))

/** 活动类型数值 -> 中文文案（未知类型兜底「未知」） */
export function activityTypeLabel(type) {
  return ACTIVITY_TYPE_MAP[type] ?? '未知'
}

/** 活动类型数值 -> 标签色（未知类型兜底 info 灰） */
export function activityTypeTag(type) {
  return ACTIVITY_TYPE_TAG_MAP[type] || 'info'
}
