<template>
  <!-- 订阅卡（桌面网格版；拆分自 views/Subscriptions.vue，逻辑原样） -->
  <article class="sub-card"
       :class="['is-' + statusOf(s), { inactive: !s.is_active, 'drop-card': dragOver,
                picked: manage === 'select' && selected.has(s.id) }]"
       :draggable="!manage && !s.deleted_at"
       @dragstart.stop="emit('drag-start', $event)"
       @dragover.prevent.stop="emit('drag-over')"
       @dragend="emit('drag-end')"
       @drop.stop="emit('drop')"
       @click="emit('card-click', $event)">
    <div class="sc-head">
      <input v-if="manage === 'select'" type="checkbox" class="sc-check" :checked="selected.has(s.id)"
             :aria-label="t('sub.selectOne', { name: s.name })" @change="emit('toggle-sel')" />
      <SubIcon :icon="s.icon" :name="s.name" :size="44" />
      <div class="sc-title">
        <div class="sc-name" :title="s.name">{{ s.name }}</div>
        <div class="sc-plan muted" v-if="s.plan">{{ s.plan }}</div>
      </div>
      <span v-if="s.deleted_at" class="tag late">{{ t('sub.trashedOn', { date: s.deleted_at }) }} · {{ t('sub.trashDaysLeft', { n: trashLeft(s) }) }}</span>
      <span v-else-if="s.archived" class="tag">{{ s.archived_via === 'auto' ? t('sub.autoArchived') : t('sub.manualArchived') }}<template v-if="s.archived_at"> · {{ s.archived_at }}</template></span>
      <span v-else-if="statusOf(s) === 'late'" class="tag late"><span class="i" v-html="icon('alert')"></span>{{ t('sub.expiredTag') }}</span>
      <span v-else-if="statusOf(s) === 'soon'" class="tag soon"><span class="i" v-html="icon('clock')"></span>{{ t('sub.soonTag') }}</span>
      <span v-else-if="s.billing_type === 'one_time'" class="tag">{{ t('sub.oneTime') }}</span>
    </div>

    <p v-if="s.remark" class="sc-remark">{{ s.remark }}</p>

    <div class="sc-money">
      <span class="amt num">{{ s.amount.toFixed(2) }}</span>
      <span class="cur">{{ s.currency }}</span>
      <span v-if="s.billing_type === 'recurring'" class="cycle">/ {{ cycleText(s) }}</span>
    </div>

    <div v-if="s.billing_type === 'recurring' && s.next_renewal_date" class="sc-count">
      <div class="sc-count-t">
        <span class="left" :class="statusOf(s)">{{ dueText(s) }}</span>
        <span class="date num muted">{{ t('sub.nextRenewal') }} {{ s.next_renewal_date }}</span>
      </div>
      <div v-bind="lifeAttrs(s, index)"><i :style="lifeBar(s).fill"></i></div>
    </div>

    <dl class="sc-facts">
      <div v-if="s.ipv4"><dt>IPv4</dt><dd class="mono">{{ s.ipv4 }}</dd></div>
      <div v-if="s.ipv6"><dt>IPv6</dt><dd class="mono">{{ s.ipv6 }}</dd></div>
      <div v-if="payName(s)"><dt>{{ t('sub.payment') }}</dt><dd>{{ payName(s) }}</dd></div>
      <div v-if="s.billing_type === 'recurring'"><dt>{{ t('sub.autoRenew') }}</dt>
        <dd><span class="i yn" :class="{ on: s.auto_renew }" v-html="icon(s.auto_renew ? 'check' : 'x')"></span></dd></div>
      <div v-if="s.family_members && s.family_members.length"><dt>{{ t('sub.family') }}</dt><dd>{{ s.family_members.join('、') }}</dd></div>
    </dl>

    <div v-if="manage === 'sort'" class="sc-acts">
      <button class="btn sm ghost" :disabled="index === 0" :aria-label="t('sub.moveUp') + ' · ' + s.name"
              @click="emit('move', -1)"><span class="i" v-html="icon('chevronU')"></span>{{ t('sub.moveUp') }}</button>
      <button class="btn sm ghost" :disabled="index === groupSize - 1" :aria-label="t('sub.moveDown') + ' · ' + s.name"
              @click="emit('move', 1)"><span class="i" v-html="icon('chevronD')"></span>{{ t('sub.moveDown') }}</button>
    </div>
    <div v-else-if="s.deleted_at" class="sc-acts">
      <button class="btn sm" @click.stop="emit('restore')">{{ t('sub.restore') }}</button>
      <button class="btn sm ghost danger" @click.stop="emit('purge')">{{ t('sub.purge') }}</button>
    </div>
    <div v-else-if="manage !== 'select'" class="sc-acts">
      <button v-if="s.billing_type === 'recurring'" class="btn sm renew act act-renew" @click="emit('renew')">
        <span class="i" v-html="icon('renew')"></span>{{ t('sub.renew') }}</button>
      <button class="btn sm ghost act act-edit" @click="emit('edit')"><span class="i" v-html="icon('edit')"></span>{{ t('sub.edit') }}</button>
      <button v-if="!s.archived" class="btn sm ghost act act-archive" @click="emit('archive')"><span class="i" v-html="icon('archive')"></span>{{ t('sub.archive') }}</button>
      <button v-if="s.archived" class="btn sm ghost act act-edit" @click="emit('unarchive')"><span class="i" v-html="icon('archive')"></span>{{ t('sub.unarchive') }}</button>
      <button class="btn sm ghost danger icon" :aria-label="t('sub.delete')" :title="t('sub.delete')" @click="emit('del')">
        <span class="i" v-html="icon('trash')"></span></button>
    </div>
  </article>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { icon } from '../../icons'
