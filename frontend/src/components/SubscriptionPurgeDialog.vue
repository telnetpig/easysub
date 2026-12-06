<!--
  彻底删除确认弹窗（共享组件）：回收站页签与两端详情页（回收站只读模式）共用，宿主通过 ref 调 open(sub)。
  这是真删除：桌面输登录密码；安卓真机过应用锁设备认证（未设置则拦截），浏览器预览豁免。
  成功后 emit('done', { id })，由宿主刷新列表或离开详情页。普通「删除」走 SubscriptionDeleteDialog（进回收站）。
  批量模式 openBulk(rows)：验证只过一次（密码输一次 / 应用锁认证一次），随后逐个彻删，
  完成 emit('done', { ids })（仅成功项），失败项留在宿主选中集里可重试。
-->
<template>
  <div>
    <BaseModal v-if="target || bulkRows" style="width:420px" @close="close" v-slot="{ titleId }">
        <h3 :id="titleId">{{ t('sub.purge') }}</h3>
        <p class="del-warn">{{ t('sub.purgeWarn') }}</p>
        <p v-if="lockBlocked" id="purge-tip" class="del-tip">{{ t('mobile.deleteNeedLock') }}<button type="button" class="del-goto" @click="goLockSettings">{{ t('mobile.deleteGoSettings') }} ›</button></p>
        <p v-else id="purge-tip" class="del-tip">{{ androidPreview ? t('mobile.deleteAuthTip') : bulkRows ? t('sub.bulkPurgeTip', { n: bulkRows.length }) : t('sub.deletePwdLine') }}</p>
        <ul class="app-delete-identities"><li v-for="s in displayRows" :key="s.id"><strong>{{ s.name }}</strong><span>{{ s.remark || s.plan }}</span><span>{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</span></li></ul>
        <input v-if="!androidPreview" v-model="pwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')"
               aria-describedby="purge-tip" :placeholder="t('sub.pwdPh')" @keyup.enter="confirm" />
        <p v-if="err" class="err" role="alert">{{ err }}</p>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button v-if="!androidPreview" class="btn ghost" @click="close">{{ t('sub.cancel') }}</button>
          <button class="btn danger" :disabled="deleteDisabled" @click="confirm">{{ t('sub.purge') }}</button>
        </div>
    </BaseModal>

    <div class="toast-wrap" role="status" aria-live="polite">
      <div v-for="tst in toasts" :key="tst.id" class="toast" :class="tst.type"
           :role="tst.type === 'err' ? 'alert' : null">{{ tst.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import api from '../api'
import BaseModal from './BaseModal.vue'
import { appLockDevice } from '../native/app-lock.js'

const { t } = useI18n()
const emit = defineEmits(['done'])
const androidPreview = inject('preview', null)
const appLock = inject('appLock', null)
const isNative = computed(() => !!androidPreview?.isAndroid)
const target = ref(null)
const bulkRows = ref(null)
const displayRows = computed(() => bulkRows.value || (target.value ? [target.value] : []))
const pwd = ref('')
const err = ref('')
const deleting = ref(false)
const lockStatus = ref(null)
const lockBlocked = computed(() => isNative.value && lockStatus.value != null && !(lockStatus.value.enabled && lockStatus.value.available))
const lockChecking = computed(() => isNative.value && lockStatus.value == null)
const deleteDisabled = computed(() => deleting.value || lockBlocked.value || lockChecking.value || (!androidPreview && !pwd.value))

const toasts = ref([])
let toastId = 0
function toast(msg, type = 'ok') {
  const id = ++toastId
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== id) }, 2600)
}

async function checkLock() {
  try {
    if (appLock) {
      await appLock.refresh()
      lockStatus.value = { enabled: !!appLock.state.enabled, available: !!appLock.state.available }
    } else {
      const st = await appLockDevice.status()
      lockStatus.value = { enabled: !!st?.enabled, available: !!st?.available }
    }
  } catch { lockStatus.value = { enabled: false, available: false } }
}

