import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// 网页版前端缓存（方案 A）：数据接口先出缓存、后台刷新；写操作清缓存；
// CSV/text、auth、备份、同步接口绕过；刷新失败保留缓存。
// 先装假 localStorage 再动态导入被测模块（它们都按调用时惰性取 storage）。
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

const { CACHE_PREFIX, cacheKey, readCacheEntry, writeCacheEntry, clearCacheEntries } = await import('../api/cache.js')
const apiModule = await import('../api/index.js')
const api = apiModule.default
const { setApiCacheEnabled } = apiModule

const flush = () => new Promise((r) => setTimeout(r, 25))

// 假传输层：按 url 返回可变数据并计数，可按 url 注入失败
const server = new Map()
const calls = new Map()
const failing = new Set()
api.defaults.adapter = async (config) => {
  const id = `${config.method} ${config.url}`
  calls.set(id, (calls.get(id) || 0) + 1)
  if (failing.has(config.url)) {
    const err = new Error('server boom')
    err.config = config
    err.response = { status: 500, data: { detail: 'server boom' }, config }
    throw err
  }
  return { data: server.get(config.url), status: 200, statusText: 'OK', headers: {}, config }
}
const callCount = (method, url) => calls.get(`${method} ${url}`) || 0

function reset() {
  globalThis.localStorage.clear()
  server.clear()
  calls.clear()
  failing.clear()
  setApiCacheEnabled(true)
}

test('cacheKey separates entries by params and is order-insensitive', () => {
  assert.notEqual(cacheKey('GET', '/api/subscriptions', { active: true }), cacheKey('GET', '/api/subscriptions', {}))
  assert.equal(cacheKey('GET', '/api/subscriptions', { a: 1, b: 2 }), cacheKey('GET', '/api/subscriptions', { b: 2, a: 1 }))
  assert.equal(cacheKey('GET', '/api/dashboard'), cacheKey('GET', '/api/dashboard', undefined))
})

test('cache entries roundtrip and clear removes only prefixed keys', () => {
  reset()
  globalThis.localStorage.setItem('access_token', 'tok')
  writeCacheEntry('GET /api/dashboard', { a: 1 })
  assert.deepEqual(readCacheEntry('GET /api/dashboard').data, { a: 1 })
  assert.equal(typeof readCacheEntry('GET /api/dashboard').saved_at, 'number')
  clearCacheEntries()
  assert.equal(readCacheEntry('GET /api/dashboard'), null)
  assert.equal(globalThis.localStorage.getItem('access_token'), 'tok')
})

test('cache degrades silently on corrupt data or throwing storage', () => {
  reset()
  globalThis.localStorage.setItem(CACHE_PREFIX + 'GET /api/dashboard', '{not json')
  assert.equal(readCacheEntry('GET /api/dashboard'), null)
  const bad = { getItem() { throw new Error('denied') }, setItem() { throw new Error('quota') }, removeItem() {}, key() { return null }, length: 0 }
  assert.equal(readCacheEntry('GET /api/dashboard', bad), null)
  assert.doesNotThrow(() => writeCacheEntry('GET /api/dashboard', { a: 1 }, bad))
  assert.doesNotThrow(() => clearCacheEntries(bad))
})

test('first GET goes to network and writes cache; second GET serves cache then refreshes in background', async () => {
  reset()
  server.set('/api/dashboard', { month_spend: 100 })
  const first = await api.get('/api/dashboard')
  assert.deepEqual(first.data, { month_spend: 100 })
  assert.equal(callCount('get', '/api/dashboard'), 1)
  assert.deepEqual(readCacheEntry(cacheKey('GET', '/api/dashboard')).data, { month_spend: 100 })

  server.set('/api/dashboard', { month_spend: 250 })
  let refreshed = null
  const second = await api.get('/api/dashboard', { onCacheRefresh: (fresh) => { refreshed = fresh } })
  assert.deepEqual(second.data, { month_spend: 100 }, 'cache hit must resolve immediately with cached data')
  await flush()
  assert.equal(callCount('get', '/api/dashboard'), 2, 'background refresh must hit the network once')
  assert.deepEqual(refreshed, { month_spend: 250 }, 'changed data must be delivered via onCacheRefresh')
  assert.deepEqual(readCacheEntry(cacheKey('GET', '/api/dashboard')).data, { month_spend: 250 })
})

test('background refresh with unchanged data does not notify the page', async () => {
  reset()
  server.set('/api/categories', [{ id: 1, name: 'a' }])
  await api.get('/api/categories')
  let notified = false
  await api.get('/api/categories', { onCacheRefresh: () => { notified = true } })
  await flush()
  assert.equal(notified, false)
  assert.equal(callCount('get', '/api/categories'), 2)
})

