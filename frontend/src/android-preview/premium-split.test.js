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

test('lists: spend detail and both detail pages render pairs with brace and base-currency hints', () => {
  const spend = read('../views/SpendingDetail.vue')
  assert.ok(spend.includes('pairUp') && spend.includes('PairBrace') && spend.includes("t('sub.delBindAsk'"), 'spend detail pair + bind ask')
  for (const f of ['../views/SubscriptionDetail.vue', './SubscriptionDetail.vue']) {
    const src = read(f)
    assert.ok(src.includes('PairBrace'), f + ' brace')
    assert.ok(src.includes('≈'), f + ' base hint')
    assert.ok(src.includes("premium: 'Premium'"), f + ' premium type label')
  }
})

test('i18n: renamed and new payment labels exist', () => {
  const i18n = read('../i18n/index.js')
  assert.ok(i18n.includes("payInitial: '全部金额'"), 'initial renamed to 全部金额')
  assert.ok(i18n.includes("payPremium: '溢价金额'") && i18n.includes("payRemaining: '剩余价值'"), 'split labels')
  assert.ok(i18n.includes('是否同时删除与本金额绑定的'), 'bind ask copy')
  assert.ok(i18n.includes('可能有 {n} 笔续费未记录，是否补计？'), 'backfill reminder copy')
})
