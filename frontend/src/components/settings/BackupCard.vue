<template>
  <!-- 数据备份与恢复（拆分自 views/Settings.vue）：明文与加密（encrypted-v2，两端统一格式）导入导出 -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('package')"></span>{{ t('backup.title') }}</h3>
    <p class="muted desc">{{ t('backup.tip') }}</p>
    <div class="bk-group">
      <button class="bk-block bk-plain" @click="exportData"><span v-html="icon('download')"></span>{{ t('backup.export') }}</button>
      <p class="bk-hint">{{ t('backup.plainHint') }}</p>
    </div>
    <div class="enc-grid">
      <div class="enc-field"><label>{{ t('backup.encryptPassword') }}</label><input type="password" v-model="encPwd" autocomplete="new-password" /></div>
      <div class="enc-field"><label>{{ t('backup.encryptPasswordAgain') }}</label><input type="password" v-model="encPwd2" autocomplete="new-password" /></div>
    </div>
    <div class="bk-group">
      <button class="bk-block bk-enc" @click="exportEncrypted"><span v-html="icon('download')"></span>{{ t('backup.encryptExport') }}</button>
      <p class="bk-hint">{{ t('backup.encHint') }}</p>
    </div>
    <div class="bk-group">
      <label class="bk-block bk-import"><span v-html="icon('upload')"></span>{{ t('backup.import') }}
        <input type="file" accept="application/json,.json" hidden @change="importData" />
      </label>
      <p class="bk-hint">{{ t('backup.importHint') }}</p>
    </div>
    <div v-if="pendingEnvelope" class="enc-grid">
      <div class="enc-field"><label>{{ t('backup.encryptPassword') }}</label><input type="password" v-model="importPwd" autocomplete="current-password" /></div>
      <div class="enc-field enc-align"><button class="btn ghost" @click="decryptAndImport"><span v-html="icon('upload')"></span>{{ t('backup.decryptImport') }}</button></div>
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
import { encryptBackup, decryptBackup, isEncryptedBackup } from '../../backup-crypto.js'

const { t } = useI18n()

const backupMsg = ref('')
const backupOk = ref(false)
const importReplace = ref(false)
const encPwd = ref('')
const encPwd2 = ref('')
const pendingEnvelope = ref(null)
const importPwd = ref('')

function fail(msg) { backupOk.value = false; backupMsg.value = msg }
function ok(msg) { backupOk.value = true; backupMsg.value = msg }
// 与手机端备份同一明文形状（export_version 2 全量集合），两端文件可互导
function wrapExport(data) { return { app: 'EasySub', export_version: 2, exported_at: new Date().toISOString(), ...data } }
function downloadJson(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

async function exportData() {
  backupMsg.value = ''
  try {
    const { data } = await api.get('/api/backup/export')
    downloadJson(wrapExport(data), `easysub-backup-${new Date().toISOString().slice(0, 10)}.json`)
    ok(t('backup.exportOk'))
  } catch (e) {
    fail(e.response?.data?.detail || 'Error')
  }
}

async function exportEncrypted() {
  backupMsg.value = ''
  if (encPwd.value.length < 8) return fail(t('backup.passwordTooShort'))
  if (encPwd.value !== encPwd2.value) return fail(t('backup.passwordMismatch'))
  try {
    const { data } = await api.get('/api/backup/export')
    const envelope = await encryptBackup(wrapExport(data), encPwd.value)
    downloadJson(envelope, `easysub-backup-encrypted-${new Date().toISOString().slice(0, 10)}.json`)
    encPwd.value = ''
    encPwd2.value = ''
    ok(t('backup.exportOk'))
  } catch (e) {
    fail(e.message || 'Error')
  }
}

async function doImport(json) {
  if (importReplace.value && !window.confirm(t('backup.replaceConfirm'))) return
  try {
    const { data } = await api.post('/api/backup/import', { data: json, replace: importReplace.value })
    ok(t('backup.importOk', { n: data.imported }))
  } catch (err) {
    fail(importErrText(t, err))
  }
}

async function importData(e) {
  const file = e.target.files[0]
  if (!file) return
  backupMsg.value = ''
  pendingEnvelope.value = null
  importPwd.value = ''
  try {
    const json = await readBackupJson(file)
    if (isEncryptedBackup(json)) {
      // 加密文件（本端 v2 或手机端旧格式）：先收密码，本地解密后再走同一导入流程
      pendingEnvelope.value = json
      ok(t('backup.encryptedChosen'))
      return
    }
    await doImport(json)
  } catch (err) {
    fail(importErrText(t, err))
  } finally {
    e.target.value = ''
  }
}

async function decryptAndImport() {
  if (!pendingEnvelope.value) return
  backupMsg.value = ''
  try {
    const json = await decryptBackup(pendingEnvelope.value, importPwd.value)
    pendingEnvelope.value = null
    importPwd.value = ''
    await doImport(json)
  } catch {
    fail(t('backup.decryptFail'))
  }
}
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.bk-group { margin-top: 14px; }
.bk-block { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 11px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
.bk-block :deep(svg) { width: 18px; height: 18px; flex: none; }
.bk-plain { background: #fffbeb; border-color: #fde9c0; background: color-mix(in srgb, #f59e0b 7%, var(--surface)); border-color: color-mix(in srgb, #f59e0b 32%, var(--surface)); }
.bk-enc { background: #f2fbf5; border-color: #c9ecd4; background: color-mix(in srgb, #22c55e 7%, var(--surface)); border-color: color-mix(in srgb, #22c55e 32%, var(--surface)); }
.bk-import { background: #f0f6fe; border-color: #cfdff8; background: color-mix(in srgb, #3b82f6 7%, var(--surface)); border-color: color-mix(in srgb, #3b82f6 32%, var(--surface)); }
.bk-hint { font-size: 12px; color: var(--text-soft); margin: 6px 2px 0; }
.enc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.enc-field label { display: block; font-size: 12.5px; color: var(--text-soft); margin-bottom: 5px; }
.enc-field input { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text); font: inherit; }
.enc-align { display: flex; align-items: flex-end; }
@media (max-width: 720px) { .enc-grid { grid-template-columns: 1fr; } }
</style>