test('a successful write through the api layer clears all cache entries', async () => {
  reset()
  server.set('/api/subscriptions', [{ id: 1 }])
  await api.get('/api/subscriptions')
  assert.ok(readCacheEntry(cacheKey('GET', '/api/subscriptions')))
  server.set('/api/subscriptions', { id: 2 })
  await api.post('/api/subscriptions', { name: 'x' })
  assert.equal(readCacheEntry(cacheKey('GET', '/api/subscriptions')), null, 'write must clear cached GET entries')
})

test('CSV/text, backup, auth and me GETs bypass the cache entirely', async () => {
  reset()
  server.set('/api/subscriptions/export.csv', 'name,plan')
  server.set('/api/backup/export', { subscriptions: [] })
  server.set('/api/auth/me', { username: 'u' })
  await api.get('/api/subscriptions/export.csv', { responseType: 'text' })
  await api.get('/api/subscriptions/export.csv', { responseType: 'text' })
  assert.equal(callCount('get', '/api/subscriptions/export.csv'), 2, 'text responses must never be served from cache')
  await api.get('/api/backup/export')
  await api.get('/api/backup/export')
  assert.equal(callCount('get', '/api/backup/export'), 2)
  await api.get('/api/auth/me')
  await api.get('/api/auth/me')
  assert.equal(callCount('get', '/api/auth/me'), 2)
  const keys = []
  for (let i = 0; i < globalThis.localStorage.length; i++) keys.push(globalThis.localStorage.key(i))
  assert.deepEqual(keys.filter((k) => k.startsWith(CACHE_PREFIX)), [], 'no cache entries may be written for bypassed requests')
})

test('failed background refresh keeps the cached data and stays silent', async () => {
  reset()
  server.set('/api/reports/insights', { breakdown: [1] })
  await api.get('/api/reports/insights')
  failing.add('/api/reports/insights')
  let notified = false
  const hit = await api.get('/api/reports/insights', { onCacheRefresh: () => { notified = true } })
  assert.deepEqual(hit.data, { breakdown: [1] })
  await flush()
  assert.equal(notified, false)
  assert.deepEqual(readCacheEntry(cacheKey('GET', '/api/reports/insights')).data, { breakdown: [1] }, 'cache must survive a failed refresh')
})

test('disabling the cache (preview local mode) turns GETs back into plain requests', async () => {
  reset()
  setApiCacheEnabled(false)
  server.set('/api/dashboard', { v: 1 })
  await api.get('/api/dashboard')
  await api.get('/api/dashboard')
  assert.equal(callCount('get', '/api/dashboard'), 2)
  assert.equal(readCacheEntry(cacheKey('GET', '/api/dashboard')), null)
  setApiCacheEnabled(true)
})

test('spending detail includes archived subscriptions so their payment rows stay linkable', () => {
  const source = fs.readFileSync(new URL('../views/SpendingDetail.vue', import.meta.url), 'utf8')
  assert.ok(source.includes("api.get('/api/subscriptions', { params: { include_archived: true } })"), 'SpendingDetail must load subscriptions with include_archived so archived rows link to their detail page')
})

test('subscription card action row cannot overflow: text buttons may shrink below content width', () => {
  const source = fs.readFileSync(new URL('../components/subscriptions/SubscriptionCard.vue', import.meta.url), 'utf8')
  assert.ok(source.includes('.sc-acts .btn:not(.icon) { min-width: 0;'), 'card action text buttons must allow flex shrink so the archived row (with 取消归档) never pushes the delete button out of the card')
})

test('logout clears cache entries and the preview entry disables the cache', () => {
  const auth = fs.readFileSync(new URL('../stores/auth.js', import.meta.url), 'utf8')
  const logout = auth.slice(auth.indexOf('logout()'))
  assert.ok(logout.includes('clearCacheEntries()'), 'logout must clear the web cache namespace')
  const previewMain = fs.readFileSync(new URL('./main.js', import.meta.url), 'utf8')
  assert.ok(previewMain.includes('setApiCacheEnabled(false)'), 'preview entry must disable the api cache')
  for (const view of ['Dashboard', 'Subscriptions', 'Calendar', 'Reports']) {
    const source = fs.readFileSync(new URL(`../views/${view}.vue`, import.meta.url), 'utf8')
    assert.ok(source.includes('onCacheRefresh'), `${view} must register a cache-refresh callback`)
  }
})
