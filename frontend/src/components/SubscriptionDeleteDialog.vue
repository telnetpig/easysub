<!--
  单条删除确认弹窗（共享组件）：订阅管理页与订阅详情页共用，宿主通过 ref 调 open(sub)。
  桌面版需密码验证；安卓预览版走暂存删除。删除成功后 emit('done', { id })，
  由宿主决定刷新列表或离开详情页。批量删除仍由管理页自己的弹窗处理。
-->
<template>
  <div>
    <BaseModal v-if="target" style="width:420px" @close="close" v-slot="{ titleId }">
        <h3 :id="titleId">{{ t('sub.deleteTitle') }}</h3>
        <p id="del-tip" style="font-size:14px;line-height:1.6">{{ androidPreview ? t('mobile.deleteHint') : t('sub.deletePwdTip', { name: target.name }) }}</p>
        <ul v-if="androidPreview" class="app-delete-identities"><li><strong>{{ target.name }}</strong><span>{{ target.remark || target.plan }}</span><span>{{ Number(target.amount).toFixed(2) }} {{ target.currency }}</span></li></ul>
        <input v-else v-model="pwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')"
               aria-describedby="del-tip" :placeholder="t('sub.pwdPh')" @keyup.enter="confirm" />
        <label class="purge-row"><input type="checkbox" v-model="purge"> {{ t('sub.purgePayments') }}</label>
        <p v-if="err" class="err" role="alert">{{ err }}</p>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button v-if="!androidPreview" class="btn ghost" @click="close">{{ t('sub.cancel') }}</button>
          <button class="btn danger" :disabled="deleting || (!androidPreview && !pwd)" @click="confirm">{{ t('sub.delete') }}</button>
        </div>
    </BaseModal>

    <div class="toast-wrap" role="status" aria-live="polite">
      <div v-for="tst in toasts" :key="tst.id" class="toast" :class="tst.type"
           :role="tst.type === 'err' ? 'alert' : null">{{ tst.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../api'
import BaseModal from './BaseModal.vue'

const { t } = useI18n()
const emit = defineEmits(['done'])
const androidPreview = inject('preview', null)
const target = ref(null)
const pwd = ref('')
const purge = ref(false)
const err = ref('')
const deleting = ref(false)

const toasts = ref([])
let toastId = 0
function toast(msg, type = 'ok') {
  const id = ++toastId
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== id) }, 2600)
}

function open(s) { target.value = s; pwd.value = ''; err.value = ''; purge.value = false }
function close() { target.value = null }
async function confirm() {
  if (!target.value || deleting.value) return
  if (androidPreview) {
    androidPreview.deletions.stage([target.value], { purge: purge.value })
    const id = target.value.id
    target.value = null
    emit('done', { id })
    return
  }
  if (!pwd.value) return
  deleting.value = true
  err.value = ''
  try {
    const id = target.value.id
    await api.delete(`/api/subscriptions/${id}`, { data: { password: pwd.value, purge_payments: purge.value } })
    target.value = null
    toast(t('sub.delete'))
    emit('done', { id })
  } catch (e) {
    err.value = e.response?.data?.detail || 'Error'
  } finally {
    deleting.value = false
  }
}
defineExpose({ open })
</script>

<style scoped>
.err { color: var(--late); font-size: 13px; }
.purge-row { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; cursor: pointer; }
.purge-row input { width: auto; }
</style>
