<template>
  <!-- 系统信息（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('dashboard')"></span>{{ t('sys.title') }}</h3>
    <dl class="kv" v-if="sys">
      <div><dt>{{ t('sys.version') }}</dt><dd>{{ sys.version }}</dd></div>
      <div><dt>{{ t('sys.dbStatus') }}</dt>
        <dd v-if="sys.db_configured" class="db-ok"><span class="dot ok"></span>{{ t('sys.configured') }}</dd>
        <dd v-else>—</dd></div>
      <div><dt>{{ t('sys.serverTime') }}</dt><dd>{{ sys.server_time }}</dd></div>
      <div><dt>{{ t('sys.timezone') }}</dt><dd>{{ sys.timezone }}</dd></div>
      <div><dt>{{ t('sys.scanTime') }}</dt><dd>{{ sys.reminder_scan_time }}</dd></div>
      <div><dt>{{ t('sys.yourSubs') }}</dt><dd>{{ sys.your_subscriptions }}</dd></div>
      <div v-if="sys.total_users != null"><dt>{{ t('sys.totalUsers') }}</dt><dd>{{ sys.total_users }}</dd></div>
      <div v-if="sys.total_subscriptions != null"><dt>{{ t('sys.totalSubs') }}</dt><dd>{{ sys.total_subscriptions }}</dd></div>
    </dl>
    <p v-else class="muted hint">{{ t('common.loading') }}</p>
  </section>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { icon } from '../../icons'

defineProps({ sys: { type: Object, default: null } })
const { t } = useI18n()
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.kv { margin: 6px 0 0; }
.kv > div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 9px 0;
  border-bottom: 1px solid var(--border); font-size: 14px; }
.kv > div:last-child { border-bottom: 0; padding-bottom: 0; }
.kv dt { color: var(--text-soft); flex-shrink: 0; }
.kv dd { margin: 0; text-align: right; font-weight: 550; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; min-width: 0; }
.db-ok { display: inline-flex; align-items: center; gap: 7px; }
</style>
