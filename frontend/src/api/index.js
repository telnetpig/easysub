import axios from 'axios'
import { cacheKey, readCacheEntry, writeCacheEntry, clearCacheEntries } from './cache.js'
import i18n from '../i18n/index.js'
import { errorText } from '../error-text.js'

const api = axios.create({ baseURL: '/' })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

let refreshing = null
// 登录 / 注册等接口的 401 是业务结果（密码错误、需要两步验证码），交给页面自己显示；
// 不能当成「登录过期」去刷新令牌或整页跳转，否则错误提示和验证码输入框都会随页面刷新消失。
const AUTH_FLOW = /\/api\/auth\/(login|register|refresh|forgot|reset|verify)/
api.interceptors.response.use(
  (r) => {
    // 前端缓存失效规则一：任何写操作（登录类除外）成功后清空全部缓存条目，
    // 保证下一次进页面必拉新数据。缓存关闭时（预览本地模式）本就无条目，跳过。
    const cfg = r.config || {}
    const method = String(cfg.method || 'get').toLowerCase()
    if (apiCacheEnabled && method !== 'get' && !/^\/api\/auth\//.test(cfg.url || '')) clearCacheEntries()
    return r
  },
  async (error) => {
    // store 错误码翻译（工程评审第 6 项）：服务端 detail 只回码时，按当前语言翻好再交给各页面显示
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string') {
      const text = errorText(i18n.global.t, error)
      if (text !== detail) error.response.data.detail = text
    }
    const original = error.config
    if (error.response?.status === 401 && !original._retry && !AUTH_FLOW.test(original.url || '')) {
      original._retry = true
      const rt = localStorage.getItem('refresh_token')
      if (rt) {
        try {
          if (!refreshing) {
            refreshing = axios.post('/api/auth/refresh', { refresh_token: rt })
          }
          const { data } = await refreshing
          refreshing = null
          localStorage.setItem('access_token', data.access_token)
          localStorage.setItem('refresh_token', data.refresh_token)
          original.headers.Authorization = `Bearer ${data.access_token}`
          return api(original)
        } catch (e) {
          refreshing = null
          localStorage.clear()
          window.location.href = '/login'
        }
      } else {
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  }
)

// ---- 网页版前端缓存（方案 A）：先出缓存、后台刷新 ----
// 只作用于桌面网页版的真实 HTTP 路径；预览入口（android-preview/main.js）装的是
// 本地 adapter、数据本来即时，它会显式关闭缓存，两边共用本文件互不影响。
let apiCacheEnabled = true
export function setApiCacheEnabled(v) { apiCacheEnabled = !!v }

// 只缓存四个数据页（仪表盘 / 订阅管理 / 日历 / 报表）渲染所用的 JSON 接口，
// 含它们阻塞等待的分类 / 支付方式等辅助查询与订阅表单的图标库（基本不变，缓存后按需加载也秒出）；
// 其余一律不缓存。
const CACHEABLE_PATH = /^\/api\/(?:dashboard|subscriptions|categories|payment-methods|currencies|bundles|archive-notice|icons\/library)$|^\/api\/reports\/[\w.-]+$/
const CACHE_DENY_PATH = /^\/api\/(?:auth|me|backup|sync)(?:\/|$)|\.csv(?:$|\?)/

function cacheableGet(url, config) {
  if (!apiCacheEnabled || !url || typeof url !== 'string') return false
  // 带 responseType 的请求（CSV text、blob 下载等）一律绕过缓存
  if (config && (config.responseType || config.cache === false)) return false
  const path = url.split('?')[0]
  if (CACHE_DENY_PATH.test(path)) return false
  return CACHEABLE_PATH.test(path)
}

const rawGet = api.get.bind(api)
// 本会话用过的缓存条目：key -> { url, config }，供后台刷新与切回前台时复用；
// config.onCacheRefresh 是页面登记的一次性回调，刷新出不同数据时调用它重新套用。
const cacheRegistry = new Map()
const cacheInflight = new Map()

function refreshCacheEntry(key) {
  if (cacheInflight.has(key)) return cacheInflight.get(key)
  const entry = cacheRegistry.get(key)
  if (!entry) return Promise.resolve()
  const p = (async () => {
    try {
      const { data } = await rawGet(entry.url, entry.config)
      const cached = readCacheEntry(key)
      writeCacheEntry(key, data)
      // 无缓存（曾被写操作清掉）或内容有变化时才通知页面重新套用，相同则静默
      if (!cached || JSON.stringify(cached.data) !== JSON.stringify(data)) entry.config.onCacheRefresh?.(data)
    } catch { /* 后台刷新失败：保留缓存内容，不报错、不清缓存 */ } finally { cacheInflight.delete(key) }
  })()
  cacheInflight.set(key, p)
  return p
}

api.get = function (url, config = {}) {
  if (!cacheableGet(url, config)) return rawGet(url, config)
  const key = cacheKey('GET', url, config.params)
  cacheRegistry.set(key, { url, config })
  const hit = readCacheEntry(key)
  if (hit) {
    refreshCacheEntry(key)
    return Promise.resolve({ data: hit.data, status: 200, statusText: 'OK', headers: {}, config: { ...config, method: 'get', url } })
  }
  return rawGet(url, config).then((r) => { writeCacheEntry(key, r.data); return r })
}

// 失效规则二：切回前台时，本会话用过且已超过 60 秒的条目触发后台刷新
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !apiCacheEnabled) return
    try { if (!globalThis.localStorage?.getItem('access_token')) return } catch { return }
    for (const key of cacheRegistry.keys()) {
      const entry = readCacheEntry(key)
      if (!entry || Date.now() - entry.saved_at > 60000) refreshCacheEntry(key)
    }
  })
}

export default api
