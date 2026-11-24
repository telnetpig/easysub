<template>
  <div>
    <header class="page-head"><h1>{{ t('mobile.detail') }}</h1><button class="btn ghost" @click="goBack">{{ t('mobile.backPage') }}</button></header>
    <template v-if="subscription">
      <section class="card detail-summary"><SubIcon :icon="subscription.icon" :name="subscription.name" :size="56"/><div><h2>{{ subscription.name }}</h2><p v-if="subscription.plan">{{ subscription.plan }}</p><strong class="detail-amount num">{{ subscription.amount.toFixed(2) }} {{ subscription.currency }}</strong><p>{{ subscription.next_renewal_date || t('sub.oneTime') }}</p></div></section>
      <section class="card"><dl class="detail-fields"><div v-for="field in fields" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></div></dl></section>
      <section v-if="progress !== null" class="card app-cycle-progress"><p>{{ t('mobile.cycleElapsed',{n:progress}) }}</p><div role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100" :aria-label="t('mobile.cycleElapsed',{n:progress})" class="life"><i :style="{transform:`scaleX(${progress/100})`}"></i></div></section>
      <section v-if="subscription.remark || subscription.notes" class="card"><h2>{{ t('sub.notes') }}</h2><p class="detail-notes">{{ subscription.remark }}</p><p class="detail-notes">{{ subscription.notes }}</p></section>
      <div class="detail-actions"><router-link v-if="subscription.billing_type === 'recurring'" class="btn" :to="{path:'/subscriptions',query:{renew:subscription.id}}">{{ t('sub.renew') }}</router-link><router-link class="btn ghost" :to="{path:'/subscriptions',query:{edit:subscription.id}}">{{ t('sub.edit') }}</router-link></div>
      <section class="card"><h2>{{ t('sub.payHistory') }}</h2>
        <ul v-if="payments.length" class="pay-list"><li v-for="p in payments" :key="p.id"><span class="num">{{ p.paid_date }}</span><span>{{ payType(p.type) }}</span><span class="num" :class="{ refund: p.amount < 0 }">{{ p.amount.toFixed(2) }} {{ p.currency }}</span><span v-if="p.note" class="muted">{{ p.note }}</span><button class="btn ghost sm" @click="removePayment(p)">{{ t('sub.delete') }}</button></li></ul>
        <p v-else class="muted">{{ t('reports.noData') }}</p>
        <form class="pay-form" @submit.prevent="addPayment">
          <label>{{ t('sub.payDate') }}<input v-model="payForm.paid_date" type="date" required /></label>
          <label>{{ t('reports.amount') }}<input v-model.number="payForm.amount" type="number" step="0.01" required /></label>
          <label>{{ t('reports.type') }}<select v-model="payForm.type"><option value="backfill">{{ t('sub.payBackfill') }}</option><option value="refund">{{ t('sub.payRefundShort') }}</option></select></label>
          <label>{{ t('sub.payNote') }}<input v-model="payForm.note" /></label>
          <button class="btn" type="submit">{{ payForm.type === 'refund' ? t('sub.payRefund') : t('sub.payAdd') }}</button>
          <span v-if="payErr" class="err" role="alert">{{ payErr }}</span>
        </form>
      </section>
      <section class="card app-danger-zone"><h2>{{ t('sub.delete') }}</h2><router-link class="btn danger" :to="{path:'/subscriptions',query:{delete:subscription.id}}">{{ t('sub.delete') }}</router-link></section>
    </template><p v-else role="status">{{ t('reports.noData') }}</p>
  </div>
</template>
<script setup>
import { computed, inject, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import SubIcon from '../components/SubIcon.vue'
import { detailBackTarget } from './ui-behavior.js'
import { billingProgress } from './billing-progress.js'
import { paymentName } from './display-names.js'
const route = useRoute(), router = useRouter(), preview = inject('preview'), { t, locale } = useI18n()
const revision = inject('previewRevision')
function goBack() {
  const state = router.options.history.state
  if (state?.back && detailBackTarget(state) === state.back) router.back()
  else router.replace('/subscriptions')
}
const subscription = computed(() => { revision.value; return preview.state.subscriptions.find(s => s.id === Number(route.params.id)) })
const payments = computed(() => { revision.value; const id = Number(route.params.id); return (preview.state.payments || []).filter(p => p.subscription_id === id).sort((a, b) => b.paid_date.localeCompare(a.paid_date) || b.id - a.id) })
const payForm = reactive({ paid_date: '', amount: null, type: 'backfill', note: '' })
const payErr = ref('')
const payType = type => t('sub.pay' + ({ initial: 'Initial', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }[type] || 'Backfill'))
async function addPayment() {
  payErr.value = ''
  try {
    await api.post('/api/payments', { subscription_id: Number(route.params.id), paid_date: payForm.paid_date, amount: payForm.amount, type: payForm.type, note: payForm.note || null })
    payForm.amount = null; payForm.note = ''
  } catch (e) { payErr.value = e.response?.data?.detail || e.message || 'Error' }
}
async function removePayment(p) {
  if (!confirm(t('sub.payDelete'))) return
  payErr.value = ''
  try { await api.delete(`/api/payments/${p.id}`) } catch (e) { payErr.value = e.response?.data?.detail || e.message || 'Error' }
}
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
    ['start',t('sub.startDate'),s.start_date],['end',t('sub.endDate'),s.end_date],['cycle',t('sub.cycle'),`${s.cycle_count} ${t('sub.' + s.cycle)}`],
    ['last',t('reports.recentPayments'),s.last_renewed_at],
    ...(s.billing_type === 'recurring' ? [['premium',t('sub.premium'),(s.premium_amount || 0) ? String(s.premium_amount) : null],['remaining',t('sub.remaining'),s.remaining_value != null ? String(s.remaining_value) : null]] : []),
    ['remind',t('sub.remindDays'),s.remind_days_before],['trial',t('sub.trialEnd'),s.trial_end],['cancel',t('sub.cancelBy'),s.cancel_by],
    ['card',t('sub.cardLast4'),s.card_last4],['expiry',t('sub.cardExpiry'),s.card_expiry],
    ['ipv4','IPv4',s.ipv4],['ipv6','IPv6',s.ipv6],['family',t('sub.family'),(s.family_members||[]).join('、')],['url','URL',s.url]
    ,['auto-renew',t('sub.autoRenew'),s.auto_renew ? '✓' : '—']
  ]
  return entries.filter(e=>e[2]).map(([key,label,value])=>({key,label,value}))
})
</script>
<style>
.pay-list { list-style: none; margin: 0 0 12px; padding: 0; }
.pay-list li { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.pay-list .refund { color: var(--ok); }
.pay-form { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
.pay-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.pay-form .err { color: var(--danger, #c0392b); }
</style>
