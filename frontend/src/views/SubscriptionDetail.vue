<template>
  <div>
    <header class="page-head"><h1>{{ t('sub.detailTitle') }}</h1><router-link class="btn ghost" to="/subscriptions">{{ t('nav.subscriptions') }}</router-link></header>
    <template v-if="s">
      <section class="card detail-summary"><SubIcon :icon="s.icon" :name="s.name" :size="56" /><div><h2>{{ s.name }}</h2><p v-if="s.plan">{{ s.plan }}</p><div class="sum-amt"><strong class="num">{{ s.billing_type === 'recurring' ? t('sub.amount') : t('sub.buyoutAmount') }}：{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</strong><p v-if="s.billing_type === 'recurring' && s.next_renewal_date">{{ t('sub.nextRenewal') }}：{{ s.next_renewal_date }}</p><p v-else-if="s.billing_type === 'one_time'" class="life-center">{{ t('sub.lifetime') }}</p></div></div></section>
      <section class="card"><dl class="detail-fields"><div v-for="f in fields" :key="f.key"><dt>{{ f.label }}</dt><dd><a v-if="f.key === 'url' && urlHref(f.value)" :href="urlHref(f.value)" target="_blank" rel="noopener noreferrer">{{ f.value }}</a><template v-else>{{ f.value }}</template></dd></div></dl></section>
      <section v-if="s.remark || s.notes" class="card"><h2>{{ t('sub.notes') }}</h2><p>{{ s.remark }}</p><p>{{ s.notes }}</p></section>
      <p v-if="s.archived" class="archived-note">{{ s.archived_via === 'auto' ? t('sub.autoArchived') : t('sub.manualArchived') }}<template v-if="s.archived_at"> · {{ s.archived_at }}</template></p>
      <p v-if="s.deleted_at" class="archived-note">{{ t('sub.trashNote', { date: s.deleted_at, n: trashLeft }) }}</p>
      <div v-if="s.deleted_at" class="detail-actions"><button class="btn" @click="restoreFromDetail">{{ t('sub.restore') }}</button><button class="btn danger" @click="purgeDlg?.open(s)">{{ t('sub.purge') }}</button></div>
      <div v-else class="detail-actions"><button v-if="s.billing_type === 'recurring'" class="btn" @click="renewDlg?.open(s)">{{ t('sub.renew') }}</button><button class="btn ghost" @click="subForm?.openEdit(s)">{{ t('sub.edit') }}</button><button class="btn ghost" @click="toggleArchive">{{ s.archived ? t('sub.unarchive') : t('sub.archive') }}</button><button class="btn danger" @click="delDlg?.open(s)">{{ t('sub.delete') }}</button></div>
      <SubscriptionForm ref="subForm" @saved="reload" />
      <SubscriptionRenewDialog ref="renewDlg" @done="reload" />
      <SubscriptionDeleteDialog ref="delDlg" @done="onDeleted" />
      <SubscriptionPurgeDialog ref="purgeDlg" @done="onDeleted" />
      <SubscriptionArchiveDialog ref="archiveDlg" />
      <section v-if="payments" class="card" ref="paySection"><h2>{{ t('sub.payHistory') }}</h2>
        <ul v-if="payments.length" class="pay-list"><template v-for="item in payItems" :key="item.pair ? 'pair-' + item.pair[0].group_id : item.row.id"><li v-if="item.row"><span class="num">{{ item.row.paid_date }}</span><span>{{ payType(item.row.type) }}</span><span class="num">{{ Number(item.row.amount).toFixed(2) }} {{ item.row.currency }}</span><span v-if="item.row.currency !== base && item.row.amount_in_base != null" class="num muted">≈ {{ Number(item.row.amount_in_base).toFixed(2) }} {{ base }}</span><span v-if="item.row.note" class="muted">{{ item.row.note }}</span><button v-if="!s.deleted_at" class="btn ghost sm" @click="askDeletePay(item.row)">{{ t('sub.delete') }}</button></li><li v-else class="pay-pair"><div class="pair-rows"><div v-for="p in item.pair" :key="p.id" class="pay-line"><span class="num">{{ p.paid_date }}</span><span>{{ payType(p.type) }}</span><span class="num">{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</span><span v-if="p.currency !== base && p.amount_in_base != null" class="num muted">≈ {{ Number(p.amount_in_base).toFixed(2) }} {{ base }}</span><span v-if="p.note" class="muted">{{ p.note }}</span><button v-if="!s.deleted_at" class="btn ghost sm" @click="askDeletePay(p)">{{ t('sub.delete') }}</button></div></div></li></template></ul>
        <p v-else class="muted">{{ t('reports.noData') }}</p>
        <form v-if="!s.deleted_at" class="pay-form" @submit.prevent="addPayment">
          <label>{{ t('sub.payDate') }}<input v-model="payForm.paid_date" type="date" required /></label>
          <label>{{ t('reports.amount') }}<input v-model.number="payForm.amount" type="number" step="0.01" required /></label>
          <label>{{ t('sub.currency') }}<select v-model="payForm.currency"><option v-for="c in currencyOptions" :key="c" :value="c">{{ c }}</option></select></label>
          <label>{{ t('reports.type') }}<select v-model="payForm.type"><option value="backfill">{{ t('sub.payBackfill') }}</option><option value="refund">{{ t('sub.payRefundShort') }}</option></select></label>
          <label>{{ t('sub.payNote') }}<input v-model="payForm.note" /></label>
          <button class="btn" type="submit">{{ payForm.type === 'refund' ? t('sub.payRefund') : t('sub.payAdd') }}</button>
          <span v-if="payErr" class="err" role="alert">{{ payErr }}</span>
        </form>
      </section>
    </template>
    <BaseModal v-if="delPayTarget" style="width:420px" @close="closeDeletePay" v-slot="{ titleId }">
      <h3 :id="titleId">{{ t('spend.delTitle') }}</h3>
      <p style="font-size:14px;line-height:1.6">{{ t('spend.delTip', { name: delPayTarget.name_snapshot || (s && s.name) || '', date: delPayTarget.paid_date, amount: Number(delPayTarget.amount).toFixed(2) + ' ' + delPayTarget.currency }) }}</p>
      <template v-if="delPaySibling">
        <p style="font-size:14px;line-height:1.6">{{ t('sub.delBindAsk', { label: sibLabel(delPaySibling) }) }}</p>
        <label class="bind-check"><input type="checkbox" v-model="delPayBindToo" /> {{ t('sub.delBindCheck', { label: sibLabel(delPaySibling) }) }}</label>
      </template>
      <input v-model="payPwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')" :placeholder="t('sub.pwdPh')" @keyup.enter="confirmDeletePay" />
      <p v-if="payDelErr" class="del-err" role="alert">{{ payDelErr }}</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button class="btn ghost" @click="closeDeletePay">{{ t('sub.cancel') }}</button>
        <button class="btn danger" :disabled="payDeleting || !payPwd" @click="confirmDeletePay">{{ t('sub.delete') }}</button>
      </div>
    </BaseModal>
    <p v-if="!s && !loading" role="status">{{ t('sub.notFound') }}</p>
  </div>
</template>
<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import SubIcon from '../components/SubIcon.vue'
import BaseModal from '../components/BaseModal.vue'
import { paymentName } from '../android-preview/display-names.js'
import SubscriptionForm from '../components/SubscriptionForm.vue'
import SubscriptionRenewDialog from '../components/SubscriptionRenewDialog.vue'
import SubscriptionDeleteDialog from '../components/SubscriptionDeleteDialog.vue'
import SubscriptionPurgeDialog from '../components/SubscriptionPurgeDialog.vue'
import SubscriptionArchiveDialog from '../components/SubscriptionArchiveDialog.vue'
import { pairUp, siblingOf, siblingLabel } from '../payment-pairs.js'
import { urlHref } from '../url-href.js'
import { todayYMD } from '../billing-date.js'
const route = useRoute(), router = useRouter(), { t, locale } = useI18n()
const subForm = ref(null), renewDlg = ref(null), delDlg = ref(null), purgeDlg = ref(null), archiveDlg = ref(null)
const payType = type => t('sub.pay' + ({ initial: 'Initial', premium: 'Premium', remaining: 'Remaining', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }[type] || 'Backfill'))
const sibLabel = p => siblingLabel(t, p)
const base = ref('CNY'), paySection = ref(null)
const payItems = computed(() => pairUp(payments.value || []))
function onDeleted() { router.push('/subscriptions') }
// 回收站只读模式：剩余天数与恢复（恢复免验证，成功后本页回到普通模式）
const trashLeft = computed(() => s.value?.deleted_at ? Math.max(0, 30 - Math.floor((Date.parse(todayYMD()) - Date.parse(s.value.deleted_at)) / 86400000)) : 0)
async function restoreFromDetail() { try { await api.post(`/api/subscriptions/${s.value.id}/restore`) } catch { /* 失败也刷新，以服务端状态为准 */ } reload() }
const s = ref(null), payments = ref(null), loading = ref(true)
const payMethods = ref([]), bundles = ref([])
// 补计/回款表单：与手机详情同一接口（回款负号由服务端统一处理）
const payForm = reactive({ paid_date: '', amount: null, type: 'backfill', note: '', currency: '' })
const payErr = ref('')
const currencies = ref([])
const currencyOptions = computed(() => [...new Set([...currencies.value, s.value?.currency, payForm.currency].filter(Boolean))])
async function addPayment() {
  payErr.value = ''
  try {
    await api.post('/api/payments', { subscription_id: Number(route.params.id), paid_date: payForm.paid_date, amount: payForm.amount, type: payForm.type, note: payForm.note || null, currency: payForm.currency || undefined })
    payForm.amount = null; payForm.note = ''
    reload()
  } catch (e) { payErr.value = e.response?.data?.detail || e.message || 'Error' }
}
// 单条付款删除：与实际支出明细页一致，密码确认后 DELETE（密码随请求体提交校验）
const delPayTarget = ref(null), payPwd = ref(''), payDelErr = ref(''), payDeleting = ref(false), delPayBindToo = ref(true)
const delPaySibling = computed(() => delPayTarget.value ? siblingOf(payments.value || [], delPayTarget.value) : null)
function askDeletePay(p) { delPayTarget.value = p; payPwd.value = ''; payDelErr.value = ''; delPayBindToo.value = true }
function closeDeletePay() { delPayTarget.value = null }
async function confirmDeletePay() {
  if (!delPayTarget.value || payDeleting.value || !payPwd.value) return
  payDeleting.value = true
  payDelErr.value = ''
  try {
    await api.delete(`/api/payments/${delPayTarget.value.id}`, { data: { password: payPwd.value } })
    if (delPaySibling.value && delPayBindToo.value) await api.delete(`/api/payments/${delPaySibling.value.id}`, { data: { password: payPwd.value } })
    delPayTarget.value = null
    reload()
  } catch (e) {
    payDelErr.value = e.response?.data?.detail || 'Error'
  } finally {
    payDeleting.value = false
  }
}
const fields = computed(() => {
  if (!s.value) return []
  const x = s.value
  const entries = [
    ['category', t('sub.category'), x.category_name],
    ['payment', t('sub.payment'), paymentName(payMethods.value.find(m => m.id === x.payment_method_id), locale.value)],
    ['bundle', t('mobile.bundles'), bundles.value.find(b => b.id === x.bundle_id)?.name],
    ['start', t('sub.startDate'), x.start_date], ['end', t('sub.endDate'), x.end_date],
    ['cycle', t('sub.cycle'), x.billing_type === 'recurring' ? `${x.cycle_count} ${t('sub.' + x.cycle)}` : t('sub.oneTime')],
    ['last', t('reports.recentPayments'), x.last_renewed_at], ['remind', t('sub.remindDays'), x.remind_days_before],
    ['trial', t('sub.trialEnd'), x.trial_end], ['cancel', t('sub.cancelBy'), x.cancel_by],
    ['card', t('sub.cardLast4'), x.card_last4], ['expiry', t('sub.cardExpiry'), x.card_expiry],
    ['ipv4', 'IPv4', x.ipv4], ['ipv6', 'IPv6', x.ipv6], ['family', t('sub.family'), (x.family_members || []).join('、') || null],
    ['url', 'URL', x.url],
    ['auto-renew', t('sub.autoRenew'), x.auto_renew ? '✓' : '—'],
    ...(x.billing_type === 'recurring' ? [['premium', t('sub.premium'), x.premium_amount ? `${Number(x.premium_amount).toFixed(2)} ${x.premium_currency || x.currency}` : null], ['remaining', t('sub.remaining'), x.remaining_value != null ? `${Number(x.remaining_value).toFixed(2)} ${x.currency}` : null]] : [])
  ]
  return entries.filter(e => e[2]).map(([key, label, value]) => ({ key, label, value }))
})
async function toggleArchive() {
  if (!s.value) return
  // 归档与取消归档都先过确认框防误操作
  if (!await archiveDlg.value.ask({ sub: s.value, mode: s.value.archived ? 'unarchive' : 'archive' })) return
  const body = s.value.archived ? { archived: false, archived_at: null, archived_via: null } : { archived: true, archived_via: 'manual', archived_at: todayYMD() }
  try { await api.put(`/api/subscriptions/${s.value.id}`, body) } catch { /* 失败时也刷新，以服务端状态为准 */ }
  reload()
}
async function reload() {
  try { base.value = (await api.get('/api/auth/me')).data.base_currency || 'CNY' } catch { /* keep default */ }
  try { s.value = (await api.get(`/api/subscriptions/${route.params.id}`)).data } catch { s.value = null }
  if (s.value && !payForm.currency) payForm.currency = s.value.currency
  try { currencies.value = (await api.get('/api/currencies')).data.map(c => typeof c === 'string' ? c : c.code).filter(Boolean) } catch { currencies.value = [] }
  loading.value = false
  try { payments.value = (await api.get('/api/payments', { params: { subscription_id: route.params.id } })).data } catch { payments.value = null }
  try { payMethods.value = (await api.get('/api/payment-methods')).data } catch { payMethods.value = [] }
  try { bundles.value = (await api.get('/api/bundles')).data } catch { bundles.value = [] }
}
onMounted(async () => {
  await reload()
  // 补计提醒的「去补计」跳入：定位到付款表单并聚焦金额输入
  if (route.query.pay) {
    await nextTick()
    paySection.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    paySection.value?.querySelector('.pay-form input[type="number"]')?.focus()
  }
})
</script>
<style>
.detail-summary { display: flex; gap: 16px; align-items: center; }
.sum-amt { display: inline-block; }
.sum-amt strong { display: block; }
.sum-amt .life-center { text-align: center; }
.detail-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px 20px; margin: 0; }
.detail-fields dt { font-size: 12px; color: var(--text-faint); }
.detail-fields dd { margin: 2px 0 0; }
.detail-fields dd a { color: var(--accent); word-break: break-all; }
.detail-actions { display: flex; gap: 10px; margin: 14px 0; }
.archived-note { margin: 12px 2px 0; color: var(--muted, #8a8a8a); font-size: 14px; }
.pay-list { list-style: none; margin: 0; padding: 0; }
.pay-list li { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.pay-form { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; margin-top: 12px; }
.pay-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.pay-form .err { color: var(--danger, #c0392b); }
.del-err { color: var(--late); font-size: 13px; }
.pay-list li.pay-pair { display: block; background: var(--surface-2, rgba(127,127,127,.07)); border: 1px solid var(--border); border-radius: 10px; padding: 0 10px; margin: 6px 0; }
.pair-rows { display: flex; flex-direction: column; }
.pay-line { display: flex; gap: 10px; align-items: center; padding: 7px 0; flex-wrap: wrap; }
.pair-rows .pay-line:first-child { border-bottom: 1px dashed var(--border); }
.bind-check { display: flex; align-items: center; gap: 8px; font-size: 14px; background: var(--surface-2, rgba(127,127,127,.08)); border-radius: 8px; padding: 9px 11px; margin: 10px 0 12px; cursor: pointer; }
</style>
