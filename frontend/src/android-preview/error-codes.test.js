import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { errorText, localizeError } from '../error-text.js'
import { codedError, CodedError } from '../errors.js'

// 工程评审第 6 项的护栏：底层（store / 同步 / 加密 / 移动入口）抛出的每个错误码，
// 必须在桌面与手机共用的 i18n errors.* 词条里有三语文案，漏一个就红。
const SOURCES = ['./store.js', '../backup-crypto.js', '../sync/engine.js', '../sync/local.js', '../sync/storage.js', '../sync/transport.js', './main.js', '../billing-date.js']
const codes = new Set()
for (const rel of SOURCES) {
  const src = await readFile(new URL(rel, import.meta.url), 'utf8')
  for (const m of src.matchAll(/codedError\('([A-Z0-9_]+)'/g)) codes.add(m[1])
  for (const m of src.matchAll(/new SyncError\('([A-Z0-9_]+)'/g)) codes.add(m[1])
}
// i18n 模块在加载时读 localStorage，node 测试里改为直接解析源文件里的 errors 词条段
const i18nSrc = await readFile(new URL('../i18n/index.js', import.meta.url), 'utf8')
function errorsOf(marker) {
  const start = i18nSrc.indexOf(marker)
  assert.ok(start >= 0, `找不到 ${marker}`)
  const seg = i18nSrc.slice(start, i18nSrc.indexOf('\n  },', start))
  const out = {}
  for (const m of seg.matchAll(/([A-Z][A-Z0-9_]{2,}):/g)) out[m[1]] = true
  return out
}

test('底层抛出的每个错误码在三语词条中都有文案', () => {
  assert.ok(codes.size >= 50, `只扫到 ${codes.size} 个码`)
  for (const [locale, marker] of [['zh', 'const zh = {'], ['en', 'const en = {'], ['ru', 'const ru = {']]) {
    const errors = errorsOf(marker)
    for (const code of codes) assert.ok(errors[code], `${locale} 缺少 errors.${code}`)
  }
})

test('errorText 按码翻译、未知内容回退原文', () => {
  const t = (key) => key === 'errors.NAME_REQUIRED' ? '请输入名称' : key
  assert.equal(errorText(t, codedError('NAME_REQUIRED')), '请输入名称')
  assert.equal(errorText(t, { response: { data: { detail: 'NAME_REQUIRED' } } }), '请输入名称')
  assert.equal(errorText(t, new Error('plain failure')), 'plain failure')
  assert.equal(errorText(t, { response: { data: { detail: '用户名或密码错误' } } }), '用户名或密码错误')
})

test('localizeError 就地替换 message 并保留 code', () => {
  const t = (key) => key === 'errors.AMOUNT_INVALID' ? '金额无效' : key
  const e = localizeError(codedError('AMOUNT_INVALID'), t)
  assert.equal(e.message, '金额无效')
  assert.equal(e.code, 'AMOUNT_INVALID')
  assert.ok(e instanceof CodedError)
})
