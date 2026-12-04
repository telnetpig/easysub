<template>
  <!-- 多选模式：批量操作条（拆分自 views/Subscriptions.vue，逻辑原样） -->
  <div class="bulk-bar" role="toolbar" :aria-label="t('sub.selectMode')">
    <span class="bulk-n num" role="status">{{ t('sub.selectedN', { n: selected.size }) }}</span>
    <button class="btn sm ghost" @click="emit('toggle-all')">
      {{ allVisibleSelected ? t('sub.selectNone') : t('sub.selectAll') }}</button>
    <span class="bulk-sep"></span>
    <button v-if="!trash && filter !== 'archived'" class="btn sm" :disabled="!recurringCount || busy" @click="emit('bulk-renew')">
      <span class="i" v-html="icon('renew')"></span>{{ t('sub.renew') }}</button>
    <button v-if="!trash && filter !== 'archived'" class="btn sm ghost" :disabled="!selected.size || busy" @click="emit('bulk-active', true)">{{ t('sub.enable') }}</button>
    <button v-if="!trash && filter !== 'archived'" class="btn sm ghost" :disabled="!selected.size || busy" @click="emit('bulk-active', false)">{{ t('sub.disable') }}</button>
    <select v-if="!trash && filter !== 'archived'" class="bulk-cat" :disabled="!selected.size || busy" :aria-label="t('sub.moveToCat')"
            :value="''" @change="emit('bulk-category', $event)">
      <option value="" disabled>{{ t('sub.moveToCat') }}</option>
      <option value="none">— {{ t('sub.uncategorized') }}</option>
      <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.icon }} {{ c.name }}</option>
    </select>
    <button v-if="!trash && filter !== 'archived'" class="btn sm ghost" :disabled="!selected.size || busy" @click="emit('bulk-archived', true)">{{ t('sub.batchArchive') }}</button>
    <button v-else-if="!trash" class="btn sm ghost" :disabled="!selected.size || busy" @click="emit('bulk-archived', false)">{{ t('sub.batchUnarchive') }}</button>
    <button v-if="!trash" class="btn sm ghost danger" :disabled="!selected.size || busy" @click="emit('bulk-delete')">
      <span class="i" v-html="icon('trash')"></span>{{ t('sub.delete') }}</button>
    <button v-if="trash" class="btn sm" :disabled="!selected.size || busy" @click="emit('bulk-restore')">{{ t('sub.bulkRestore') }}</button>
    <button v-if="trash" class="btn sm ghost danger" :disabled="!selected.size || busy" @click="emit('bulk-purge')">{{ t('sub.bulkPurge') }}</button>
    <button class="btn sm ghost bulk-done" @click="emit('done')">{{ t('sub.done') }}</button>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { icon } from '../../icons'

defineProps({
  selected: { type: Object, required: true },
  recurringCount: { type: Number, default: 0 },
  categories: { type: Array, default: () => [] },
  filter: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  allVisibleSelected: { type: Boolean, default: false },
  trash: { type: Boolean, default: false }
})
const emit = defineEmits(['toggle-all', 'bulk-renew', 'bulk-active', 'bulk-category', 'bulk-archived', 'bulk-delete', 'bulk-restore', 'bulk-purge', 'done'])
const { t } = useI18n()
</script>

<style scoped>
.i { display: inline-flex; width: 16px; height: 16px; flex-shrink: 0; }
.i :deep(svg) { width: 100%; height: 100%; }
.bulk-bar { position: sticky; bottom: 16px; z-index: 20; display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
  margin-top: 8px; padding: 10px 12px; background: var(--surface); border: 1px solid var(--border-strong);
  border-radius: var(--radius); box-shadow: var(--shadow-lg); }
.bulk-n { font-weight: 650; font-size: 14px; padding: 0 4px; }
.bulk-sep { flex: 1; }
.bulk-cat { width: auto; min-height: 32px; padding: 4px 10px; font-size: 13px; }
@media (max-width: 720px) {
  .bulk-bar { bottom: calc(84px + env(safe-area-inset-bottom)); }
}
</style>
