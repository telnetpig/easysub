<template>
  <div>
    <header class="page-head"><h1>{{ t('sub.detailTitle') }}</h1><router-link class="btn ghost" to="/subscriptions">{{ t('nav.subscriptions') }}</router-link></header>
    <template v-if="s">
      <section class="card detail-summary"><SubIcon :icon="s.icon" :name="s.name" :size="56" /><div><h2>{{ s.name }}</h2><p v-if="s.plan">{{ s.plan }}</p><div class="sum-amt"><strong class="num">{{ s.billing_type === 'recurring' ? t('sub.amount') : t('sub.buyoutAmount') }}：{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</strong><p v-if="s.billing_type === 'recurring' && s.next_renewal_date">{{ t('sub.nextRenewal') }}：{{ s.next_renewal_date }}</p><p v-else-if="s.billing_type === 'one_time'" class="life-center">{{ t('sub.lifetime') }}</p></div></div></section>
      <section class="card"><dl class="detail-fields"><div v-for="f in fields" :key="f.key"><dt>{{ f.label }}</dt><dd>{{ f.value }}</dd></div></dl></section>
      <section v-if="s.remark || s.notes" class="card"><h2>{{ t('sub.notes') }}</h2><p>{{ s.remark }}</p><p>{{ s.notes }}</p></section>
      <div class="detail-actions"><router-link v-if="s.billing_type === 'recurring'" class="btn" :to="{ path: '/subscriptions', query: { renew: s.id } }">{{ t('sub.renew') }}</router-link><router-link class="btn ghost" :to="{ path: '/subscriptions', query: { edit: s.id } }">{{ t('sub.edit') }}</router-link><router-link class="btn danger" :to="{ path: '/subscriptions', query: { delete: s.id } }">{{ t('sub.delete') }}</router-link></div>
      <section v-if="payments" class="card"><h2>{{ t('sub.payHistory') }}</h2>
        <ul v-if="payments.length" class="pay-list"><li v-for="p in payments" :key="p.id"><span class="num">{{ p.paid_date }}</span><span>{{ p.type }}</span><span class="num">{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</span><span v-if="p.note" class="muted">{{ p.note }}</span></li></ul>
        <p v-else class="muted">{{ t('reports.noData') }}</p>
      </section>
    </template>
    <p v-else-if="!loading" role="status">{{ t('sub.notFound') }}</p>
  </div>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import SubIcon from '../components/SubIcon.vue'
const route = useRoute(), { t } = useI18n()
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
onMounted(async () => {
  try { s.value = (await api.get(`/api/subscriptions/${route.params.id}`)).data } catch { s.value = null }
  loading.value = false
  try { payments.value = (await api.get('/api/payments', { params: { subscription_id: route.params.id } })).data } catch { payments.value = null }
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
.detail-actions { display: flex; gap: 10px; margin: 14px 0; }
.pay-list { list-style: none; margin: 0; padding: 0; }
.pay-list li { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
</style>
