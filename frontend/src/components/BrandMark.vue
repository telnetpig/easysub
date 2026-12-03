<template>
  <span class="brand-mark" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" stroke="var(--ok)" stroke-width="2.2" />
      <polyline points="8.3 12.4 11.1 15.2 15.8 9.4" stroke="var(--ok)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </span>
</template>

<script setup>
// 品牌标志：与手机端 easysub-mark 同一图形（圆角方框 + 对勾，绿色描边、无底），
// 网页版登录/初始设置/主界面侧栏三处共用；大小由使用处的 .mark 规则决定。
</script>

<style scoped>
.brand-mark { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
.brand-mark svg { width: 100%; height: 100%; display: block; }
</style>
