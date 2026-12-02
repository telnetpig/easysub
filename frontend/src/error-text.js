// 展示层错误翻译（工程评审第 6 项）：底层只抛稳定错误码（见 errors.js），
// 这里按 i18n 的 errors.* 词条翻成本地语言。认不出的码/普通错误回退到原始 detail / message。
const CODE_RE = /^[A-Z][A-Z0-9_]+$/

export function errorText(t, err) {
  const detail = err?.response?.data?.detail
  const code = err?.code || (typeof detail === 'string' && CODE_RE.test(detail) ? detail : null)
  if (code) {
    const key = 'errors.' + code
    const text = t(key, err?.details || {})
    if (text !== key) return text
  }
  if (typeof detail === 'string' && detail) return detail
  return err?.message || 'Error'
}

// 就地本地化：把带码错误的 message 换成当前语言文案（手机端请求封装层统一调用，调用方照旧显示 e.message）
export function localizeError(err, t) {
  if (err && typeof err === 'object' && err.code) {
    const key = 'errors.' + err.code
    const text = t(key, err.details || {})
    if (text !== key) err.message = text
  }
  return err
}
