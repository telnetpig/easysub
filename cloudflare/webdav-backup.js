import { Failure } from './sync.js'
import { seal, unseal } from './profile.js'

// WebDAV disaster backup of the whole D1 database (EDDY's design, 2026-12-02).
// The Worker is the only writer: it exports all 8 tables, encrypts the payload
// with the backup password (PBKDF2 310k + AES-GCM, same envelope family as the
// app's encrypted backups), and PUTs it to the user's WebDAV directory.
// Three automatic/manual families rotate independently (20 each), plus a
// pre-restore safety snapshot family (3): 变更备份 / 自动备份 / 手动备份 / 恢复前备份.

export const BACKUP_FORMAT = 'encrypted-d1-v1'
const TABLES = ['installation', 'changes', 'receipts', 'images', 'deliveries', 'desktop_appearance', 'profile', 'api_keys']
// The login account never travels (EDDY 2026-12-02): profile holds the password
// hash, TOTP secret, calendar token and FX cache. Backups omit it and restores
// never touch it — not even from older files that still contain it — so a
// restore can never roll the login password back to backup time.
const BACKUP_TABLES = TABLES.filter((t) => t !== 'profile')
const DELETE_ORDER = ['receipts', 'api_keys', 'deliveries', 'images', 'changes', 'installation', 'desktop_appearance']
const INSERT_ORDER = ['installation', 'desktop_appearance', 'changes', 'images', 'deliveries', 'api_keys', 'receipts']
const KEEP = { '变更备份': 20, '自动备份': 20, '手动备份': 20, '恢复前备份': 3 }
export const BACKUP_TYPES = Object.keys(KEEP)
const NAME_RE = /^\d{8}-(变更备份|自动备份|手动备份|恢复前备份)-\d{4}\.enc$/

const enc = new TextEncoder(), dec = new TextDecoder()
const to64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))
const from64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0))

// ---------- encryption (same envelope family as frontend encryptBackup) ----------
// Workers' WebCrypto hard-caps PBKDF2 at 100,000 iterations and throws
// NotSupportedError above it; local workerd/Miniflare does NOT enforce the cap,
// so the frontend's 310,000 would pass every local test and fail in production
// (found live 2026-12-02 via wrangler tail). The envelope records the count.
const PBKDF2_ITERATIONS = 100000
async function backupKey(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
export async function encryptPayload(data, password, meta) {
  if (typeof password !== 'string' || password.length < 8) throw new Failure(422, '备份密码至少 8 位')
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(BACKUP_FORMAT) }, await backupKey(password, salt, PBKDF2_ITERATIONS), enc.encode(JSON.stringify(data)))
  return { app: 'EasySub', format: BACKUP_FORMAT, meta, iterations: PBKDF2_ITERATIONS, salt: to64(salt), iv: to64(iv), ciphertext: to64(new Uint8Array(ciphertext)) }
}
export async function decryptPayload(envelope, password) {
  if (!envelope || envelope.app !== 'EasySub' || envelope.format !== BACKUP_FORMAT) throw new Failure(422, '不是有效的 EasySub 全量备份文件')
  const iterations = envelope.iterations || PBKDF2_ITERATIONS
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) throw new Failure(422, '备份文件的加密参数不受支持，原数据未更改')
  try {
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(envelope.iv), additionalData: enc.encode(BACKUP_FORMAT) }, await backupKey(password, from64(envelope.salt), iterations), from64(envelope.ciphertext))
    return JSON.parse(dec.decode(bytes))
  } catch { throw new Failure(422, '备份密码错误或备份文件损坏，原数据未更改') }
}

// ---------- D1 export / import ----------
const isBlob = v => v instanceof ArrayBuffer || ArrayBuffer.isView(v)
function encodeRow(row) {
  const out = {}
  for (const [k, v] of Object.entries(row)) out[k] = isBlob(v) ? { __blob: to64(new Uint8Array(v instanceof ArrayBuffer ? v : v.buffer)) } : v
  return out
}
function decodeValue(v) { return v && typeof v === 'object' && typeof v.__blob === 'string' ? from64(v.__blob) : v }

