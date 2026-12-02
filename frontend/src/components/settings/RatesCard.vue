<template>
  <!-- 常用货币当日汇率（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <div class="sh-row">
      <h3 class="sh"><span class="hi" v-html="icon('trending')"></span>{{ t('settings.rateTable') }}（{{ rates.base }}）</h3>
      <button class="btn ghost sm" @click="refreshRates"><span v-html="icon('renew')"></span>{{ t('settings.refreshRates') }}</button>
    </div>
    <p class="muted desc">
      {{ t('settings.rateTip', { base: rates.base }) }}
      <span v-if="rates.updated_at"> · {{ t('settings.updatedAt') }} {{ fmtTime(rates.updated_at) }}</span>
      <span v-if="rateMsg" class="rate-msg"> · {{ rateMsg }}</span>
    </p>
    <div v-if="rates.items.length" class="rate-grid">
      <div v-for="r in rates.items" :key="r.code" class="rate">
        <div class="rate-code">{{ r.symbol }} {{ r.code }}</div>
        <div class="rate-val tabular">1 = {{ r.per_unit_in_base }} <span class="muted">{{ rates.base }}</span></div>
      </div>
    </div>
    <p v-else class="muted hint">{{ t('settings.noRates') }}</p>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { useAuth } from '../../stores/auth'
import { icon } from '../../icons'
import { fmtTime } from './shared.js'

const { t } = useI18n()
const auth = useAuth()

const rateMsg = ref('')
const rates = ref({ base: auth.user?.base_currency || 'CNY', updated_at: null, items: [] })

async function loadRates() {
  try { rates.value = (await api.get('/api/currencies/rate-table')).data }
  catch { /* ignore */ }
}
async function refreshRates() {
  try {
    await api.post('/api/currencies/rates/refresh')
    rateMsg.value = t('settings.ratesUpdated')
    await loadRates()
  } catch (e) { rateMsg.value = e.response?.data?.detail || 'Error' }
}

defineExpose({ loadRates })
onMounted(() => { loadRates() })
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.sh-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.sh-row .sh { margin: 0; }
.sh-row .btn span { display: inline-flex; }
.rate-msg { color: var(--text); }
.rate-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 8px; }
.rate { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 9px 12px; background: var(--surface-2); }
.rate-code { font-weight: 600; font-size: 13.5px; }
.rate-val { font-size: 12.5px; color: var(--text); margin-top: 2px; font-variant-numeric: tabular-nums; }
</style>
