<template>
  <!-- 版本与更新（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('renew')"></span>{{ t('upd.title') }}</h3>
    <div class="ver-row">
      <span class="ver">{{ t('sys.version') }} <b class="tabular">v{{ sys?.version }}</b></span>
      <button class="btn ghost sm" :disabled="updChecking" @click="checkUpdate(true)">
        <span v-html="icon('renew')"></span>{{ t('upd.check') }}
      </button>
    </div>
    <template v-if="upd && !upd.error">
      <p v-if="upd.update_available" class="msg ok">
        <span class="mi" v-html="icon('sparkle')"></span><b>{{ t('upd.newVersion', { v: upd.latest }) }}</b>
      </p>
      <p v-else-if="upd.latest" class="msg ok">
        <span class="mi" v-html="icon('check')"></span><span>{{ t('upd.isLatest') }}</span>
      </p>
    </template>
    <p v-else-if="upd && upd.error" class="msg neutral">
      <span class="mi" v-html="icon('alert')"></span><span>{{ t('upd.failed') }}</span>
    </p>
    <div v-if="upd && upd.update_available" class="upd-box">
      <p class="upd-how">{{ t('upd.howto') }}
        <a :href="upd.release_url" target="_blank" rel="noopener">{{ t('upd.view') }}</a></p>
      <p v-if="workerWeb">通过 GitHub 的 cloudflare-workers 分支构建部署。</p><code v-else class="code">docker compose -f docker-compose.hub.yml pull &amp;&amp; docker compose -f docker-compose.hub.yml up -d</code>
      <p class="muted hint">{{ t('upd.backupTip') }}</p>
    </div>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { icon } from '../../icons'

defineProps({ sys: { type: Object, default: null } })
const { t } = useI18n()
const workerWeb = import.meta.env.VITE_WORKER_WEB

const upd = ref(null)
const updChecking = ref(false)
async function checkUpdate(force = false) {
  updChecking.value = true
  try { upd.value = (await api.get('/api/system/version-check', { params: force === true ? { refresh: true } : {} })).data }
  catch { /* ignore */ } finally { updChecking.value = false }
}

onMounted(() => { checkUpdate() })
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.ver-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 10px; }
.ver-row .btn span { display: inline-flex; }
.ver { font-size: 14px; color: var(--text-soft); }
.ver b { color: var(--text); margin-left: 4px; }
.upd-box { margin-top: 12px; padding: 12px 14px; background: var(--surface-2); border-radius: var(--radius-sm);
  border: 1px solid var(--border); }
.upd-how { font-size: 13px; margin: 0 0 8px; }
.upd-box .code { background: var(--surface); }
</style>