export async function exportTables(db) {
  const tables = {}
  for (const t of BACKUP_TABLES) tables[t] = (await db.prepare(`SELECT * FROM ${t}`).all()).results.map(encodeRow)
  return tables
}
async function currentMeta(db, type) {
  const epoch = (await db.prepare('SELECT epoch FROM installation LIMIT 1').first())?.epoch || ''
  const seq = (await db.prepare('SELECT MAX(seq) s FROM changes').first())?.s || 0
  const subs = (await db.prepare("SELECT COUNT(*) n FROM current_records WHERE kind='subscriptions' AND deleted=0").first())?.n || 0
  return { type, created_at: new Date().toISOString(), epoch, seq, subscriptions: subs }
}

// ---------- config & state (own table, never synced) ----------
async function ensureTable(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS webdav_backup(id INTEGER PRIMARY KEY CHECK(id=1), config TEXT, state TEXT)').run()
}
async function loadRow(db) {
  await ensureTable(db)
  const row = await db.prepare('SELECT config,state FROM webdav_backup WHERE id=1').first()
  return { config: row?.config ? JSON.parse(row.config) : null, state: row?.state ? JSON.parse(row.state) : {} }
}
async function saveRow(db, config, state) {
  await ensureTable(db)
  await db.prepare('INSERT INTO webdav_backup(id,config,state) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config,state=excluded.state')
    .bind(config ? JSON.stringify(config) : null, JSON.stringify(state || {})).run()
}
async function loadConfig(env, withSecrets = false) {
  const { config, state } = await loadRow(env.DB)
  if (!config) return { state, complete: false }
  // Auto-backup defaults ON (EDDY 2026-12-02): configs saved before the autoV2
  // marker existed never recorded a real choice (the toggle simply defaulted
  // off), so they read as enabled until the user saves an explicit choice.
  const out = { url: config.url || '', username: config.username || '', directory: config.directory || '/easysub-backups', enabled: config.autoV2 ? !!config.enabled : true, hasPassword: !!config.davPass, hasBackupPassword: !!config.backupPass, state }
  out.complete = !!(out.url && out.username && out.hasPassword && out.hasBackupPassword)
  if (withSecrets) {
    out.password = config.davPass ? await unseal(env, config.davPass) : ''
    out.backupPassword = config.backupPass ? await unseal(env, config.backupPass) : ''
  }
  return out
}

// ---------- WebDAV client ----------
function davTarget(cfg, name) {
  const base = cfg.url.replace(/\/+$/, ''), dir = ('/' + cfg.directory.replace(/^\/+|\/+$/g, '')).replace(/\/{2,}/g, '/')
  return { dirUrl: base + dir + '/', fileUrl: name ? base + dir + '/' + encodeURIComponent(name) : null, dirPath: dir }
}
function davHeaders(cfg, extra = {}) {
  const raw = enc.encode(`${cfg.username}:${cfg.password}`)
  return { Authorization: 'Basic ' + btoa(Array.from(raw, b => String.fromCharCode(b)).join('')), ...extra }
}
async function davFetch(cfg, method, url, body, extraHeaders) {
  let res
  try { res = await fetch(url, { method, headers: davHeaders(cfg, extraHeaders), body }) }
  catch { throw new Failure(502, '无法连接 WebDAV 服务器') }
  return res
}
async function ensureDir(cfg) {
  const { dirUrl } = davTarget(cfg)
  const parts = new URL(dirUrl).pathname.split('/').filter(Boolean)
  let cur = new URL(dirUrl).origin
  for (const part of parts) {
    cur += '/' + part
    const res = await davFetch(cfg, 'MKCOL', cur)
    if (![201, 405, 301, 302].includes(res.status)) throw new Failure(502, `WebDAV 目录创建失败（HTTP ${res.status}）`)
  }
}
async function listFiles(cfg) {
  const { dirUrl } = davTarget(cfg)
  const res = await davFetch(cfg, 'PROPFIND', dirUrl, '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><getcontentlength/></prop></propfind>', { Depth: '1', 'Content-Type': 'application/xml' })
  if (res.status === 404) return []
  if (![200, 207].includes(res.status)) throw new Failure(502, `WebDAV 列表失败（HTTP ${res.status}）`)
  const xml = await res.text()
  const files = []
  for (const block of xml.split(/<[^>]*response[\s>]/).slice(1)) {
    const href = block.match(/<[^>]*href[^>]*>([^<]+)<\/[^>]*href>/)?.[1]
    if (!href) continue
    const name = decodeURIComponent(href.split('/').filter(Boolean).pop() || '')
    if (!NAME_RE.test(name)) continue
    const size = Number(block.match(/<[^>]*getcontentlength[^>]*>(\d+)<\/[^>]*getcontentlength>/)?.[1] || 0)
    files.push({ name, type: name.split('-')[1], size })
  }
  return files.sort((a, b) => a.name < b.name ? -1 : 1)
}
async function rotate(cfg, type) {
  const mine = (await listFiles(cfg)).filter(f => f.type === type)
  const excess = mine.length - (KEEP[type] || 20)
  for (let i = 0; i < excess; i++) await davFetch(cfg, 'DELETE', davTarget(cfg, mine[i].name).fileUrl)
}

