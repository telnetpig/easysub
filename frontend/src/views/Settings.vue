<template>
  <div class="settings">
    <header class="page-head">
      <h1>{{ t('settings.title') }}</h1>
    </header>

    <div class="set-grid">
      <AccountCard />
      <SecurityCard />
      <RemindersCard />
      <AppearanceCard @currency-changed="ratesRef?.loadRates()" />

      <!-- 通知渠道配置（内嵌在设置页）。包一层边界：某个渠道面板万一渲染出错，
           只坏这一块并显示原因，不会像 debug13 / debug16 那样让整栏静默消失。 -->
      <div class="span-all">
        <ErrorBoundary><NotifyChannels /></ErrorBoundary>
      </div>

      <WebdavBackupCard />
      <CalendarCard />
      <BackupCard />
      <AdminBackupCard />
      <RatesCard ref="ratesRef" />
      <VersionCard :sys="sys" />
      <SystemInfoCard :sys="sys" />
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../api'
import NotifyChannels from '../components/NotifyChannels.vue'
import ErrorBoundary from '../components/ErrorBoundary.vue'
import AccountCard from '../components/settings/AccountCard.vue'
import AppearanceCard from '../components/settings/AppearanceCard.vue'
import RemindersCard from '../components/settings/RemindersCard.vue'
import SecurityCard from '../components/settings/SecurityCard.vue'
import BackupCard from '../components/settings/BackupCard.vue'
import AdminBackupCard from '../components/settings/AdminBackupCard.vue'
import WebdavBackupCard from '../components/settings/WebdavBackupCard.vue'
import RatesCard from '../components/settings/RatesCard.vue'
import CalendarCard from '../components/settings/CalendarCard.vue'
import VersionCard from '../components/settings/VersionCard.vue'
import SystemInfoCard from '../components/settings/SystemInfoCard.vue'

const { t } = useI18n()

// 系统信息由父页统一取一次，版本卡与系统信息卡共用
const sys = ref(null)
const ratesRef = ref(null)

onMounted(async () => {
  sys.value = (await api.get('/api/system/info')).data
})
</script>

<style scoped>
/* ---------- 布局：桌面两列卡片，通知渠道通栏 ---------- */
.set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.set-grid > .card, .set-grid > .span-all :deep(.card) { margin: 0; min-width: 0; }
.span-all { grid-column: 1 / -1; min-width: 0; }

@media (max-width: 900px) {
  .set-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 720px) {
  .set-grid { gap: 12px; }
}
</style>
