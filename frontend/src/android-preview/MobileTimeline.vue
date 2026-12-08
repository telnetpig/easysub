<script setup>
import { computed, onMounted, onBeforeUnmount, shallowRef, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SubIcon from '../components/SubIcon.vue'
import { groupRenewalDates, placeRenewalDates, timelineLabel } from './timeline-layout.js'
const props=defineProps({ subscriptions:{type:Array,required:true} })
const {t}=useI18n(), track=ref(null), width=shallowRef(260)
const today=new Date(), todayKey=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`
const placed=computed(()=>placeRenewalDates(groupRenewalDates(props.subscriptions,todayKey),width.value))
const lanes=computed(()=>Math.max(1,...placed.value.map(g=>g.lane+1)))
let observer
onMounted(()=>{observer=new ResizeObserver(()=>{width.value=track.value.clientWidth});observer.observe(track.value)})
onBeforeUnmount(()=>observer?.disconnect())
</script>
<template>
  <section class="app-timeline card" :aria-label="t('dashboard.nextDays',{n:30})">
    <div class="app-timeline-heading"><h2>{{ t('dashboard.nextDays',{n:30}) }}</h2><router-link to="/calendar">{{ t('nav.calendar') }}</router-link></div>
    <div ref="track" class="app-timeline-track" :style="{'--lanes':lanes}">
      <span class="app-today">{{ t('mobile.timelineToday') }}</span><span class="app-timeline-end" aria-hidden="true">{{ t('mobile.timelineEnd',{n:30}) }}</span>
      <router-link v-for="item in placed" :key="item.id" class="app-timeline-mark" :style="{left:item.x+'px','--lane':item.lane}" :to="'/subscriptions/'+item.id" :aria-label="timelineLabel(item)"><SubIcon :icon="item.icon" :name="item.name" :size="32"/></router-link>
      <p v-if="!placed.length" class="muted app-timeline-empty">{{ t('dashboard.noneInDays',{n:30}) }}</p>
    </div>
  </section>
</template>
<style scoped>
.app-timeline-heading { display:flex; align-items:center; justify-content:space-between; gap:var(--es-space-2); }
.app-timeline h2 { margin:0; font-size:var(--es-text-section); }
.app-timeline-heading a { font-size:var(--es-text-caption); }
/* Positions are measured timeline geometry; 48 is the minimum touch/clearance grid. */
.app-timeline-track { position:relative; min-height:calc(var(--lanes)*var(--es-control-min) + var(--es-space-8)); margin-top:var(--es-space-4); border-bottom:var(--es-border-width) solid var(--border-strong); }
.app-today { position:absolute; left:0; top:0; height:100%; border-left:var(--es-focus-width) solid var(--text); padding-left:var(--es-space-1); font-size:var(--es-text-caption); }
.app-timeline-end { position:absolute; right:0; top:0; font-size:var(--es-text-caption); color:var(--text-soft); }
.app-timeline-mark { position:absolute; top:calc(var(--lane)*var(--es-control-min) + var(--es-space-6)); transform:translateX(-50%); display:grid; place-items:center; padding:0; min-width:var(--es-control-min); background:none; border:0; color:var(--text); text-decoration:none; }
/* 无续费时空提示居中，和「今天」同一行，不再压住左上角的今天标签。 */
.app-timeline-empty { position:absolute; left:50%; top:0; transform:translateX(-50%); white-space:nowrap; margin:0; }
</style>
