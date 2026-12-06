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
  const sub = await store.request('post', '/api/subscriptions', { name: 'SIM', amount: 10, cycle: 'month' })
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
  const s = await store.request('post', '/api/subscriptions', { name: 'SIM', amount: 10, cycle: 'month', next_renewal_date: '2026-11-10' })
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
  await assert.rejects(s.request('post', '/api/notifications/test', { channel: 'telegram' }), e => e.code === 'PREVIEW_NOTIFICATIONS_UNSUPPORTED')
})

test('all existing personal dashboard/report/calendar/list requests are supported', async () => {
  const s = createPreviewStore('2026-11-01')
  for (const url of ['/api/auth/me', '/api/dashboard', '/api/categories', '/api/payment-methods', '/api/bundles', '/api/currencies', '/api/currencies/rate-table', '/api/icons/library', '/api/reports/insights', '/api/reports/category-detail', '/api/reports/ranking', '/api/reports/one-time', '/api/reports/upcoming', '/api/reports/expired', '/api/reports/recent-payments', '/api/reports/export.csv', '/api/logs', '/api/notifications/logs']) {
    assert.notEqual(await s.request('get', url), undefined, url)
  }
  const icons = await s.request('get', '/api/icons/library')
  assert.equal(icons.length, 357) // 356 + 迅雷 (EDDY 2026-12-05)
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
  await assert.rejects(s.request('post', '/api/subscriptions', { name: 'bad date', trial_end: '2026-02-31' }), e => e.code === 'DATE_FORMAT_INVALID')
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

test('CSV exports follow the management page grouping order', async () => {
  const s = createPreviewStore()
  const catA = await s.request('post', '/api/categories', { name: '甲类' })
  const catB = await s.request('post', '/api/categories', { name: '乙类' })
  const mk = (name, category_id) => s.request('post', '/api/subscriptions', { name, amount: 10, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, start_date: '2027-01-01', next_renewal_date: '2027-02-01', category_id })
  await mk('乙一', catB.id); await mk('甲一', catA.id); await mk('无类', null); await mk('甲二', catA.id)
  await s.request('patch', '/api/me', { category_order: [catB.id, catA.id] })
  const mine = ['乙一', '甲一', '甲二', '无类']
  const subNames = (await s.request('get', '/api/subscriptions/export.csv')).split('\r\n').slice(1).map(r => r.split(',')[0]).filter(n => mine.includes(n))
  assert.deepEqual(subNames, mine)
  const repNames = (await s.request('get', '/api/reports/export.csv')).split('\r\n').slice(1).map(r => r.split(',')[0]).filter(n => mine.includes(n))
  assert.deepEqual(repNames, mine)
})

test('rates refresh merges the live table; failures raise a coded error', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ result: 'success', time_last_update_unix: 1764800000, rates: { CNY: 1, JPY: 20.9, USD: 0.139 } }) })
  try {
    const s = createPreviewStore()
    assert.equal(s.state.rates.JPY, undefined)
    const r = await s.request('post', '/api/currencies/rates/refresh')
    assert.equal(r.ok, true)
    assert.equal(s.state.rates.JPY, 20.9)
    assert.ok(s.state.rates_updated_at)
  } finally { globalThis.fetch = original }
  globalThis.fetch = async () => { throw new Error('offline') }
  try { await assert.rejects(createPreviewStore().request('post', '/api/currencies/rates/refresh'), e => e.code === 'RATES_REFRESH_FAILED') } finally { globalThis.fetch = original }
})

test('logs are capped at 100 and excluded from backups', async () => {
  const s = createPreviewStore()
  for (let i = 0; i < 105; i++) await s.request('patch', '/api/me', { monthly_budget: 600 + i })
  assert.equal(s.state.logs.length, 100)
  assert.ok(!('logs' in s.backup()))
})

