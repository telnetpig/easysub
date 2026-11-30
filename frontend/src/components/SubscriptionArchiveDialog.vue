<!--
  归档/取消归档确认弹窗（共享组件）：防误操作。宿主通过 ref 调 ask({ sub }) 或 ask({ count })，
  带 mode: 'unarchive' 时为取消归档文案（默认归档）。返回 Promise<boolean>：
  点确认 resolve(true)，取消/关闭 resolve(false)。
  覆盖入口：管理页单条（桌面卡片 + 手机列表行）、批量、订阅详情页（两端）、
  订阅表单保存时的归档状态变更——归档与取消归档都经本组件。
-->
<template>
  <BaseModal v-if="target" style="width:420px" @close="answer(false)" v-slot="{ titleId }">
    <h3 :id="titleId">{{ title }}</h3>
    <ul v-if="target.sub" class="app-delete-identities"><li><strong>{{ target.sub.name }}</strong><span>{{ identLine }}</span></li></ul>
    <p class="archive-tip">{{ t(un ? 'sub.unarchiveTip' : 'sub.archiveTip') }}</p>
    <p class="archive-tip muted">{{ t(un ? 'sub.unarchiveTip2' : 'sub.archiveTip2') }}</p>
    <div class="row" style="justify-content:flex-end;margin-top:16px">
      <button class="btn ghost" @click="answer(false)">{{ t('sub.cancel') }}</button>
      <button class="btn" @click="answer(true)">{{ t(un ? 'sub.unarchiveConfirm' : 'sub.archiveConfirm') }}</button>
    </div>
  </BaseModal>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseModal from './BaseModal.vue'

const { t } = useI18n()
const target = ref(null)
let resolver = null
function ask(opts) {
  target.value = opts
  return new Promise((resolve) => { resolver = resolve })
}
function answer(ok) {
  target.value = null
  if (resolver) { resolver(ok); resolver = null }
}
defineExpose({ ask })

const un = computed(() => target.value?.mode === 'unarchive')
const title = computed(() => {
  if (target.value?.count != null) return t(un.value ? 'sub.unarchiveTitleN' : 'sub.archiveTitleN', { n: target.value.count })
  return t(un.value ? 'sub.unarchiveTitle' : 'sub.archiveTitle')
})

// 身份行：金额/周期，周期订阅再带续费日期（与归档确认框设计稿一致）
const identLine = computed(() => {
  const s = target.value?.sub
  if (!s) return ''
  const money = `${Number(s.amount).toFixed(2)} ${s.currency}`
  if (s.billing_type === 'one_time') return `${money} · ${t('sub.oneTime')}`
  const cyc = `${s.cycle_count > 1 ? s.cycle_count + ' ' : ''}${t('sub.' + s.cycle)}`
  return `${money} / ${cyc}` + (s.next_renewal_date ? ` · ${t('sub.nextRenewal')} ${s.next_renewal_date}` : '')
})
</script>

<style scoped>
.app-delete-identities { padding: 0; list-style: none; margin: 8px 0 0; }
.app-delete-identities li { display: grid; gap: 2px; }
.archive-tip { margin: 10px 0 0; line-height: 1.7; }
</style>
