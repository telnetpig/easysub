<script setup>
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import SubIcon from '../components/SubIcon.vue'
import { icon } from '../icons'
import { daysLeft, statusOf } from '../lifeline.js'
defineProps({subscriptions:{type:Array,required:true}})
defineEmits(['renew','edit','unarchive','archive','del'])
const {t}=useI18n()
const router=useRouter()
// 整行可点进详情：点在按钮/链接等交互元素上时不拦截，划选文字时也不跳
function onRowClick(e,s){if(e.target.closest('button, a, input, select, textarea, label'))return;if(window.getSelection&&String(window.getSelection()))return;router.push('/subscriptions/'+s.id)}
function dueText(s){if(s.archived)return (s.archived_via==='auto'?t('sub.autoArchived'):t('sub.manualArchived'))+(s.archived_at?' · '+s.archived_at:'');const d=daysLeft(s);return d===null?t('sub.oneTime'):d<0?t('dashboard.overdueDays',{n:-d}):d===0?t('dashboard.today'):t('dashboard.daysLeft',{n:d})}
function cycleText(s){return s.billing_type==='one_time'?t('sub.oneTime'):`${s.cycle_count>1?s.cycle_count+' ':''}${t('sub.'+s.cycle)}`}
</script>
<template>
  <div class="app-subscription-list">
    <article v-for="s in subscriptions" :key="s.id" class="app-subscription" :class="'is-'+statusOf(s)" @click="onRowClick($event,s)">
      <div class="app-subscription-top"><router-link class="app-subscription-identity" :to="'/subscriptions/'+s.id"><SubIcon :icon="s.icon" :name="s.name" :size="32"/><span><strong>{{ s.name }}</strong><small>{{ s.remark || s.plan || s.next_renewal_date || t('sub.oneTime') }}</small></span></router-link><div class="app-subscription-amount"><strong>{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</strong><small>/ {{ cycleText(s) }}</small></div></div>
      <div class="app-subscription-bottom"><span class="tag" :class="statusOf(s)">{{ dueText(s) }}</span><div class="app-subscription-actions"><button v-if="s.billing_type==='recurring'" class="btn ghost" @click="$emit('renew',s)">{{ t('sub.renew') }}</button><button class="btn ghost" @click="$emit('edit',s)">{{ t('sub.edit') }}</button><button v-if="!s.archived" class="btn ghost" @click="$emit('archive',s)">{{ t('sub.archive') }}</button><button v-if="s.archived" class="btn ghost" @click="$emit('unarchive',s)">{{ t('sub.unarchive') }}</button><button class="btn ghost danger icon" :aria-label="t('sub.delete')" :title="t('sub.delete')" @click="$emit('del',s)"><span class="i" v-html="icon('trash')"></span></button></div></div>
    </article>
  </div>
</template>
<style scoped>
.app-subscription-list { display:grid; gap:var(--es-space-2); }
.app-subscription { border:var(--es-border-width) solid var(--border); border-radius:var(--es-radius-card); padding:var(--es-space-2); background:var(--surface); cursor:pointer; }
.app-subscription-top { display:flex; align-items:center; gap:var(--es-space-2); }
.app-subscription-identity { flex:1; min-width:0; display:flex; align-items:center; gap:var(--es-space-2); text-decoration:none; }
.app-subscription-identity > span { min-width:0; }.app-subscription-identity strong { display:block; font-size:var(--es-text-card); line-height:var(--es-leading-title); overflow-wrap:anywhere; }
.app-subscription small { display:block; font-size:var(--es-text-caption); color:var(--text-soft); overflow-wrap:anywhere; }
.app-subscription-amount { text-align:right; font-size:var(--es-text-label); font-variant-numeric:tabular-nums; }
.app-subscription-amount strong { white-space:nowrap; }
.app-subscription-bottom { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:var(--es-space-2); }
.app-subscription-actions { display:flex; gap:var(--es-space-2); }.app-subscription-actions .btn { padding-inline:var(--es-space-2); font-size:var(--es-text-label); white-space:nowrap; }
/* 删除图标键与同行文字键同尺寸：手机样式表给 .btn.icon 定了 48px 固定触控方框，比文字键大一圈，此处在本行内收回内容尺寸并跟随行高 */
.app-subscription-list .app-subscription-actions .btn.icon { width:auto; min-width:0; min-height:0; height:auto; align-self:stretch; padding:var(--es-space-2); }
.app-subscription-bottom .tag { font-size:var(--es-text-caption); white-space:nowrap; }
</style>