test('CSV round-trip preserves the subscription icon', async () => {
  const a = createPreviewStore()
  const csvText = await a.request('get', '/api/subscriptions/export.csv')
  assert.match(csvText.split('\r\n')[0], /,icon$/)
  const b = createPreviewStore()
  // b 里已有一条四项相同的 Netflix（种子），先删掉（进回收站不拦导入），否则会被判重跳过
  const seedNetflix = (await b.request('get', '/api/subscriptions', {}, { include_archived: 'true' })).find(x => x.name === 'Netflix')
  await b.request('delete', `/api/subscriptions/${seedNetflix.id}`)
  await b.request('post', '/api/subscriptions/import-csv', { content: csvText })
  const imported = (await b.request('get', '/api/subscriptions')).filter(x => x.id >= 1000)
  assert.equal(imported.find(x => x.name === 'Netflix')?.icon, '/preview-icons/netflix_com.png')
})

test('CSV import dedupes identical subscriptions and keeps uncategorized uncategorized', async () => {
  const s = createPreviewStore()
  const csvText = await s.request('get', '/api/subscriptions/export.csv')
  const subsBefore = s.state.subscriptions.length, paysBefore = s.state.payments.length
  const r = await s.request('post', '/api/subscriptions/import-csv', { content: csvText })
  assert.equal(r.imported, 0)
  assert.ok(r.skipped > 0)
  assert.equal(s.state.subscriptions.length, subsBefore)
  assert.equal(s.state.payments.length, paysBefore)
  // 旧格式 CSV：分类列写着显示名「未分类 / Uncategorized」，导入后仍是无分类、不建假分类
  const r2 = await s.request('post', '/api/subscriptions/import-csv', { content: 'name,amount,currency,next_renewal_date,category\n旧格式测试,9,CNY,2027-05-01,未分类 / Uncategorized' })
  assert.equal(r2.imported, 1)
  assert.equal(s.state.subscriptions.find(x => x.name === '旧格式测试').category_id, null)
  assert.ok(!s.state.categories.some(c => c.name === '未分类 / Uncategorized'))
})

test('append restore dedupes payments but tops up a genuinely missing one', async () => {
  const s = createPreviewStore()
  const a = await s.request('post', '/api/subscriptions', { name: '判重测试', amount: 5, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, start_date: '2026-12-01', next_renewal_date: '2027-01-01' })
  const bak = JSON.parse(JSON.stringify(s.backup()))
  const subsBefore = s.state.subscriptions.length, paysBefore = s.state.payments.length
  const r = s.restore(bak, false)
  assert.equal(r.imported, 0)
  assert.equal(s.state.subscriptions.length, subsBefore)
  assert.equal(s.state.payments.length, paysBefore)
  // 备份里多出一笔本地没有的补计流水（订阅四项未变）：应补进并挂到现有订阅
  const bak2 = JSON.parse(JSON.stringify(bak))
  bak2.payments.push({ id: 999999, subscription_id: a.id, name_snapshot: '判重测试', paid_date: '2026-12-15', amount: 5, currency: 'CNY', amount_in_base: 5, type: 'backfill', operation_id: null, note: null, created_at: '2026-12-15T00:00:00.000Z', deleted_at: null })
  s.restore(bak2, false)
  const landed = s.state.payments.filter(p => p.type === 'backfill' && p.paid_date === '2026-12-15')
  assert.equal(landed.length, 1)
  assert.equal(landed[0].subscription_id, a.id)
  assert.equal(s.state.payments.length, paysBefore + 1)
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

test('ledger: create with premium splits into bound premium + remaining rows, renew appends renewal row', async () => {
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'Acquired VPS', amount: 300, premium_amount: 50, remaining_value: 200, start_date: '2026-07-01', next_renewal_date: '2027-02-01', cycle: 'year', cycle_count: 3 })
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 2)
  const premium = rows.find(r => r.type === 'premium'), remaining = rows.find(r => r.type === 'remaining')
  assert.equal(premium.amount, 50)
  assert.equal(remaining.amount, 200)
  assert.equal(premium.paid_date, '2026-07-01')
  assert.ok(premium.group_id && premium.group_id === remaining.group_id, 'split rows share one group_id')
  await store.request('post', `/api/subscriptions/${s.id}/renew`, { mode: 'due' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 3)
  assert.equal(rows.find(r => r.type === 'renewal').amount, 300)
})

