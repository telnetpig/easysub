import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// v2.1.2 对齐三件：
//  一、图标库懒加载——打开表单不拉，只由名称联想 / 图标折叠区 / 按分类浏览三个入口触发，且只拉一次；
//  二、失败隔离 + 重试——表单参考数据各自独立成败、可单独重试；订阅列表无数据时失败显示重试入口；
//  三、筛选时序守卫——快速切换筛选时先发后到的旧响应与缓存迟到回调都不得覆盖当前列表。
// Vue 组件按仓库惯例用源码断言，守卫与缓存机制用行为测试（与 Subscriptions.load 相同的套用模式）。
class FakeStorage {
  constructor() { this.map = new Map() }
  get length() { return this.map.size }
  key(i) { return [...this.map.keys()][i] ?? null }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
  clear() { this.map.clear() }
}
globalThis.localStorage = new FakeStorage()

const { cacheKey, readCacheEntry } = await import('../api/cache.js')
const { createLoadGuard } = await import('../load-guard.js')
const apiModule = await import('../api/index.js')
const api = apiModule.default
const { setApiCacheEnabled } = apiModule

const flush = () => new Promise((r) => setTimeout(r, 25))
const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const formSource = read('../components/SubscriptionForm.vue')
const subsSource = read('../views/Subscriptions.vue')

// 假传输层：按 url+params 区分请求；deferredMode 下请求挂起，由测试手动放行以控制返回顺序
const reqId = (config) => `${config.url}|${JSON.stringify(config.params || {})}`
const server = new Map()
const calls = new Map()
const pending = []
let deferredMode = false
api.defaults.adapter = async (config) => {
  const id = reqId(config)
  calls.set(id, (calls.get(id) || 0) + 1)
  if (deferredMode) return new Promise((resolve, reject) => pending.push({ id, config, resolve, reject }))
  return { data: server.get(id), status: 200, statusText: 'OK', headers: {}, config }
}
function respond(id, data) {
  const i = pending.findIndex((p) => p.id === id)
  assert.ok(i >= 0, `no pending request for ${id}`)
  const [p] = pending.splice(i, 1)
  p.resolve({ data, status: 200, statusText: 'OK', headers: {}, config: p.config })
}
function reset() {
  globalThis.localStorage.clear()
  server.clear()
  calls.clear()
  pending.length = 0
  deferredMode = false
  setApiCacheEnabled(true)
}

/* ---------- 三、时序守卫：行为测试 ---------- */

test('load guard only treats the latest token as current', () => {
  const guard = createLoadGuard()
  const a = guard.next()
  const b = guard.next()
  assert.equal(guard.isCurrent(a), false)
  assert.equal(guard.isCurrent(b), true)
})

// 与 Subscriptions.vue load() 相同的套用模式：领序号 → 请求 → 套用前校验序号
function makeLoader(guard, applied) {
  return async function load(params) {
    const seq = guard.next()
    const applyIfCurrent = (data) => { if (guard.isCurrent(seq)) applied.push(data) }
    const { data } = await api.get('/api/subscriptions', { params, onCacheRefresh: applyIfCurrent })
    if (!guard.isCurrent(seq)) return
    applied.push(data)
  }
}

test('out-of-order list loads: a stale response never overwrites the latest filter result', async () => {
  reset()
  deferredMode = true
  const applied = []
  const load = makeLoader(createLoadGuard(), applied)
  const p1 = load({ billing_type: 'recurring' })
  const p2 = load({})
  await flush() // 等两个请求都到达传输层
  assert.equal(pending.length, 2)
  respond('/api/subscriptions|{}', [{ id: 2 }]) // 新一次 load 先返回
  await p2
  respond('/api/subscriptions|{"billing_type":"recurring"}', [{ id: 1 }]) // 旧请求后返回
  await p1
  assert.deepEqual(applied, [[{ id: 2 }]], 'stale response must be dropped, only the latest load applies')
})

test('a late cache-refresh callback from a superseded load is dropped by the guard', async () => {
  reset()
  const idA = '/api/subscriptions|{"billing_type":"recurring"}'
  const idB = '/api/subscriptions|{}'
  server.set(idA, [{ id: 1 }])
  server.set(idB, [{ id: 2 }])
  await api.get('/api/subscriptions', { params: { billing_type: 'recurring' } }) // 预热两份缓存
  await api.get('/api/subscriptions', { params: {} })

  const applied = []
  const load = makeLoader(createLoadGuard(), applied)
  deferredMode = true // 之后的真实请求全部挂起，由测试控制返回时机
  await load({ billing_type: 'recurring' }) // 命中缓存立即套用 [{id:1}]，后台刷新挂起
  await load({}) // 切换筛选：命中缓存套用 [{id:2}]，成为最新一次 load
  respond(idA, [{ id: 99 }]) // 旧筛选的后台刷新迟到返回，且数据已变化
  await flush()
  assert.deepEqual(applied, [[{ id: 1 }], [{ id: 2 }]], 'late refresh for a superseded filter must not be applied')
  assert.deepEqual(readCacheEntry(cacheKey('GET', '/api/subscriptions', { billing_type: 'recurring' })).data, [{ id: 99 }], 'the cache itself still updates per key')
  for (const p of pending.splice(0)) p.resolve({ data: [], status: 200, statusText: 'OK', headers: {}, config: p.config })
  await flush()
})

