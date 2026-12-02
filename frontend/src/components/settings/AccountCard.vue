<template>
  <!-- 账号与密码（拆分自 views/Settings.vue，逻辑原样） -->
  <section id="account" class="card sect">
    <h3 class="sh"><span class="hi" v-html="icon('users')"></span>{{ t('account.title') }}</h3>
    <div class="pair">
      <div>
        <label>{{ t('account.username') }}</label>
        <input v-model="acc.username" autocomplete="username" />
      </div>
      <div>
        <label>{{ t('account.email') }}</label>
        <input v-model="acc.email" type="email" autocomplete="email" />
      </div>
    </div>
    <div class="actions">
      <button class="btn ghost sm" @click="saveAccount">{{ t('account.saveAccount') }}</button>
    </div>
    <hr />
    <div class="pair">
      <div>
        <label>{{ t('account.oldPwd') }}</label>
        <input v-model="pwd.old_password" type="password" autocomplete="current-password" />
      </div>
      <div>
        <label>{{ t('account.newPwd') }}</label>
        <input v-model="pwd.new_password" type="password" autocomplete="new-password" />
      </div>
    </div>
    <div class="actions">
      <button class="btn ghost sm" @click="changePwd">{{ t('account.changePwd') }}</button>
    </div>
    <p v-if="accMsg" class="msg" :class="accOk ? 'ok' : 'err'">
      <span class="mi" v-html="icon(accOk ? 'check' : 'alert')"></span><span>{{ accMsg }}</span>
    </p>
  </section>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../api'
import { useAuth } from '../../stores/auth'
import { icon } from '../../icons'

const { t } = useI18n()
const auth = useAuth()
const workerWeb = import.meta.env.VITE_WORKER_WEB

const acc = reactive({ username: auth.user?.username || '', email: auth.user?.email || '' })
const pwd = reactive({ old_password: '', new_password: '' })
const accMsg = ref('')
const accOk = ref(false)

async function saveAccount() {
  accMsg.value = ''
  try {
    await api.patch('/api/me/account', { username: acc.username, email: acc.email })
    await auth.fetchMe()
    accOk.value = true; accMsg.value = t('account.accountOk')
  } catch (e) { accOk.value = false; accMsg.value = e.response?.data?.detail || 'Error' }
}
async function changePwd() {
  accMsg.value = ''
  try {
    const { data } = await api.post('/api/me/password', pwd)
    auth.acceptSession(data)
    pwd.old_password = ''; pwd.new_password = ''
    accOk.value = true; accMsg.value = t('account.pwdOk')
  } catch (e) { accOk.value = false; accMsg.value = e.response?.data?.detail || 'Error' }
}

onMounted(async () => {
  if (workerWeb) {
    const me = await auth.fetchMe()
    Object.assign(acc, { username: me.username, email: me.email })
  }
})
</script>

<style scoped src="./settings-shared.css"></style>
<style scoped>
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
@media (max-width: 720px) {
  .pair { grid-template-columns: minmax(0, 1fr); }
}
</style>
