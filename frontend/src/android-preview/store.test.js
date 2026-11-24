import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPreviewStore, addCycle, encryptBackup, decryptBackup } from './store.js'
import fullBackupFixture from '../../../backend/tests/fixtures/full-backup-v1.json' with { type: 'json' }

test('Android decrypts the server full-backup format with authenticated metadata', async () => {
  assert.deepEqual(await decryptBackup(fullBackupFixture, 'fixture-password-123'), { users: [{ user: { username: 'fixture' }, subscriptions: [] }] })
  await assert.rejects(decryptBackup(fullBackupFixture, 'wrong-password'))
})

test('renewal reads the current day after midnight without recreating the store', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-08T12:00:00').getTime() })
  const store = createPreviewStore()
  const sub = await store.request('post', '/api/subscriptions', { name: 'SIM', amount: 10 })
  t.mock.timers.tick(24 * 60 * 60 * 1000)
  const day = '2026-11-09'
  const renewed = await store.request('post', `/api/subscriptions/${sub.id}/renew`, { mode: 'today' })
  assert.equal(renewed.start_date, day)
  assert.equal(renewed.last_renewed_at, day)
  assert.equal(renewed.next_renewal_date, '2026-12-09')
})

test('month-end and leap-year renewal preserve the two starting modes', async () => {
  assert.equal(addCycle('2024-01-31', 'month', 1), '2024-02-29')
  const store = createPreviewStore('2026-11-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'SIM', amount: 10, next_renewal_date: '2026-11-10' })
  const due = await store.request('post', `/api/subscriptions/${s.id}/renew`, { mode: 'due' })
  assert.equal(due.next_renewal_date, '2026-12-10')
  const today = await store.request('post', `/api/subscriptions/${s.id}/renew`, { mode: 'today' })
  assert.equal(today.next_renewal_date, '2026-12-01')
})

test('complete backup restores notes, risk dates, icon, preferences, manual rate and IDs', async () => {
  const store = createPreviewStore('2026-11-01')
  const cat = await store.request('post', '/api/categories', { name: 'Custom', color: '#ff0000' })
  await store.request('post', '/api/currencies', { code: 'ABC', name: '积分', rate_to_base: 2 })
  await store.request('patch', '/api/me', { monthly_budget: 700, category_order: [cat.id], notify_settings: { digest_enabled: true } })
  await store.request('post', '/api/subscriptions', { name: 'All fields', category_id: cat.id, currency: 'ABC', icon: 'data:image/png;base64,aA==', notes: 'long note', trial_end: '2026-12-01', cancel_by: '2026-11-30', card_last4: '1234', card_expiry: '01/28', created_at: '2020-01-01T00:00:00Z' })
  const backup = store.backup()
  const other = createPreviewStore('2026-11-01')
  other.restore(backup, true)
  const restored = (await other.request('get', '/api/subscriptions')).find(s => s.name === 'All fields')
  assert.equal(restored.notes, 'long note')
  assert.equal(restored.trial_end, '2026-12-01')
  assert.equal(restored.card_last4, '1234')
  assert.equal(restored.created_at, '2020-01-01T00:00:00Z')
  assert.equal(other.state.user.monthly_budget, 700)
  assert.equal(other.state.categories.find(c => c.id === restored.category_id).name, 'Custom')
  assert.equal(other.state.rates.ABC, 2)
  const before = JSON.stringify(other.state)
  assert.throws(() => other.restore({ subscriptions: [{ name: 'bad', amount: -4 }] }, true))
  assert.equal(JSON.stringify(other.state), before)
})

test('encrypted backup roundtrips and wrong password cannot recover data', async () => {
  const data = { subscriptions: [], user: { notify_config: { token: 'secret' } } }
  const encrypted = await encryptBackup(data, 'correct password')
  assert.ok(!JSON.stringify(encrypted).includes('secret'))
  assert.deepEqual(await decryptBackup(encrypted, 'correct password'), data)
  await assert.rejects(decryptBackup(encrypted, 'wrong password'))
})

test('all 14 channel configs exist; preview never claims an actual send', async () => {
  const s = createPreviewStore()
  assert.equal(Object.keys((await s.request('get', '/api/notifications/config')).config).length, 14)
  await assert.rejects(s.request('post', '/api/notifications/test', { channel: 'telegram' }), /预览/)
})

test('all existing personal dashboard/report/calendar/list requests are supported', async () => {
  const s = createPreviewStore('2026-11-01')
  for (const url of ['/api/auth/me', '/api/dashboard', '/api/categories', '/api/payment-methods', '/api/bundles', '/api/currencies', '/api/currencies/rate-table', '/api/icons/library', '/api/reports/insights', '/api/reports/category-detail', '/api/reports/ranking', '/api/reports/one-time', '/api/reports/upcoming', '/api/reports/expired', '/api/reports/recent-payments', '/api/reports/export.csv', '/api/logs', '/api/notifications/logs']) {
    assert.notEqual(await s.request('get', url), undefined, url)
  }
  const icons = await s.request('get', '/api/icons/library')
  assert.equal(icons.length, 356)
  assert.equal(new Set(icons.map(x => x.category)).size, 13)
  assert.ok(icons.every(x => x.icon.startsWith('data:image/') || x.icon.startsWith('/preview-icons/')))
})

test('restore remaps notification references and preserves log history', async () => {
  const s = createPreviewStore('2026-11-01')
  const backup = s.backup()
  backup.subscriptions = [{ ...backup.subscriptions[0], id: 789 }]
  backup.notifications = [{ id: 9000, subscription_id: 789, status: 'failed', sent_at: '2026-11-01T00:00:00Z' }]
  backup.logs = [{ id: 9001, action: 'old', created_at: '2020-01-01T00:00:00Z' }]
  s.restore(backup, true)
  assert.equal(s.state.notifications[0].subscription_id, s.state.subscriptions[0].id)
  assert.equal(new Set(s.state.logs.map(l => l.id)).size, s.state.logs.length)
  assert.equal(s.state.logs[0].created_at, '2020-01-01T00:00:00Z')
})

test('invalid dates are rejected and edit cannot overwrite record identity', async () => {
  const s = createPreviewStore('2026-11-01')
  await assert.rejects(s.request('post', '/api/subscriptions', { name: 'bad date', trial_end: '2026-02-31' }), /日期/)
  const item = (await s.request('get', '/api/subscriptions'))[0]
  const changed = await s.request('put', `/api/subscriptions/${item.id}`, { id: 99999, name: 'Edited', notes: 'kept' })
  assert.equal(changed.id, item.id)
  assert.equal(changed.notes, 'kept')
})

test('delete detaches referenced entities and CSV preserves quoted commas', async () => {
  const s = createPreviewStore()
  await s.request('post', '/api/subscriptions/import-csv', { content: 'name,amount,category\r\n"Comma, Name",12,"Test, Category"' })
  const all = await s.request('get', '/api/subscriptions')
  const item = all.find(x => x.name === 'Comma, Name')
  assert.ok(item)
  await s.request('delete', `/api/categories/${item.category_id}`)
  assert.equal((await s.request('get', '/api/subscriptions')).find(x => x.id === item.id).category_id, null)
  assert.match(await s.request('get', '/api/subscriptions/export.csv'), /"Comma, Name"/)
})

test('legacy nullable family members restore without rejecting valid website backup', () => {
  const s = createPreviewStore()
  s.restore({ subscriptions: [{ name: 'Legacy', family_members: null }] }, true)
  assert.deepEqual(s.state.subscriptions[0].family_members, [])
})

test('missing baseline does not report a false zero; manual rate can be set on existing currency', async () => {
  const s = createPreviewStore()
  await s.request('patch', '/api/me', { base_currency: 'JPY' })
  assert.equal((await s.request('get', '/api/reports/insights')).monthly_total, null)
  await s.request('post', '/api/currencies', { code: 'JPY', name: '日元', rate_to_base: 20 })
  assert.ok((await s.request('get', '/api/reports/insights')).monthly_total > 0)
})

test('ledger: create writes initial row with premium + remaining, renew appends renewal row', async () => {
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'Acquired VPS', amount: 300, premium_amount: 50, remaining_value: 200, start_date: '2026-07-01', next_renewal_date: '2027-02-01', cycle: 'year', cycle_count: 3 })
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].type, 'initial')
  assert.equal(rows[0].amount, 250)
  assert.equal(rows[0].paid_date, '2026-07-01')
  await store.request('post', `/api/subscriptions/${s.id}/renew`, { mode: 'due' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 2)
  assert.equal(rows.find(r => r.type === 'renewal').amount, 300)
})

