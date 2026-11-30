<!--
  归档确认弹窗（共享组件）：防误归档。宿主通过 ref 调 ask({ sub }) 或 ask({ count })，
  返回 Promise<boolean>：点「确认归档」resolve(true)，取消/关闭 resolve(false)。
  覆盖入口：管理页单条归档（桌面卡片 + 手机列表行）、批量归档、订阅详情页（两端）、
  订阅表单保存时新归档。取消归档不经本组件（直接生效）。
-->
<template>
  <BaseModal v-if="target" style="width:420px" @close="answer(false)" v-slot="{ titleId }">
    <h3 :id="titleId">{{ target.count != null ? t('sub.archiveTitleN', { n: target.count }) : t('sub.archiveTitle') }}</h3>
    <ul v-if="target.sub" class="app-delete-identities"><li><strong>{{ target.sub.name }}</strong><span>{{ identLine }}</span></li></ul>
    <p class="archive-tip">{{ t('sub.archiveTip') }}</p>
    <p class="archive-tip muted">{{ t('sub.archiveTip2') }}</p>
    <div class="row" style="justify-content:flex-end;margin-top:16px">
      <button class="btn ghost" @click="answer(false)">{{ t('sub.cancel') }}</button>
      <button class="btn" @click="answer(true)">{{ t('sub.archiveConfirm') }}</button>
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
