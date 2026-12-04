import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')

const bulkDeleteModal = read('../components/subscriptions/BulkDeleteModal.vue')
const deleteDialog = read('../components/SubscriptionDeleteDialog.vue')
const purgeDialog = read('../components/SubscriptionPurgeDialog.vue')
const bulkBar = read('../components/subscriptions/BulkBar.vue')
const subsView = read('../views/Subscriptions.vue')
const i18n = read('../i18n/index.js')

test('bulk delete modal: purge-payments checkbox with the shared two-part copy', () => {
  assert.ok(bulkDeleteModal.includes("t('sub.purgePaymentsLabel')"))
  assert.ok(bulkDeleteModal.includes("t('sub.purgePaymentsHint')"))
  assert.ok(bulkDeleteModal.includes('purge: { type: Boolean, default: false }'))
  assert.ok(bulkDeleteModal.includes("'update:purge'"))
  assert.ok(bulkDeleteModal.includes("emit('update:purge', $event.target.checked)"))
})

test('single delete dialog: same two-part purge copy, old consequence-only key retired', () => {
  assert.ok(deleteDialog.includes("t('sub.purgePaymentsLabel')"))
  assert.ok(deleteDialog.includes("t('sub.purgePaymentsHint')"))
  assert.ok(!deleteDialog.includes("t('sub.purgePayments')"))
  assert.ok(!i18n.includes('purgePayments:'))
  assert.ok(i18n.includes("purgePaymentsLabel: '连同付款流水删除'"))
})

test('subscriptions view: bulk delete carries the purge flag on desktop and preview paths', () => {
  assert.ok(subsView.includes(':purge="delPurge"'))
  assert.ok(subsView.includes('purge_payments: purgePayments'))
  assert.ok(subsView.includes("delPurge.value ? { purge_payments: true } : undefined"))
  // 批量删除打开时勾选复位，避免上次的选择残留
  assert.ok(subsView.includes("delPurge.value = false"))
})

test('trash tab: select mode reachable (sort/CSV stay hidden), bulk bar switches to trash actions', () => {
  assert.ok(subsView.includes(':trash="filter === \'trash\'"'))
  assert.ok(subsView.includes('@bulk-restore="bulkRestore"'))
  assert.ok(subsView.includes('@bulk-purge="askBulkPurge"'))
  assert.ok(bulkBar.includes('trash: { type: Boolean, default: false }'))
  assert.ok(bulkBar.includes("emit('bulk-restore')"))
  assert.ok(bulkBar.includes("emit('bulk-purge')"))
  assert.ok(bulkBar.includes("t('sub.bulkRestore')"))
  assert.ok(bulkBar.includes("t('sub.bulkPurge')"))
  // 普通批量动作在回收站模式下不渲染
  assert.ok(bulkBar.includes("v-if=\"!trash && filter !== 'archived'\""))
  assert.ok(bulkBar.includes('v-if="!trash" class="btn sm ghost danger"'))
})

test('bulk restore loops the restore endpoint; bulk purge goes through the shared dialog once', () => {
  assert.ok(subsView.includes('function bulkRestore()'))
  assert.ok(subsView.includes('/restore`'))
  assert.ok(subsView.includes('purgeDlg.value?.openBulk(rows)'))
  assert.ok(purgeDialog.includes('function openBulk(rows)'))
  assert.ok(purgeDialog.includes('defineExpose({ open, openBulk })'))
  assert.ok(purgeDialog.includes("t('sub.bulkPurgeTip'"))
  assert.ok(purgeDialog.includes("emit('done', { ids: okIds })"))
  // 宿主收到 ids 后逐个清选中并刷新
  assert.ok(subsView.includes('Array.isArray(payload.ids)'))
})
