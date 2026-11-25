// 详情页 URL 字段渲染为超链接：仅 http/https 可点；裸域名自动补 https:// 跳转；其余内容保持纯文本（返回 null）
export function urlHref(v) {
  const s = String(v || '').trim()
  if (/^https?:\/\/\S+$/i.test(s)) return s
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/.test(s)) return 'https://' + s
  return null
}