test('ledger: cross-currency premium (SIM card case) writes premium in its own currency, remaining in plan currency', async () => {
  const store = createPreviewStore('2026-12-04')
  const s = await store.request('post', '/api/subscriptions', { name: 'SIM', amount: 1, currency: 'USD', premium_amount: 750, premium_currency: 'CNY', remaining_value: 1, start_date: '2024-06-10', next_renewal_date: '2027-09-30', cycle: 'year' })
  const rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 2)
  const premium = rows.find(r => r.type === 'premium'), remaining = rows.find(r => r.type === 'remaining')
  assert.equal(premium.amount, 750); assert.equal(premium.currency, 'CNY'); assert.equal(premium.amount_in_base, 750)
  assert.equal(remaining.amount, 1); assert.equal(remaining.currency, 'USD'); assert.equal(remaining.amount_in_base, 7.2)
  assert.equal(premium.amount_in_base + remaining.amount_in_base, 757.2, 'cash spend sums both snapshots')
})

test('ledger: no premium writes a single initial row; same-currency discount nets into it; cross-currency negative premium splits into a pair', async () => {
  const store = createPreviewStore('2026-07-01')
  const a = await store.request('post', '/api/subscriptions', { name: 'Plain', amount: 100, start_date: '2026-07-01', next_renewal_date: '2026-08-01' })
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: a.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].type, 'initial'); assert.equal(rows[0].amount, 100); assert.equal(rows[0].group_id, null)
  const b = await store.request('post', '/api/subscriptions', { name: 'Discounted', amount: 100, premium_amount: -20, remaining_value: 100, start_date: '2026-07-01', next_renewal_date: '2026-08-01' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: b.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].type, 'initial'); assert.equal(rows[0].amount, 80)
  // 跨币种负溢价 = 折价买入（EDDY 的域名案例：40 元买下剩余价值 10 美元的域名）：放行并拆两行绑定流水，
  // 溢价行以负数按自有币种入账、剩余价值行按订阅币种入账，不做基准币合计把关（汇率跨年波动会误杀）
  const c = await store.request('post', '/api/subscriptions', { name: 'DomainDeal', amount: 1, currency: 'USD', premium_amount: -30, premium_currency: 'CNY', remaining_value: 10, start_date: '2020-07-01', next_renewal_date: '2030-07-01', cycle: 'year' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: c.id })
  assert.equal(rows.length, 2)
  const prem = rows.find(r => r.type === 'premium'), rem = rows.find(r => r.type === 'remaining')
  assert.equal(prem.amount, -30); assert.equal(prem.currency, 'CNY')
  assert.equal(rem.amount, 10); assert.equal(rem.currency, 'USD')
  assert.ok(prem.group_id && prem.group_id === rem.group_id)
})

test('ledger: remaining value carries its own currency (decoupled from plan currency)', async () => {
  const store = createPreviewStore('2026-07-01')
  // 溢价为正：拆两行，剩余行按 remaining_currency 记，不再是订阅币种
  const a = await store.request('post', '/api/subscriptions', { name: 'BalanceBuy', amount: 1, currency: 'USD', premium_amount: 5, remaining_value: 40, remaining_currency: 'CNY', start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: a.id })
  assert.equal(rows.length, 2)
  const prem = rows.find(r => r.type === 'premium'), rem = rows.find(r => r.type === 'remaining')
  assert.equal(prem.amount, 5); assert.equal(prem.currency, 'USD')
  assert.equal(rem.amount, 40); assert.equal(rem.currency, 'CNY')
  assert.ok(prem.group_id && prem.group_id === rem.group_id)
  // 翻转用例：溢价币种与剩余币种相同（都 CNY）而与订阅币种不同 → 净额并一行（旧口径比订阅币种会拆两行）
  const b = await store.request('post', '/api/subscriptions', { name: 'FlipCase', amount: 1, currency: 'USD', premium_amount: -30, premium_currency: 'CNY', remaining_value: 40, remaining_currency: 'CNY', start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: b.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].type, 'initial'); assert.equal(rows[0].amount, 10); assert.equal(rows[0].currency, 'CNY'); assert.equal(rows[0].group_id, null)
  // 剩余留空：派生值取续费金额、按订阅币种记，所选剩余币种不生效
  const c = await store.request('post', '/api/subscriptions', { name: 'PlainForeign', amount: 12, currency: 'USD', remaining_currency: 'CNY', start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: c.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].amount, 12); assert.equal(rows[0].currency, 'USD')
})

