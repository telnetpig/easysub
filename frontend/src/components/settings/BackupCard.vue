<template>
  <!-- 数据备份与恢复（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('package')"></span>{{ t('backup.title') }}</h3>
    <p class="muted desc">{{ t('backup.tip') }}</p>
    <div class="actions">
      <button class="btn ghost" @click="exportData"><span v-html="icon('download')"></span>{{ t('backup.export') }}</button>
      <label class="btn ghost file-btn"><span v-html="icon('upload')"></span>{{ t('backup.import') }}
        <input type="file" accept="application/json,.json" hidden @change="importData" />
      </label>
    </div>
    <div class="toggle-row">
      <label class="switch"><input type="checkbox" v-model="importReplace" /> <span>{{ t('backup.replace') }}</span></label>
    </div>
    <p v-if="backupMsg" class="msg" :class="backupOk ? 'ok' : 'err'">
      <span class="mi" v-html="icon(backupOk ? 'check' : 'alert')"></span><span>{{ backupMsg }}</span>
    </p>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { icon } from '../../icons'
import { readBackupJson, importErrText } from './shared.js'

const { t } = useI18n()

const backupMsg = ref('')
const backupOk = ref(false)
const importReplace = ref(false)

async function exportData() {
  backupMsg.value = ''
  try {
    const { data } = await api.get('/api/backup/export')
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const stamp = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `easysub-backup-${stamp}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    backupOk.value = true
    backupMsg.value = t('backup.exportOk')
  } catch (e) {
    backupOk.value = false
    backupMsg.value = e.response?.data?.detail || 'Error'
  }
}

async function importData(e) {
  const file = e.target.files[0]
  if (!file) return
  backupMsg.value = ''
  if (importReplace.value && !window.confirm(t('backup.replaceConfirm'))) {
    e.target.value = ''
    return
  }
  try {
    const json = await readBackupJson(file)
    const { data } = await api.post('/api/backup/import', { data: json, replace: importReplace.value })
    backupOk.value = true
    backupMsg.value = t('backup.importOk', { n: data.imported })
  } catch (err) {
    backupOk.value = false
    backupMsg.value = importErrText(t, err)
  } finally {
    e.target.value = ''
  }
}
</script>

<style scoped src="./settings-shared.css"></style>
