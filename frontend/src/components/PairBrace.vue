<template>
  <!-- 绑定组右侧的大括号：紧贴较长一行尾部（父级 .pair-rows 宽度取两行中较宽者），随两行高度拉伸 -->
  <svg class="pair-brace" viewBox="0 0 14 60" preserveAspectRatio="none" aria-hidden="true"><path d="M4 2 C10 2 9.5 14 9.5 21 C9.5 26.5 10.5 28.8 13 30 C10.5 31.2 9.5 33.5 9.5 39 C9.5 46 10 58 4 58" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" /></svg>
</template>
<style>
.pair-brace { width: 14px; align-self: stretch; flex: none; color: var(--text-faint); margin-left: 2em; }
</style>
