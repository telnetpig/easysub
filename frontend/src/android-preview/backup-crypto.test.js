import test from 'node:test'
import assert from 'node:assert/strict'
import { encryptBackup, decryptBackup, isEncryptedBackup } from '../backup-crypto.js'

const to64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))

// 按旧格式手工造信封：preview-v1 无 additionalData、full-v1 以格式名为 additionalData，两者均 PBKDF2 310000 次
async function legacyEncrypt(data, password, format) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const opts = format === 'encrypted-full-v1' ? { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(format) } : { name: 'AES-GCM', iv }
  const ct = await crypto.subtle.encrypt(opts, key, new TextEncoder().encode(JSON.stringify(data)))
  return { app: 'EasySub', format, salt: to64(salt), iv: to64(iv), ciphertext: to64(new Uint8Array(ct)) }
}

test('encrypted-v2: envelope shape and roundtrip', async () => {
  const data = { subscriptions: [{ name: '甲' }], payments: [{ id: 1 }] }
  const env = await encryptBackup(data, 'correct password')
  assert.equal(env.app, 'EasySub')
  assert.equal(env.format, 'encrypted-v2')
  assert.equal(env.iterations, 310000)
  assert.ok(env.salt && env.iv && env.ciphertext)
  assert.ok(isEncryptedBackup(env))
  assert.ok(!isEncryptedBackup(data))
  assert.ok(!isEncryptedBackup(null))
  assert.deepEqual(await decryptBackup(env, 'correct password'), data)
  await assert.rejects(decryptBackup(env, 'wrong password'), e => e.code === 'BACKUP_DECRYPT_FAILED')
  await assert.rejects(encryptBackup(data, 'short'), e => e.code === 'BACKUP_PASSWORD_TOO_SHORT')
})

test('legacy encrypted-preview-v1 and encrypted-full-v1 still decrypt', async () => {
  const data = { subscriptions: [{ name: '旧备份' }] }
  for (const format of ['encrypted-preview-v1', 'encrypted-full-v1']) {
    const env = await legacyEncrypt(data, 'legacy password', format)
    assert.deepEqual(await decryptBackup(env, 'legacy password'), data, format)
    await assert.rejects(decryptBackup(env, 'nope password'), e => e.code === 'BACKUP_DECRYPT_FAILED', format)
  }
})

test('decrypt guards: unknown format and absurd iterations are rejected before decrypting', async () => {
  await assert.rejects(decryptBackup({ format: 'encrypted-unknown', salt: '', iv: '', ciphertext: '' }, 'whatever password'), e => e.code === 'BACKUP_FORMAT_UNSUPPORTED')
  await assert.rejects(decryptBackup({ format: 'encrypted-v2', iterations: 99999999, salt: '', iv: '', ciphertext: '' }, 'whatever password'), e => e.code === 'BACKUP_FORMAT_UNSUPPORTED')
  await assert.rejects(decryptBackup({ format: 'encrypted-v2', salt: '', iv: '', ciphertext: '' }, 'whatever password'), e => e.code === 'BACKUP_FORMAT_UNSUPPORTED')
  await assert.rejects(decryptBackup(null, 'whatever password'), e => e.code === 'BACKUP_FORMAT_UNSUPPORTED')
})
