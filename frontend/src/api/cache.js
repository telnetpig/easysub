// 网页版前端缓存（方案 A）：把数据接口上次的成功响应存进 localStorage，
// 页面打开先用缓存渲染、再后台刷新（挂钩在 api/index.js）。
// 存储不可用（隐私模式等）或写入超限时静默降级为无缓存，绝不抛错影响页面。
export const CACHE_PREFIX = 'easysub:cache:v1:'

function storage() {
  try { return globalThis.localStorage || null } catch { return null }
}

// 同一 URL 不同查询参数是不同条目；参数按键排序，保证 key 稳定
export function cacheKey(method, url, params) {
  const qs = params
    ? Object.keys(params).sort().map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(JSON.stringify(params[k]))}`).join('&')
    : ''
  return `${String(method).toUpperCase()} ${url}${qs ? `?${qs}` : ''}`
}

export function readCacheEntry(key, store = storage()) {
  if (!store) return null
  try {
    const raw = store.getItem(CACHE_PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.saved_at !== 'number' || !('data' in parsed)) return null
    return parsed
  } catch { return null }
}

export function writeCacheEntry(key, data, store = storage()) {
  if (!store) return
  try {
    store.setItem(CACHE_PREFIX + key, JSON.stringify({ data, saved_at: Date.now() }))
  } catch { /* 超限或不可用：静默降级为无缓存 */ }
}

export function clearCacheEntries(store = storage()) {
  if (!store) return
  try {
    const keys = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k && k.startsWith(CACHE_PREFIX)) keys.push(k)
    }
    for (const k of keys) store.removeItem(k)
  } catch { /* 静默 */ }
}
