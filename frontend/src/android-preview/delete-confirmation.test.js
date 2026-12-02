import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parse } from '@vue/compiler-dom'
import { parse as parseSFC } from '@vue/compiler-sfc'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

const template = async file => parseSFC(await readFile(new URL(file, import.meta.url), 'utf8')).descriptor.template.content
// 删除确认弹窗已随拆分搬到 BulkDeleteModal.vue（原在 Subscriptions.vue 内联），断言对象随之迁移，断言内容不变
const bulkDelete = await template('../components/subscriptions/BulkDeleteModal.vue')
const deletion = parse(bulkDelete).children.flatMap(function visit(node) {
  if (node.tag === 'BaseModal') return [node.loc.source]
  return (node.children || []).flatMap(visit)
})[0]
const modal = await template('../components/BaseModal.vue')
const t = key => key.endsWith('.cancel') ? 'Cancel' : key

for (const androidPreview of [true, null]) {
  test(`${androidPreview ? 'Android' : 'website'} delete confirmation renders exactly one cancel button`, async () => {
    const app = createSSRApp({ template: deletion, setup: () => ({
      androidPreview, t, target: { id: 1, name: 'DEVICE_TEST_DELETE' }, bulk: false,
      count: 1, rows: [], err: '', pwd: '', deleting: false, emit() {}
    }) })
    app.component('BaseModal', { template: modal, setup: () => ({
      androidPreview, t, maskClass: '', page: false, heading: '', submitLabel: '', busy: false,
      titleId: 'delete-title', emit() {}, onKey() {}
    }) })
    const html = await renderToString(app)
    assert.equal((html.match(/<button\b[^>]*>Cancel<\/button>/g) || []).length, 1)
    assert.equal(html.includes('type="password"'), !androidPreview)
  })
}
