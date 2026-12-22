/**
 * 人员相关枚举与工具（人员管理 / 活动人员 / 批量导入共用）
 * 人员类型（peopleType）：0=员工 / 1=访客 / 2=老板
 * 部门（peopleCom）：存编码（0 研发部 / 1 商务部 / 2 财务部门 / 4 总经办，没有 3），展示经 peopleComLabel 转文案
 */

// 人员类型选项（people.vue 筛选下拉 / 表单单选共用；value 与后端存储一致）
// 后续新增类型只需在此加一行，下拉 / 单选 / 文案 / 标签色自动生效（同 activityEnums.js 惯例）
export const PEOPLE_TYPE_OPTIONS = [
  { value: 0, label: '员工', tag: 'primary' },
  { value: 1, label: '访客', tag: 'warning' },
  { value: 2, label: '老板', tag: 'danger' }
]

// 编码 → 文案 / 标签色 映射（由 OPTIONS 派生，避免两处维护）
const PEOPLE_TYPE_MAP = Object.fromEntries(PEOPLE_TYPE_OPTIONS.map((o) => [o.value, o.label]))
const PEOPLE_TYPE_TAG_MAP = Object.fromEntries(PEOPLE_TYPE_OPTIONS.map((o) => [o.value, o.tag]))

/** 人员类型数值 -> 中文文案（未知类型兜底「未知」） */
export function peopleTypeLabel(type) {
  return PEOPLE_TYPE_MAP[type] ?? '未知'
}

/** 人员类型数值 -> 标签色（未知类型兜底 info 灰） */
export function peopleTypeTag(type) {
  return PEOPLE_TYPE_TAG_MAP[type] || 'info'
}

// 部门下拉选项（people.vue 新增/编辑弹窗使用；value 与后端存储一致）
export const PEOPLE_COM_OPTIONS = [
  { value: '0', label: '研发部' },
  { value: '1', label: '商务部' },
  { value: '2', label: '财务部门' },
  { value: '4', label: '总经办' }
]

// 编码 ↔ 文案双向映射（展示转文案、导入转编码共用）
const PEOPLE_COM_MAP = Object.fromEntries(PEOPLE_COM_OPTIONS.map((o) => [o.value, o.label]))
const PEOPLE_COM_BY_LABEL = Object.fromEntries(PEOPLE_COM_OPTIONS.map((o) => [o.label, o.value]))

/** 部门编码 -> 展示文案（未映射的值原样返回兼容脏数据，空值返回空串，调用处兜底「—」） */
export function peopleComLabel(com) {
  if (com == null || com === '') return ''
  return PEOPLE_COM_MAP[String(com)] || String(com)
}

// 类型文案/数值 → 数值映射（导入解析用：老板/2 → 2，未知缺省员工 0）
const PEOPLE_TYPE_BY_TEXT = { 员工: 0, 0: 0, 访客: 1, 1: 1, 老板: 2, 2: 2 }

/**
 * 解析批量导入文本为人员数组，元素可直接 POST /api/admin/people
 * 每行一条「编码,姓名,类型,部门」，如 EMP010,王大,员工,研发部
 * 编码必填；类型（员工/访客/老板，缺省员工）、部门可省略；自动跳过空行与表头行
 * 兼容半角/全角逗号与 Tab 分隔（Excel 直接粘贴）
 */
export function parsePeopleImport(text) {
  const list = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue // 跳过空行
    const [code, name, type, com] = line.split(/[,，\t]/).map((c) => c.trim())
    if (!code || code === '编码' || name === '姓名') continue // 跳过表头行与无编码行
    list.push({
      peopleCode: code,
      peopleName: name || '',
      peopleType: PEOPLE_TYPE_BY_TEXT[type] ?? 0,
      // 部门文案转后端编码（研发部→'0' 等）；未知文案原样传后端，由后端校验
      peopleCom: com ? (PEOPLE_COM_BY_LABEL[com] ?? com) : null
    })
  }
  return list
}