test('ledger: premium + remaining may go negative — no sum validation (user polices the total)', async () => {
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'PaidToTake', amount: 100, premium_amount: -50, remaining_value: 30, start_date: '2026-07-01', next_renewal_date: '2026-08-01' })
  const rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].type, 'initial'); assert.equal(rows[0].amount, -20); assert.equal(rows[0].currency, 'CNY')
})

test('ledger: record without remaining_currency — editing an unrelated field leaves payment rows untouched', async () => {
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'LegacyShape', amount: 1, currency: 'USD', premium_amount: 750, premium_currency: 'CNY', remaining_value: 1, start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  // 模拟字段上线前创建的存量记录：删掉新字段（新建时 normalize 已补上缺省）
  const rec = store.state.subscriptions.find(x => x.id === s.id)
  delete rec.remaining_currency
  const snap = rs => rs.map(r => [r.id, r.amount, r.currency, r.amount_in_base])
  const before = snap(await store.request('get', '/api/payments', {}, { subscription_id: s.id }))
  assert.equal(before.length, 2)
  await store.request('put', `/api/subscriptions/${s.id}`, { remark: 'just a note' })
  const after = snap(await store.request('get', '/api/payments', {}, { subscription_id: s.id }))
  assert.deepEqual(after, before, '缺省币种字段从无到有不算改动，流水 id 与冻结快照不动')
  // 真改剩余币种则按新币种重写剩余行，溢价行保持原币种
  await store.request('put', `/api/subscriptions/${s.id}`, { remaining_currency: 'EUR' })
  const rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.find(r => r.type === 'remaining').currency, 'EUR')
  assert.equal(rows.find(r => r.type === 'premium').currency, 'CNY')
})

test('ledger: editing first-pay fields regenerates pristine initial rows; hand-touched rows are left alone', async () => {
  const store = createPreviewStore('2026-07-01')
  // 误填币种后改订阅：首付行原样未动过 → 按新值重新生成（EDDY 的 Gandi 案例：剩余价值误填 40 USD，改 CNY）
  const g = await store.request('post', '/api/subscriptions', { name: 'GandiLike', amount: 1, currency: 'USD', remaining_value: 40, start_date: '2020-10-21', next_renewal_date: '2029-10-21', cycle: 'year' })
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: g.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].amount, 40); assert.equal(rows[0].currency, 'USD')
  const oldRowId = rows[0].id
  // 表单里改订阅币种时，剩余币种未被单独改过会跟随（表单 watch），PUT 实际带 remaining_currency 一起改
  await store.request('put', `/api/subscriptions/${g.id}`, { currency: 'CNY', remaining_currency: 'CNY' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: g.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].amount, 40); assert.equal(rows[0].currency, 'CNY'); assert.notEqual(rows[0].id, oldRowId)
  // 拆行对改溢价：整对按新值重新生成，绑定组不变
  const p = await store.request('post', '/api/subscriptions', { name: 'Pair', amount: 1, currency: 'USD', premium_amount: 750, premium_currency: 'CNY', remaining_value: 1, start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  await store.request('put', `/api/subscriptions/${p.id}`, { premium_amount: 700 })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: p.id })
  assert.equal(rows.length, 2)
  assert.equal(rows.find(r => r.type === 'premium').amount, 700)
  assert.equal(rows.find(r => r.type === 'remaining').amount, 1)
  assert.equal(rows[0].group_id, `init-${p.id}`)
  // 只改名：不触发，行 id 不变
  const n = await store.request('post', '/api/subscriptions', { name: 'NameOnly', amount: 50, start_date: '2026-07-01', next_renewal_date: '2026-08-01' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: n.id })
  const keepId = rows[0].id
  await store.request('put', `/api/subscriptions/${n.id}`, { name: 'Renamed' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: n.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].id, keepId)
  // 首付行已被手动删除：改字段也不再生成回来
  const d = await store.request('post', '/api/subscriptions', { name: 'Deleted', amount: 60, start_date: '2026-07-01', next_renewal_date: '2026-08-01' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: d.id })
  await store.request('delete', `/api/payments/${rows[0].id}`)
  await store.request('put', `/api/subscriptions/${d.id}`, { remaining_value: 55 })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: d.id })
  assert.equal(rows.length, 0)
  // 拆行对删掉一条腿：剩下的一条保持原样，不整组再生
  const q = await store.request('post', '/api/subscriptions', { name: 'HalfPair', amount: 1, currency: 'USD', premium_amount: 100, premium_currency: 'CNY', remaining_value: 1, start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: q.id })
  await store.request('delete', `/api/payments/${rows.find(r => r.type === 'premium').id}`)
  await store.request('put', `/api/subscriptions/${q.id}`, { premium_amount: 200 })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: q.id })
  assert.equal(rows.length, 1); assert.equal(rows[0].type, 'remaining'); assert.equal(rows[0].amount, 1)
})

