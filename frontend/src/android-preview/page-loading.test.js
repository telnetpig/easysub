import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// 首次加载完成前各页必须显示加载指示，且不得渲染误导性空状态：
// 订阅页的空卡片只能在 loading 结束后出现，仪表盘 skeleton 必须带加载文案。
const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const views = {
  dashboard: read('../views/Dashboard.vue'),
  subscriptions: read('../views/Subscriptions.vue'),
  calendar: read('../views/Calendar.vue'),
  reports: read('../views/Reports.vue'),
  notifications: read('../views/Notifications.vue'),
  logs: read('../views/Logs.vue'),
}

for (const [name, source] of Object.entries(views)) {
  test(`${name} declares a first-load loading state with the shared loading label`, () => {
    assert.ok(source.includes('const loading = ref(true)'), 'loading must start true')
    assert.ok(source.includes('loading.value = false'), 'loading must clear after load')
    assert.ok(source.includes("t('common.loading')"), 'must render the shared common.loading label')
  })
}

test('subscriptions empty state is gated behind loading', () => {
  const source = views.subscriptions
  assert.ok(source.includes('v-if="loading" class="card empty"'), 'loading card must render while loading')
  assert.ok(source.includes('v-else-if="!subs.length" class="card empty"'), 'empty card must be v-else-if so it cannot appear during load')
  assert.ok(!source.includes('v-if="!subs.length" class="card empty"'), 'ungated empty card must not come back')
})

test('dashboard skeleton card shows the loading label instead of a blank card', () => {
  assert.ok(
    views.dashboard.includes('class="card skeleton" role="status" aria-busy="true"><span class="skeleton-label">{{ t(\'common.loading\') }}</span>'),
    'skeleton must contain the loading label',
  )
})

test('reports tab content is gated behind first load', () => {
  assert.ok(views.reports.includes('v-if="loading" class="card empty"'), 'loading card must render while loading')
  assert.ok(views.reports.includes('v-else-if="active === \'overview\'"'), 'overview tab must be v-else-if behind loading')
})

test('calendar agenda empty state cannot render during load', () => {
  assert.ok(views.calendar.includes('v-else-if="!loading" class="empty"'), 'agenda empty state must be gated by !loading')
})

test('notifications and logs empty states are gated behind loading', () => {
  for (const name of ['notifications', 'logs']) {
    assert.ok(views[name].includes('v-if="loading" class="empty"'), `${name} loading branch missing`)
    assert.ok(views[name].includes('v-else-if="logs.length"'), `${name} list must be v-else-if behind loading`)
  }
})
