<template>
  <div>
    <header class="page-head spend-head"><h1>{{ period }} {{ t('spend.title') }}</h1><div class="spend-switch"><label>{{ t('spend.year') }}<select :value="year" @change="switchYear($event.target.value)"><option v-for="y in yearOptions" :key="y" :value="y">{{ y }}</option></select></label><label>{{ t('spend.month') }}<select :value="month ? month.slice(5) : ''" @change="switchMonth($event.target.value)"><option value="">{{ t('spend.allMonths') }}</option><option v-for="m in monthOptions" :key="m" :value="m">{{ m }}</option></select></label></div><router-link class="btn ghost" to="/dashboard">{{ t('nav.dashboard') }}</router-link></header>
    <section class="card">
      <div class="spend-total"><span>{{ t('spend.total') }}</span><strong class="num">{{ total.toFixed(2) }} {{ base }}</strong></div>
      <template v-if="groups">
        <div v-for="g in groups" :key="g.month" class="spend-group">
          <div class="spend-group-head"><span>{{ g.month }}</span><span class="num">{{ t('spend.subtotal') }} {{ g.subtotal.toFixed(2) }} {{ base }}</span></div>
          <ul class="pay-list">
            <li v-for="item in g.items" :key="item.pair ? 'pair-' + item.pair[0].group_id : item.row.id" :class="{ 'pay-pair': item.pair }">
              <template v-if="item.pair">
                <div class="pair-rows">
                  <SpendPayRow v-for="p in item.pair" :key="p.id" class="pair-row" :p="p" :exists="exists(p)" :name="dispName(p)" :type-label="payType(p.type)" :base="base" :base-amt="baseAmt(p)" :del-label="t('sub.delete')" @del="askDelete" />
                </div>
              </template>
              <SpendPayRow v-else :p="item.row" :exists="exists(item.row)" :name="dispName(item.row)" :type-label="payType(item.row.type)" :base="base" :base-amt="baseAmt(item.row)" :del-label="t('sub.delete')" @del="askDelete" />
            </li>
          </ul>
        </div>
      </template>
      <ul v-else-if="loaded" class="pay-list">
        <li v-for="item in visibleItems" :key="item.pair ? 'pair-' + item.pair[0].group_id : item.row.id" :class="{ 'pay-pair': item.pair }">
          <template v-if="item.pair">
            <div class="pair-rows">
              <SpendPayRow v-for="p in item.pair" :key="p.id" class="pair-row" :p="p" :exists="exists(p)" :name="dispName(p)" :type-label="payType(p.type)" :base="base" :base-amt="baseAmt(p)" :del-label="t('sub.delete')" @del="askDelete" />
            </div>
          </template>
          <SpendPayRow v-else :p="item.row" :exists="exists(item.row)" :name="dispName(item.row)" :type-label="payType(item.row.type)" :base="base" :base-amt="baseAmt(item.row)" :del-label="t('sub.delete')" @del="askDelete" />
        </li>
      </ul>
      <p v-if="loaded && !totalRows" class="muted">{{ t('reports.noData') }}</p>
    </section>
    <BaseModal v-if="delTarget" style="width:420px" @close="closeDelete" v-slot="{ titleId }">
      <h3 :id="titleId">{{ t('spend.delTitle') }}</h3>
      <p style="font-size:14px;line-height:1.6">{{ t('spend.delTip', { name: dispName(delTarget), date: delTarget.paid_date, amount: Number(delTarget.amount).toFixed(2) + ' ' + delTarget.currency }) }}</p>
      <template v-if="delSibling">
        <p style="font-size:14px;line-height:1.6">{{ t('sub.delBindAsk', { label: sibLabel(delSibling) }) }}</p>
        <label class="bind-check"><input type="checkbox" v-model="delBindToo" /> {{ t('sub.delBindCheck', { label: sibLabel(delSibling) }) }}</label>
      </template>
      <input v-model="pwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')" :placeholder="t('sub.pwdPh')" @keyup.enter="confirmDelete" />
      <p v-if="err" class="del-err" role="alert">{{ err }}</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button class="btn ghost" @click="closeDelete">{{ t('sub.cancel') }}</button>
        <button class="btn danger" :disabled="deleting || !pwd" @click="confirmDelete">{{ t('sub.delete') }}</button>
      </div>
    </BaseModal>
    <BaseModal v-if="bindChoice" style="width:420px" @close="bindChoice = null" v-slot="{ titleId }">
      <p :id="titleId" class="bind-ask">{{ t('sub.delBindAsk', { label: sibLabel(bindChoice.sib) }) }}</p>
      <div class="bind-btns">
        <button class="btn danger-o" @click="chooseBind(true)">{{ t('sub.delBoth') }}</button>
        <button class="btn ghost" @click="chooseBind(false)">{{ t('sub.delOnlyThis') }}</button>
        <button class="btn ghost" @click="bindChoice = null">{{ t('sub.cancel') }}</button>
      </div>
    </BaseModal>
  </div>
