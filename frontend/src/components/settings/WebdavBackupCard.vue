<template>
  <!-- WebDAV 全量备份（D1 灾难恢复）：半宽卡，位于手动备份上方（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('package')"></span>{{ t('webdav.title') }}</h3>
    <p class="muted desc">{{ t('webdav.tip') }}</p>
    <p v-if="!workerWeb" class="muted hint">{{ t('webdav.unavailable') }}</p>
    <template v-else>
      <div class="toggle-row">
        <label class="switch"><input type="checkbox" v-model="dav.enabled" /> <span>{{ t('webdav.auto') }}</span></label>
      </div>
      <div class="dav-grid">
        <label>{{ t('webdav.url') }}<input v-model="dav.url" type="url" placeholder="https://dav.example.com" autocomplete="off" /></label>
        <label>{{ t('webdav.username') }}<input v-model="dav.username" autocomplete="off" /></label>
        <label>{{ t('webdav.password') }}
          <span class="pwd-wrap"><input v-model="dav.password" :type="dav.showPass ? 'text' : 'password'" :placeholder="dav.hasPassword ? t('webdav.savedPh') : ''" autocomplete="new-password" /><button type="button" class="pwd-eye" :aria-label="dav.showPass ? t('webdav.hide') : t('webdav.show')" :title="dav.showPass ? t('webdav.hide') : t('webdav.show')" @click="dav.showPass = !dav.showPass"><svg v-if="!dav.showPass" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg><svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg></button></span>
        </label>
        <label>{{ t('webdav.directory') }}<input v-model="dav.directory" placeholder="/easysub-backups" autocomplete="off" /></label>
        <label>{{ t('webdav.backupPassword') }}
          <span class="pwd-wrap"><input v-model="dav.backupPassword" :type="dav.showBackupPass ? 'text' : 'password'" :placeholder="dav.hasBackupPassword ? t('webdav.savedPh') : ''" autocomplete="new-password" /><button type="button" class="pwd-eye" :aria-label="dav.showBackupPass ? t('webdav.hide') : t('webdav.show')" :title="dav.showBackupPass ? t('webdav.hide') : t('webdav.show')" @click="dav.showBackupPass = !dav.showBackupPass"><svg v-if="!dav.showBackupPass" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg><svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg></button></span>
        </label>
      </div>
      <p class="muted hint">{{ t('webdav.backupPasswordHint') }}</p>
      <div class="actions dav-actions">
        <button class="btn ghost" :disabled="dav.busy" @click="saveDav"><span v-html="icon('check')"></span>{{ t('webdav.save') }}</button>
        <button class="btn ghost" :disabled="dav.busy" @click="testDav"><span v-html="icon('globe')"></span>{{ t('webdav.test') }}</button>
        <button class="btn ghost" :disabled="dav.busy" @click="backupNowDav"><span v-html="icon('package')"></span>{{ t('webdav.backupNow') }}</button>
        <button class="btn ghost" :disabled="dav.busy" @click="openRestoreDav"><span v-html="icon('upload')"></span>{{ t('webdav.restore') }}</button>
      </div>
      <p v-if="davState.lastBackupAt" class="muted hint">{{ t('webdav.lastBackup', { time: fmtTime(davState.lastBackupAt), type: davState.lastType || '' }) }}<span v-if="davState.lastResult === 'error'" class="dav-err"> · {{ davState.lastError }}</span></p>
      <p v-else class="muted hint">{{ t('webdav.neverRun') }}</p>
      <p v-if="davMsg" class="msg" :class="davOk ? 'ok' : 'err'">
        <span class="mi" v-html="icon(davOk ? 'check' : 'alert')"></span><span>{{ davMsg }}</span>
      </p>
    </template>
  </section>

  <!-- 从 WebDAV 备份恢复 -->
  <BaseModal v-if="davRestore.open" style="width:520px" @close="davRestore.open = false" v-slot="{ titleId }">
    <h3 :id="titleId" class="sh"><span class="hi" v-html="icon('upload')"></span>{{ t('webdav.restoreTitle') }}</h3>
    <p class="muted desc">{{ t('webdav.restoreWarn') }}</p>
    <p v-if="davRestore.loading" class="muted hint">{{ t('common.loading') }}</p>
    <p v-else-if="!davRestore.files.length" class="muted hint">{{ t('webdav.restoreEmpty') }}</p>
    <ul v-else class="item-list">
      <li v-for="f in davRestore.files" :key="f.name">
        <label class="il-main dav-file">
          <input type="radio" name="dav-file" :value="f.name" v-model="davRestore.file" />
          <span><b>{{ f.name }}</b>
          <span class="muted tabular"> · {{ (f.size / 1024).toFixed(1) }} KB</span></span>
        </label>
      </li>
    </ul>
    <label>{{ t('webdav.backupPassword') }}<input v-model="davRestore.backupPassword" type="password" autocomplete="off" /></label>
    <p v-if="davRestore.msg" class="msg err"><span class="mi" v-html="icon('alert')"></span><span>{{ davRestore.msg }}</span></p>
    <div class="actions">
      <button class="btn ghost" @click="davRestore.open = false">{{ t('common.cancel') }}</button>
      <button class="btn danger" :disabled="davRestore.busy || !davRestore.file" @click="doRestoreDav">{{ t('webdav.confirmRestore') }}</button>
    </div>
  </BaseModal>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { useAuth } from '../../stores/auth'