test('subscriptions view wires load() through the guard and leaves archive-notice unguarded', () => {
  assert.ok(subsSource.includes("import { createLoadGuard } from '../load-guard.js'"))
  assert.ok(subsSource.includes('const seq = subsLoadGuard.next()'))
  assert.ok(subsSource.includes('onCacheRefresh: applyIfCurrent'), 'cache refresh callback must pass the guard')
  assert.ok(subsSource.includes('if (!subsLoadGuard.isCurrent(seq)) return'), 'stale awaited responses must be dropped')
  assert.ok(
    subsSource.includes("api.get('/api/archive-notice', { onCacheRefresh: (fresh) => { archiveNoticeItems.value = fresh.items || [] } })"),
    'archive-notice keeps its own unguarded callback (it does not depend on the filter)',
  )
})

/* ---------- 一、图标库懒加载 ---------- */

test('opening the form loads only the four light refs, never the icon library', () => {
  for (const url of ['/api/currencies', '/api/categories', '/api/payment-methods', '/api/bundles']) {
    assert.ok(formSource.includes(`url: '${url}'`), `${url} must stay in the per-ref loader`)
  }
  assert.equal(formSource.split('/api/icons/library').length - 1, 1, 'the icon library URL may only appear in ensureIconLib')
  assert.ok(formSource.includes("const { data } = await api.get('/api/icons/library')"))
  const ensureLoaded = formSource.slice(formSource.indexOf('function ensureLoaded'), formSource.indexOf('// 图标库懒加载'))
  assert.ok(ensureLoaded.includes('REF_DEFS.map(loadRef)'), 'ensureLoaded must only drive the four refs')
  assert.ok(!ensureLoaded.includes('iconLib'), 'ensureLoaded must not touch the icon library')
})

test('icon library loads once, triggered by name suggestions, the icon section or the category browser', () => {
  assert.ok(formSource.includes("if (iconLibState.value === 'loading' || iconLibState.value === 'ok') return"), 'ensureIconLib must fetch at most once')
  const onNameInput = formSource.slice(formSource.indexOf('function onNameInput'), formSource.indexOf('// 服务库分类'))
  assert.ok(onNameInput.includes('ensureIconLib()'), 'name input must trigger the lazy load for suggestions')
  assert.ok(formSource.includes('@toggle="onIconLibToggle"'), 'expanding the icon section must trigger the lazy load')
  assert.ok(formSource.includes('if (e.target.open) ensureIconLib()'))
  const openBrowser = formSource.slice(formSource.indexOf('function openBrowser'), formSource.indexOf('const groupedLib'))
  assert.ok(openBrowser.includes('ensureIconLib()'), 'opening the category browser must trigger the lazy load')
})

test('icon library area shows loading and its own retry without blocking the form', () => {
  assert.ok(formSource.includes("iconLibState === 'loading'"), 'icon areas must show a loading state')
  assert.ok(formSource.includes('@click="retryIconLib"'), 'icon areas must offer their own retry')
  assert.ok(formSource.includes("t('common.loadFailedRetry')"), 'retry uses the shared loadFailedRetry label')
})

test('/api/icons/library is in the web cache whitelist so repeat opens are instant', async () => {
  reset()
  const id = '/api/icons/library|{}'
  server.set(id, [{ slug: 'a', name: 'A' }])
  const first = await api.get('/api/icons/library')
  assert.deepEqual(first.data, [{ slug: 'a', name: 'A' }])
  assert.deepEqual(readCacheEntry(cacheKey('GET', '/api/icons/library')).data, [{ slug: 'a', name: 'A' }])
  server.set(id, [{ slug: 'b', name: 'B' }])
  let refreshed = null
  const second = await api.get('/api/icons/library', { onCacheRefresh: (fresh) => { refreshed = fresh } })
  assert.deepEqual(second.data, [{ slug: 'a', name: 'A' }], 'second GET must serve the cache immediately')
  await flush()
  assert.deepEqual(refreshed, [{ slug: 'b', name: 'B' }], 'background refresh must deliver the new library')
})

/* ---------- 二、失败隔离 + 重试 ---------- */

test('form refs load independently: one failure neither blocks nor marks the others', () => {
  assert.ok(formSource.includes('const refState = reactive('), 'each ref needs its own state')
  assert.ok(formSource.includes("catch { refState[def.key] = 'err' }"), 'a failed ref records only its own error')
  assert.ok(!formSource.includes('refsLoaded'), 'the old all-or-nothing bundle flag must be gone')
  for (const key of ['currencies', 'categories', 'methods', 'bundles']) {
    assert.ok(formSource.includes(`refState.${key} === 'err'`), `${key} failure must surface next to its control`)
    assert.ok(formSource.includes(`@click="retryRef('${key}')"`), `${key} must be retryable on its own`)
  }
})

test('subscriptions list shows a retry entry when a load fails with nothing to display', () => {
  assert.ok(subsSource.includes('const loadError = ref(false)'))
  assert.ok(subsSource.includes('v-else-if="loadError && !subs.length" class="card empty"'), 'failure state must sit in the list area behind loading')
  assert.ok(subsSource.includes('<button class="btn" @click="load">{{ t(\'common.loadFailedRetry\') }}</button>'), 'retry button re-runs the current load')
  assert.ok(subsSource.includes('if (subsLoadGuard.isCurrent(seq) && !subs.value.length) loadError.value = true'), 'failure only surfaces when nothing is displayed')
})

test('loadFailedRetry label exists in all three locales', () => {
  const i18n = read('../i18n/index.js')
  assert.ok(i18n.includes("loadFailedRetry: '加载失败，重试'"), 'zh label missing')
  assert.ok(i18n.includes("loadFailedRetry: 'Failed to load — retry'"), 'en label missing')
  assert.ok(i18n.includes("loadFailedRetry: 'Не удалось загрузить — повторить'"), 'ru label missing')
})
