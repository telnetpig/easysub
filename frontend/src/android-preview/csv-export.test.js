import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// 两处 CSV 下载（订阅管理 / 报表）以 text 取回时 BOM 会被浏览器吞掉，
// 拼 Blob 前必须补回且不得重复补——否则 Windows Excel 按 GBK 打开中文乱码。
const views = {
  subscriptions: fs.readFileSync(new URL('../views/Subscriptions.vue', import.meta.url), 'utf8'),
  reports: fs.readFileSync(new URL('../views/Reports.vue', import.meta.url), 'utf8'),
}

function loadCsvText(source) {
  const line = source.split('\n').find((l) => l.includes('const csvText ='))
  assert.ok(line, 'csvText helper missing')
  return eval(line.replace(/.*const csvText =\s*/, ''))
}

for (const [name, source] of Object.entries(views)) {
  test(`${name} exportCsv builds its Blob with a duplicate-safe BOM`, () => {
    assert.ok(source.includes("text.startsWith('\\uFEFF')"), 'BOM presence guard missing')
    assert.ok(source.includes("new Blob([csvText(data)], { type: 'text/csv;charset=utf-8' }"), 'Blob must be built from csvText(data)')
    assert.ok(!source.includes('new Blob([data]'), 'raw data must not reach the Blob without the BOM guard')
    const csvText = loadCsvText(source)
    assert.equal(csvText('name,plan'), '\uFEFFname,plan')
    assert.equal(csvText('\uFEFFname,plan'), '\uFEFFname,plan')
  })
}
