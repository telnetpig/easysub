<!--
  单条续费确认弹窗（共享组件）：订阅管理页与订阅详情页共用，宿主通过 ref 调 open(sub)，
  续费成功后 emit('done') 由宿主刷新自身数据。批量续费仍由管理页自己的弹窗处理。
-->
<template>
  <div>
    <BaseModal v-if="target" style="width:460px" @close="close" v-slot="{ titleId }">
        <h3 :id="titleId">{{ t('sub.renewTitle') }}</h3>
        <p style="font-size:14px;line-height:1.6">{{ t('sub.renewMsg', { name: target.name }) }}</p>
        <label class="opt" :class="{ on: mode === 'today' }">
          <input type="radio" value="today" v-model="mode" />
          <div>
            <div>{{ t('sub.renewToday') }}</div>
            <div class="muted opt-d num">{{ t('sub.nextRenewal') }}：{{ previewToday }}</div>
          </div>
        </label>
        <label class="opt" :class="{ on: mode === 'due' }">
          <input type="radio" value="due" v-model="mode" />
          <div>
            <div>{{ t('sub.renewDue') }}</div>
            <div class="muted opt-d num">{{ t('sub.nextRenewal') }}：{{ previewDue }}</div>
          </div>
        </label>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button class="btn ghost" @click="close">{{ t('sub.cancel') }}</button>
          <button class="btn" :disabled="renewing" @click="confirm">{{ t('sub.confirm') }}</button>
        </div>
    </BaseModal>

    <div class="toast-wrap" role="status" aria-live="polite">
      <div v-for="tst in toasts" :key="tst.id" class="toast" :class="tst.type"
           :role="tst.type === 'err' ? 'alert' : null">{{ tst.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { addCycle, todayYMD } from '../billing-date.js'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../api'
import BaseModal from './BaseModal.vue'

const { t } = useI18n()
const emit = defineEmits(['done'])
const target = ref(null)
const mode = ref('today')
const renewing = ref(false)

const toasts = ref([])
let toastId = 0
function toast(msg, type = 'ok') {
  const id = ++toastId
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== id) }, 2600)
}

const previewToday = computed(() =>
  target.value ? addCycle(todayYMD(), target.value.cycle, target.value.cycle_count) : ''
)
const previewDue = computed(() => {
  if (!target.value) return ''
  const base = target.value.next_renewal_date || todayYMD()
  return addCycle(base, target.value.cycle, target.value.cycle_count, target.value.billing_anchor_day)
})

function open(s) { target.value = s; mode.value = 'today' }
function close() { target.value = null }
async function confirm() {
  if (!target.value || renewing.value) return
  renewing.value = true
  try {
    const { data } = await api.post(`/api/subscriptions/${target.value.id}/renew`, { mode: mode.value })
    toast(t('sub.renewOk', { date: data.next_renewal_date }))
    target.value = null
    emit('done')
  } catch (e) {
    toast(e.response?.data?.detail || 'Error', 'err')
  } finally {
    renewing.value = false
  }
}
defineExpose({ open })
</script>

<style scoped>
.opt { display: flex; align-items: flex-start; gap: 10px; border: 1px solid var(--border); border-radius: var(--radius-sm);
  padding: 12px 14px; margin-top: 10px; cursor: pointer; font-size: 14px; color: var(--text); width: auto;
  transition: border-color .15s, background-color .15s; }
.opt:hover { border-color: var(--border-strong); }
.opt.on { border-color: var(--primary); background: var(--primary-soft); }
.opt input { margin-top: 3px; }
.opt-d { font-size: 12.5px; margin-top: 3px; }
</style>