// ---------- backup run ----------
function cstParts(date = new Date()) {
  const cst = new Date(date.getTime() + 8 * 3600000)
  const p = n => String(n).padStart(2, '0')
  return { ymd: `${cst.getUTCFullYear()}${p(cst.getUTCMonth() + 1)}${p(cst.getUTCDate())}`, hm: `${p(cst.getUTCHours())}${p(cst.getUTCMinutes())}` }
}
export function backupFileName(type, date = new Date()) {
  const { ymd, hm } = cstParts(date)
  return `${ymd}-${type}-${hm}.enc`
}
export async function runBackup(env, type, backupPasswordOverride) {
  const cfg = await loadConfig(env, true)
  if (!cfg.complete) throw new Failure(422, 'WebDAV 备份尚未配置完整')
  const password = backupPasswordOverride || cfg.backupPassword
  const meta = await currentMeta(env.DB, type)
  const envelope = await encryptPayload({ tables: await exportTables(env.DB) }, password, meta)
  const name = backupFileName(type)
  await ensureDir(cfg)
  const res = await davFetch(cfg, 'PUT', davTarget(cfg, name).fileUrl, JSON.stringify(envelope), { 'Content-Type': 'application/json' })
  if (![200, 201, 204].includes(res.status)) throw new Failure(502, `WebDAV 上传失败（HTTP ${res.status}）`)
  await rotate(cfg, type)
  const { config, state } = await loadRow(env.DB)
  await saveRow(env.DB, config, { ...state, lastBackupAt: meta.created_at, lastType: type, lastFile: name, lastResult: 'ok', lastError: '', lastChangeSeq: meta.seq })
  return { file: name, meta }
}

// ---------- scheduled: change-driven + weekly ----------
export async function scheduledBackups(env, nowMs) {
  try {
    const cfg = await loadConfig(env)
    if (!cfg.enabled || !cfg.complete) return
    const state = cfg.state || {}
    const cst = new Date(nowMs + 8 * 3600000)
    const day = cst.getUTCDay(), mondayOffset = (day + 6) % 7
    const monday = new Date(Date.UTC(cst.getUTCFullYear(), cst.getUTCMonth(), cst.getUTCDate() - mondayOffset))
    const mondayKey = monday.toISOString().slice(0, 10)
    const pastMonday3am = mondayOffset > 0 || cst.getUTCHours() >= 3
    if (pastMonday3am && state.lastWeeklyKey !== mondayKey) {
      await runBackup(env, '自动备份')
      const fresh = await loadRow(env.DB)
      await saveRow(env.DB, fresh.config, { ...fresh.state, lastWeeklyKey: mondayKey })
    }
    const maxSeq = (await env.DB.prepare('SELECT MAX(seq) s FROM changes').first())?.s || 0
    const after = await loadRow(env.DB)
    if (maxSeq > (after.state.lastChangeSeq || 0)) await runBackup(env, '变更备份')
  } catch (e) {
    console.error('EasySub WebDAV backup failed', e?.detail || e?.message || e)
    try {
      const { config, state } = await loadRow(env.DB)
      await saveRow(env.DB, config, { ...state, lastResult: 'error', lastError: String(e?.detail || e?.message || e).slice(0, 200), lastBackupAt: new Date().toISOString() })
    } catch {}
  }
}

// ---------- restore ----------
async function replaceAllTables(db, tables) {
  for (const t of BACKUP_TABLES) if (!Array.isArray(tables[t])) throw new Failure(422, '备份文件结构不完整，原数据未更改')
  const statements = []
  for (const t of DELETE_ORDER) statements.push(db.prepare(`DELETE FROM ${t}`))
  for (const t of INSERT_ORDER) {
    for (const row of tables[t]) {
      const cols = Object.keys(row)
      statements.push(db.prepare(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).bind(...cols.map(c => decodeValue(row[c]))))
    }
  }
  for (let i = 0; i < statements.length; i += 100) await db.batch(statements.slice(i, i + 100))
}