import BaseModal from '../BaseModal.vue'
import { icon } from '../../icons'
import { fmtTime } from './shared.js'

const { t } = useI18n()
const auth = useAuth()
const workerWeb = import.meta.env.VITE_WORKER_WEB

// ---- WebDAV 全量备份（服务端 D1 灾难恢复；仅正式站可用） ----
const dav = reactive({ url: '', username: '', directory: '/easysub-backups', enabled: true, password: '', backupPassword: '', hasPassword: false, hasBackupPassword: false, showPass: false, showBackupPass: false, busy: false })
const davState = reactive({})
const davMsg = ref(''), davOk = ref(true)
const davRestore = reactive({ open: false, loading: false, busy: false, files: [], file: '', backupPassword: '', msg: '' })
function davFail(e) { davOk.value = false; davMsg.value = e.response?.data?.detail || 'Error' }
async function loadDav() {
  try {
    const { data } = await api.get('/api/webdav-backup/config')
    Object.assign(dav, { url: data.url, username: data.username, directory: data.directory, enabled: data.enabled, hasPassword: data.hasPassword, hasBackupPassword: data.hasBackupPassword })
    Object.assign(davState, data.state || {})
  } catch { /* 未配置或旧版本服务端：卡片保持空表单 */ }
}
async function saveDav() {
  dav.busy = true; davMsg.value = ''
  try {
    const { data } = await api.put('/api/webdav-backup/config', { url: dav.url, username: dav.username, directory: dav.directory, enabled: dav.enabled, password: dav.password, backup_password: dav.backupPassword })
    Object.assign(dav, { hasPassword: data.hasPassword, hasBackupPassword: data.hasBackupPassword, password: '', backupPassword: '' })
    Object.assign(davState, data.state || {})
    davOk.value = true; davMsg.value = t('webdav.saved')
  } catch (e) { davFail(e) } finally { dav.busy = false }
}
async function testDav() {
  dav.busy = true; davMsg.value = ''
  try { await api.post('/api/webdav-backup/test'); davOk.value = true; davMsg.value = t('webdav.testOk') }
  catch (e) { davFail(e) } finally { dav.busy = false }
}
async function backupNowDav() {
  dav.busy = true; davMsg.value = ''
  try {
    const { data } = await api.post('/api/webdav-backup/backup-now')
    davOk.value = true; davMsg.value = t('webdav.backupDone', { file: data.file })
    loadDav()
  } catch (e) { davFail(e) } finally { dav.busy = false }
}
async function openRestoreDav() {
  Object.assign(davRestore, { open: true, loading: true, files: [], file: '', backupPassword: '', msg: '' })
  try {
    const { data } = await api.get('/api/webdav-backup/list')
    davRestore.files = data.files
    if (data.files.length) davRestore.file = data.files[0].name
  } catch (e) { davRestore.msg = e.response?.data?.detail || 'Error' }
  finally { davRestore.loading = false }
}
async function doRestoreDav() {
  davRestore.busy = true; davRestore.msg = ''
  try {
    await api.post('/api/webdav-backup/restore', { file: davRestore.file, backup_password: davRestore.backupPassword })
    davRestore.open = false
    await auth.logout()
    location.href = '/login'
  } catch (e) { davRestore.msg = e.response?.data?.detail || 'Error'; davRestore.busy = false }
}

onMounted(() => { if (workerWeb) loadDav() })
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.dav-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 16px; margin-top: 10px; }
.dav-grid label { display: flex; flex-direction: column; gap: 4px; }
.pwd-wrap { position: relative; display: block; }
.pwd-wrap input { width: 100%; min-width: 0; padding-right: 38px; box-sizing: border-box; }
.pwd-eye { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; background: none; border: none; border-radius: 6px; color: var(--muted, #8a8f98); cursor: pointer; }
.pwd-eye:hover { color: inherit; }
.pwd-eye svg { width: 18px; height: 18px; }
.dav-err { color: var(--danger, #c0392b); }
/* 半宽卡内四个操作按钮并列一行（EDDY 定）：不换行、等宽均分、紧凑内边距 */
.dav-actions { flex-wrap: nowrap; }
.dav-actions .btn { flex: 1 1 0; min-width: 0; justify-content: center; padding-left: 6px; padding-right: 6px; font-size: 13px; white-space: nowrap; }
@media (max-width: 720px) {
  .dav-actions { flex-wrap: wrap; }
  .dav-actions .btn { flex: 1 1 40%; }
}
.dav-file { display: flex; gap: 8px; align-items: center; cursor: pointer; }
</style>
