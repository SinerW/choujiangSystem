/**
 * 人员相关枚举与工具（人员管理 / 活动人员 / 批量导入共用）
 * 人员类型（peopleType）：0=员工 / 1=访客
 * 部门（peopleCom）：存编码（0 研发部 / 1 商务部 / 2 财务部门 / 4 总经办，没有 3），展示经 peopleComLabel 转文案
 */

// 人员类型映射（people.vue、activity/index.vue 的标签颜色约定：1=访客 warning，其余 primary）
const PEOPLE_TYPE_MAP = { 0: '员工', 1: '访客' }

/** 人员类型数值 -> 中文文案 */
export function peopleTypeLabel(type) {
  return PEOPLE_TYPE_MAP[type] ?? '未知'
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

/**
 * 解析批量导入文本为人员数组，元素可直接 POST /api/admin/people
 * 每行一条「编码,姓名,类型,部门」，如 EMP010,王大,员工,研发部
 * 编码必填；类型（员工/访客，缺省员工）、部门可省略；自动跳过空行与表头行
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
      peopleType: type === '访客' || type === '1' ? 1 : 0,
      // 部门文案转后端编码（研发部→'0' 等）；未知文案原样传后端，由后端校验
      peopleCom: com ? (PEOPLE_COM_BY_LABEL[com] ?? com) : null
    })
  }
  return list
}
