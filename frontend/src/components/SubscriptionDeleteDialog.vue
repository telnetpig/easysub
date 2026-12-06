<!--
  单条删除确认弹窗（共享组件）：订阅管理页与订阅详情页共用，宿主通过 ref 调 open(sub)。
  两端文案一致：第一行红色「不可恢复」提示、第二行确认方式、第三行起订阅身份（名称/套餐/金额）。
  桌面版输登录密码后立即删除；安卓真机版先过应用锁设备认证（未设置应用锁则拦截），认证通过立即删除；
  浏览器预览版豁免验证，确认后直接删除。删除成功后 emit('done', { id })，
  由宿主决定刷新列表或离开详情页。批量删除仍由管理页自己的弹窗处理（走暂存删除，不经本组件）。
-->
<template>
  <div>
    <BaseModal v-if="target" style="width:420px" @close="close" v-slot="{ titleId }">
        <h3 :id="titleId">{{ t('sub.deleteTitle') }}</h3>
        <p class="del-warn">{{ t('sub.deleteIrreversible') }}</p>
        <p v-if="lockBlocked" id="del-tip" class="del-tip">{{ t('mobile.deleteNeedLock') }}<button type="button" class="del-goto" @click="goLockSettings">{{ t('mobile.deleteGoSettings') }} ›</button></p>
        <p v-else id="del-tip" class="del-tip">{{ androidPreview ? t('mobile.deleteAuthTip') : t('sub.deletePwdLine') }}</p>
        <ul class="app-delete-identities"><li><strong>{{ target.name }}</strong><span>{{ target.remark || target.plan }}</span><span>{{ Number(target.amount).toFixed(2) }} {{ target.currency }}</span></li></ul>
        <input v-if="!androidPreview" v-model="pwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')"
               aria-describedby="del-tip" :placeholder="t('sub.pwdPh')" @keyup.enter="confirm" />
        <label class="purge-row"><input type="checkbox" v-model="purge"> <span class="purge-label">{{ t('sub.purgePaymentsLabel') }}</span></label>
        <p class="purge-hint">{{ t('sub.purgePaymentsHint') }}</p>
        <p v-if="err" class="err" role="alert">{{ err }}</p>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button v-if="!androidPreview" class="btn ghost" @click="close">{{ t('sub.cancel') }}</button>
          <button class="btn danger" :disabled="deleteDisabled" @click="confirm">{{ t('sub.delete') }}</button>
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
// 仅安卓真机走应用锁验证；浏览器预览（含预览站与本地网页版）豁免。
const isNative = computed(() => !!androidPreview?.isAndroid)
const target = ref(null)
const pwd = ref('')
const purge = ref(false)
const err = ref('')
const deleting = ref(false)
// 应用锁状态：null = 未查（非真机不查）；查完为 { enabled, available }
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
  target.value = s; pwd.value = ''; err.value = ''; purge.value = false; lockStatus.value = null
  if (isNative.value) void checkLock()
}
function close() { target.value = null }

const router = useRouter()
function goLockSettings() { close(); router.push('/settings/privacy') }

const AUTH_ERR_CODES = ['CANCELED', 'LOCKOUT', 'TIMEOUT', 'UNAVAILABLE', 'INVALID_ARGUMENT']
function authErrText(e) {
  const code = AUTH_ERR_CODES.includes(e?.code) ? e.code : 'UNAVAILABLE'
  return t('mobile.lockError_' + code)
}

async function confirm() {
  if (!target.value || deleting.value || lockBlocked.value || lockChecking.value) return
  const id = target.value.id
  if (!androidPreview) {
    if (!pwd.value) return
    deleting.value = true
    err.value = ''
    try {
      await api.delete(`/api/subscriptions/${id}`, { data: { password: pwd.value, purge_payments: purge.value } })
      target.value = null
      toast(t('sub.delete'))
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
      // 每次删除都重新验证，不沿用当前解锁状态；取消/失败只报错，不删除、不关弹窗。
      try { await appLockDevice.authenticate({ reason: t('mobile.deleteAuthReason') }) }
      catch (e) { err.value = authErrText(e); return }
    }
    await androidPreview.request('delete', `/api/subscriptions/${id}`, purge.value ? { purge_payments: true } : undefined)
    target.value = null
    toast(t('mobile.deleted'))
    emit('done', { id })
  } catch (e) {
    err.value = e.message || 'Error'
  } finally {
    deleting.value = false
  }
}
defineExpose({ open })
</script>

<style scoped>
.err { color: var(--late); font-size: 13px; }
.del-warn { color: var(--late); font-size: 14px; line-height: 1.6; font-weight: 600; margin: 4px 0 0; }
.del-tip { font-size: 14px; line-height: 1.6; margin: 4px 0 0; }
.del-goto { background: none; border: none; padding: 0; margin-left: 6px; font: inherit; font-weight: 600; color: var(--primary); cursor: pointer; }
.app-delete-identities { padding: 0; list-style: none; margin: 8px 0 0; }
.app-delete-identities li { display: grid; gap: 2px; }
.purge-row { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; cursor: pointer; }
.purge-row input { width: auto; }
.purge-label { font-weight: 600; font-size: 13.5px; }
.purge-hint { font-size: 12.5px; color: var(--text-soft); line-height: 1.6; margin: 6px 0 0; }
</style>