function open(s) {
  target.value = s; bulkRows.value = null; pwd.value = ''; err.value = ''; lockStatus.value = null
  if (isNative.value) void checkLock()
}
function openBulk(rows) {
  target.value = null; bulkRows.value = rows; pwd.value = ''; err.value = ''; lockStatus.value = null
  if (isNative.value) void checkLock()
}
function close() { target.value = null; bulkRows.value = null }

const router = useRouter()
function goLockSettings() { close(); router.push('/settings/privacy') }

const AUTH_ERR_CODES = ['CANCELED', 'LOCKOUT', 'TIMEOUT', 'UNAVAILABLE', 'INVALID_ARGUMENT']
function authErrText(e) {
  const code = AUTH_ERR_CODES.includes(e?.code) ? e.code : 'UNAVAILABLE'
  return t('mobile.lockError_' + code)
}

// 批量彻删：桌面先删第一个校验密码（错则停在弹窗内提示）；真机先过一次应用锁再逐个删
async function confirmBulk() {
  if (deleting.value || lockBlocked.value || lockChecking.value) return
  const rows = bulkRows.value || []
  if (!rows.length) return
  if (!androidPreview && !pwd.value) return
  deleting.value = true
  err.value = ''
  const okIds = []
  let fail = 0
  try {
    if (androidPreview) {
      if (isNative.value) {
        try { await appLockDevice.authenticate({ reason: t('mobile.deleteAuthReason') }) }
        catch (e) { err.value = authErrText(e); return }
      }
      for (const s of rows) {
        try { await androidPreview.request('delete', `/api/subscriptions/${s.id}/permanent`); okIds.push(s.id) } catch { fail++ }
      }
    } else {
      try {
        await api.delete(`/api/subscriptions/${rows[0].id}/permanent`, { data: { password: pwd.value } })
        okIds.push(rows[0].id)
      } catch (e) {
        err.value = e.response?.data?.detail || 'Error'
        return
      }
      for (const s of rows.slice(1)) {
        try { await api.delete(`/api/subscriptions/${s.id}/permanent`, { data: { password: pwd.value } }); okIds.push(s.id) } catch { fail++ }
      }
    }
    bulkRows.value = null
    target.value = null
    toast(fail ? t('sub.bulkPartial', { ok: okIds.length, fail }) : t('sub.bulkDone', { n: okIds.length }), fail ? 'err' : 'ok')
    emit('done', { ids: okIds })
  } finally {
    deleting.value = false
  }
}

async function confirm() {
  if (bulkRows.value) return confirmBulk()
  if (!target.value || deleting.value || lockBlocked.value || lockChecking.value) return
  const id = target.value.id
  if (!androidPreview) {
    if (!pwd.value) return
    deleting.value = true
    err.value = ''
    try {
      await api.delete(`/api/subscriptions/${id}/permanent`, { data: { password: pwd.value } })
      target.value = null
      toast(t('sub.purge'))
      emit('done', { id })
    } catch (e) {
      err.value = e.response?.data?.detail || 'Error'
    } finally {
      deleting.value = false
    }
    return
  }
  deleting.value = true
  err.value = ''
  try {
    if (isNative.value) {
      try { await appLockDevice.authenticate({ reason: t('mobile.deleteAuthReason') }) }
      catch (e) { err.value = authErrText(e); return }
    }
    await androidPreview.request('delete', `/api/subscriptions/${id}/permanent`)
    target.value = null
    toast(t('sub.purge'))
    emit('done', { id })
  } catch (e) {
    err.value = e.message || 'Error'
  } finally {
    deleting.value = false
  }
}
defineExpose({ open, openBulk })
</script>

<style scoped>
.err { color: var(--late); font-size: 13px; }
.del-warn { color: var(--late); font-size: 14px; line-height: 1.6; font-weight: 600; margin: 4px 0 0; }
.del-tip { font-size: 14px; line-height: 1.6; margin: 4px 0 0; }
.del-goto { background: none; border: none; padding: 0; margin-left: 6px; font: inherit; font-weight: 600; color: var(--primary); cursor: pointer; }
.app-delete-identities { padding: 0; list-style: none; margin: 8px 0 0; max-height: 240px; overflow: auto; }
.app-delete-identities li { display: grid; gap: 2px; }
</style>
