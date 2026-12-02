<template>
  <!-- 续费确认弹窗（单个 / 批量）（拆分自 views/Subscriptions.vue，逻辑原样） -->
  <BaseModal style="width:460px" @close="emit('close')" v-slot="{ titleId }">
    <h3 :id="titleId">{{ t('sub.renewTitle') }}</h3>
    <p style="font-size:14px;line-height:1.6">{{ bulk
      ? t('sub.bulkRenewMsg', { n: count })
      : t('sub.renewMsg', { name: target.name }) }}</p>
    <label class="opt" :class="{ on: mode === 'today' }">
      <input type="radio" value="today" :checked="mode === 'today'" @change="emit('update:mode', 'today')" />
      <div>
        <div>{{ t('sub.renewToday') }}</div>
        <div v-if="!bulk" class="muted opt-d num">{{ t('sub.nextRenewal') }}：{{ previewToday }}</div>
      </div>
    </label>
    <label class="opt" :class="{ on: mode === 'due' }">
      <input type="radio" value="due" :checked="mode === 'due'" @change="emit('update:mode', 'due')" />
      <div>
        <div>{{ t('sub.renewDue') }}</div>
        <div v-if="!bulk" class="muted opt-d num">{{ t('sub.nextRenewal') }}：{{ previewDue }}</div>
      </div>
    </label>
    <div class="row" style="justify-content:flex-end;margin-top:16px">
      <button class="btn ghost" @click="emit('close')">{{ t('sub.cancel') }}</button>
      <button class="btn" :disabled="renewing" @click="emit('confirm')">{{ t('sub.confirm') }}</button>
    </div>
  </BaseModal>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import BaseModal from '../BaseModal.vue'

defineProps({
  target: { type: Object, default: null },
  bulk: { type: Boolean, default: false },
  count: { type: Number, default: 0 },
  mode: { type: String, default: 'today' },
  renewing: { type: Boolean, default: false },
  previewToday: { type: String, default: '' },
  previewDue: { type: String, default: '' }
})
const emit = defineEmits(['close', 'confirm', 'update:mode'])
const { t } = useI18n()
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
