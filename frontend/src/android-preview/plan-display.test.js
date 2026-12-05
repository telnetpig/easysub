import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createPreviewStore } from './store.js'

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')

const form = read('../components/SubscriptionForm.vue')
const mobileList = read('./MobileSubscriptionList.vue')
const reports = read('../views/Reports.vue')
const dashboard = read('../views/Dashboard.vue')
const spending = read('../views/SpendingDetail.vue')
const spendRow = read('../components/SpendPayRow.vue')
const i18n = read('../i18n/index.js')
const detailWeb = read('../views/SubscriptionDetail.vue')
const detailMobile = read('./SubscriptionDetail.vue')

test('store: payments snapshot the plan; recent-payments endpoint serves plan (snapshot first, live fallback)', async () => {
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'Gandi', plan: 'abc.com', amount: 1, currency: 'USD', start_date: '2026-07-01', next_renewal_date: '2027-07-01', cycle: 'year' })
  const rows = await store.request('get', '/api/payments', {}, { subscription_id: s.id })
  assert.equal(rows[0].plan_snapshot, 'abc.com')
  const recent = await store.request('get', '/api/reports/recent-payments')
  const item = recent.items.find(i => i.subscription_id === s.id)
  assert.equal(item.plan, 'abc.com')
  // 订阅改套餐后，老流水仍报快照里的套餐
  await store.request('put', `/api/subscriptions/${s.id}`, { plan: 'xyz.com' })
  const recent2 = await store.request('get', '/api/reports/recent-payments')
  assert.equal(recent2.items.find(i => i.subscription_id === s.id).plan, 'abc.com')
})

test('form: plan required on create only; missing renewal + plan stack in that order', () => {
  assert.ok(form.includes("if (!payload.id && !(payload.plan || '').trim()) missing.push(t('errors.PLAN_REQUIRED'))"))
  assert.ok(form.includes("missing.push(t('errors.RENEWAL_DATE_REQUIRED'))"))
  assert.ok(form.indexOf('RENEWAL_DATE_REQUIRED') < form.lastIndexOf('PLAN_REQUIRED'))
  assert.ok(form.includes("missing.join('\\n')"))
  assert.ok(form.includes('white-space: pre-line'))
  assert.ok(i18n.includes("PLAN_REQUIRED: '请填写套餐'"))
  // 买断时金额标签显示「买断金额」，与详情页两端的既有口径一致
  assert.ok(form.includes("form.billing_type === 'one_time' ? t('sub.buyoutAmount') : t('sub.amount')"))
})

test('detail: buyout lifetime line is left-aligned with the header (no life-center) on both ends', () => {
  assert.ok(!detailWeb.includes('life-center'))
  assert.ok(!detailMobile.includes('life-center'))
})

test('form: new subscription cycle defaults to year (EDDY 2026-12-05; was month)', () => {
  assert.ok(form.includes("cycle: 'year', cycle_count: 1"))
  assert.ok(!form.includes("cycle: 'month', cycle_count: 1"))
})

test('store: normalize fallback cycle is year too (EDDY 2026-12-05, follows the form default)', async () => {
  const { createPreviewStore } = await import('./store.js')
  const store = createPreviewStore('2026-07-01')
  const s = await store.request('post', '/api/subscriptions', { name: 'NoCycle', amount: 12, start_date: '2026-07-01', next_renewal_date: '2027-07-01' })
  assert.equal(s.cycle, 'year')
})

test('mobile list: plan wins the second line over remark', () => {
  assert.ok(mobileList.includes('s.plan || s.remark || s.next_renewal_date'))
})

test('reports: recent payments split name/plan onto two lines; upcoming second line is plan only', () => {
  assert.ok(reports.includes('<div class="lr-name">{{ p.name }}</div>'))
  assert.ok(reports.includes("{{ p.plan || p.category || catName(null) }} · {{ payLabel(p) }}"))
  assert.ok(reports.includes('<div v-if="s.plan" class="lr-sub">{{ s.plan }}</div>'))
})

test('reports: expired mirrors upcoming (plan-only second line); one-time and drill split name/plan like recent payments', () => {
  // 即将到期 + 已过期：第二行只留套餐，共两处
  assert.equal(reports.split('<div v-if="s.plan" class="lr-sub">{{ s.plan }}</div>').length - 1, 2)
  // 买断 + 钻取：名称单独一行，第二行套餐优先、分类回退，共两处
  assert.equal(reports.split('{{ s.plan || catName(s.category_id) }}').length - 1, 2)
})

test('reports: ranking and category-detail rows keep inline layout but with hyphen -套餐', () => {
  assert.equal(reports.split('class="lr-plan">-{{ s.plan }}</span>').length - 1, 3)
  assert.ok(!reports.includes('class="lr-plan"> · '))
})

test('dashboard: upcoming, category overview and recent all suffix -plan', () => {
  assert.equal(dashboard.split('class="muted">-{{ s.plan }}</span>').length - 1, 3)
})

test('spending detail: rows addressed by composed 名称-套餐 label', () => {
  assert.ok(spending.includes('const dispName = p =>'))
  assert.ok(spending.includes('`${n}-${pl}`'))
  assert.ok(spending.includes('p.plan_snapshot'))
  assert.ok(spendRow.includes('<span class="pay-name">{{ name }}</span>'))
})

test('dashboard: category overview short days use the trilingual daysShort key, no hard-coded d suffix', () => {
  assert.ok(dashboard.includes("t('dashboard.daysShort'"), 'dueShort uses daysShort')
  assert.ok(!dashboard.includes('`${d}d`'), 'hard-coded d suffix removed')
  const i18n = read('../i18n/index.js')
  assert.ok(i18n.includes("daysShort: '{n} 天'"), 'zh daysShort')
  assert.ok(i18n.includes("daysShort: '{n}d'"), 'en daysShort')
  assert.ok(i18n.includes("daysShort: '{n} дн.'"), 'ru daysShort')
})