test('ledger: diverged rows (fields edited to CNY, rows left in USD) heal on the next first-pay edit — currency is not pristine evidence', async () => {
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'Diverged', amount: 1, currency: 'USD', premium_amount: 600, premium_currency: 'USD', remaining_value: 500, start_date: '2022-09-10', next_renewal_date: '2026-12-10', cycle: 'year' })
  // 模拟修复前留下的分叉状态：订阅字段已是 CNY，首付流水还停在 USD（直接改 state 构造存量分叉）
  const rec = store.state.subscriptions.find(x => x.id === s.id)
  rec.currency = 'CNY'; rec.premium_currency = 'CNY'; rec.remaining_currency = 'CNY'
  let rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.find(r => r.type === 'premium').currency, 'USD')
  // 再编辑任一首付字段：金额/类型/日期对得上即认作原始行，按现行字段币种整体重新生成
  await store.request('put', `/api/subscriptions/${s.id}`, { premium_amount: 601 })
  rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 2)
  assert.equal(rows.find(r => r.type === 'premium').amount, 601)
  assert.equal(rows.find(r => r.type === 'premium').currency, 'CNY')
  assert.equal(rows.find(r => r.type === 'remaining').amount, 500)
  assert.equal(rows.find(r => r.type === 'remaining').currency, 'CNY')
})

test('ledger: pair rows with a stale group id (subscription re-imported under a new id) still heal on a currency edit', async () => {
  const store = createPreviewStore('2026-12-06')
  const s = await store.request('post', '/api/subscriptions', { name: 'T-Mobile', amount: 1, currency: 'USD', premium_amount: 750, premium_currency: 'USD', remaining_value: 1, remaining_currency: 'USD', start_date: '2024-06-11', next_renewal_date: '2027-09-30', cycle: 'year' })
  // 模拟恢复/导入后的存量：绑定组号还挂着旧订阅编号，与当前 init-<id> 对不上（EDDY 2026-12-06 案例）
  for (const p of store.state.payments) if (p.subscription_id === s.id) p.group_id = 'init-999'
  await store.request('put', `/api/subscriptions/${s.id}`, { premium_currency: 'CNY' })
  const rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.length, 2)
  assert.equal(rows.find(r => r.type === 'premium').currency, 'CNY')
  assert.equal(rows.find(r => r.type === 'premium').amount, 750)
  assert.equal(rows.find(r => r.type === 'remaining').currency, 'USD')
  // 回写后组号顺带修正为当前订阅的 init-<id>
  assert.ok(rows.every(r => r.group_id === `init-${s.id}`))
})

