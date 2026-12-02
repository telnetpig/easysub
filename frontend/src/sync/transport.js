import { codedError } from '../errors.js'

export class SyncError extends Error {
  constructor(message, code, status, details) { super(message); this.code = code; this.status = status; if (details !== undefined) this.details = details }
}
export function serverUrl(value) {
  const url = new URL(value.trim())
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw codedError('SERVER_URL_INVALID')
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw codedError('SERVER_HTTPS_REQUIRED')
  return url.href.replace(/\/+$/, '')
}
export function createTransport(server, tokens, fetcher = fetch) {
  const base = serverUrl(server)
  const controller = new AbortController()
  async function raw(path, options = {}, authenticated = true) {
    const { asBlob, ...init } = options
    const operation = new AbortController()
    const cancel = () => operation.abort()
    if (controller.signal.aborted) cancel()
    else controller.signal.addEventListener('abort', cancel)
    const timer = setTimeout(() => operation.abort(new DOMException('同步请求超时', 'TimeoutError')), 20000)
    try {
      const response = await fetcher(base + path, { ...init, credentials: 'omit', redirect: 'error', signal: operation.signal, headers: { ...(authenticated ? { Authorization: `Bearer ${tokens.access_token}` } : {}), ...options.headers } })
      const data = response.ok && asBlob ? await response.blob() : await response.json().catch(() => null)
      if (!response.ok) {
        const detail = data?.detail
        let message = typeof detail === 'string' ? detail : detail?.message
        let code = detail?.code, details
        if (!message) { message = 'SERVER_REQUEST_FAILED'; code = 'SERVER_REQUEST_FAILED'; details = { status: response.status } }
        throw new SyncError(message, code, response.status, details)
      }
      return data
    } finally {
      clearTimeout(timer)
      controller.signal.removeEventListener('abort', cancel)
    }
  }
  let refreshing
  async function request(path, options) {
    try { return await raw(path, options) } catch (error) {
      if (error.status !== 401 || !tokens.refresh_token) throw error
      refreshing ||= raw('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: tokens.refresh_token }) }, false).then(next => Object.assign(tokens, next)).finally(() => { refreshing = null })
      await refreshing
      return raw(path, options)
    }
  }
  return {
    abort: () => controller.abort(),
    request,
    login: (username, password, otp = '') => raw('/api/auth/login', { method: 'POST', body: new URLSearchParams({ username, password, otp, sync_client: 'true' }) }, false),
    async capabilities() {
      let data
      try { data = await request('/api/sync/v1/capabilities') }
      catch (error) {
        if (![404, 405].includes(error.status)) throw error
      }
      if (!data || data.protocol !== 1) throw new SyncError('SYNC_PROTOCOL_UNAVAILABLE', 'SYNC_PROTOCOL_UNAVAILABLE')
      return data
    },
    changes: (epoch, cursor) => request(`/api/sync/v1/changes?epoch=${encodeURIComponent(epoch)}&cursor=${cursor}`),
    push: body => request('/api/sync/v1/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    registrationUrl: base + '/login?mode=register'
  }
}