import { daysLeft, lifeBar, statusOf } from '../../lifeline'
import { paymentName } from '../../android-preview/display-names.js'
import { todayYMD } from '../../billing-date.js'
import SubIcon from '../SubIcon.vue'

const props = defineProps({
  s: { type: Object, required: true },
  index: { type: Number, default: 0 },
  groupSize: { type: Number, default: 0 },
  manage: { type: String, default: '' },
  selected: { type: Object, required: true },
  methods: { type: Array, default: () => [] },
  androidPreview: { type: Object, default: null },
  dragOver: { type: Boolean, default: false }
})
const emit = defineEmits(['drag-start', 'drag-over', 'drag-end', 'drop', 'card-click', 'toggle-sel', 'move', 'renew', 'edit', 'archive', 'unarchive', 'del', 'restore', 'purge'])
const { t, locale } = useI18n()

// 回收站剩余天数：删除日 + 30 天到期（与 store 的 autoPurgeTrash 同口径）
function trashLeft(s) {
  const days = Math.floor((Date.parse(todayYMD()) - Date.parse(s.deleted_at)) / 86400000)
  return Math.max(0, 30 - days)
}

function payName(s) {
  const p = props.methods.find((x) => x.id === s.payment_method_id)
  return p ? `${p.icon || ''} ${props.androidPreview ? paymentName(p, locale.value) : p.name}`.trim() : ''
}
function cycleText(s) {
  const n = s.cycle_count > 1 ? s.cycle_count + ' ' : ''
  return n + t('sub.' + s.cycle)
}
function dueText(s) {
  const d = daysLeft(s)
  if (d === null) return ''
  if (d < 0) return t('dashboard.overdueDays', { n: -d })
  return d === 0 ? t('dashboard.today') : t('dashboard.daysLeft', { n: d })
}
function lifeAttrs(s, i) {
  const b = lifeBar(s, i)
  return { class: b.cls, style: b.style }
}
</script>

<style scoped>
.i { display: inline-flex; width: 16px; height: 16px; flex-shrink: 0; }
.i :deep(svg) { width: 100%; height: 100%; }

.sub-card { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 18px 18px 14px;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow);
  cursor: grab; transition: transform .25s var(--ease-out), box-shadow .25s var(--ease-out), border-color .2s; }
.sub-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); border-color: var(--border-strong); }
.sub-card:hover :deep(.sub-icon) { transform: scale(1.06); }
.sub-card :deep(.sub-icon) { transition: transform .3s var(--ease-out); }
.sub-card:active { cursor: grabbing; }
.sub-card:not([draggable="true"]) { cursor: default; }
.sub-card.inactive { opacity: .55; }
.sub-card.drop-card { border-color: var(--primary); box-shadow: 0 0 0 3px var(--primary-soft); }
.sub-card.picked { border-color: var(--primary); box-shadow: 0 0 0 3px var(--primary-soft), var(--shadow); }
/* 过期：整张卡转为警示色，一眼可见 */
.sub-card.is-late { background: linear-gradient(var(--late-soft), var(--late-soft)) padding-box, var(--surface);
  border-color: color-mix(in srgb, var(--late) 45%, var(--border)); }
