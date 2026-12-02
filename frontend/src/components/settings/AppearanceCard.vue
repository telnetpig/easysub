<template>
  <!-- 外观与偏好（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('globe')"></span>{{ t('settings.theme') }} / {{ t('settings.language') }}</h3>
    <label>{{ t('settings.language') }}</label>
    <select v-model="locale" @change="changeLocale">
      <option value="zh">中文</option>
      <option value="en">English</option>
      <option value="ru">Русский</option>
    </select>
    <label>{{ t('settings.theme') }}</label>
    <div class="theme-picker" role="radiogroup" :aria-label="t('settings.theme')">
      <button v-for="th in themes" :key="th.v" type="button" class="th" :class="{ on: theme === th.v }"
              role="radio" :aria-checked="theme === th.v" :title="themeName(th)"
              @click="theme = th.v; changeTheme()">
        <span class="sw" :style="{ background: th.bg }"><i :style="{ background: th.c }"></i></span>
        <span class="th-n">{{ themeName(th) }}</span>
      </button>
    </div>
    <label>{{ t('settings.baseCurrency') }}</label>
    <select v-model="baseCurrency" @change="changeCurrency">
      <option v-for="c in currencies" :key="c.code" :value="c.code">{{ c.code }} {{ c.symbol }}</option>
    </select>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { useAuth } from '../../stores/auth'
import { icon } from '../../icons'

const { t, te, locale } = useI18n()
const auth = useAuth()
const workerWeb = import.meta.env.VITE_WORKER_WEB
const emit = defineEmits(['currency-changed'])

// 色板预览：bg = 该主题底色，c = 该主题操作色（与 styles/theme.css 对应）
const themes = [
  { v: 'light', k: 'Light', bg: '#f6f7f5', c: '#1b1f24' },
  { v: 'dark', k: 'Dark', bg: '#171a1e', c: '#eceef0' },
  { v: 'ocean', k: 'Ocean', bg: '#f1f6f8', c: '#0b5d78' },
  { v: 'forest', k: 'Forest', bg: '#f2f5f0', c: '#2f5d3a' },
  { v: 'purple', k: 'Purple', bg: '#f5f3f9', c: '#5b3fc4' },
  { v: 'auto', k: 'Auto', bg: 'linear-gradient(135deg,#f6f7f5 50%,#171a1e 50%)', c: '#8a919b' }
]
// themeAuto 尚无词条时回退显示 Auto，避免把 key 原样显示出来
function themeName(th) { const k = 'settings.theme' + th.k; return te(k) ? t(k) : th.k }

const theme = ref(auth.user?.theme || 'light')
const baseCurrency = ref(auth.user?.base_currency || 'CNY')
const currencies = ref([])

async function changeLocale() {
  localStorage.setItem('locale', locale.value)
  await auth.updateMe({ locale: locale.value })
}
async function changeTheme() { await auth.updateMe({ theme: theme.value }) }
async function changeCurrency() {
  await auth.updateMe({ base_currency: baseCurrency.value })
  emit('currency-changed')
}

onMounted(async () => {
  if (workerWeb) {
    const me = await auth.fetchMe()
    theme.value = me.theme; baseCurrency.value = me.base_currency
  }
  currencies.value = (await api.get('/api/currencies')).data
})
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.theme-picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 8px; }
.th { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px 4px 6px; min-height: 40px;
  border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); cursor: pointer;
  font: inherit; color: var(--text-soft); transition: border-color .15s, background-color .15s, color .15s; }
.th:hover { border-color: var(--border-strong); color: var(--text); }
.th.on { border-color: var(--primary); color: var(--text); box-shadow: inset 0 0 0 1px var(--primary); }
.sw { position: relative; width: 34px; height: 24px; border-radius: var(--radius-xs);
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); overflow: hidden; }
.sw i { position: absolute; right: 4px; bottom: 4px; width: 10px; height: 10px; border-radius: 50%; }
.th-n { font-size: 12px; font-weight: 550; line-height: 1.2; }
</style>
