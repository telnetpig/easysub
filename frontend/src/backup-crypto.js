// 两端共用的应用层备份加密（手动导入/导出）：统一信封 encrypted-v2。
// 解密兼容三种格式：encrypted-v2（现行）、encrypted-full-v1（历史整站备份，带 additionalData）、
// encrypted-preview-v1（旧手机/预览导出，无 additionalData）。三者均为 PBKDF2-SHA256 + AES-GCM-256；
// v2 起 iterations 写进信封，解密时校验范围，防恶意文件用超大迭代挂死页面。
// 本模块只在浏览器/手机端运行；Worker 侧 WebDAV 灾备是另一套格式（encrypted-d1-v1），互不相关。
const FORMAT = 'encrypted-v2'
const DEFAULT_ITERATIONS = 310000
const MAX_ITERATIONS = 2000000
const to64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const from64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))

async function backupKey(password, salt, iterations, usage) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, { name: 'AES-GCM', length: 256 }, false, [usage])
}

export async function encryptBackup(data, password) {
  if (!globalThis.crypto?.subtle) throw new Error('当前环境不是安全上下文，无法加密备份；请通过 HTTPS 或本机安全来源打开，不会降级为明文导出。')
  if (password.length < 8) throw new Error('密码至少 8 位')
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await backupKey(password, salt, DEFAULT_ITERATIONS, 'encrypt')
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(FORMAT) }, key, new TextEncoder().encode(JSON.stringify(data)))
  return { app: 'EasySub', format: FORMAT, iterations: DEFAULT_ITERATIONS, salt: to64(salt), iv: to64(iv), ciphertext: to64(new Uint8Array(ciphertext)) }
}

export async function decryptBackup(envelope, password) {
  if (!globalThis.crypto?.subtle) throw new Error('当前环境不是安全上下文，无法解密备份；请通过 HTTPS 或本机安全来源打开。')
  const format = envelope?.format
  if (!['encrypted-v2', 'encrypted-full-v1', 'encrypted-preview-v1'].includes(format)) throw new Error('不支持的加密格式')
  const iterations = format === 'encrypted-v2' ? envelope.iterations : DEFAULT_ITERATIONS
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) throw new Error('不支持的加密格式')
  try {
    const key = await backupKey(password, from64(envelope.salt), iterations, 'decrypt')
    const aad = format === 'encrypted-preview-v1' ? {} : { additionalData: new TextEncoder().encode(format) }
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(envelope.iv), ...aad }, key, from64(envelope.ciphertext))
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch { throw new Error('密码错误或备份文件损坏，原数据未更改') }
}

export function isEncryptedBackup(value) {
  return !!value && typeof value === 'object' && typeof value.format === 'string' && value.format.startsWith('encrypted-')
}
