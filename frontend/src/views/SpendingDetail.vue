<template>
  <div>
    <header class="page-head"><h1>{{ period }} {{ t('spend.title') }}</h1><router-link class="btn ghost" to="/dashboard">{{ t('nav.dashboard') }}</router-link></header>
    <section class="card">
      <div class="spend-total"><span>{{ t('spend.total') }}</span><strong class="num">{{ total.toFixed(2) }} {{ base }}</strong></div>
      <template v-if="groups">
        <div v-for="g in groups" :key="g.month" class="spend-group">
          <div class="spend-group-head"><span>{{ g.month }}</span><span class="num">{{ t('spend.subtotal') }} {{ g.subtotal.toFixed(2) }} {{ base }}</span></div>
          <ul class="pay-list">
            <li v-for="p in g.rows" :key="p.id">
              <component :is="exists(p) ? 'router-link' : 'div'" :to="exists(p) ? `/subscriptions/${p.subscription_id}` : undefined" class="pay-row">
                <span class="num">{{ p.paid_date }}</span>
                <span class="pay-name">{{ p.name_snapshot || subName(p) }}</span>
                <span class="pay-type">{{ payType(p.type) }}</span>
                <span class="num" :class="{ refund: p.amount < 0 }">{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</span>
                <span v-if="p.currency !== base" class="num muted">≈ {{ baseAmt(p).toFixed(2) }} {{ base }}</span>
                <button class="pay-del" :title="t('sub.delete')" :aria-label="t('sub.delete')" @click.prevent.stop="askDelete(p)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button>
              </component>
            </li>
          </ul>
        </div>
      </template>
      <ul v-else-if="loaded" class="pay-list">
        <li v-for="p in visible" :key="p.id">
          <component :is="exists(p) ? 'router-link' : 'div'" :to="exists(p) ? `/subscriptions/${p.subscription_id}` : undefined" class="pay-row">
            <span class="num">{{ p.paid_date }}</span>
            <span class="pay-name">{{ p.name_snapshot || subName(p) }}</span>
            <span class="pay-type">{{ payType(p.type) }}</span>
            <span class="num" :class="{ refund: p.amount < 0 }">{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</span>
            <span v-if="p.currency !== base" class="num muted">≈ {{ baseAmt(p).toFixed(2) }} {{ base }}</span>
            <button class="pay-del" :title="t('sub.delete')" :aria-label="t('sub.delete')" @click.prevent.stop="askDelete(p)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button>
          </component>
        </li>
      </ul>
      <p v-if="loaded && !totalRows" class="muted">{{ t('reports.noData') }}</p>
    </section>
    <BaseModal v-if="delTarget" style="width:420px" @close="closeDelete" v-slot="{ titleId }">
      <h3 :id="titleId">{{ t('spend.delTitle') }}</h3>
      <p style="font-size:14px;line-height:1.6">{{ t('spend.delTip', { name: delTarget.name_snapshot || subName(delTarget), date: delTarget.paid_date, amount: Number(delTarget.amount).toFixed(2) + ' ' + delTarget.currency }) }}</p>
      <input v-model="pwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')" :placeholder="t('sub.pwdPh')" @keyup.enter="confirmDelete" />
      <p v-if="err" class="del-err" role="alert">{{ err }}</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button class="btn ghost" @click="closeDelete">{{ t('sub.cancel') }}</button>
        <button class="btn danger" :disabled="deleting || !pwd" @click="confirmDelete">{{ t('sub.delete') }}</button>
      </div>
    </BaseModal>
  </div>
</template>
<script setup>
import { computed, inject, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import BaseModal from '../components/BaseModal.vue'
const route = useRoute(), { t } = useI18n()
const androidPreview = inject('preview', null)
const previewRevision = inject('previewRevision', null)
const month = computed(() => /^\d{4}-\d{2}$/.test(route.query.month || '') ? route.query.month : null)
const year = computed(() => month.value ? month.value.slice(0, 4) : (/^\d{4}$/.test(route.query.year || '') ? route.query.year : String(new Date().getFullYear())))
const period = computed(() => month.value || year.value)
const rows = ref(null), subs = ref([]), base = ref('CNY'), loaded = ref(false)
const payType = type => t('sub.pay' + ({ initial: 'Initial', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }[type] || 'Backfill'))
const exists = p => p.subscription_id != null && subs.value.some(s => s.id === p.subscription_id)
const subName = p => subs.value.find(s => s.id === p.subscription_id)?.name || '—'
const filtered = computed(() => (rows.value || []).filter(p => month.value ? p.paid_date.startsWith(month.value) : p.paid_date.startsWith(year.value)))
// 基准币金额：正式接口用 base_amount，预览 store 的行只有 amount_in_base，缺失时回退（有 base_amount 时行为不变）
const baseAmt = p => Number(p.base_amount ?? p.amount_in_base) || 0
// 预览模式下，暂存删除中的付款行（单笔暂存 / purge 订阅）立即隐藏，合计只统计可见行；桌面模式与 filtered 完全一致
const visible = computed(() => {
  let list = filtered.value
  if (androidPreview) {
    if (previewRevision) previewRevision.value
    const payHidden = androidPreview.paymentDeletions?.hiddenIds
    const purgeSubs = androidPreview.deletions?.purgeStagedIds
    if (payHidden || purgeSubs) list = list.filter(p => !(payHidden && payHidden.has(p.id)) && !(purgeSubs && p.subscription_id != null && purgeSubs.has(p.subscription_id)))
  }
  return list
})
const total = computed(() => visible.value.reduce((a, p) => a + baseAmt(p), 0))
const totalRows = computed(() => visible.value.length)
const groups = computed(() => {
  if (month.value) return null
  const byMonth = new Map()
  for (const p of visible.value) {
    const key = p.paid_date.slice(0, 7)
    if (!byMonth.has(key)) byMonth.set(key, [])
    byMonth.get(key).push(p)
  }
  return [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([m, rs]) => ({ month: m, rows: rs, subtotal: rs.reduce((a, p) => a + baseAmt(p), 0) }))
})
async function loadPayments() {
  try { rows.value = (await api.get('/api/payments', { params: { year: year.value } })).data } catch { rows.value = [] }
}
// 单条付款删除：桌面版密码确认后调 DELETE /api/payments/<id>，删完刷新列表与合计；
// 预览版无密码，改为暂存删除（行立即消失、5 秒可撤销），提示条文案带金额便于辨认是哪一笔
const delTarget = ref(null), pwd = ref(''), err = ref(''), deleting = ref(false)
function askDelete(p) {
  if (androidPreview) {
    androidPreview.paymentDeletions.stage([{ id: p.id, name: `${p.name_snapshot || subName(p)} ${Number(p.amount).toFixed(2)} ${p.currency}` }])
    return
  }
  delTarget.value = p; pwd.value = ''; err.value = ''
}
function closeDelete() { delTarget.value = null }
async function confirmDelete() {
  if (!delTarget.value || deleting.value || !pwd.value) return
  deleting.value = true
  err.value = ''
  try {
    await api.delete(`/api/payments/${delTarget.value.id}`, { data: { password: pwd.value } })
    delTarget.value = null
    await loadPayments()
  } catch (e) {
    err.value = e.response?.data?.detail || 'Error'
  } finally {
    deleting.value = false
  }
}
onMounted(async () => {
  try { base.value = (await api.get('/api/auth/me')).data.base_currency || 'CNY' } catch { /* keep default */ }
  try { subs.value = (await api.get('/api/subscriptions', { params: { include_archived: true } })).data } catch { subs.value = [] }
  await loadPayments()
  loaded.value = true
})
</script>
<style>
.spend-total { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 10px; border-bottom: 1px solid var(--border); margin-bottom: 6px; }
.spend-total strong { font-size: 20px; }
.spend-group-head { display: flex; justify-content: space-between; background: var(--surface-2, rgba(127,127,127,.08)); border-radius: 6px; padding: 5px 8px; margin: 12px 0 2px; font-weight: 600; font-size: 13px; }
.pay-list { list-style: none; margin: 0; padding: 0; }
.pay-list li { border-bottom: 1px solid var(--border); }
.pay-row { display: flex; gap: 10px; align-items: center; padding: 7px 0; flex-wrap: wrap; color: inherit; text-decoration: none; }
a.pay-row:hover .pay-name { text-decoration: underline; }
.pay-name { font-weight: 600; }
.pay-type { font-size: 11px; color: var(--text-faint); border: 1px solid var(--border); border-radius: 4px; padding: 0 4px; }
.pay-row .refund { color: var(--late); }
.pay-del { margin-left: auto; background: none; border: 0; color: var(--text-faint); cursor: pointer; padding: 2px 4px; display: inline-flex; align-items: center; }
.pay-del:hover { color: var(--late); }
.del-err { color: var(--late); font-size: 13px; }
</style>
