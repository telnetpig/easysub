<template>
  <span class="brand-mark" :class="{ tile }" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3.5 12h6.2" stroke="var(--ok-bar)" stroke-width="3.6" stroke-linecap="round" />
      <path d="M10.9 12h4.6" stroke="var(--soon-bar)" stroke-width="3.6" stroke-linecap="round" />
      <path d="M16.7 12h3.8" stroke="var(--late-bar)" stroke-width="3.6" stroke-linecap="round" />
      <circle cx="13.2" cy="12" r="1.9" fill="#fff" />
    </svg>
  </span>
</template>

<script setup>
// 品牌标志「一条线走完一生」：一根生命线由绿（正常）经黄（临期）到红（过期），白点为「今天」。
// tile=true 带深青圆角底（网页版登录/设置/侧栏）；tile=false 只画线本身（手机顶栏/关于页）。
defineProps({ tile: { type: Boolean, default: true } })
</script>

<style scoped>
.brand-mark { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
.brand-mark.tile { background: var(--primary); border-radius: 30%; padding: 3px; }
.brand-mark svg { width: 100%; height: 100%; display: block; }
</style>