</template>
<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import BaseModal from '../components/BaseModal.vue'
import SpendPayRow from '../components/SpendPayRow.vue'
import { pairUp, siblingOf, siblingLabel } from '../payment-pairs.js'
const route = useRoute(), router = useRouter(), { t } = useI18n()
const androidPreview = inject('preview', null)
const previewRevision = inject('previewRevision', null)
const month = computed(() => /^\d{4}-\d{2}$/.test(route.query.month || '') ? route.query.month : null)
const year = computed(() => month.value ? month.value.slice(0, 4) : (/^\d{4}$/.test(route.query.year || '') ? route.query.year : String(new Date().getFullYear())))
const period = computed(() => month.value || year.value)
const rows = ref(null), subs = ref([]), base = ref('CNY'), loaded = ref(false)
const payType = type => t('sub.pay' + ({ initial: 'Initial', premium: 'Premium', remaining: 'Remaining', renewal: 'Renewal', backfill: 'Backfill', one_time: 'OneTime', legacy: 'Legacy', refund: 'RefundShort' }[type] || 'Backfill'))
const sibLabel = p => siblingLabel(t, p)
const exists = p => p.subscription_id != null && subs.value.some(s => s.id === p.subscription_id)
const subName = p => subs.value.find(s => s.id === p.subscription_id)?.name || '—'
// 显示名：名称快照优先；套餐取快照、现行套餐兜底，同行拼「名称-套餐」区分同名商家的不同订阅（孤儿行只剩快照）
const dispName = p => { const pl = p.plan_snapshot || subs.value.find(s => s.id === p.subscription_id)?.plan; const n = p.name_snapshot || subName(p); return pl ? `${n}-${pl}` : n }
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
const visibleItems = computed(() => pairUp(visible.value))
const groups = computed(() => {
  if (month.value) return null
  const byMonth = new Map()
  for (const p of visible.value) {
    const key = p.paid_date.slice(0, 7)
    if (!byMonth.has(key)) byMonth.set(key, [])
    byMonth.get(key).push(p)
  }
  return [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([m, rs]) => ({ month: m, items: pairUp(rs), subtotal: rs.reduce((a, p) => a + baseAmt(p), 0) }))
})
// 年份/月份切换：选项只来自有流水的年月；切换走路由 query，年份变化时重新拉该年流水
const allRows = ref([])
const yearOptions = computed(() => { const ys = new Set((allRows.value || []).map(p => String(p.paid_date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y))); ys.add(year.value); return [...ys].sort((a, b) => b.localeCompare(a)) })
const monthOptions = computed(() => { const ms = new Set((allRows.value || []).filter(p => String(p.paid_date || '').startsWith(year.value + '-')).map(p => p.paid_date.slice(5, 7))); if (month.value) ms.add(month.value.slice(5)); return [...ms].sort() })
function switchYear(y) {
  if (!month.value) { router.replace({ path: '/spending', query: { year: y } }); return }
  const keep = `${y}-${month.value.slice(5)}`
  const has = (allRows.value || []).some(p => String(p.paid_date || '').startsWith(keep))
  // 原月份在新年份无流水 → 回到「全部」（整年视图），不硬留不存在的月份
  if (has) router.replace({ path: '/spending', query: { month: keep } })
  else router.replace({ path: '/spending', query: { year: y } })
}
function switchMonth(m) {
  if (!m) { router.replace({ path: '/spending', query: { year: year.value } }); return }
  router.replace({ path: '/spending', query: { month: `${year.value}-${m}` } })
}
watch(year, () => { loadPayments() })
async function loadPayments() {
  try { rows.value = (await api.get('/api/payments', { params: { year: year.value } })).data } catch { rows.value = [] }
  try { allRows.value = (await api.get('/api/payments')).data } catch { /* keep previous options */ }
}
// 单条付款删除：桌面版密码确认后调 DELETE /api/payments/<id>，删完刷新列表与合计；
// 预览版无密码，改为暂存删除（行立即消失、5 秒可撤销），提示条文案带金额便于辨认是哪一笔
const delTarget = ref(null), pwd = ref(''), err = ref(''), deleting = ref(false), delBindToo = ref(true)
const delSibling = computed(() => delTarget.value ? siblingOf(rows.value || [], delTarget.value) : null)
// 手机端删绑定行之一：先弹三选一，选完再走暂存删除（两笔一起暂存时各自一条撤销提示）
const bindChoice = ref(null)
const stageRow = p => ({ id: p.id, name: `${dispName(p)} ${Number(p.amount).toFixed(2)} ${p.currency}` })
function askDelete(p) {
  if (androidPreview) {
    const sib = siblingOf(visible.value, p)
    if (sib) { bindChoice.value = { p, sib }; return }
    androidPreview.paymentDeletions.stage([stageRow(p)])
    return
  }
  delTarget.value = p; pwd.value = ''; err.value = ''; delBindToo.value = true
}
function chooseBind(both) {
  const { p, sib } = bindChoice.value
  bindChoice.value = null
  androidPreview.paymentDeletions.stage(both ? [stageRow(p), stageRow(sib)] : [stageRow(p)])
}
function closeDelete() { delTarget.value = null }
async function confirmDelete() {
  if (!delTarget.value || deleting.value || !pwd.value) return
  deleting.value = true
  err.value = ''
  try {
    await api.delete(`/api/payments/${delTarget.value.id}`, { data: { password: pwd.value } })
    if (delSibling.value && delBindToo.value) await api.delete(`/api/payments/${delSibling.value.id}`, { data: { password: pwd.value } })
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
.spend-head { flex-wrap: wrap; gap: 10px; }
.spend-switch { display: flex; gap: 10px; align-items: end; margin-left: auto; }
.spend-switch label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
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
.pay-pair { background: var(--surface-2, rgba(127,127,127,.07)); border: 1px solid var(--border); border-radius: 10px; padding: 0 10px; margin: 6px 0; }
.pair-rows { display: flex; flex-direction: column; }
.pair-rows .pair-row:first-child { border-bottom: 1px dashed var(--border); }
.bind-check { display: flex; align-items: center; gap: 8px; font-size: 14px; background: var(--surface-2, rgba(127,127,127,.08)); border-radius: 8px; padding: 9px 11px; margin: 10px 0 12px; cursor: pointer; }
.bind-ask { font-size: 13px; line-height: 1.6; margin: 4px 0 14px; }
.bind-btns { display: flex; flex-direction: column; gap: 8px; }
.bind-btns .btn { width: 100%; }
.btn.danger-o { background: none; border: 1px solid var(--late); color: var(--late); }
</style>
