<template>
  <!-- 提醒与预算（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('clock')"></span>{{ t('remind.title') }}</h3>
    <div class="trio">
      <div>
        <label>{{ t('remind.budget') }}（{{ baseCurrency }}）</label>
        <input v-model.number="prefs.monthly_budget" type="number" min="0" :placeholder="t('remind.budgetPh')" />
      </div>
      <div>
        <label>{{ t('remind.quietStart') }}</label>
        <input v-model="prefs.quiet_start" type="time" />
      </div>
      <div>
        <label>{{ t('remind.quietEnd') }}</label>
        <input v-model="prefs.quiet_end" type="time" />
      </div>
    </div>
    <p class="muted hint">{{ t('remind.quietHint') }}</p>
    <div class="toggle-row">
      <label class="switch"><input type="checkbox" v-model="prefs.digest_enabled" /> <span>{{ t('remind.digest') }}</span></label>
      <select v-if="prefs.digest_enabled" v-model.number="prefs.digest_weekday" class="auto-w">
        <option v-for="(d, i) in weekdays" :key="i" :value="i">{{ d }}</option>
      </select>
      <select v-if="prefs.digest_enabled" v-model="prefs.digest_frequency" class="auto-w">
        <option value="weekly">{{ t('remind.freqWeekly') }}</option>
        <option value="biweekly">{{ t('remind.freqBiweekly') }}</option>
      </select>
    </div>
    <div class="actions">
      <button class="btn" @click="savePrefs">{{ t('settings.save') }}</button>
      <p v-if="prefsMsg" class="msg ok inline">
        <span class="mi" v-html="icon('check')"></span><span>{{ prefsMsg }}</span>
      </p>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../../stores/auth'
import { icon } from '../../icons'

const { t } = useI18n()
const auth = useAuth()
const workerWeb = import.meta.env.VITE_WORKER_WEB

const baseCurrency = computed(() => auth.user?.base_currency || 'CNY')
const ns = auth.user?.notify_settings || {}
const prefs = reactive({
  monthly_budget: auth.user?.monthly_budget ?? null,
  quiet_start: ns.quiet_start || '',
  quiet_end: ns.quiet_end || '',
  digest_enabled: !!ns.digest_enabled,
  digest_weekday: ns.digest_weekday ?? 0,
  digest_frequency: ns.digest_frequency || 'weekly'
})
const prefsMsg = ref('')
const weekdays = computed(() => [
  t('wk.mon'), t('wk.tue'), t('wk.wed'), t('wk.thu'), t('wk.fri'), t('wk.sat'), t('wk.sun')
])
async function savePrefs() {
  await auth.updateMe({
    monthly_budget: prefs.monthly_budget || null,
    notify_settings: {
      quiet_start: prefs.quiet_start || null, quiet_end: prefs.quiet_end || null,
      digest_enabled: prefs.digest_enabled, digest_weekday: prefs.digest_weekday,
      digest_frequency: prefs.digest_frequency
    }
  })
  prefsMsg.value = t('settings.saved')
  setTimeout(() => (prefsMsg.value = ''), 3000)
}

onMounted(async () => {
  if (workerWeb) {
    const me = await auth.fetchMe()
    Object.assign(prefs, me.notify_settings, { monthly_budget: me.monthly_budget })
    if (!prefs.digest_frequency) prefs.digest_frequency = 'weekly'
  }
})
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.trio { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 0 12px; }
</style>
