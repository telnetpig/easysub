// 绑定组小工具：新建订阅时拆出的 premium + remaining 两行共用 group_id，
// 在流水列表里相邻成组展示、删一笔时询问另一笔。其余流水 group_id 为 null，不受影响。
export const PAY_TYPE_SUFFIX = { initial: 'Initial', premium: 'Premium', remaining: 'Remaining', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }
export const payTypeLabel = (t, p) => t('sub.pay' + (PAY_TYPE_SUFFIX[p?.type] || 'Backfill'))
// 询问文案里指代另一笔的标签，如「剩余价值 1.00 CNY」
export const siblingLabel = (t, p) => `${payTypeLabel(t, p)} ${Number(p.amount).toFixed(2)} ${p.currency}`
// 在同一行列里找 p 的绑定伙伴（同 group_id 的另一行）；没有伙伴返回 null
export function siblingOf(rows, p) {
  if (!p?.group_id) return null
  return rows.find(r => r.id !== p.id && r.group_id === p.group_id) || null
}
// 把已排序的行列转成展示项：相邻的同组两行合并为 { pair: [溢价行, 剩余行] }（溢价恒在上），其余为 { row }
export function pairUp(rows) {
  const items = []
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i], q = rows[i + 1]
    if (p.group_id && q && q.group_id === p.group_id) {
      items.push({ pair: [p, q].sort((a, b) => (a.type === 'premium' ? 0 : 1) - (b.type === 'premium' ? 0 : 1)) })
      i++
    } else items.push({ row: p })
  }
  return items
}
