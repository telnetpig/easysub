<template>
  <!-- 安全：两步验证 + API Token（拆分自 views/Settings.vue，逻辑原样） -->
  <section class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('check')"></span>{{ t('sec.title') }}</h3>
    <!-- 2FA -->
    <input v-model="twofa.password" type="password" autocomplete="current-password" :placeholder="t('sec.enterPwd')" />
    <input v-if="auth.user?.totp_enabled" v-model="twofa.code" :placeholder="t('auth.otpPh')" maxlength="6" inputmode="numeric" />
    <div class="sec-row">
      <div class="sec-l">
        <b>{{ t('sec.twofa') }}</b>
        <span class="tag" :class="{ ok: auth.user?.totp_enabled }">{{ auth.user?.totp_enabled ? t('sec.on') : t('sec.off') }}</span>
      </div>
      <button v-if="!auth.user?.totp_enabled && !twofa.secret" class="btn ghost sm" @click="twofaSetup">{{ t('sec.enable') }}</button>
      <button v-else-if="auth.user?.totp_enabled" class="btn ghost sm" @click="twofaDisable">{{ t('sec.disable') }}</button>
    </div>
    <div v-if="twofa.secret && !auth.user?.totp_enabled" class="twofa-box">
      <img v-if="twofa.qr" :src="twofa.qr" class="qr" alt="QR" />
      <div class="twofa-r">
        <p v-if="!workerWeb" class="muted hint top">{{ t('sec.scanTip') }}</p>
        <p v-if="workerWeb">在验证器中选择手动输入密钥，类型选「基于时间」。</p><code class="secret">{{ twofa.secret }}</code>
        <div class="inline-form">
          <input v-model="twofa.code" :placeholder="t('auth.otpPh')" maxlength="6" inputmode="numeric" class="otp" />
          <button class="btn sm" @click="twofaEnable">{{ t('sec.confirmEnable') }}</button>
        </div>
      </div>
    </div>
    <p v-if="secMsg" class="msg" :class="secOk ? 'ok' : 'err'">
      <span class="mi" v-html="icon(secOk ? 'check' : 'alert')"></span><span>{{ secMsg }}</span>
    </p>

    <hr />
    <!-- API Tokens -->
    <div class="sec-row">
      <b>{{ t('sec.apiTokens') }}</b>
      <div class="inline-form">
        <input v-model="newTokenName" :placeholder="t('sec.tokenName')" class="tk-name" />
        <button class="btn ghost sm icon" :title="t('sec.tokenName')" :aria-label="t('sec.tokenName')" @click="createToken">
          <span v-html="icon('plus')"></span>
        </button>
      </div>
    </div>
    <div v-if="createdToken" class="token-once">
      <p class="msg ok"><span class="mi" v-html="icon('check')"></span><span>{{ t('sec.tokenOnce') }}</span></p>
      <code class="code">{{ createdToken }}</code>
    </div>
    <ul v-if="tokens.length" class="item-list">
      <li v-for="tk in tokens" :key="tk.id">
        <div class="il-main">
          <b>{{ tk.name }}</b>
          <span class="muted">{{ fmtTime(tk.created_at) }} · {{ tk.last_used_at ? fmtTime(tk.last_used_at) : t('sec.neverUsed') }}</span>
        </div>
        <button class="btn ghost danger sm icon" :aria-label="t('sec.revoke')" :title="t('sec.revoke')" @click="revokeToken(tk.id)">
          <span v-html="icon('x')"></span>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { useAuth } from '../../stores/auth'
import { icon } from '../../icons'
import { fmtTime } from './shared.js'

const { t } = useI18n()
const auth = useAuth()
const workerWeb = import.meta.env.VITE_WORKER_WEB

const twofa = reactive({ qr: '', secret: '', code: '', password: '' })
const secMsg = ref('')
const secOk = ref(false)
const tokens = ref([])
const newTokenName = ref('')
const createdToken = ref('')

async function twofaSetup() {
  secMsg.value = ''
  try { const { data } = await api.post('/api/me/2fa/setup', { password: twofa.password, code: twofa.code }); twofa.qr = data.qr; twofa.secret = data.secret }
  catch (e) { secOk.value = false; secMsg.value = e.response?.data?.detail || 'Error' }
}
async function twofaEnable() {
  try {
    const { data } = await api.post('/api/me/2fa/enable', { code: twofa.code, password: twofa.password })
    auth.acceptSession(data); twofa.password = ''
    twofa.qr = ''; twofa.secret = ''; twofa.code = ''
    await auth.fetchMe(); secOk.value = true; secMsg.value = t('sec.enabledOk')
  } catch (e) { secOk.value = false; secMsg.value = e.response?.data?.detail || 'Error' }
}
async function twofaDisable() {
  if (!twofa.password) return
  try { const { data } = await api.post('/api/me/2fa/disable', { password: twofa.password, code: twofa.code }); auth.acceptSession(data); twofa.password = ''; twofa.code = ''; await auth.fetchMe(); secOk.value = true; secMsg.value = t('sec.disabledOk') }
  catch (e) { secOk.value = false; secMsg.value = e.response?.data?.detail || 'Error' }
}
async function loadTokens() { try { tokens.value = (await api.get('/api/me/tokens')).data } catch { /* ignore */ } }
async function createToken() {
  if (!newTokenName.value.trim()) return
  try {
    const { data } = await api.post('/api/me/tokens', { name: newTokenName.value.trim() })
    createdToken.value = data.token; newTokenName.value = ''; loadTokens()
  } catch (e) { secOk.value = false; secMsg.value = e.response?.data?.detail || 'Error' }
}
async function revokeToken(id) {
  if (!window.confirm(t('sec.revokeConfirm'))) return
  try { await api.delete(`/api/me/tokens/${id}`); loadTokens() } catch { /* ignore */ }
}

onMounted(() => { loadTokens() })
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.sec-row { display: flex; justify-content: space-between; align-items: center; gap: 10px 12px; flex-wrap: wrap; }
.sec-l { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.twofa-r .inline-form { margin-top: 10px; }
.otp { width: 130px; font-family: var(--mono); letter-spacing: .1em; }
.tk-name { width: 150px; }
.twofa-box { display: flex; gap: 16px; align-items: flex-start; margin: 14px 0 0; flex-wrap: wrap;
  padding: 14px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-2); }
.twofa-box .qr { width: 140px; height: 140px; border-radius: var(--radius-xs); background: #fff;
  border: 1px solid var(--border); }
.twofa-r { flex: 1; min-width: 180px; }
.twofa-box .secret { background: var(--surface); }
.token-once { margin-top: 4px; }
.token-once .code { margin-top: 8px; }
@media (max-width: 720px) {
  .tk-name { flex: 1; width: auto; min-width: 0; }
  .sec-row > .inline-form { width: 100%; flex-wrap: nowrap; }
  .twofa-box { flex-direction: column; align-items: center; }
  .twofa-r { width: 100%; min-width: 0; }
  .otp { flex: 1; width: auto; min-width: 0; }
}
</style>
