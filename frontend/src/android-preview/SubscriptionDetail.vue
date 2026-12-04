<template>
  <div>
    <header class="page-head"><h1>{{ t('mobile.detail') }}</h1><button class="btn ghost" @click="goBack">{{ t('mobile.backPage') }}</button></header>
    <template v-if="subscription">
      <section class="card detail-summary"><SubIcon :icon="subscription.icon" :name="subscription.name" :size="56"/><div><h2>{{ subscription.name }}</h2><p v-if="subscription.plan">{{ subscription.plan }}</p><div class="sum-amt"><strong class="detail-amount num">{{ subscription.billing_type === 'recurring' ? t('sub.amount') : t('sub.buyoutAmount') }}：{{ Number(subscription.amount).toFixed(2) }} {{ subscription.currency }}</strong><p v-if="subscription.billing_type === 'recurring' && subscription.next_renewal_date">{{ t('sub.nextRenewal') }}：{{ subscription.next_renewal_date }}</p><p v-else-if="subscription.billing_type === 'one_time'" class="life-center">{{ t('sub.lifetime') }}</p></div></div></section>
      <p v-if="subscription.archived" class="archived-note">{{ subscription.archived_via === 'auto' ? t('sub.autoArchived') : t('sub.manualArchived') }}<template v-if="subscription.archived_at"> · {{ subscription.archived_at }}</template></p>
      <p v-if="subscription.deleted_at" class="archived-note">{{ t('sub.trashNote', { date: subscription.deleted_at, n: trashLeft }) }}</p>
      <section class="card"><dl class="detail-fields"><div v-for="field in fields" :key="field.key"><dt>{{ field.label }}</dt><dd><a v-if="field.key === 'url' && urlHref(field.value)" :href="urlHref(field.value)" target="_blank" rel="noopener noreferrer">{{ field.value }}</a><template v-else>{{ field.value }}</template></dd></div></dl></section>
      <section v-if="progress !== null" class="card app-cycle-progress"><p>{{ t('mobile.cycleElapsed',{n:progress}) }}</p><div role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100" :aria-label="t('mobile.cycleElapsed',{n:progress})" class="life"><i :style="{transform:`scaleX(${progress/100})`}"></i></div></section>
      <section v-if="subscription.remark || subscription.notes" class="card"><h2>{{ t('sub.notes') }}</h2><p class="detail-notes">{{ subscription.remark }}</p><p class="detail-notes">{{ subscription.notes }}</p></section>
      <div v-if="subscription.deleted_at" class="detail-actions"><button class="btn" @click="restoreFromDetail">{{ t('sub.restore') }}</button><button class="btn danger" @click="purgeDlg?.open(subscription)">{{ t('sub.purge') }}</button></div>
      <div v-else class="detail-actions"><button v-if="subscription.billing_type === 'recurring'" class="btn" @click="renewDlg?.open(subscription)">{{ t('sub.renew') }}</button><button class="btn ghost" @click="subForm?.openEdit(subscription)">{{ t('sub.edit') }}</button><button class="btn ghost" @click="toggleArchive">{{ subscription.archived ? t('sub.unarchive') : t('sub.archive') }}</button><button class="btn danger" @click="delDlg?.open(subscription)">{{ t('sub.delete') }}</button></div>
      <SubscriptionForm ref="subForm" />
      <SubscriptionRenewDialog ref="renewDlg" />
      <section class="card" ref="paySection"><h2>{{ t('sub.payHistory') }}</h2>
        <ul v-if="payments.length" class="pay-list"><template v-for="item in payItems" :key="item.pair ? 'pair-' + item.pair[0].group_id : item.row.id"><li v-if="item.row"><span class="num">{{ item.row.paid_date }}</span><span>{{ payType(item.row.type) }}</span><span class="num" :class="{ refund: item.row.amount < 0 }">{{ item.row.amount.toFixed(2) }} {{ item.row.currency }}</span><span v-if="item.row.currency !== baseCur && item.row.amount_in_base != null" class="num muted">≈ {{ Number(item.row.amount_in_base).toFixed(2) }} {{ baseCur }}</span><span v-if="item.row.note" class="muted">{{ item.row.note }}</span><button v-if="!subscription.deleted_at" class="btn ghost sm" @click="removePayment(item.row)">{{ t('sub.delete') }}</button></li><li v-else class="pay-pair"><div class="pair-rows"><div v-for="p in item.pair" :key="p.id" class="pay-line"><span class="num">{{ p.paid_date }}</span><span>{{ payType(p.type) }}</span><span class="num" :class="{ refund: p.amount < 0 }">{{ p.amount.toFixed(2) }} {{ p.currency }}</span><span v-if="p.currency !== baseCur && p.amount_in_base != null" class="num muted">≈ {{ Number(p.amount_in_base).toFixed(2) }} {{ baseCur }}</span><span v-if="p.note" class="muted">{{ p.note }}</span><button v-if="!subscription.deleted_at" class="btn ghost sm" @click="removePayment(p)">{{ t('sub.delete') }}</button></div></div></li></template></ul>
        <p v-else class="muted">{{ t('reports.noData') }}</p>
        <form v-if="!subscription.deleted_at" class="pay-form" @submit.prevent="addPayment">
          <label>{{ t('sub.payDate') }}<input v-model="payForm.paid_date" type="date" required /></label>
          <label>{{ t('reports.amount') }}<input v-model.number="payForm.amount" type="number" step="0.01" required /></label>
          <label>{{ t('sub.currency') }}<select v-model="payForm.currency"><option v-for="c in currencyOptions" :key="c" :value="c">{{ c }}</option></select></label>
          <label>{{ t('reports.type') }}<select v-model="payForm.type"><option value="backfill">{{ t('sub.payBackfill') }}</option><option value="refund">{{ t('sub.payRefundShort') }}</option></select></label>
          <label>{{ t('sub.payNote') }}<input v-model="payForm.note" /></label>
          <button class="btn" type="submit">{{ payForm.type === 'refund' ? t('sub.payRefund') : t('sub.payAdd') }}</button>
          <span v-if="payErr" class="err" role="alert">{{ payErr }}</span>
        </form>
      </section>
      <SubscriptionDeleteDialog ref="delDlg" @done="onDeleted" />
      <SubscriptionPurgeDialog ref="purgeDlg" @done="onDeleted" />
      <SubscriptionArchiveDialog ref="archiveDlg" />
      <BaseModal v-if="bindChoice" style="width:420px" @close="bindChoice = null" v-slot="{ titleId }">
        <p :id="titleId" class="bind-ask">{{ t('sub.delBindAsk', { label: sibLabel(bindChoice.sib) }) }}</p>
        <div class="bind-btns">
          <button class="btn danger-o" @click="chooseBind(true)">{{ t('sub.delBoth') }}</button>
          <button class="btn ghost" @click="chooseBind(false)">{{ t('sub.delOnlyThis') }}</button>
          <button class="btn ghost" @click="bindChoice = null">{{ t('sub.cancel') }}</button>
        </div>
      </BaseModal>
    </template><p v-else role="status">{{ t('sub.notFound') }}</p>
  </div>
