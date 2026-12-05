import test from 'node:test'
import assert from 'node:assert/strict'
import { createPreviewStore } from './store.js'
import { addCycle, subCycle } from '../billing-date.js'

// 按期摊（EDDY 2026-12-05 定稿）：平摊 = 当前期实付 ÷ 当前期时长，每笔钱只摊在它买下的
// 那段时间里；普通订阅（付多少管多久对齐）与旧公式严丝合缝，预付/溢价类才有变化。
const monthlyOf = async (store, id) => {
  const rows = await store.request('get', '/api/reports/ranking')
  return rows.find(r => r.id === id)?.amount_in_base
}

test('term amortization: ordinary month/year/week/2-year subscriptions match the old formula exactly', async () => {
  const s = createPreviewStore('2026-01-15')
  const m = await s.request('post', '/api/subscriptions', { name: 'M', amount: 100, cycle: 'month', start_date: '2026-01-15', next_renewal_date: '2026-02-15' })
  assert.equal(await monthlyOf(s, m.id), 100)
  const y = await s.request('post', '/api/subscriptions', { name: 'Y', amount: 300, cycle: 'year', start_date: '2026-01-01', next_renewal_date: '2027-01-01' })
  assert.equal(await monthlyOf(s, y.id), 25)
  const w = await s.request('post', '/api/subscriptions', { name: 'W', amount: 70, cycle: 'week', start_date: '2026-01-01', next_renewal_date: '2026-01-08' })
  assert.equal(await monthlyOf(s, w.id), 303.33)
  const y2 = await s.request('post', '/api/subscriptions', { name: 'Y2', amount: 500, cycle: 'year', cycle_count: 2, start_date: '2026-01-01', next_renewal_date: '2028-01-01' })
  assert.equal(await monthlyOf(s, y2.id), 20.83)
})

test('term amortization: 115 case — 1000 prepaid to 2039 amortizes over 16 years, not at the 300 renewal price', async () => {
  const s = createPreviewStore('2026-06-01')
  const sub = await s.request('post', '/api/subscriptions', { name: '115网盘', amount: 300, remaining_value: 1000, cycle: 'year', start_date: '2023-01-01', next_renewal_date: '2039-01-01' })
  const rows = await s.request('get', '/api/payments', {}, { subscription_id: sub.id })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].amount, 1000) // 首付流水是实付 1000，不是续费价 300
  assert.equal(await monthlyOf(s, sub.id), 5.21) // 1000 / 192 个月
})

test('term amortization: premium pair (phone-card shape) amortizes over the inherited validity span', async () => {
  const s = createPreviewStore('2026-06-01')
  const sub = await s.request('post', '/api/subscriptions', { name: 'SIM', amount: 100, premium_amount: 750, remaining_value: 100, cycle: 'year', start_date: '2024-06-10', next_renewal_date: '2027-09-30' })
  // 实付 850；跨度 2024-06-10 → 2027-09-30 = 39 个整月 + 20 天（按 9 月 30 天折算 0.667 月）
  assert.equal(await monthlyOf(s, sub.id), 21.43)
})

test('term amortization: renewal reprices the new term only; editing amount after a renewal never rewrites first-term rows', async () => {
  const s = createPreviewStore('2026-01-01')
  const sub = await s.request('post', '/api/subscriptions', { name: 'R', amount: 300, cycle: 'year', start_date: '2025-01-01', next_renewal_date: '2026-01-01' })
  assert.equal(await monthlyOf(s, sub.id), 25)
  await s.request('post', `/api/subscriptions/${sub.id}/renew`, { mode: 'due' }) // 续费行 300，新一期 2026→2027
  assert.equal(await monthlyOf(s, sub.id), 25)
  await s.request('put', `/api/subscriptions/${sub.id}`, { amount: 360 }) // 面向未来的涨价
  let rows = await s.request('get', '/api/payments', {}, { subscription_id: sub.id })
  assert.equal(rows.find(r => r.type === 'initial').amount, 300) // 首期流水不被回写
  assert.equal(await monthlyOf(s, sub.id), 25) // 当前期仍按已付的 300 摊
  await s.request('post', `/api/subscriptions/${sub.id}/renew`, { mode: 'due' }) // 续费行 360
  rows = await s.request('get', '/api/payments', {}, { subscription_id: sub.id })
  assert.deepEqual(rows.filter(r => r.type === 'renewal').map(r => r.amount).sort((a, b) => a - b), [300, 360])
  assert.equal(await monthlyOf(s, sub.id), 30) // 新一期按 360 摊
})

test('term amortization: overdue keeps the last term rate until archive/renewal', async () => {
  const s = createPreviewStore('2026-01-11')
  const sub = await s.request('post', '/api/subscriptions', { name: 'OD', amount: 120, cycle: 'year', start_date: '2025-01-01', next_renewal_date: '2026-01-01' })
  assert.equal(await monthlyOf(s, sub.id), 10)
})

test('term amortization: in-term refund nets against the term; backfill counts only in its own term window', async () => {
  const s = createPreviewStore('2026-06-01')
  const sub = await s.request('post', '/api/subscriptions', { name: 'N', amount: 300, remaining_value: 1000, cycle: 'year', start_date: '2023-01-01', next_renewal_date: '2039-01-01' })
  await s.request('post', '/api/payments', { subscription_id: sub.id, paid_date: '2024-05-01', amount: 200, type: 'refund' })
  assert.equal(await monthlyOf(s, sub.id), 4.17) // (1000 − 200) / 192

  const s2 = createPreviewStore('2026-01-01')
  const r = await s2.request('post', '/api/subscriptions', { name: 'B', amount: 300, cycle: 'year', start_date: '2025-01-01', next_renewal_date: '2026-01-01' })
  await s2.request('post', `/api/subscriptions/${r.id}/renew`, { mode: 'due' })
  await s2.request('post', '/api/payments', { subscription_id: r.id, paid_date: '2025-06-01', amount: 999, type: 'backfill' }) // 上一期的补计
  assert.equal(await monthlyOf(s2, r.id), 25)
  await s2.request('post', '/api/payments', { subscription_id: r.id, paid_date: '2026-06-01', amount: 120, type: 'backfill' }) // 当前期的补计
  assert.equal(await monthlyOf(s2, r.id), 35) // (300 + 120) / 12
})

test('term amortization: deleting the only term payment falls back to the renewal-price formula', async () => {
  const s = createPreviewStore('2026-06-01')
  const sub = await s.request('post', '/api/subscriptions', { name: 'F', amount: 300, remaining_value: 1000, cycle: 'year', start_date: '2023-01-01', next_renewal_date: '2039-01-01' })
  assert.equal(await monthlyOf(s, sub.id), 5.21)
  const rows = await s.request('get', '/api/payments', {}, { subscription_id: sub.id })
  await s.request('delete', `/api/payments/${rows[0].id}`)
  assert.equal(await monthlyOf(s, sub.id), 25) // 退回 300 ÷ 12
})

test('subCycle inverts addCycle including month-end anchors', () => {
  assert.equal(subCycle('2027-03-31', 'month', 1, 31), '2027-02-28')
  assert.equal(addCycle('2027-02-28', 'month', 1, 31), '2027-03-31')
  assert.equal(subCycle('2027-01-01', 'year', 1), '2026-01-01')
  assert.equal(subCycle('2026-01-08', 'week', 1), '2026-01-01')
  assert.equal(subCycle('2026-03-01', 'day', 15), '2026-02-14')
})
