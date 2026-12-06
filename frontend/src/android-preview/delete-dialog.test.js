import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { parse, compileScript } from '@vue/compiler-sfc'
import { parse as parseDom } from '@vue/compiler-dom'
import { createApp, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { setImmediate } from 'node:timers/promises'
import { createPreviewStore } from './store.js'

// ---- 把真实 SFC 的 <script setup> 编译出来，用 mock 替掉 api / BaseModal / 设备认证 / i18n 后直接驱动 setup ----
const dir = new URL('.', import.meta.url)
globalThis.__dlgMocks = { apiDelete: async () => {}, lockStatus: async () => ({ enabled: true, available: true }), lockAuth: async () => {} }
await writeFile(new URL('.dlg-stub-api.mjs', dir), "export default { delete: (...a) => globalThis.__dlgMocks.apiDelete(...a) }\n")
await writeFile(new URL('.dlg-stub-modal.mjs', dir), "export default { name: 'BaseModal' }\n")
await writeFile(new URL('.dlg-stub-lock.mjs', dir), "export const appLockDevice = { status: (...a) => globalThis.__dlgMocks.lockStatus(...a), authenticate: (...a) => globalThis.__dlgMocks.lockAuth(...a) }\n")
await writeFile(new URL('.dlg-stub-i18n.mjs', dir), "export function useI18n() { return { t: (k) => k } }\n")
const dialogSource = await readFile(new URL('../components/SubscriptionDeleteDialog.vue', import.meta.url), 'utf8')
const { descriptor } = parse(dialogSource)
let compiled = compileScript(descriptor, { id: 'dlgtest' }).content
compiled = compiled
  .replace(/from\s+['"]vue-i18n['"]/, "from './.dlg-stub-i18n.mjs'")
  .replace(/from\s+['"]\.\.\/api['"]/, "from './.dlg-stub-api.mjs'")
  .replace(/from\s+['"]\.\/BaseModal\.vue['"]/, "from './.dlg-stub-modal.mjs'")
  .replace(/from\s+['"]\.\.\/native\/app-lock\.js['"]/, "from './.dlg-stub-lock.mjs'")
const compiledUrl = new URL('.dlg-compiled.mjs', dir)
await writeFile(compiledUrl, compiled)
const { default: Dialog } = await import(compiledUrl.href)
for (const f of ['.dlg-stub-api.mjs', '.dlg-stub-modal.mjs', '.dlg-stub-lock.mjs', '.dlg-stub-i18n.mjs', '.dlg-compiled.mjs']) await rm(new URL(f, dir), { force: true })

const SUB = { id: 7, name: 'Netflix', plan: 'Premium', amount: 98, currency: 'CNY' }
function mountDialog(provides = {}) {
  const emitted = []
  const app = createApp({})
  for (const [key, value] of Object.entries(provides)) app.provide(key, value)
  const bindings = app.runWithContext(() => Dialog.setup({}, { emit: (e, p) => emitted.push([e, p]), expose: () => {}, attrs: {}, slots: {} }))
  return { bindings, emitted }
}

test('browser preview: exempt from app-lock, confirm deletes immediately via request layer (no staging)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const requests = [], staged = []
  globalThis.__dlgMocks.lockStatus = async () => { throw new Error('must not be called') }
  globalThis.__dlgMocks.lockAuth = async () => { throw new Error('must not be called') }
  const preview = { isAndroid: false, request: async (...a) => { requests.push(a) }, deletions: { stage: (...a) => staged.push(a) } }
  const { bindings, emitted } = mountDialog({ preview })
  bindings.open(SUB)
  await setImmediate()
  assert.equal(bindings.lockBlocked.value, false)
  assert.equal(bindings.deleteDisabled.value, false)
  await bindings.confirm()
  assert.deepEqual(requests, [['delete', '/api/subscriptions/7', undefined]])
  assert.deepEqual(staged, [])
  assert.equal(bindings.target.value, null)
  assert.deepEqual(emitted, [['done', { id: 7 }]])
  // purge 勾选时请求体带 purge_payments（与旧暂存提交相同的请求体）
  bindings.open(SUB); bindings.purge.value = true
  await bindings.confirm()
  assert.deepEqual(requests[1], ['delete', '/api/subscriptions/7', { purge_payments: true }])
})

test('native Android without app lock set up: blocked, confirm is a no-op', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const status of [{ enabled: false, available: true }, { enabled: true, available: false }, { enabled: false, available: false }]) {
    const requests = []
    let authCalls = 0
    globalThis.__dlgMocks.lockStatus = async () => status
    globalThis.__dlgMocks.lockAuth = async () => { authCalls++ }
    const { bindings, emitted } = mountDialog({ preview: { isAndroid: true, request: async (...a) => { requests.push(a) } } })
    bindings.open(SUB)
    await setImmediate(); await setImmediate()
    assert.equal(bindings.lockBlocked.value, true, JSON.stringify(status))
    assert.equal(bindings.deleteDisabled.value, true)
    await bindings.confirm()
    assert.equal(authCalls, 0)
    assert.deepEqual(requests, [])
    assert.deepEqual(emitted, [])
    assert.equal(bindings.target.value?.id, 7)
  }
})

test('native Android with app lock: authenticate runs before the delete request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const order = [], requests = []
  globalThis.__dlgMocks.lockStatus = async () => ({ enabled: true, available: true })
  globalThis.__dlgMocks.lockAuth = async (opts) => { order.push(['auth', opts]) }
  const preview = { isAndroid: true, request: async (...a) => { order.push(['request']); requests.push(a) } }
  const { bindings, emitted } = mountDialog({ preview })
  bindings.open(SUB)
  await setImmediate(); await setImmediate()
  assert.equal(bindings.lockBlocked.value, false)
  await bindings.confirm()
  assert.deepEqual(order.map(x => x[0]), ['auth', 'request'])
  assert.deepEqual(order[0][1], { reason: 'mobile.deleteAuthReason' })
  assert.deepEqual(requests, [['delete', '/api/subscriptions/7', undefined]])
  assert.deepEqual(emitted, [['done', { id: 7 }]])
})

test('native Android: cancelled authentication keeps the dialog open and deletes nothing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const requests = []
  globalThis.__dlgMocks.lockStatus = async () => ({ enabled: true, available: true })
  globalThis.__dlgMocks.lockAuth = async () => { const e = new Error('cancel'); e.code = 'CANCELED'; throw e }
  const { bindings, emitted } = mountDialog({ preview: { isAndroid: true, request: async (...a) => { requests.push(a) } } })
  bindings.open(SUB)
  await setImmediate(); await setImmediate()
  await bindings.confirm()
  assert.equal(bindings.err.value, 'mobile.lockError_CANCELED')
  assert.equal(bindings.target.value?.id, 7)
  assert.deepEqual(requests, [])
  assert.deepEqual(emitted, [])
})

test('native Android: lock status prefers the injected appLock controller over the raw device API', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let deviceStatusCalls = 0, refreshed = 0
  globalThis.__dlgMocks.lockStatus = async () => { deviceStatusCalls++; return { enabled: true, available: true } }
  const appLock = { state: { enabled: false, available: true }, refresh: async () => { refreshed++; return true } }
  const { bindings } = mountDialog({ preview: { isAndroid: true, request: async () => {} }, appLock })
  bindings.open(SUB)
  await setImmediate(); await setImmediate()
  assert.equal(refreshed, 1)
  assert.equal(deviceStatusCalls, 0)
  assert.equal(bindings.lockBlocked.value, true)
})

test('desktop: password flow unchanged, delete carries password and purge flag', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = []
  globalThis.__dlgMocks.apiDelete = async (...a) => { calls.push(a) }
  const { bindings, emitted } = mountDialog()
  bindings.open(SUB)
  await bindings.confirm() // 无密码时不发请求
  assert.deepEqual(calls, [])
  bindings.pwd.value = 'secret'; bindings.purge.value = true
  await bindings.confirm()
  assert.deepEqual(calls, [['/api/subscriptions/7', { data: { password: 'secret', purge_payments: true } }]])
  assert.equal(bindings.target.value, null)
  assert.deepEqual(emitted, [['done', { id: 7 }]])
  // 密码错误：错误留在弹窗内，不关弹窗
  globalThis.__dlgMocks.apiDelete = async () => { const e = new Error('x'); e.response = { data: { detail: '密码不正确' } }; throw e }
  bindings.open(SUB); bindings.pwd.value = 'bad'
  await bindings.confirm()
  assert.equal(bindings.err.value, '密码不正确')
  assert.equal(bindings.target.value?.id, 7)
})

test('dialog source no longer stages subscription deletions', () => {
  assert.ok(!dialogSource.includes('deletions.stage'))
  assert.ok(!dialogSource.includes('mobile.deleteHint'))
})

// ---- 模板结构：两端三行文案 + 身份块 ----
const dialogTemplate = descriptor.template.content
const modalFragment = parseDom(dialogTemplate).children.flatMap(function visit(node) {
  if (node.tag === 'BaseModal') return [node.loc.source]
  return (node.children || []).flatMap(visit)
})[0]
const tKey = key => key
async function renderDialog(values) {
  const app = createSSRApp({ template: modalFragment, setup: () => ({
    t: tKey, target: SUB, pwd: '', purge: false, err: '', close() {}, confirm() {}, goLockSettings() {}, ...values
  }) })
  app.component('BaseModal', { template: '<div><slot :titleId="\'tid\'" /></div>' })
  return renderToString(app)
}

test('desktop dialog renders irreversible warning, password line and identity block', async () => {
  const html = await renderDialog({ androidPreview: null, lockBlocked: false, deleteDisabled: true })
  assert.match(html, /sub\.deleteIrreversible/)
  assert.match(html, /sub\.deletePwdLine/)
  assert.ok(!html.includes('mobile.deleteAuthTip'))
  assert.ok(!html.includes('mobile.deleteNeedLock'))
  assert.match(html, /Netflix/)
  assert.match(html, /Premium/)
  assert.match(html, /98\.00 CNY/)
  assert.match(html, /type="password"/)
  // 勾选文案两段式：标签「连同付款流水删除」+ 后果小字（与批量删除弹窗共用同一组键）
  assert.match(html, /sub\.purgePaymentsLabel/)
  assert.match(html, /sub\.purgePaymentsHint/)
})

test('preview dialog renders auth line and identity block without a password field', async () => {
  const html = await renderDialog({ androidPreview: { isAndroid: false }, lockBlocked: false, deleteDisabled: false })
  assert.match(html, /sub\.deleteIrreversible/)
  assert.match(html, /mobile\.deleteAuthTip/)
  assert.match(html, /Netflix/)
  assert.ok(!html.includes('type="password"'))
  assert.match(html, /<button[^>]*class="btn danger"[^>]*>/)
  assert.ok(!/<button[^>]*class="btn danger"[^>]*disabled/.test(html))
})

test('native dialog without app lock shows the set-up prompt instead of the auth line', async () => {
  const html = await renderDialog({ androidPreview: { isAndroid: true }, lockBlocked: true, deleteDisabled: true })
  assert.match(html, /mobile\.deleteNeedLock/)
  assert.match(html, /mobile\.deleteGoSettings/)
  assert.ok(!html.includes('mobile.deleteAuthTip'))
  assert.ok(/<button[^>]*class="btn danger"[^>]*disabled/.test(html))
})

// ---- 批次二：自动续费默认「否」 ----
test('store: new subscriptions default auto_renew to false; explicit true and buyout rules unchanged', async () => {
  const store = createPreviewStore()
  const a = await store.request('post', '/api/subscriptions', { name: 'A', amount: 10 })
  assert.equal(store.state.subscriptions.find(s => s.id === a.id).auto_renew, false)
  const b = await store.request('post', '/api/subscriptions', { name: 'B', amount: 10, auto_renew: true })
  assert.equal(store.state.subscriptions.find(s => s.id === b.id).auto_renew, true)
  const c = await store.request('post', '/api/subscriptions', { name: 'C', amount: 10, billing_type: 'one_time', auto_renew: true })
  assert.equal(store.state.subscriptions.find(s => s.id === c.id).auto_renew, false)
})

test('subscription form blank template defaults auto_renew to false', async () => {
  const form = await readFile(new URL('../components/SubscriptionForm.vue', import.meta.url), 'utf8')
  assert.match(form, /auto_renew: false/)
  assert.ok(!/auto_renew:\s*true/.test(form))
})
