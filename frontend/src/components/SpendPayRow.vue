<template>
  <component :is="exists ? 'router-link' : 'div'" :to="exists ? `/subscriptions/${p.subscription_id}` : undefined" class="pay-row">
    <span class="num">{{ p.paid_date }}</span>
    <span class="pay-name">{{ p.name_snapshot || name }}</span>
    <span class="pay-type">{{ typeLabel }}</span>
    <span class="num" :class="{ refund: p.amount < 0 }">{{ Number(p.amount).toFixed(2) }} {{ p.currency }}</span>
    <span v-if="p.currency !== base" class="num muted">≈ {{ baseAmt.toFixed(2) }} {{ base }}</span>
    <button class="pay-del" :title="delLabel" :aria-label="delLabel" @click.prevent.stop="$emit('del', p)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button>
  </component>
</template>
<script setup>
defineProps({ p: { type: Object, required: true }, exists: { type: Boolean, default: false }, name: { type: String, default: '—' }, typeLabel: { type: String, default: '' }, base: { type: String, default: 'CNY' }, baseAmt: { type: Number, default: 0 }, delLabel: { type: String, default: '' } })
defineEmits(['del'])
</script>