test('ledger: pair rows whose group ids disagree with each other are not pristine and stay untouched', async () => {
  const store = createPreviewStore('2026-12-06')
  const s = await store.request('post', '/api/subscriptions', { name: 'SplitPair', amount: 1, currency: 'USD', premium_amount: 750, premium_currency: 'USD', remaining_value: 1, remaining_currency: 'USD', start_date: '2024-06-11', next_renewal_date: '2027-09-30', cycle: 'year' })
  const pair = store.state.payments.filter(p => p.subscription_id === s.id)
  pair[0].group_id = 'init-111'; pair[1].group_id = 'init-222'
  await store.request('put', `/api/subscriptions/${s.id}`, { premium_currency: 'CNY' })
  const rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows.find(r => r.type === 'premium').currency, 'USD')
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
  await assert.rejects(store.request('post', '/api/payments', { subscription_id: s.id, paid_date: '2026-07-02', amount: 10, type: 'backfill' }), e => e.code === 'PAID_DATE_AFTER_END')
  const dash = await store.request('get', '/api/dashboard')
  assert.equal(dash.year_spend - base.year_spend, 10)
})

test('auto-archive: one calendar month after renewal date, month-end clamped, boundary day excluded', async () => {
  // EDDY 的例子：续费日 3-31，4-5 回来不归档，4-30 当天也不归档，5-1 起归档
  for (const [today, expected] of [['2026-04-05', false], ['2026-04-30', false], ['2026-05-01', true]]) {
    const store = createPreviewStore(today)
    const a = await store.request('post', '/api/subscriptions', { name: 'A-old', amount: 10, cycle: 'month', start_date: '2026-03-31', next_renewal_date: '2026-03-31' })
    await store.request('get', '/api/dashboard')
    const after = await store.request('get', `/api/subscriptions/${a.id}`)
    assert.equal(after.archived, expected, `today=${today}`)
    if (expected) {
      assert.equal(after.archived_via, 'auto')
      assert.equal(after.archived_at, '2026-05-01')
      assert.equal(after.auto_archived_for, '2026-03-31')
    }
  }
  // 月末钳制：1-31 + 1 月 = 2-28，2-28 当天不归档，3-1 起归档
  for (const [today, expected] of [['2026-02-28', false], ['2026-03-01', true]]) {
    const store = createPreviewStore(today)
    const a = await store.request('post', '/api/subscriptions', { name: 'A-clamp', amount: 10, start_date: '2026-01-31', next_renewal_date: '2026-01-31' })
    await store.request('get', '/api/dashboard')
    const after = await store.request('get', `/api/subscriptions/${a.id}`)
    assert.equal(after.archived, expected, `clamp today=${today}`)
    if (expected) assert.equal(after.archived_at, '2026-03-01')
  }
  // 已停用且过期超一月：同样自动归档（规则只看日期）
  const store = createPreviewStore('2026-05-01')
  const d = await store.request('post', '/api/subscriptions', { name: 'A-disabled', amount: 10, is_active: false, start_date: '2026-03-01', next_renewal_date: '2026-03-01' })
  await store.request('get', '/api/dashboard')
  assert.equal((await store.request('get', `/api/subscriptions/${d.id}`)).archived, true)
})

test('auto-archive: exclusions everywhere except cash, notice + dismissal, anti-repeat after manual unarchive', async () => {
  const store = createPreviewStore('2026-05-01')
  const a = await store.request('post', '/api/subscriptions', { name: 'A-old', amount: 10, start_date: '2026-03-31', next_renewal_date: '2026-03-31' })
  const dash = await store.request('get', '/api/dashboard')
  // 演示数据 6 条全生效，A 被归档后不计入；过期名单只剩演示的 SIM 保号
  assert.equal(dash.active_count, 6)
  assert.deepEqual(dash.auto_archived.map(x => x.name), ['A-old'])
  const expired = await store.request('get', '/api/reports/expired')
  assert.ok(!expired.some(s => s.name === 'A-old'))
  assert.ok(expired.some(s => s.name === 'SIM 保号'))
  // 列表：默认不含归档，archived=only 只含归档，详情仍可达
  assert.ok(!(await store.request('get', '/api/subscriptions')).some(s => s.name === 'A-old'))
  assert.deepEqual((await store.request('get', '/api/subscriptions', {}, { archived: 'only' })).map(s => s.name), ['A-old'])
  assert.equal((await store.request('get', `/api/subscriptions/${a.id}`)).archived, true)
  // 现金不动：给已归档订阅补计一笔，月支出照常增加
  const m1 = (await store.request('get', '/api/dashboard')).month_spend
  await store.request('post', '/api/payments', { subscription_id: a.id, paid_date: '2026-05-01', amount: 40, type: 'backfill' })
  assert.equal((await store.request('get', '/api/dashboard')).month_spend, m1 + 40)
  // 横幅已读：点掉后（水位=今天）不再出现
  await store.request('patch', '/api/me', { archive_notice_dismissed_at: '2026-05-01' })
  assert.deepEqual((await store.request('get', '/api/dashboard')).auto_archived, [])
  assert.deepEqual((await store.request('get', '/api/archive-notice')).items, [])
  // 手动取消归档后，续费日期不变 → 不再被自动归档；且重新进入过期名单
  await store.request('put', `/api/subscriptions/${a.id}`, { archived: false, archived_at: null, archived_via: null })
  await store.request('get', '/api/dashboard')
  assert.equal((await store.request('get', `/api/subscriptions/${a.id}`)).archived, false)
  assert.ok((await store.request('get', '/api/reports/expired')).some(s => s.name === 'A-old'))
})

