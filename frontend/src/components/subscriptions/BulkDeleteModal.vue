<template>
  <!-- 删除确认（需验证密码；单个 / 批量）（拆分自 views/Subscriptions.vue，逻辑原样） -->
  <BaseModal style="width:420px" @close="emit('close')" v-slot="{ titleId }">
    <h3 :id="titleId">{{ t('sub.deleteTitle') }}</h3>
    <p id="del-tip" style="font-size:14px;line-height:1.6">{{ androidPreview ? t('mobile.deleteHint') : bulk
      ? t('sub.bulkDeleteTip', { n: count })
      : t('sub.deletePwdTip', { name: target.name }) }}</p>
    <ul v-if="androidPreview" class="app-delete-identities"><li v-for="s in rows" :key="s.id"><strong>{{ s.name }}</strong><span>{{ s.remark || s.plan }}</span><span>{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</span></li></ul>
    <input v-else :value="pwd" @input="emit('update:pwd', $event.target.value)" :type="androidPreview ? 'text' : 'password'" :autocomplete="androidPreview ? 'off' : 'current-password'" :aria-label="t(androidPreview ? 'sync.confirmationText' : 'sub.pwdPh')"
           aria-describedby="del-tip" :placeholder="androidPreview ? 'preview' : t('sub.pwdPh')" @keyup.enter="emit('confirm')" />
    <p v-if="err" class="err" role="alert">{{ err }}</p>
    <div class="row" style="justify-content:flex-end;margin-top:16px">
      <button v-if="!androidPreview" class="btn ghost" @click="emit('close')">{{ t('sub.cancel') }}</button>
      <button class="btn danger" :disabled="deleting || (!androidPreview && !pwd)" @click="emit('confirm')">{{ t('sub.delete') }}</button>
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
  rows: { type: Array, default: () => [] },
  pwd: { type: String, default: '' },
  err: { type: String, default: '' },
  deleting: { type: Boolean, default: false },
  androidPreview: { type: Object, default: null }
})
const emit = defineEmits(['close', 'confirm', 'update:pwd'])
const { t } = useI18n()
</script>

<style scoped>
.err { color: var(--late); font-size: 13px; }
</style>