.sub-card.is-late:hover { border-color: var(--late); }
.sub-card.is-soon { border-color: color-mix(in srgb, var(--soon-bar) 60%, var(--border)); }
.sub-card.is-soon:hover { border-color: var(--soon-bar); }

.sc-check { flex-shrink: 0; width: 20px; height: 20px; margin: 0; cursor: pointer; }
.sc-head { display: flex; align-items: center; gap: 12px; }
.sc-title { flex: 1; min-width: 0; }
.sc-name { font-weight: 650; font-size: 16.5px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sc-plan { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sc-head .tag { flex-shrink: 0; }
.sc-head .tag .i { width: 13px; height: 13px; }
.sc-remark { margin: 0; padding: 7px 10px; border-radius: 8px; font-size: 13px; line-height: 1.45;
  background: var(--surface-2); color: var(--text); overflow-wrap: anywhere; }
.is-late .sc-remark { background: color-mix(in srgb, var(--surface) 70%, transparent); }

.sc-money { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.sc-money .amt { font-size: 26px; font-weight: 650; letter-spacing: -.025em; }
.sc-money .cur { font-size: 14px; font-weight: 550; color: var(--text-soft); }
.sc-money .cycle { font-size: 14px; color: var(--text-soft); }

.sc-count { display: flex; flex-direction: column; gap: 6px; }
.sc-count-t { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 13px; }
.sc-count .left { font-weight: 650; font-size: 14px; color: var(--ok); }
.sc-count .left.soon { color: var(--soon); }
.sc-count .left.late { color: var(--late); }
.sc-count .date { white-space: nowrap; }
.sc-count .life { height: 7px; }

.sc-facts { margin: 0; display: flex; flex-direction: column; gap: 5px; font-size: 13px; }
.sc-facts:empty { display: none; }
.sc-facts > div { display: flex; justify-content: space-between; gap: 12px; }
.sc-facts dt { color: var(--text-soft); flex-shrink: 0; }
.sc-facts dd { margin: 0; text-align: right; min-width: 0; overflow-wrap: anywhere; }
.mono { font-family: var(--mono); font-size: 12px; }
.yn { width: 15px; height: 15px; color: var(--text-faint); vertical-align: middle; }
.yn.on { color: var(--ok); }

.sc-acts { display: flex; gap: 8px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border); }
.sc-acts .btn:not(.icon) { flex: 1; }
/* 操作行定稿（EDDY 2026-12-03）：删除键锁死宽度不被同行挤压；文字键按 1 : 1.35 : 0.95 分宽
   （取消归档是四字，与编辑同档）；图标与文字整组居中、恒隔 7px，文字自然中间偏右 */
.sub-card .sc-acts .btn.icon { flex: none; }
/* 归档行溢出修复（EDDY 2026-12-03）：取消归档为四字，三个文字键的最小内容宽之和
   超过窄卡片可用宽时，删除键会被顶出卡片。文字键允许按比例压缩、内边距收至 8px、
   文案不换行且超宽在键内裁切，图标不参与压缩 */
.sub-card .sc-acts .btn:not(.icon) { min-width: 0; padding: 0 8px; overflow: hidden; white-space: nowrap; }
.sub-card .sc-acts .btn .i { flex: none; }
.sub-card .sc-acts .btn.act-renew { flex: 1 1 0; }
.sub-card .sc-acts .btn.act-edit { flex: 1.35 1 0; }
.sub-card .sc-acts .btn.act-archive { flex: .95 1 0; }
.is-late .sc-acts { border-top-color: color-mix(in srgb, var(--late) 20%, var(--border)); }
.is-late .renew { background: var(--late); color: #fff; }

@media (max-width: 720px) {
  .sub-card { padding: 16px 16px 12px; }
  .sub-card:hover { transform: none; }
  .sc-money .amt { font-size: 23px; }
}
</style>