test('renewing an archived subscription unarchives it and a changed renewal date re-arms auto-archive', async () => {
  const store = createPreviewStore('2026-05-01')
  const a = await store.request('post', '/api/subscriptions', { name: 'A-old', amount: 10, cycle: 'month', start_date: '2026-03-31', next_renewal_date: '2026-03-31' })
  await store.request('get', '/api/dashboard')
  assert.equal((await store.request('get', `/api/subscriptions/${a.id}`)).archived, true)
  const renewed = await store.request('post', `/api/subscriptions/${a.id}/renew`, { mode: 'today' })
  assert.equal(renewed.archived, false)
  assert.equal(renewed.next_renewal_date, '2026-06-01')
  // 备份搬到两个月后：新续费日期 6-1 的阈值是 7-1，7-2 应再次自动归档
  const later = createPreviewStore('2026-07-02')
  later.restore(store.backup(), true)
  await later.request('get', '/api/dashboard')
  const after = (await later.request('get', '/api/subscriptions', {}, { include_archived: 'true' })).find(s => s.name === 'A-old')
  assert.equal(after.archived, true)
  assert.equal(after.archived_at, '2026-07-02')
})

test('buyout and dateless subscriptions never auto-archive; manual archive hides from lists but not the notice', async () => {
  const store = createPreviewStore('2026-05-01')
  const b = await store.request('post', '/api/subscriptions', { name: 'B-out', amount: 99, billing_type: 'one_time', start_date: '2026-01-01' })
  await store.request('post', '/api/subscriptions/import-csv', { content: 'name,amount,start_date\nNoDate,10,2026-01-01' })
  await store.request('get', '/api/dashboard')
  assert.equal((await store.request('get', `/api/subscriptions/${b.id}`)).archived, false)
  const all = await store.request('get', '/api/subscriptions', {}, { include_archived: 'true' })
  assert.equal(all.find(s => s.name === 'NoDate').archived, false)
  // 手动归档买断：默认列表消失、归档页签可见、横幅不提示（只提示自动归档）
  await store.request('put', `/api/subscriptions/${b.id}`, { archived: true, archived_via: 'manual', archived_at: '2026-05-01' })
  assert.ok(!(await store.request('get', '/api/subscriptions')).some(s => s.name === 'B-out'))
  assert.ok((await store.request('get', '/api/subscriptions', {}, { archived: 'only' })).some(s => s.name === 'B-out'))
  assert.ok(!(await store.request('get', '/api/dashboard')).auto_archived.some(x => x.name === 'B-out'))
  assert.ok(!(await store.request('get', '/api/reports/one-time')).some(s => s.name === 'B-out'))
})