</template>
<script setup>
import { computed, inject, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import SubIcon from '../components/SubIcon.vue'
import SubscriptionForm from '../components/SubscriptionForm.vue'
import SubscriptionRenewDialog from '../components/SubscriptionRenewDialog.vue'
import SubscriptionDeleteDialog from '../components/SubscriptionDeleteDialog.vue'
import SubscriptionPurgeDialog from '../components/SubscriptionPurgeDialog.vue'
import SubscriptionArchiveDialog from '../components/SubscriptionArchiveDialog.vue'
import BaseModal from '../components/BaseModal.vue'
import { pairUp, siblingOf, siblingLabel } from '../payment-pairs.js'
import { urlHref } from '../url-href.js'
import { todayYMD } from '../billing-date.js'
import { detailBackTarget } from './ui-behavior.js'
import { billingProgress } from './billing-progress.js'
import { paymentName } from './display-names.js'
const route = useRoute(), router = useRouter(), preview = inject('preview'), { t, locale } = useI18n()
const revision = inject('previewRevision')
const subForm = ref(null), renewDlg = ref(null), delDlg = ref(null), purgeDlg = ref(null), archiveDlg = ref(null)
// 编辑/续费成功后无需手动刷新：保存请求经 preview.request 已 bump revision，本页 computed 会带着新值重渲染。
// 删除=移入回收站（弹窗内完成），done 后回列表页（与桌面详情页一致）。
function onDeleted() { router.push('/subscriptions') }
// 归档/取消归档与桌面详情页同一组字段；保存经 preview.request bump revision，本页 computed 自动重渲染。
async function toggleArchive() {
  const s = subscription.value
  if (!s) return
  // 归档与取消归档都先过确认框防误操作
  if (!await archiveDlg.value.ask({ sub: s, mode: s.archived ? 'unarchive' : 'archive' })) return
  const body = s.archived ? { archived: false, archived_at: null, archived_via: null } : { archived: true, archived_via: 'manual', archived_at: todayYMD() }
  try { await api.put(`/api/subscriptions/${s.id}`, body) } catch { /* 失败时状态不变，以服务端为准 */ }
}
// 回收站只读模式：剩余天数与恢复（恢复免验证；请求 bump revision 后本页自动回到普通模式）
const trashLeft = computed(() => subscription.value?.deleted_at ? Math.max(0, 30 - Math.floor((Date.parse(todayYMD()) - Date.parse(subscription.value.deleted_at)) / 86400000)) : 0)
async function restoreFromDetail() { try { await preview.request('post', `/api/subscriptions/${subscription.value.id}/restore`) } catch { /* 失败时状态不变，以服务端为准 */ } }
function goBack() {
  const state = router.options.history.state
  if (state?.back && detailBackTarget(state) === state.back) router.back()
  else router.replace('/subscriptions')
}
const subscription = computed(() => { revision.value; return preview.state.subscriptions.find(s => s.id === Number(route.params.id)) })
const payments = computed(() => { revision.value; const id = Number(route.params.id); return (preview.state.payments || []).filter(p => p.subscription_id === id).sort((a, b) => b.paid_date.localeCompare(a.paid_date) || b.id - a.id) })
const payItems = computed(() => pairUp(payments.value))
const baseCur = computed(() => preview.state.user.base_currency || 'CNY')
const sibLabel = p => siblingLabel(t, p)
const paySection = ref(null)
const payForm = reactive({ paid_date: '', amount: null, type: 'backfill', note: '', currency: '' })
const payErr = ref('')
const currencyOptions = computed(() => { revision.value; const codes = (preview.state.currencies || []).map(c => typeof c === 'string' ? c : c.code).filter(Boolean); return [...new Set([...codes, subscription.value?.currency, payForm.currency].filter(Boolean))] })
watch(() => subscription.value?.currency, cur => { if (cur && !payForm.currency) payForm.currency = cur }, { immediate: true })
const payType = type => t('sub.pay' + ({ initial: 'Initial', premium: 'Premium', remaining: 'Remaining', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }[type] || 'Backfill'))
async function addPayment() {
  payErr.value = ''
  try {
    await api.post('/api/payments', { subscription_id: Number(route.params.id), paid_date: payForm.paid_date, amount: payForm.amount, type: payForm.type, note: payForm.note || null, currency: payForm.currency || undefined })
    payForm.amount = null; payForm.note = ''
  } catch (e) { payErr.value = e.response?.data?.detail || e.message || 'Error' }
}
// 删绑定行之一先弹三选一（与实际支出明细页同一套询问）；无绑定伙伴时保持原有 confirm 流程
const bindChoice = ref(null)
async function removePayment(p) {
  const sib = siblingOf(payments.value, p)
  if (sib) { bindChoice.value = { p, sib }; return }
  if (!confirm(t('sub.payDelete'))) return
  payErr.value = ''
  try { await api.delete(`/api/payments/${p.id}`) } catch (e) { payErr.value = e.response?.data?.detail || e.message || 'Error' }
}
async function chooseBind(both) {
  const { p, sib } = bindChoice.value
  bindChoice.value = null
  payErr.value = ''
  try {
    await api.delete(`/api/payments/${p.id}`)
    if (both) await api.delete(`/api/payments/${sib.id}`)
  } catch (e) { payErr.value = e.response?.data?.detail || e.message || 'Error' }
}
onMounted(async () => {
  // 补计提醒的「去补计」跳入：定位到付款表单并聚焦金额输入
  if (route.query.pay) {
    await nextTick()
    paySection.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    paySection.value?.querySelector('.pay-form input[type="number"]')?.focus()
  }
})
const progress = computed(() => { revision.value; return subscription.value ? billingProgress(subscription.value) : null })
const fields = computed(() => {
  revision.value
  const s = subscription.value
  if (!s) return []
  const category = preview.state.categories.find(c=>c.id===s.category_id)?.name
  const payment = paymentName(preview.state.payment_methods.find(c=>c.id===s.payment_method_id),locale.value)
  const bundle = preview.state.bundles.find(c=>c.id===s.bundle_id)?.name
  const entries = [
    ['category',t('sub.category'),category],['payment',t('sub.payment'),payment],['bundle',t('mobile.bundles'),bundle],
    ['start',t('sub.startDate'),s.start_date],['end',t('sub.endDate'),s.end_date],['cycle',t('sub.cycle'),s.billing_type === 'recurring' ? `${s.cycle_count} ${t('sub.' + s.cycle)}` : t('sub.oneTime')],
    ['last',t('reports.recentPayments'),s.last_renewed_at],
    ...(s.billing_type === 'recurring' ? [['premium',t('sub.premium'),(s.premium_amount || 0) ? `${Number(s.premium_amount).toFixed(2)} ${s.premium_currency || s.currency}` : null],['remaining',t('sub.remaining'),s.remaining_value != null ? `${Number(s.remaining_value).toFixed(2)} ${s.currency}` : null]] : []),
    ['remind',t('sub.remindDays'),s.remind_days_before],['trial',t('sub.trialEnd'),s.trial_end],['cancel',t('sub.cancelBy'),s.cancel_by],
    ['card',t('sub.cardLast4'),s.card_last4],['expiry',t('sub.cardExpiry'),s.card_expiry],
    ['ipv4','IPv4',s.ipv4],['ipv6','IPv6',s.ipv6],['family',t('sub.family'),(s.family_members||[]).join('、')],['url','URL',s.url]
    ,['auto-renew',t('sub.autoRenew'),s.auto_renew ? '✓' : '—']
  ]
  return entries.filter(e=>e[2]).map(([key,label,value])=>({key,label,value}))
})
</script>
<style>
.archived-note { margin: 12px 2px 0; color: var(--muted, #8a8a8a); font-size: 14px; }
.sum-amt { display: inline-block; }
.sum-amt strong { display: block; }
.sum-amt .life-center { text-align: center; }
.detail-fields dd a { color: var(--accent); word-break: break-all; }
.pay-list { list-style: none; margin: 0 0 12px; padding: 0; }
.pay-list li { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.pay-list .refund { color: var(--ok); }
.pay-form { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
.pay-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.pay-form .err { color: var(--danger, #c0392b); }
.pay-list li.pay-pair { display: block; background: var(--surface-2, rgba(127,127,127,.07)); border: 1px solid var(--border); border-radius: 10px; padding: 0 10px; margin: 6px 0; }
.pair-rows { display: flex; flex-direction: column; }
.pay-line { display: flex; gap: 10px; align-items: center; padding: 7px 0; flex-wrap: wrap; }
.pair-rows .pay-line:first-child { border-bottom: 1px dashed var(--border); }
.bind-ask { font-size: 13px; line-height: 1.6; margin: 4px 0 14px; }
.bind-btns { display: flex; flex-direction: column; gap: 8px; }
.bind-btns .btn { width: 100%; }
.btn.danger-o { background: none; border: 1px solid var(--late); color: var(--late); }
</style>
