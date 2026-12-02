<template>
  <!-- 日历订阅 (.ics)（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('calendar')"></span>{{ t('cal.title') }}</h3>
    <p class="muted desc">{{ t('cal.tip') }}</p>
    <div class="actions">
      <button class="btn ghost" @click="loadCalUrl"><span v-html="icon('globe')"></span>{{ t('cal.get') }}</button>
      <button v-if="calUrl" class="btn ghost" @click="copyCal"><span v-html="icon('note')"></span>{{ t('cal.copy') }}</button>
      <button v-if="calUrl" class="btn ghost" @click="resetCal"><span v-html="icon('renew')"></span>{{ t('cal.reset') }}</button>
    </div>
    <input v-if="calUrl" :value="calUrl" readonly class="cal-url" @focus="$event.target.select()" />
    <p v-if="calMsg" class="msg neutral">{{ calMsg }}</p>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { icon } from '../../icons'

const { t } = useI18n()

const calUrl = ref('')
const calMsg = ref('')

async function loadCalUrl(reset = false) {
  calMsg.value = ''
  try {
    const { data } = await api.get('/api/calendar/token', { params: reset === true ? { reset: true } : {} })
    calUrl.value = window.location.origin + data.path
  } catch (e) { calMsg.value = e.response?.data?.detail || 'Error' }
}
function resetCal() { loadCalUrl(true).then(() => { calMsg.value = t('cal.resetOk') }) }
async function copyCal() {
  try { await navigator.clipboard.writeText(calUrl.value); calMsg.value = t('cal.copied') }
  catch { calMsg.value = calUrl.value }
}
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.cal-url { margin-top: 12px; font-family: var(--mono); font-size: 12.5px; background: var(--surface-2); }
</style>
