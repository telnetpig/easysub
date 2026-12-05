import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 手动备份卡片改版（EDDY 2026-12-05 定稿）：三个动作改名 + 整行浅色块区分 + 导入移到加密导出下方，两端一致。
// 色块用 color-mix 向现有按钮风格看齐（近白底 + 同色系浅边），文案口径：导出明文备份/导出加密备份/导入备份。

const card = readFileSync(new URL('../components/settings/BackupCard.vue', import.meta.url), 'utf8')
const mobile = readFileSync(new URL('./MobileSettings.vue', import.meta.url), 'utf8')
const i18n = readFileSync(new URL('../i18n/index.js', import.meta.url), 'utf8')
const copy = readFileSync(new URL('./settings-copy.js', import.meta.url), 'utf8')
const mobileCss = readFileSync(new URL('./mobile.css', import.meta.url), 'utf8')

test('backup card: three tinted blocks in order plain → encrypted → import', () => {
  const plain = card.indexOf('bk-block bk-plain')
  const enc = card.indexOf('bk-block bk-enc')
  const imp = card.indexOf('bk-block bk-import')
  assert.ok(plain > -1 && enc > plain && imp > enc)
  assert.ok(card.includes("t('backup.plainHint')") && card.includes("t('backup.encHint')") && card.includes("t('backup.importHint')"))
  // 图标必须显式定尺寸（icon() 的 SVG 无宽高，靠 .btn svg 约束；bk-block 不是 .btn 曾撑满整块，图1/图2 实测）
  // 且必须用 :deep：图标是 v-html 注入的、不带 scoped 的 data-v 属性，普通后代选择器编译后带 [data-v] 永远匹配不上（53885d2 踩过）
  assert.ok(card.includes('.bk-block :deep(svg) { width: 18px; height: 18px'))
  // color-mix 前先给十六进制回退色（Win7 Chrome ≤109 不支持 color-mix，图1 曾整块丢色）
  assert.ok(card.includes('.bk-plain { background: #fffbeb; border-color: #fde9c0; background: color-mix(in srgb, #f59e0b'))
  assert.ok(mobileCss.includes('.mobile-settings .bk-plain { background: #fffbeb; border-color: #fde9c0; background: color-mix(in srgb, #f59e0b'))
  assert.ok(card.includes('background: color-mix(in srgb, #22c55e'))
  assert.ok(card.includes('background: color-mix(in srgb, #3b82f6'))
  assert.ok(!card.includes('backup.exportOk') === false) // 导出逻辑未动，仅改呈现
})

test('backup card: zh labels renamed in i18n', () => {
  assert.ok(i18n.includes("export: '导出明文备份', import: '导入备份'"))
  assert.ok(i18n.includes("encryptExport: '导出加密备份'"))
  assert.ok(!i18n.includes("export: '导出备份'") && !i18n.includes("encryptExport: '加密导出'"))
})

test('mobile backup: same three blocks, names and tints', () => {
  const plain = mobile.indexOf('bk-block bk-plain')
  const enc = mobile.indexOf('bk-block bk-enc')
  const imp = mobile.indexOf('bk-block bk-import')
  assert.ok(plain > -1 && enc > plain && imp > enc)
  assert.ok(mobile.includes('text("导出明文备份")') && mobile.includes('text("导出加密备份")') && mobile.includes('text("导入备份")'))
  assert.ok(!mobile.includes('导出明文 JSON'))
  assert.ok(mobileCss.includes('.mobile-settings .bk-plain {') && mobileCss.includes('color-mix(in srgb, #f59e0b'))
  assert.ok(copy.includes('"导出明文备份"') && copy.includes('"导入备份"'))
})
