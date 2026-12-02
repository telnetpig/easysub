// 设置页各卡片共用的小工具（拆分自 views/Settings.vue，逻辑原样）
export function fmtTime(s) { return s ? new Date(s).toLocaleString() : '' }

// 读取备份文件：去掉 BOM 再解析；解析失败单独标记，和服务器报错区分开（debug19）
export async function readBackupJson(file) {
  const text = (await file.text()).replace(/^\uFEFF/, '')
  try { return JSON.parse(text) } catch { throw { notJson: true } }
}
export function importErrText(t, err) {
  if (err?.notJson) return t('backup.notJson')
  const d = err?.response?.data?.detail
  if (typeof d === 'string' && d) return d
  if (Array.isArray(d) && d.length) return t('backup.httpFail', { s: err.response.status, m: d[0].msg || '' })
  if (err?.response) return t('backup.httpFail', { s: err.response.status, m: String(err.response.statusText || '') })
  return t('backup.netFail')
}