// ---------- API ----------
export async function webdavApi(req, env, url) {
  const path = url.pathname, db = env.DB
  if (path === '/api/webdav-backup/config') {
    if (req.method === 'GET') { const c = await loadConfig(env); return { url: c.url || '', username: c.username || '', directory: c.directory || '/easysub-backups', enabled: !!c.enabled, hasPassword: !!c.hasPassword, hasBackupPassword: !!c.hasBackupPassword, complete: !!c.complete, state: c.state || {} } }
    if (req.method === 'PUT') {
      const body = await req.json()
      const next = { ...(await loadRow(db)).config } || {}
      const rawUrl = String(body.url || '').trim()
      if (rawUrl) { let u; try { u = new URL(rawUrl) } catch { throw new Failure(422, 'WebDAV 地址无效') } if (!['http:', 'https:'].includes(u.protocol)) throw new Failure(422, 'WebDAV 地址无效') }
      next.url = rawUrl.replace(/\/+$/, '')
      next.username = String(body.username || '').trim()
      next.directory = String(body.directory || '/easysub-backups').trim() || '/easysub-backups'
      next.enabled = !!body.enabled
      next.autoV2 = true // from now on the stored enabled flag is the user's explicit choice
      if (body.password) next.davPass = await seal(env, String(body.password))
      if (body.backup_password) {
        if (String(body.backup_password).length < 8) throw new Failure(422, '备份密码至少 8 位')
        next.backupPass = await seal(env, String(body.backup_password))
      }
      const { state } = await loadRow(db)
      await saveRow(db, next, state)
      return webdavApi(new Request(url, { method: 'GET' }), env, url)
    }
    throw new Failure(405, '请求方法不支持')
  }
  if (path === '/api/webdav-backup/test' && req.method === 'POST') {
    const cfg = await loadConfig(env, true)
    if (!cfg.url || !cfg.username || !cfg.password) throw new Failure(422, '请先保存 WebDAV 地址、用户名和密码')
    await ensureDir(cfg)
    await listFiles(cfg)
    return { ok: true }
  }
  if (path === '/api/webdav-backup/backup-now' && req.method === 'POST') {
    const { file } = await runBackup(env, '手动备份')
    return { ok: true, file }
  }
  if (path === '/api/webdav-backup/list' && req.method === 'GET') {
    const cfg = await loadConfig(env, true)
    if (!cfg.complete) throw new Failure(422, 'WebDAV 备份尚未配置完整')
    return { files: (await listFiles(cfg)).reverse() }
  }
  if (path === '/api/webdav-backup/restore' && req.method === 'POST') {
    const body = await req.json()
    if (!NAME_RE.test(String(body.file || ''))) throw new Failure(422, '备份文件无效')
    // No login-password re-check (EDDY, 2026-12-02): the backup password alone
    // gates a restore, so a forgotten backup-time login password cannot block it.
    const cfg = await loadConfig(env, true)
    if (!cfg.complete) throw new Failure(422, 'WebDAV 备份尚未配置完整')
    const res = await davFetch(cfg, 'GET', davTarget(cfg, body.file).fileUrl)
    if (res.status !== 200) throw new Failure(502, `WebDAV 下载失败（HTTP ${res.status}）`)
    let envelope; try { envelope = JSON.parse(await res.text()) } catch { throw new Failure(422, '备份文件已损坏') }
    const data = await decryptPayload(envelope, String(body.backup_password || ''))
    if (!data || typeof data !== 'object' || !data.tables) throw new Failure(422, '备份文件结构不完整，原数据未更改')
    for (const t of BACKUP_TABLES) if (!Array.isArray(data.tables[t])) throw new Failure(422, '备份文件结构不完整，原数据未更改')
    // Safety net first: snapshot the current database before touching anything.
    await runBackup(env, '恢复前备份', String(body.backup_password || ''))
    await replaceAllTables(db, data.tables)
    const seq = (await db.prepare('SELECT MAX(seq) s FROM changes').first())?.s || 0
    const { config, state } = await loadRow(db)
    await saveRow(db, config, { ...state, lastChangeSeq: seq, lastBackupAt: new Date().toISOString(), lastType: '恢复', lastFile: body.file, lastResult: 'ok', lastError: '' })
    return { ok: true }
  }
  throw new Failure(404, '接口不存在')
}