test('trash lifecycle: soft delete hides, restore returns, purge-payments follow, permanent + 30d expiry finish', async () => {
  const store = createPreviewStore('2026-08-10')
  const mk = async (name) => (await store.request('post', '/api/subscriptions', { name, amount: 100, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, start_date: '2026-08-01', next_renewal_date: '2026-09-01' }))
  const a = await mk('TrashA'), b = await mk('TrashB'), c = await mk('TrashC')
  const base = await store.request('get', '/api/dashboard')
  // 不带流水删除 a：现金不变；列表消失、回收站可见、详情可读；不可编辑/加流水
  await store.request('delete', `/api/subscriptions/${a.id}`)
  assert.equal((await store.request('get', '/api/dashboard')).month_spend, base.month_spend)
  assert.ok(!(await store.request('get', '/api/subscriptions')).some(s => s.id === a.id))
  assert.deepEqual((await store.request('get', '/api/subscriptions', null, { trash: 'only' })).map(s => s.id), [a.id])
  assert.equal((await store.request('get', `/api/subscriptions/${a.id}`)).deleted_at, '2026-08-10')
  await assert.rejects(() => store.request('put', `/api/subscriptions/${a.id}`, { name: 'x' }), /SUBSCRIPTION_IN_TRASH/)
  await assert.rejects(() => store.request('post', `/api/subscriptions/${a.id}/renew`, { mode: 'today' }), /SUBSCRIPTION_IN_TRASH/)
  await assert.rejects(() => store.request('post', '/api/payments', { subscription_id: a.id, paid_date: '2026-08-10', amount: 1, type: 'backfill' }), /SUBSCRIPTION_IN_TRASH/)
  // a 的流水在全部列表里脱敏为孤儿形（照计但不给详情入口）
  const allPays = await store.request('get', '/api/payments')
  const aPay = allPays.find(p => p.name_snapshot === 'TrashA')
  assert.ok(aPay && aPay.subscription_id === null)
  // 恢复 a：原样回来
  await store.request('post', `/api/subscriptions/${a.id}/restore`)
  assert.ok((await store.request('get', '/api/subscriptions')).some(s => s.id === a.id))
  assert.equal((await store.request('get', `/api/subscriptions/${a.id}`)).deleted_at, null)
  // 带流水删除 b：现金立刻减少、流水列表消失；恢复后现金与流水都回来
  const bBase = await store.request('get', '/api/dashboard')
  await store.request('delete', `/api/subscriptions/${b.id}`, { purge_payments: true })
  assert.equal((await store.request('get', '/api/dashboard')).month_spend, Math.round((bBase.month_spend - 100) * 100) / 100)
  assert.ok(!(await store.request('get', '/api/payments')).some(p => p.name_snapshot === 'TrashB'))
  const bDetailPays = await store.request('get', '/api/payments', null, { subscription_id: b.id })
  assert.ok(bDetailPays.length > 0 && bDetailPays.every(p => p.deleted_at))
  await store.request('post', `/api/subscriptions/${b.id}/restore`)
  assert.equal((await store.request('get', '/api/dashboard')).month_spend, bBase.month_spend)
  assert.ok((await store.request('get', '/api/payments')).some(p => p.name_snapshot === 'TrashB' && p.subscription_id === b.id))
  // 彻底删除 b（不带流水口径）：订阅消失，其流水变真孤儿行保留
  await store.request('delete', `/api/subscriptions/${b.id}`)
  await store.request('delete', `/api/subscriptions/${b.id}/permanent`)
  await assert.rejects(() => store.request('get', `/api/subscriptions/${b.id}`), /SUBSCRIPTION_NOT_FOUND/)
  const orphan = (await store.request('get', '/api/payments')).find(p => p.name_snapshot === 'TrashB')
  assert.ok(orphan && orphan.subscription_id === null)
  // 满 30 天自动彻删 c：29 天还在，30 天触发清理
  await store.request('delete', `/api/subscriptions/${c.id}`)
  const row = store.state.subscriptions.find(s => s.id === c.id)
  row.deleted_at = '2026-07-12'
  assert.ok((await store.request('get', '/api/subscriptions', null, { trash: 'only' })).some(s => s.id === c.id))
  row.deleted_at = '2026-07-11'
  assert.ok(!(await store.request('get', '/api/subscriptions', null, { trash: 'only' })).some(s => s.id === c.id))
  await assert.rejects(() => store.request('get', `/api/subscriptions/${c.id}`), /SUBSCRIPTION_NOT_FOUND/)
})