test('ledger: dashboard month/year spend is cash basis, refund nets out, inactive subs still count', async () => {
  const store = createPreviewStore('2026-07-15')
  const base = await store.request('get', '/api/dashboard')
  const s = await store.request('post', '/api/subscriptions', { name: 'Monthly', amount: 100, start_date: '2026-07-02', next_renewal_date: '2026-08-02' })
  await store.request('post', '/api/payments', { subscription_id: s.id, paid_date: '2026-07-10', amount: 40, type: 'refund' })
  await store.request('put', `/api/subscriptions/${s.id}`, { is_active: false })
  const dash = await store.request('get', '/api/dashboard')
  assert.equal(dash.month_spend - base.month_spend, 60)
  assert.equal(dash.year_spend - base.year_spend, 60)
  assert.equal(dash.monthly_cost, base.monthly_cost)
})

test('ledger: seeding writes at most two legacy rows once, and never resurrects deleted rows', async () => {
  const store = createPreviewStore('2026-11-25')
  store.loadState({ ...store.state, subscriptions: [{ id: 42, name: 'Legacy', amount: 120, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, start_date: '2024-02-01', next_renewal_date: '2026-12-01', last_renewed_at: '2026-11-01', is_active: true, family_members: [] }], payments: [] })
  await store.request('get', '/api/dashboard')
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: 42 })
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map(r => r.paid_date).sort(), ['2024-02-01', '2026-11-01'])
  await store.request('delete', `/api/payments/${rows[0].id}`)
  await store.request('get', '/api/dashboard')
  rows = await store.request('get', '/api/payments', {}, { subscription_id: 42 })
  assert.equal(rows.length, 1)
})

test('ledger: payment after end_date is rejected; acquisition start_date attributes spend to purchase year', async () => {
  const store = createPreviewStore('2026-07-01')
  const base = await store.request('get', '/api/dashboard')
  const s = await store.request('post', '/api/subscriptions', { name: 'Ending', amount: 10, start_date: '2026-01-01', next_renewal_date: '2026-08-01', end_date: '2026-06-30' })
  await assert.rejects(store.request('post', '/api/payments', { subscription_id: s.id, paid_date: '2026-07-02', amount: 10, type: 'backfill' }), /结束日期/)
  const dash = await store.request('get', '/api/dashboard')
  assert.equal(dash.year_spend - base.year_spend, 10)
})
