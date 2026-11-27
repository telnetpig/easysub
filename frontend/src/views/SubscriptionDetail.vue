<template>
  <div>
    <header class="page-head"><h1>{{ t('sub.detailTitle') }}</h1><router-link class="btn ghost" to="/subscriptions">{{ t('nav.subscriptions') }}</router-link></header>
    <template v-if="s">
      <section class="card detail-summary"><SubIcon :icon="s.icon" :name="s.name" :size="56" /><div><h2>{{ s.name }}</h2><p v-if="s.plan">{{ s.plan }}</p><div class="sum-amt"><strong class="num">{{ s.billing_type === 'recurring' ? t('sub.amount') : t('sub.buyoutAmount') }}：{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</strong><p v-if="s.billing_type === 'recurring' && s.next_renewal_date">{{ t('sub.nextRenewal') }}：{{ s.next_renewal_date }}</p><p v-else-if="s.billing_type === 'one_time'" class="life-center">{{ t('sub.lifetime') }}</p></div></div></section>
      <section class="card"><dl class="detail-fields"><div v-for="f in fields" :key="f.key"><dt>{{ f.label }}</dt><dd><a v-if="f.key === 'url' && urlHref(f.value)" :href="urlHref(f.value)" target="_blank" rel="noopener noreferrer">{{ f.value }}</a><template v-else>{{ f.value }}</template></dd></div></dl></section>
      <section v-if="s.remark || s.notes" class="card"><h2>{{ t('sub.notes') }}</h2><p>{{ s.remark }}</p><p>{{ s.notes }}</p></section>
      <p v-if="s.archived" class="archived-note">{{ s.archived_via === 'auto' ? t('sub.autoArchived') : t('sub.manualArchived') }}<template v-if="s.archived_at"> · {{ s.archived_at }}</template></p>
      <div class="detail-actions"><button v-if="s.billing_type === 'recurring'" class="btn" @click="renewDlg?.open(s)">{{ t('sub.renew') }}</button><button class="btn ghost" @click="subForm?.openEdit(s)">{{ t('sub.edit') }}</button><button class="btn ghost" @click="toggleArchive">{{ s.archived ? t('sub.unarchive') : t('sub.archive') }}</button><button class="btn danger" @click="delDlg?.open(s)">{{ t('sub.delete') }}</button></div>
      <SubscriptionForm ref="subForm" @saved="reload" />
      <SubscriptionRenewDialog ref="renewDlg" @done="reload" />
      <SubscriptionDeleteDialog ref="delDlg" @done="onDeleted" />
      <section v-if="payments" class="card"><h2>{{ t('sub.payHistory') }}</h2>
        <ul v-if="payments.length" class="pay-list"><li v-for="p in payments" :key="p.id"><span class="num">{{ p.paid_date }}</span><span>{{ payType(p.type) }}</span><span class="num">{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</span><span v-if="p.note" class="muted">{{ p.note }}</span></li></ul>
        <p v-else class="muted">{{ t('reports.noData') }}</p>
      </section>
    </template>
    <p v-else-if="!loading" role="status">{{ t('sub.notFound') }}</p>
  </div>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import SubIcon from '../components/SubIcon.vue'
import SubscriptionForm from '../components/SubscriptionForm.vue'
import SubscriptionRenewDialog from '../components/SubscriptionRenewDialog.vue'
import SubscriptionDeleteDialog from '../components/SubscriptionDeleteDialog.vue'
import { urlHref } from '../url-href.js'
import { todayYMD } from '../billing-date.js'
const route = useRoute(), router = useRouter(), { t } = useI18n()
const subForm = ref(null), renewDlg = ref(null), delDlg = ref(null)
const payType = type => t('sub.pay' + ({ initial: 'Initial', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }[type] || 'Backfill'))
function onDeleted() { router.push('/subscriptions') }
const s = ref(null), payments = ref(null), loading = ref(true)
const fields = computed(() => {
  if (!s.value) return []
  const x = s.value
  const entries = [
    ['category', t('sub.category'), x.category_name], ['start', t('sub.startDate'), x.start_date], ['end', t('sub.endDate'), x.end_date],
    ['cycle', t('sub.cycle'), x.billing_type === 'recurring' ? `${x.cycle_count} ${t('sub.' + x.cycle)}` : t('sub.oneTime')],
    ['last', t('reports.recentPayments'), x.last_renewed_at], ['remind', t('sub.remindDays'), x.remind_days_before],
    ['trial', t('sub.trialEnd'), x.trial_end], ['cancel', t('sub.cancelBy'), x.cancel_by], ['url', 'URL', x.url],
    ['auto-renew', t('sub.autoRenew'), x.auto_renew ? '✓' : '—'],
    ...(x.billing_type === 'recurring' ? [['premium', t('sub.premium'), x.premium_amount ? String(x.premium_amount) : null], ['remaining', t('sub.remaining'), x.remaining_value != null ? String(x.remaining_value) : null]] : [])
  ]
  return entries.filter(e => e[2]).map(([key, label, value]) => ({ key, label, value }))
})
async function toggleArchive() {
  if (!s.value) return
  const body = s.value.archived ? { archived: false, archived_at: null, archived_via: null } : { archived: true, archived_via: 'manual', archived_at: todayYMD() }
  try { await api.put(`/api/subscriptions/${s.value.id}`, body) } catch { /* 失败时也刷新，以服务端状态为准 */ }
  reload()
}
async function reload() {
  try { s.value = (await api.get(`/api/subscriptions/${route.params.id}`)).data } catch { s.value = null }
  loading.value = false
  try { payments.value = (await api.get('/api/payments', { params: { subscription_id: route.params.id } })).data } catch { payments.value = null }
}
onMounted(reload)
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
</style>
