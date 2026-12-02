<template>
  <!-- 管理员：整站备份与恢复（拆分自 views/Settings.vue，逻辑原样；Workers 版后端不下发 is_admin，永不渲染） -->
  <section class="card sect" v-if="auth.user?.is_admin">
    <h3 class="sh"><span class="hi" v-html="icon('library')"></span>{{ t('backupAll.title') }}</h3>
    <p class="muted desc">{{ t('backupAll.tip') }}</p>
    <label>{{ t('backupAll.passwordLabel') }}</label>
    <input v-model="backupPassword" type="password" autocomplete="off" minlength="12" :placeholder="t('backupAll.passwordLabel')" />
    <p class="muted hint">{{ t('backupAll.passwordHint') }}</p>
    <div class="actions">
      <button class="btn ghost" @click="exportAll"><span v-html="icon('download')"></span>{{ t('backupAll.export') }}</button>
      <label class="btn ghost file-btn"><span v-html="icon('upload')"></span>{{ t('backupAll.import') }}
        <input type="file" accept="application/json,.json" hidden @change="importAll" />
      </label>
    </div>
    <div class="toggle-row">
      <label class="switch"><input type="checkbox" v-model="importAllReplace" /> <span>{{ t('backupAll.replace') }}</span></label>
    </div>
    <p v-if="backupAllMsg" class="msg" :class="backupAllOk ? 'ok' : 'err'">
      <span class="mi" v-html="icon(backupAllOk ? 'check' : 'alert')"></span><span>{{ backupAllMsg }}</span>
    </p>

    <hr />
    <h4 class="sub-h"><span class="hi" v-html="icon('clock')"></span>{{ t('autobk.title') }}</h4>
    <p class="muted desc">{{ t('autobk.tip') }}</p>
    <p v-if="autobk && !autobk.enabled" class="msg err">{{ t('backupAll.passwordRequired') }}</p>
    <div class="actions">
      <button class="btn ghost sm" @click="runAutoBackup"><span v-html="icon('package')"></span>{{ t('autobk.run') }}</button>
      <span class="muted hint" v-if="autobk">{{ t('autobk.keep', { n: autobk.keep }) }}</span>
    </div>
    <ul v-if="autobk && autobk.files.length" class="item-list">
      <li v-for="f in autobk.files" :key="f.name">
        <div class="il-main">
          <b>{{ f.name }}</b>
          <span class="muted tabular">{{ (f.size / 1024).toFixed(1) }} KB · {{ fmtTime(f.modified) }}</span>
        </div>
      </li>
    </ul>
    <p v-else-if="autobk" class="muted hint">{{ t('autobk.none') }}</p>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { useAuth } from '../../stores/auth'
import { icon } from '../../icons'
import { fmtTime, readBackupJson, importErrText } from './shared.js'

const { t } = useI18n()
const auth = useAuth()

const backupAllMsg = ref('')
const backupAllOk = ref(false)
const importAllReplace = ref(false)
const backupPassword = ref('')
const autobk = ref(null)

async function exportAll() {
  backupAllMsg.value = ''
  try {
    const { data } = await api.post('/api/backup/export-all', { password: backupPassword.value })
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const stamp = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `easysub-full-backup-${stamp}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    backupAllOk.value = true
    backupAllMsg.value = t('backupAll.exportOk', { n: data.users_count || 0 })
  } catch (e) {
    backupAllOk.value = false
    backupAllMsg.value = e.response?.data?.detail || 'Error'
  }
}

async function importAll(e) {
  const file = e.target.files[0]
  if (!file) return
  backupAllMsg.value = ''
  if (!window.confirm(t(importAllReplace.value ? 'backupAll.replaceConfirm' : 'backupAll.importConfirm'))) {
    e.target.value = ''
    return
  }
  try {
    const json = await readBackupJson(file)
    const { data } = await api.post('/api/backup/import-all', { data: json, replace: importAllReplace.value, password: backupPassword.value })
    backupAllOk.value = true
    backupAllMsg.value = t('backupAll.importOk', { users: data.users, created: data.created_users, n: data.imported })
  } catch (err) {
    backupAllOk.value = false
    backupAllMsg.value = importErrText(t, err)
  } finally {
    e.target.value = ''
  }
}

async function loadAutoBackups() {
  try { autobk.value = (await api.get('/api/backup/auto')).data } catch { /* 非管理员忽略 */ }
}
async function runAutoBackup() {
  try { const { data } = await api.post('/api/backup/auto/run'); if (data.skipped) { backupAllOk.value = false; backupAllMsg.value = data.skipped }; await loadAutoBackups() }
  catch (e) { backupAllOk.value = false; backupAllMsg.value = e.response?.data?.detail || 'Error' }
}

onMounted(() => { if (auth.user?.is_admin) loadAutoBackups() })
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.sub-h { display: flex; align-items: center; gap: 8px; font-size: 14px; margin: 0 0 4px; }
.sub-h .hi { width: 16px; height: 16px; }
</style>
