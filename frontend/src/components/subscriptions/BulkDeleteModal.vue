<template>
  <!-- 删除确认（单个 / 批量）（拆分自 views/Subscriptions.vue）：桌面输登录密码；
       安卓真机先过应用锁设备认证（未设置应用锁则拦截），浏览器预览豁免。两端均有红字不可恢复提示。 -->
  <BaseModal style="width:420px" @close="emit('close')" v-slot="{ titleId }">
    <h3 :id="titleId">{{ t('sub.deleteTitle') }}</h3>
    <p class="del-warn">{{ t('sub.bulkDeleteIrreversible') }}</p>
    <p v-if="androidPreview && lockBlocked" id="del-tip" class="del-tip">{{ t('mobile.deleteNeedLock') }}<button type="button" class="del-goto" @click="goLockSettings">{{ t('mobile.deleteGoSettings') }} ›</button></p>
    <p v-else id="del-tip" class="del-tip">{{ androidPreview ? t('mobile.deleteHint') : bulk
      ? t('sub.bulkDeleteTip', { n: count })
      : t('sub.deletePwdTip', { name: target.name }) }}</p>
    <ul v-if="androidPreview" class="app-delete-identities"><li v-for="s in rows" :key="s.id"><strong>{{ s.name }}</strong><span>{{ s.remark || s.plan }}</span><span>{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</span></li></ul>
    <input v-else :value="pwd" @input="emit('update:pwd', $event.target.value)" :type="androidPreview ? 'text' : 'password'" :autocomplete="androidPreview ? 'off' : 'current-password'" :aria-label="t(androidPreview ? 'sync.confirmationText' : 'sub.pwdPh')"
           aria-describedby="del-tip" :placeholder="androidPreview ? 'preview' : t('sub.pwdPh')" @keyup.enter="onConfirm" />
    <label class="purge-row"><input type="checkbox" :checked="purge" @change="emit('update:purge', $event.target.checked)"> <span class="purge-label">{{ t('sub.purgePaymentsLabel') }}</span></label>
    <p class="purge-hint">{{ t('sub.purgePaymentsHint') }}</p>
    <p v-if="localErr || err" class="err" role="alert">{{ localErr || err }}</p>
    <div class="row" style="justify-content:flex-end;margin-top:16px">
      <button v-if="!androidPreview" class="btn ghost" @click="emit('close')">{{ t('sub.cancel') }}</button>
      <button class="btn danger" :disabled="deleting || lockBlocked || lockChecking || (!androidPreview && !pwd)" @click="onConfirm">{{ t('sub.delete') }}</button>
    </div>
  </BaseModal>
</template>

<script setup>
import { computed, inject, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import BaseModal from '../BaseModal.vue'
import { appLockDevice } from '../../native/app-lock.js'

const props = defineProps({
  target: { type: Object, default: null },
  bulk: { type: Boolean, default: false },
  count: { type: Number, default: 0 },
  rows: { type: Array, default: () => [] },
  pwd: { type: String, default: '' },
  purge: { type: Boolean, default: false },
  err: { type: String, default: '' },
  deleting: { type: Boolean, default: false },
  androidPreview: { type: Object, default: null }
})
const emit = defineEmits(['close', 'confirm', 'update:pwd', 'update:purge'])
const router = useRouter()
function goLockSettings() { emit('close'); router.push('/settings/privacy') }
const { t } = useI18n()
const appLock = inject('appLock', null)
// 仅安卓真机走应用锁验证；浏览器预览（含预览站）豁免，与单条删除弹窗同一口径
const isNative = computed(() => !!props.androidPreview?.isAndroid)
const localErr = ref('')
const lockStatus = ref(null)
const lockBlocked = computed(() => isNative.value && lockStatus.value != null && !(lockStatus.value.enabled && lockStatus.value.available))
const lockChecking = computed(() => isNative.value && lockStatus.value == null)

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
onMounted(() => { if (isNative.value) void checkLock() })

const AUTH_ERR_CODES = ['CANCELED', 'LOCKOUT', 'TIMEOUT', 'UNAVAILABLE', 'INVALID_ARGUMENT']
function authErrText(e) {
  const code = AUTH_ERR_CODES.includes(e?.code) ? e.code : 'UNAVAILABLE'
  return t('mobile.lockError_' + code)
}

async function onConfirm() {
  if (props.deleting || lockBlocked.value || lockChecking.value) return
  if (isNative.value) {
    // 每次删除都重新验证，不沿用当前解锁状态；取消/失败只报错，不 emit、不关弹窗（与单条删除一致）
    localErr.value = ''
    try { await appLockDevice.authenticate({ reason: t('mobile.deleteAuthReason') }) }
    catch (e) { localErr.value = authErrText(e); return }
  }
  emit('confirm')
}
</script>

<style scoped>
.err { color: var(--late); font-size: 13px; }
.del-warn { color: var(--late); font-size: 14px; line-height: 1.6; font-weight: 600; margin: 4px 0 0; }
.del-tip { font-size: 14px; line-height: 1.6; margin: 4px 0 0; }
.del-goto { background: none; border: none; padding: 0; margin-left: 6px; font: inherit; font-weight: 600; color: var(--primary); cursor: pointer; }
.purge-row { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; cursor: pointer; }
.purge-row input { width: auto; }
.purge-label { font-weight: 600; font-size: 13.5px; }
.purge-hint { font-size: 12.5px; color: var(--text-soft); line-height: 1.6; margin: 6px 0 0; }
</style>
