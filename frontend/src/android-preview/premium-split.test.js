import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pairUp, siblingOf } from '../payment-pairs.js'

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')

test('pairUp: bound rows merge premium-first, singles pass through, unpaired group stays single', () => {
  const rows = [
    { id: 3, type: 'remaining', group_id: 'g1' },
    { id: 2, type: 'premium', group_id: 'g1' },
    { id: 1, type: 'renewal', group_id: null },
  ]
  const items = pairUp(rows)
  assert.equal(items.length, 2)
  assert.deepEqual(items[0].pair.map(r => r.type), ['premium', 'remaining'])
  assert.equal(items[1].row.type, 'renewal')
  const lone = pairUp([{ id: 9, type: 'premium', group_id: 'gx' }])
  assert.equal(lone[0].row.id, 9)
})

test('siblingOf: finds the other bound row only within the same group', () => {
  const rows = [
    { id: 1, type: 'premium', group_id: 'g1' },
    { id: 2, type: 'remaining', group_id: 'g1' },
    { id: 3, type: 'renewal', group_id: null },
  ]
  assert.equal(siblingOf(rows, rows[0]).id, 2)
  assert.equal(siblingOf(rows, rows[1]).id, 1)
  assert.equal(siblingOf(rows, rows[2]), null)
})

test('form: premium has its own currency select, first-cycle row is gone, backfill reminder is wired', () => {
  const form = read('../components/SubscriptionForm.vue')
  assert.ok(form.includes('v-model="form.premium_currency"'), 'premium currency select')
  assert.ok(!form.includes("t('sub.firstCycle')"), 'first-cycle display removed')
  assert.ok(form.includes("t('sub.backfillRemind'"), 'reminder copy')
  assert.ok(form.includes('missedRenewals'), 'step-count helper')
})

test('form: remaining value has its own currency select, estimate is gone, detail pages show remaining currency', () => {
  const form = read('../components/SubscriptionForm.vue')
  assert.ok(form.includes('v-model="form.remaining_currency"'), 'remaining currency select')
  assert.ok(!form.includes('estimateRemaining'), 'estimate function/link removed')
  assert.ok(!form.includes('minusOneCycle'), 'estimate helper removed')
  assert.ok(!form.includes('est-link'), 'estimate link style removed')
  for (const f of ['../views/SubscriptionDetail.vue', './SubscriptionDetail.vue']) {
    assert.ok(read(f).includes('remaining_currency'), f + ' shows remaining currency')
  }
})

test('lists: spend detail and both detail pages render pairs as tinted groups (no brace) with base-currency hints', () => {
  const spend = read('../views/SpendingDetail.vue')
  assert.ok(spend.includes('pairUp') && spend.includes('pay-pair') && spend.includes("t('sub.delBindAsk'"), 'spend detail pair + bind ask')
  assert.ok(!spend.includes('PairBrace'), 'spend detail brace removed')
  for (const f of ['../views/SubscriptionDetail.vue', './SubscriptionDetail.vue']) {
    const src = read(f)
    assert.ok(!src.includes('PairBrace'), f + ' brace removed')
    assert.ok(src.includes('pay-pair'), f + ' tinted pair group')
    assert.ok(src.includes('≈'), f + ' base hint')
    assert.ok(src.includes("premium: 'Premium'"), f + ' premium type label')
  }
})

test('pay form: currency select wired in both detail pages; detail fields show currencies at 2dp', () => {
  for (const f of ['../views/SubscriptionDetail.vue', './SubscriptionDetail.vue']) {
    const src = read(f)
    assert.ok(src.includes('v-model="payForm.currency"'), f + ' currency select')
    assert.ok(src.includes('currency: payForm.currency'), f + ' currency in addPayment body')
    assert.ok(src.includes('premium_currency || '), f + ' premium field shows its own currency')
    assert.ok(src.includes('remaining_value).toFixed(2)') || src.includes('remaining_value != null ? `${Number(s.remaining_value).toFixed(2)}'), f + ' remaining at 2dp with currency')
  }
})

test('spend detail: year/month switcher driven by years present in payments', () => {
  const spend = read('../views/SpendingDetail.vue')
  assert.ok(spend.includes("t('spend.year')") && spend.includes('switchYear') && spend.includes('yearOptions'), 'year switch')
  assert.ok(spend.includes("t('spend.month')") && spend.includes('switchMonth') && spend.includes('monthOptions'), 'month switch')
  assert.ok(spend.includes("t('spend.allMonths')"), 'month dropdown has an All option in both views')
  assert.ok(!spend.includes('<label v-if="month">{{ t(\'spend.month\') }}'), 'month dropdown is not month-view-only')
})

test('i18n: backfill/refund type labels renamed in zh; spend switch labels in all locales', () => {
  const i18n = read('../i18n/index.js')
  assert.ok(i18n.includes("payBackfill: '补计支出'"), 'backfill renamed to 补计支出')
  assert.ok(i18n.includes("payRefundShort: '补计回款'"), 'refund renamed to 补计回款')
  assert.ok(!i18n.includes("payBackfill: '补计金额'"), 'old backfill label gone')
  assert.ok(i18n.includes("year: '年份'") && i18n.includes("year: 'Year'") && i18n.includes("year: 'Год'"), 'spend year labels')
  assert.ok(i18n.includes("month: '月份'") && i18n.includes("month: 'Month'") && i18n.includes("month: 'Месяц'"), 'spend month labels')
  assert.ok(i18n.includes("allMonths: '全部'") && i18n.includes("allMonths: 'All'") && i18n.includes("allMonths: 'Все'"), 'spend all-months labels')
})

test('i18n: renamed and new payment labels exist', () => {
  const i18n = read('../i18n/index.js')
  assert.ok(i18n.includes("payInitial: '全部金额'"), 'initial renamed to 全部金额')
  assert.ok(i18n.includes("payPremium: '溢价金额'") && i18n.includes("payRemaining: '剩余价值'"), 'split labels')
  assert.ok(i18n.includes('是否同时删除与本金额绑定的'), 'bind ask copy')
  assert.ok(i18n.includes('可能有 {n} 笔续费未记录，是否补计？'), 'backfill reminder copy')
})
