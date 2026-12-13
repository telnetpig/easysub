import { build } from 'esbuild'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as runtime from 'miniflare'
import { createTransport } from '../frontend/src/sync/transport.js'
import { createLocal } from '../frontend/src/sync/local.js'
import { createPreviewStore } from '../frontend/src/android-preview/store.js'
import { remind } from './reminders.js'
import { scheduledBackups, decryptPayload, encryptPayload } from './webdav-backup.js'

test('original web/Android sync clients, lost response replay, and renewal delivery', async (t) => {
  const telegramRequests = []
  let redirectTelegram = false
  const options = {
    outboundService: async request => {
      telegramRequests.push(new URL(request.url).pathname)
      if (redirectTelegram) return Response.redirect('https://redirect.example/', 302)
      if (request.method === 'GET') return Response.json({ ok: true, result: { username: 'example_bot' } })
      assert.deepEqual(await request.json(), { chat_id: 'id', text: 'EasySub 测试通知' })
      return Response.json({ ok: true, result: { message_id: 1 } })
    },
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: crypto.randomUUID(),
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql','0004_settings.sql','0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(
      sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  const base = 'https://easysub.example'
  async function client() {
    const store = createPreviewStore(),
      network = { offline: false, loseReply: false }
    let snapshot
    const transport = (server, tokens) =>
      createTransport(server, tokens, async (url, init) => {
        if (network.offline) throw new Error('offline')
        const response = await mf.dispatchFetch(url, init)
        if (network.loseReply && url.endsWith('/push')) {
          network.loseReply = false
          throw new Error('response lost')
        }
        return response
      })
    const local = await createLocal(
      store,
      { load: async () => null, save: async () => {} },
      () => {},
      transport,
      {
        synced: (s) => {
          snapshot = s
        },
      },
    )
    await local.connect(await local.test(base, 'test', 'local-test-only'))
    return { local, store, network, snapshot: () => snapshot }
  }
  const web = await client(),
    phone = await client()
  const api = createTransport(base, web.snapshot().tokens, (url, init) => mf.dispatchFetch(url, init))
  const created = await api.request('/api/subscriptions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'VPS', cycle: 'month', next_renewal_date: '2026-11-22', remind_days_before: '1,0' }),
  })
  await phone.local.sync()
  const previous = phone.snapshot()
  await api.request('/api/subscriptions/' + created.id + '/renew', {
    method: 'POST', body: JSON.stringify({ mode: 'due' }),
  })
  const caps = await api.capabilities()
  assert.equal(caps.epoch, previous.epoch)
  assert.ok(caps.cursor > previous.cursor)
  await phone.local.sync()
  const sub = phone.store.state.subscriptions[0]
  assert.equal(sub.next_renewal_date, '2026-12-22')
  phone.network.offline = true
  await phone.local.request('put', '/api/subscriptions/' + sub.id, {
    name: 'VPS offline',
  })
  await assert.rejects(phone.local.sync(), /offline/)
  phone.network.offline = false
  phone.network.loseReply = true
  await assert.rejects(phone.local.sync(), /response lost/)
  const afterWrite = await api.capabilities()
  await phone.local.sync()
  await phone.local.sync()
  await web.local.sync()
  const webRows = await api.request('/api/subscriptions')
  const singleRow = await api.request('/api/subscriptions/' + created.id)
  assert.equal(singleRow.id, created.id)
  assert.equal(singleRow.name, 'VPS offline')
  assert.equal(webRows.length, 1)
  assert.equal(webRows[0].id, created.id)
  assert.equal(webRows[0].name, 'VPS offline')
  assert.equal(web.store.state.subscriptions.length, 1)
  assert.equal(web.store.state.subscriptions[0].name, 'VPS offline')
  assert.equal((await api.capabilities()).cursor, afterWrite.cursor)
  assert.equal(Object.keys(phone.local.status.conflicts).length, 0)
  // The published APK may omit the billing anchor introduced in the fork's v2.1.
  const record = Object.values(web.local.status.records).find(r => r.kind === 'subscriptions')
  const legacyData = { ...record.data }
  assert.equal(legacyData.billing_anchor_day, 22)
  delete legacyData.billing_anchor_day
  const legacy = await api.push({
    epoch: caps.epoch, device_id: 'legacy-apk',
    operations: [{ op_id: 'edit', id: record.id, kind: record.kind,
      base_version: record.version, data: legacyData }],
  })
  assert.equal(legacy.results[0].record.data.billing_anchor_day, 22)
  // payments 是独立同步 kind：服务端必须接受并原样保存付款流水记录
  const payPush = await api.push({
    epoch: caps.epoch, device_id: 'legacy-apk',
    operations: [{ op_id: 'pay-1', id: crypto.randomUUID(), kind: 'payments',
      base_version: 0, data: { subscription_id: record.id, name_snapshot: 'VPS offline', paid_date: '2026-11-01', amount: 10, currency: 'CNY', amount_in_base: 10, type: 'legacy', operation_id: 'legacy-initial-x' } }],
  })
  assert.equal(payPush.results[0].record.kind, 'payments')
  assert.equal(payPush.results[0].record.data.type, 'legacy')
  // 删除订阅默认保留付款流水；带 purge_payments 时连同流水一并删除（六期：删除弹窗勾选项）
  const mkSub = (name) => api.request('/api/subscriptions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, amount: 42, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, start_date: '2026-11-01', next_renewal_date: '2026-12-01' }),
  })
  const keepSub = await mkSub('KeepPays')
  const purgeSub = await mkSub('PurgePays')
  const allPays = await api.request('/api/payments')
  assert.ok(allPays.some(p => p.subscription_id === keepSub.id))
  assert.ok(allPays.some(p => p.subscription_id === purgeSub.id))
  await api.request('/api/subscriptions/' + keepSub.id, { method: 'DELETE', body: JSON.stringify({ password: 'local-test-only' }) })
  await api.request('/api/subscriptions/' + purgeSub.id, { method: 'DELETE', body: JSON.stringify({ password: 'local-test-only', purge_payments: true }) })
  const paysAfterDel = await api.request('/api/payments')
  // 普通删除（移入回收站）后流水保留且保持关联；全部流水列表输出时脱敏为 null，靠 name_snapshot 识别（支出明细同款口径）
  assert.ok(paysAfterDel.some(p => p.name_snapshot === 'KeepPays'), '普通删除应保留付款流水')
  assert.ok(!paysAfterDel.some(p => p.name_snapshot === 'PurgePays'), 'purge 删除应连同付款流水删除')
  assert.equal((await api.request('/api/subscriptions')).length, 1)
  // 单条付款删除（七期：实际支出明细行删除按钮背后的接口）：带密码可删，删后列表不再包含
  const payCreate = await api.request('/api/payments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription_id: created.id, paid_date: '2026-11-05', amount: 7, currency: 'CNY', type: 'backfill' }),
  })
  assert.ok((await api.request('/api/payments')).some(p => p.id === payCreate.id))
  await api.request('/api/payments/' + payCreate.id, { method: 'DELETE', body: JSON.stringify({ password: 'local-test-only' }) })
  assert.ok(!(await api.request('/api/payments')).some(p => p.id === payCreate.id))
  const preflight = await mf.dispatchFetch(base + '/api/sync/v1/push', {
    method: 'OPTIONS',
    headers: { Origin: 'https://localhost' },
  })
  assert.equal(
    preflight.headers.get('Access-Control-Allow-Origin'),
    'https://localhost',
  )
  const calls = [],
    env = {
      DB: db,
      TOKEN_SECRET: options.bindings.TOKEN_SECRET,
      TELEGRAM_BOT_TOKEN: 'test',
      TELEGRAM_CHAT_ID: 'chat',
      RESEND_API_KEY: 'test',
      EMAIL_FROM: 'sender@example.com',
      EMAIL_TO: 'recipient@example.com',
    }
  let emailFails = true
  const mock = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    if (url.includes('resend') && emailFails) {
      emailFails = false
      return new Response(null, { status: 503 })
    }
    return Response.json({ ok: true })
  }
  const when = Date.parse('2026-12-21T01:00:00Z')
  await assert.rejects(remind(env, when, mock), /email/)
  await db.prepare("UPDATE deliveries SET lease=0 WHERE state='pending'").run()
  await remind(env, when, mock)
  await remind(env, when, mock)
  assert.equal(calls.filter((c) => c.url.includes('telegram')).length, 1)
  assert.equal(calls.filter((c) => c.url.includes('resend')).length, 2)
  assert.match(
    calls.find((c) => c.body.text).body.text,
    /VPS offline.*2026-12-22/,
  )
  const status = await api.request('/api/worker/notifications')
  assert.equal(status.deliveries.length, 2)
  assert.ok(status.deliveries.every(row => row.state === 'sent'))
  const prefs = await api.request('/api/worker/settings')
  const updated = await api.request('/api/worker/settings', {
    method: 'PUT', body: JSON.stringify({ ...prefs, theme: 'forest', locale: 'en', monthly_budget: 500 }),
  })
  assert.equal(updated.monthly_budget, 500)
  assert.equal((await api.request('/api/auth/me')).theme, 'forest')
  await phone.local.sync()
  assert.equal(phone.store.state.user.monthly_budget, 500)
  const log = await api.request('/api/logs')
  assert.ok(log.some(row => row.action === 'subscriptions.update' && row.created_at))
  assert.deepEqual(await api.request('/api/logs?after=' + log.at(-1).id), [])
  for (const path of ['/api/worker/settings', '/api/worker/notifications', '/api/logs'])
    assert.equal((await mf.dispatchFetch(base + path)).status, 401)

  const call=(path,method,body)=>api.request(path,{method,body:body===undefined?undefined:JSON.stringify(body)})
  const exported=await api.request('/api/backup/export')
  // 备份天然包含回收站内容（2 条软删 + 1 条在用），恢复备份时回收站随之回来
  assert.equal(exported.subscriptions.length,3)
  assert.equal(exported.subscriptions.filter(s=>!s.deleted_at).length,1)
  assert.equal((await call('/api/backup/import','POST',{data:exported})).imported,0)
  const notifications=await api.request('/api/notifications/logs')
  assert.equal(notifications[0].days_before,'1')
  assert.ok(notifications[0].sent_at)
  const cfg=Object.fromEntries('telegram feishu qq bark email pushplus serverchan wecom dingtalk discord slack ntfy gotify webhook'.split(' ').map(k=>[k,{enabled:false}]))
  cfg.telegram={enabled:true,bot_token:'mock-secret-for-config',chat_id:'id'}
  await call('/api/notifications/config','PUT',{config:cfg})
  assert.deepEqual((await api.request('/api/notifications/config')).config,cfg)
  assert.ok(!(await db.prepare('SELECT channels FROM profile').first()).channels.includes(cfg.telegram.bot_token))
  const verifyBot = () => api.request('/api/notifications/telegram/me')
  assert.equal((await verifyBot()).result.username, 'example_bot')
  const sent = await call('/api/notifications/test', 'POST', { channel: 'telegram', config: cfg.telegram })
  assert.equal(sent.result.message_id, 1)
  redirectTelegram = true
  await assert.rejects(verifyBot, /302/)
  assert.deepEqual(telegramRequests, [
    '/botmock-secret-for-config/getMe',
    '/botmock-secret-for-config/sendMessage',
    '/botmock-secret-for-config/getMe',
  ])
  await call('/api/me','PATCH',{notify_settings:{quiet_start:'22:00',quiet_end:'06:00',digest_enabled:true,digest_weekday:1}})
  const cal=await api.request('/api/calendar/token')
  assert.match(await (await mf.dispatchFetch(base+cal.path)).text(),/BEGIN:VEVENT/)
  await api.request('/api/calendar/token?reset=true')
  assert.equal((await mf.dispatchFetch(base+cal.path)).status,404)
  await call('/api/me/account','PATCH',{username:'changed',email:'me@example.com'})
  assert.equal((await api.request('/api/auth/me')).username,'changed')
  const pat=await call('/api/me/tokens','POST',{name:'read test'})
  const asToken=(path)=>mf.dispatchFetch(base+path,{headers:{Authorization:'Bearer '+pat.token}})
  assert.equal((await asToken('/api/subscriptions')).status,200)
  assert.equal((await asToken('/api/me/tokens')).status,401)
  await call('/api/me/tokens/'+(await api.request('/api/me/tokens'))[0].id,'DELETE')
  assert.equal((await asToken('/api/subscriptions')).status,401)
  const secret=await call('/api/me/2fa/setup','POST',{password:'local-test-only'})
  assert.match(secret.secret,/^[A-Z2-7]{32}$/)
  const bits=Array.from(secret.secret,ch=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5,'0')).join('')
  const raw=Uint8Array.from(bits.match(/.{8}/g),b=>parseInt(b,2))
  const k=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-1'},false,['sign'])
  const ctr=new DataView(new ArrayBuffer(8))
  ctr.setBigUint64(0,BigInt(Math.floor(Date.now()/30000)))
  const signed=new Uint8Array(await crypto.subtle.sign('HMAC',k,ctr))
  const code=String((new DataView(signed.buffer).getUint32(signed[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
  const session=await call('/api/me/2fa/enable','POST',{password:'local-test-only',code})
  const login=(password,otp='')=>mf.dispatchFetch(base+'/api/auth/login',{method:'POST',body:new URLSearchParams({username:'changed',password,otp})})
  assert.equal((await login('local-test-only')).status,401)
  assert.equal((await login('local-test-only',code)).status,200)
  const changed=await mf.dispatchFetch(base+'/api/me/password',{method:'POST',headers:{Authorization:'Bearer '+session.access_token},body:JSON.stringify({old_password:'local-test-only',new_password:'another-local-password'})})
  assert.equal(changed.status,200)
  assert.equal((await login('another-local-password',code)).status,200)

  // Existing installations may already have sent a digest before the user
  // enables the due-day reminder on another subscription.
  const day = '2026-11-21'
  const scanTime = Date.parse(day + 'T14:00:00Z')
  const subscription = (name, due, days) => JSON.stringify({
    name, next_renewal_date: due, remind_days_before: days, billing_type: 'recurring', is_active: true,
  })
  const saveSub = (id, version, data) => db.prepare(
    "INSERT INTO changes(id,kind,version,data) VALUES (?,'subscriptions',?,?)",
  ).bind(id, version, data).run()
  await saveSub('prime', 1, subscription('Prime Video', '2026-11-26', '5'))
  await saveSub('viu', 1, subscription('Viu', day, '7,6,5,4,3,2,1'))
  await db.prepare("INSERT INTO deliveries(day,channel,state,lease,body) VALUES (?,'telegram-0','sent',0,?)")
    .bind(day, 'EasySub 续费提醒 · ' + day + '\nPrime Video · 2026-11-26 · 还有 5 天').run()
  const delivered = []
  const capture = async (url, init) => {
    delivered.push(JSON.parse(init.body).text)
    return Response.json({ ok: true })
  }
  await remind(env, scanTime, capture)
  assert.deepEqual(delivered, [])
  await saveSub('viu', 2, subscription('Viu', day, '7,6,5,4,3,2,1,0'))
  await Promise.all([remind(env, scanTime, capture), remind(env, scanTime, capture)])
  await remind(env, scanTime, capture)
  assert.deepEqual(delivered, ['EasySub 续费提醒 · ' + day + '\nViu · 2026-11-21 · 今天到期'])

})

test('digest: weekly fires on its weekday with a 7-day window; biweekly fires every other week with a 14-day window', async (t) => {
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions({
    modules: true,
    script: 'export default {}',
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
  }))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(sql.split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)))
  }
  const env = { DB: db, TOKEN_SECRET: 'test', TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_CHAT_ID: 'chat' }
  const sent = []
  const capture = async (url, init) => { sent.push(JSON.parse(init.body).text); return Response.json({ ok: true }) }
  let version = 1
  const setPrefs = (notify) => db.prepare(
    "INSERT INTO changes(id,kind,version,data) VALUES ('7edab08c-c509-402c-9a6e-2cc40b09ca2a','preferences',?,?)",
  ).bind(++version, JSON.stringify({ base_currency: 'CNY', monthly_budget: null, category_order: [], notify_settings: notify })).run()
  const saveSub = (id, due) => db.prepare(
    "INSERT INTO changes(id,kind,version,data) VALUES (?,'subscriptions',1,?)",
  ).bind(id, JSON.stringify({ name: id, next_renewal_date: due, remind_days_before: '', billing_type: 'recurring', is_active: true })).run()
  await saveSub('a', '2026-12-12')
  await saveSub('b', '2026-12-19')
  await saveSub('c', '2026-12-26')
  // Sundays 09:00 CST; digest_weekday 6 = Sunday.
  const sunday = (day) => Date.parse(day + 'T01:00:00Z')
  await setPrefs({ digest_enabled: true, digest_weekday: 6 })
  await remind(env, sunday('2026-12-06'), capture)
  assert.deepEqual(sent, ['EasySub 续费提醒 · 2026-12-06\n每周汇总 · 未来七天有 1 项到期'])
  await setPrefs({ digest_enabled: true, digest_weekday: 6, digest_frequency: 'biweekly' })
  await remind(env, sunday('2026-12-13'), capture)
  assert.deepEqual(sent.slice(1), ['EasySub 续费提醒 · 2026-12-13\n每两周汇总 · 未来14天有 2 项到期'])
  await remind(env, sunday('2026-12-20'), capture)
  assert.equal(sent.length, 2, 'biweekly digest skips the off week')
  await remind(env, sunday('2026-12-27'), capture)
  assert.deepEqual(sent.slice(2), ['EasySub 续费提醒 · 2026-12-27\n每两周汇总 · 未来14天有 0 项到期'])
  // The fortnight rhythm survives the 53-week year boundary: 2027-01-10 fires.
  await remind(env, sunday('2027-01-10'), capture)
  assert.deepEqual(sent.slice(3), ['EasySub 续费提醒 · 2027-01-10\n每两周汇总 · 未来14天有 0 项到期'])
})

test('desktop read cache invalidates on sync push and appearance change', async (t) => {
  const options = {
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: crypto.randomUUID(),
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(
      sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  const base = 'https://easysub.example'
  const store = createPreviewStore()
  let snapshot
  const transport = (server, tokens) =>
    createTransport(server, tokens, async (url, init) => mf.dispatchFetch(url, init))
  const local = await createLocal(
    store,
    { load: async () => null, save: async () => {} },
    () => {},
    transport,
    { synced: (s) => { snapshot = s } },
  )
  await local.connect(await local.test(base, 'test', 'local-test-only'))
  const api = createTransport(base, snapshot.tokens, (url, init) => mf.dispatchFetch(url, init))

  // 预热缓存：连续读两次，第二次起走缓存（指纹不变）
  assert.deepEqual(await api.request('/api/subscriptions'), [])
  await api.request('/api/dashboard')
  assert.deepEqual(await api.request('/api/subscriptions'), [])

  // 经 sync push 写入新订阅：changes 追加更大 seq，指纹变化，下一次读必须立即反映
  const caps = await api.capabilities()
  const pushed = await api.push({
    epoch: caps.epoch, device_id: 'cache-test',
    operations: [{ op_id: 'cache-new-sub', id: crypto.randomUUID(), kind: 'subscriptions',
      base_version: 0, data: { name: 'CacheProbe', billing_type: 'recurring', cycle: 'month', cycle_count: 1,
        amount: 9, currency: 'CNY', start_date: '2026-11-01', next_renewal_date: '2026-12-01', is_active: true } }],
  })
  assert.equal(pushed.results[0].record.data.name, 'CacheProbe')
  const afterPush = await api.request('/api/subscriptions')
  assert.ok(afterPush.some((s) => s.name === 'CacheProbe'), 'sync push 后订阅列表必须立即包含新订阅')
  assert.equal((await api.request('/api/dashboard')).active_count, 1)

  // PATCH /api/me 只改 desktop_appearance（不动 changes）：appearance 在指纹内，必须立即生效
  await api.request('/api/me', { method: 'PATCH', body: JSON.stringify({ theme: 'ocean' }) })
  assert.equal((await api.request('/api/auth/me')).theme, 'ocean')
})

test('desktop web can create a category via POST /api/categories', async (t) => {
  const options = {
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: 'local-test-secret-local-test-secret-0123456789',
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(
      sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  const base = 'https://easysub.example'
  const login = await mf.dispatchFetch(base + '/api/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'test', password: 'local-test-only' }) })
  assert.equal(login.status, 200)
  const { access_token } = await login.json()
  const headers = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }
  const created = await mf.dispatchFetch(base + '/api/categories', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: '分类1', icon: '📦', color: '#6b7280', sort: 99 }),
  })
  assert.equal(created.status, 200)
  const cat = await created.json()
  assert.equal(cat.name, '分类1')
  assert.ok(Number.isFinite(cat.id))
  const list = await (await mf.dispatchFetch(base + '/api/categories', { headers })).json()
  assert.ok(list.some((c) => c.id === cat.id && c.name === '分类1'))
})

test('desktop web can update a category via PUT /api/categories/:id', async (t) => {
  const options = {
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: 'local-test-secret-local-test-secret-0123456789',
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(
      sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  const base = 'https://easysub.example'
  const login = await mf.dispatchFetch(base + '/api/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'test', password: 'local-test-only' }) })
  assert.equal(login.status, 200)
  const { access_token } = await login.json()
  const headers = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }
  const created = await mf.dispatchFetch(base + '/api/categories', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: '域名 / Domain', icon: '📦', color: '#6b7280', sort: 98 }),
  })
  assert.equal(created.status, 200)
  const cat = await created.json()
  const updated = await mf.dispatchFetch(base + '/api/categories/' + cat.id, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ name: '域名 / Domain', icon: '🔗', color: '#dc2626' }),
  })
  assert.equal(updated.status, 200)
  const after = await updated.json()
  assert.equal(after.icon, '🔗')
  assert.equal(after.color, '#dc2626')
  const list = await (await mf.dispatchFetch(base + '/api/categories', { headers })).json()
  assert.ok(list.some((c) => c.id === cat.id && c.icon === '🔗' && c.color === '#dc2626'))
})

test('desktop web can delete categories via DELETE /api/categories/:id (custom and system)', async (t) => {
  const options = {
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: 'local-test-secret-local-test-secret-0123456789',
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(
      sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  const base = 'https://easysub.example'
  const login = await mf.dispatchFetch(base + '/api/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'test', password: 'local-test-only' }) })
  assert.equal(login.status, 200)
  const { access_token } = await login.json()
  const headers = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }
  const getCats = async () => (await mf.dispatchFetch(base + '/api/categories', { headers })).json()
  const delCat = (id) => mf.dispatchFetch(base + '/api/categories/' + id, { method: 'DELETE', headers, body: JSON.stringify({ password: 'local-test-only' }) })

  // 自建分类：建分类 -> 建订阅引用它 -> 删分类 -> 列表不再含它，且订阅 category_id 变为 null
  const catRes = await mf.dispatchFetch(base + '/api/categories', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: '待删分类', icon: '📦', color: '#6b7280', sort: 98 }),
  })
  assert.equal(catRes.status, 200)
  const cat = await catRes.json()
  const subRes = await mf.dispatchFetch(base + '/api/subscriptions', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: '引用分类的订阅', billing_type: 'recurring', cycle: 'month', cycle_count: 1, amount: 10, currency: 'CNY', start_date: '2026-11-01', next_renewal_date: '2026-12-01', is_active: true, category_id: cat.id }),
  })
  assert.equal(subRes.status, 200)
  const sub = await subRes.json()
  assert.equal(sub.category_id, cat.id)
  assert.equal((await delCat(cat.id)).status, 200)
  assert.ok(!(await getCats()).some((c) => c.id === cat.id), 'deleted custom category must leave the list')
  const after = await (await mf.dispatchFetch(base + '/api/subscriptions/' + sub.id, { headers })).json()
  assert.equal(after.category_id, null, 'deleting a category unlinks referencing subscriptions')

  // 系统自带分类（迁移种子 readonly=1）：桌面通道同样可删（categories 豁免只读守卫，与手机端对齐）
  const sys = (await getCats()).find((c) => c.name === '其它 / Other')
  assert.ok(sys, 'seeded system category present before delete')
  assert.equal((await delCat(sys.id)).status, 200)
  assert.ok(!(await getCats()).some((c) => c.id === sys.id), 'deleted system category must leave the list')
})

test('webdav full backup: configure, manual backup, rotation, scheduled weekly, restore', async (t) => {
  const davStore = new Map()
  const dav = async (request) => {
    const url = new URL(request.url), path = decodeURIComponent(url.pathname)
    if (request.method === 'MKCOL') return new Response(null, { status: 201 })
    if (request.method === 'PUT') { davStore.set(path, await request.text()); return new Response(null, { status: 201 }) }
    if (request.method === 'GET') return davStore.has(path) ? new Response(davStore.get(path)) : new Response(null, { status: 404 })
    if (request.method === 'DELETE') { davStore.delete(path); return new Response(null, { status: 204 }) }
    if (request.method === 'PROPFIND') {
      const items = [...davStore.entries()].filter(([k]) => k.startsWith(path))
        .map(([k, v]) => `<D:response><D:href>${k.split('/').map(encodeURIComponent).join('/')}</D:href><D:propstat><D:prop><D:getcontentlength>${v.length}</D:getcontentlength></D:prop></D:propstat></D:response>`).join('')
      return new Response(`<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${items}</D:multistatus>`, { status: 207, headers: { 'Content-Type': 'application/xml' } })
    }
    return new Response(null, { status: 405 })
  }
  const options = {
    outboundService: dav,
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: { LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } } },
    bindings: { ADMIN_USERNAME: 'test', ADMIN_PASSWORD: 'local-test-only', TOKEN_SECRET: 'local-test-secret-local-test-secret-0123456789' },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql', '0006_webdav_backup.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)))
  }
  const base = 'https://easysub.example'
  const login = await mf.dispatchFetch(base + '/api/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'test', password: 'local-test-only' }) })
  assert.equal(login.status, 200)
  const { access_token } = await login.json()
  const headers = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }
  const call = (path, method = 'GET', body) => mf.dispatchFetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })

  // 配置保存：密码密封存储，明文不落库
  const saved = await call('/api/webdav-backup/config', 'PUT', { url: 'https://dav.test', username: 'u', directory: '/backups', enabled: true, password: 'dav-pass', backup_password: 'backup-pass-123' })
  assert.equal(saved.status, 200)
  const cfgView = await saved.json()
  assert.equal(cfgView.hasPassword, true); assert.equal(cfgView.hasBackupPassword, true); assert.equal(cfgView.complete, true)
  const rawCfg = (await db.prepare('SELECT config FROM webdav_backup WHERE id=1').first()).config
  assert.ok(!rawCfg.includes('dav-pass') && !rawCfg.includes('backup-pass-123'), 'secrets must be sealed in storage')

  assert.equal((await call('/api/webdav-backup/test', 'POST', {})).status, 200)

  const mkSub = async (name) => {
    const r = await call('/api/subscriptions', 'POST', { name, next_renewal_date: '2026-12-22', remind_days_before: '1,0' })
    assert.equal(r.status, 200)
  }
  const subNames = async () => (await (await call('/api/subscriptions')).json()).map((s) => s.name)
  await mkSub('备份前订阅')

  // 手动备份：文件名格式、列表可见、内容是加密信封
  const now = await call('/api/webdav-backup/backup-now', 'POST', {})
  assert.equal(now.status, 200)
  const { file } = await now.json()
  assert.match(file, /^\d{8}-手动备份-\d{4}\.enc$/)
  const envelope = JSON.parse(davStore.get('/backups/' + file))
  assert.equal(envelope.format, 'encrypted-d1-v1'); assert.equal(envelope.meta.type, '手动备份'); assert.equal(envelope.meta.subscriptions, 1)
  // Workers' WebCrypto refuses PBKDF2 above 100,000 iterations (NotSupportedError) but
  // local workerd does not enforce it — pin the envelope so the cap cannot regress.
  assert.equal(envelope.iterations, 100000)
  assert.ok(!JSON.stringify(envelope).includes('备份前订阅'), 'payload must be encrypted, not plaintext')

  // 轮转：预置 20 份同族旧文件后再备份一份，最早的一份被删、总数仍为 20
  for (let i = 0; i < 20; i++) davStore.set(`/backups/202601${String(i + 1).padStart(2, '0')}-手动备份-0000.enc`, '{}')
  await call('/api/webdav-backup/backup-now', 'POST', {})
  const list1 = (await (await call('/api/webdav-backup/list')).json()).files
  assert.equal(list1.filter((f) => f.type === '手动备份').length, 20)
  assert.ok(!davStore.has('/backups/20260101-手动备份-0000.enc'), 'oldest manual backup rotated out')

  // 定时：周一 03:00 CST 触发自动备份且同周不重复；变更备份在序号前进时触发
  const env = { DB: db, TOKEN_SECRET: 'local-test-secret-local-test-secret-0123456789' }
  await mkSub('变更订阅')
  // scheduledBackups runs in this Node process here, so route its fetch to the fake DAV too
  const realFetch = globalThis.fetch
  globalThis.fetch = (url, init) => String(url).startsWith('https://dav.test') ? dav(new Request(url, init)) : realFetch(url, init)
  try {
    await scheduledBackups(env, Date.parse('2026-12-06T19:00:00Z')) // Mon 2026-12-07 03:00 CST
  } finally { globalThis.fetch = realFetch }
  const list2 = (await (await call('/api/webdav-backup/list')).json()).files
  assert.equal(list2.filter((f) => f.type === '自动备份').length, 1)
  globalThis.fetch = (url, init) => String(url).startsWith('https://dav.test') ? dav(new Request(url, init)) : realFetch(url, init)
  try {
    await scheduledBackups(env, Date.parse('2026-12-06T19:15:00Z'))
  } finally { globalThis.fetch = realFetch }
  const list3 = (await (await call('/api/webdav-backup/list')).json()).files
  assert.equal(list3.filter((f) => f.type === '自动备份').length, 1, 'weekly backup fires once per week')

  // 恢复：错误备份密码 422 且数据不变；只凭备份密码即可恢复，回到备份时点并留下恢复前备份
  assert.deepEqual(await subNames(), ['备份前订阅', '变更订阅'])
  const wrongBackupPw = await call('/api/webdav-backup/restore', 'POST', { file, backup_password: 'wrong-pass-999' })
  assert.equal(wrongBackupPw.status, 422)
  assert.deepEqual(await subNames(), ['备份前订阅', '变更订阅'])
  // No login password is asked for a restore (EDDY 2026-12-02): backup password only.
  const restored = await call('/api/webdav-backup/restore', 'POST', { file, backup_password: 'backup-pass-123' })
  assert.equal(restored.status, 200)
  assert.deepEqual(await subNames(), ['备份前订阅'])
  const list4 = (await (await call('/api/webdav-backup/list')).json()).files
  assert.equal(list4.filter((f) => f.type === '恢复前备份').length, 1, 'restore leaves a pre-restore safety backup')
  const cfgAfter = await (await call('/api/webdav-backup/config')).json()
  assert.equal(cfgAfter.hasBackupPassword, true, 'webdav config survives a restore')
  // 备份不带登录账号：信封明文解开后 tables 里没有 profile（账号密码/两步验证/日历令牌）
  const payload = await decryptPayload(envelope, 'backup-pass-123')
  assert.equal(payload.tables.profile, undefined, 'backup carries no profile table')
  assert.ok(Array.isArray(payload.tables.changes))
  // 旧备份里即使有 profile 表，恢复也必须跳过它（否则一行假数据就会写坏账号表）
  const legacyEnvelope = await encryptPayload({ tables: { ...payload.tables, profile: [{ bogus: 1 }] } }, 'backup-pass-123', { type: '手动备份', created_at: '2026-01-01T00:00:00.000Z', epoch: '', seq: 0, subscriptions: 1 })
  davStore.set('/backups/20260101-手动备份-0000.enc', JSON.stringify(legacyEnvelope))
  const legacyRestore = await call('/api/webdav-backup/restore', 'POST', { file: '20260101-手动备份-0000.enc', backup_password: 'backup-pass-123' })
  assert.equal(legacyRestore.status, 200, 'restore ignores a profile table in older backups')
  assert.deepEqual(await subNames(), ['备份前订阅'])
  // 自动备份默认开（EDDY 定）：无 autoV2 标记的旧配置即使存的是 enabled=false 也读作开；
  // 保存过一次（带标记）后以显式选择为准
  const db5 = await mf.getD1Database('DB')
  const storedCfg = JSON.parse((await db5.prepare('SELECT config FROM webdav_backup WHERE id=1').first()).config)
  delete storedCfg.autoV2; storedCfg.enabled = false
  await db5.prepare('UPDATE webdav_backup SET config=? WHERE id=1').bind(JSON.stringify(storedCfg)).run()
  assert.equal((await (await call('/api/webdav-backup/config')).json()).enabled, true, 'legacy config without the marker defaults auto-backup on')
  await call('/api/webdav-backup/config', 'PUT', { url: 'https://dav.example.com', username: 'dav-user', directory: '/backups', enabled: false })
  assert.equal((await (await call('/api/webdav-backup/config')).json()).enabled, false, 'an explicit off is respected once saved')
})

test('desktop category drag order persists via PATCH /api/me (category_order)', async (t) => {
  const options = {
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: 'local-test-secret-local-test-secret-0123456789',
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(
      sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  const base = 'https://easysub.example'
  const login = await mf.dispatchFetch(base + '/api/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'test', password: 'local-test-only' }) })
  assert.equal(login.status, 200)
  const { access_token } = await login.json()
  const headers = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }
  const cats = await (await mf.dispatchFetch(base + '/api/categories', { headers })).json()
  assert.ok(cats.length >= 2, 'seeded categories exist')
  const reversed = cats.map((c) => c.id).reverse()
  // 拖拽保存：前端发来网页编号数组
  const patched = await mf.dispatchFetch(base + '/api/me', { method: 'PATCH', headers, body: JSON.stringify({ category_order: reversed }) })
  assert.equal(patched.status, 200)
  assert.deepEqual((await patched.json()).category_order, reversed, 'PATCH response echoes the saved order')
  // 刷新等价路径：重新读 /api/auth/me，顺序必须原样回来（此前 category_order 被白名单丢弃、且未做 UUID 转换，刷新即还原）
  const me = await (await mf.dispatchFetch(base + '/api/auth/me', { headers })).json()
  assert.deepEqual(me.category_order, reversed, 'category order survives a reload')
  // 落库的偏好记录里必须是同步 UUID（不是网页编号），手机端同步才认
  const prefRow = await db.prepare("SELECT data FROM changes WHERE kind='preferences' ORDER BY version DESC LIMIT 1").first()
  const stored = JSON.parse(prefRow.data).category_order
  assert.equal(stored.length, reversed.length)
  assert.ok(stored.every((id) => typeof id === 'string' && id.includes('-')), 'stored category_order holds UUIDs')
  // 分类内卡片顺序：reorder 写 sort，刷新后保持
  const mk = async (name) => (await (await mf.dispatchFetch(base + '/api/subscriptions', { method: 'POST', headers, body: JSON.stringify({ name, amount: 10, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, category_id: cats[0].id, start_date: '2026-01-01', next_renewal_date: '2027-01-01' }) })).json())
  const s1 = await mk('排序甲'), s2 = await mk('排序乙')
  assert.ok(s1.id && s2.id, 'subscriptions created')
  const re = await mf.dispatchFetch(base + '/api/subscriptions/reorder', { method: 'POST', headers, body: JSON.stringify({ ordered_ids: [s2.id, s1.id] }) })
  assert.equal(re.status, 200)
  const subs = await (await mf.dispatchFetch(base + '/api/subscriptions', { headers })).json()
  const pair = subs.filter((s) => s.id === s1.id || s.id === s2.id).sort((a, b) => a.sort - b.sort).map((s) => s.id)
  assert.deepEqual(pair, [s2.id, s1.id], 'card order within a category survives a reload')
})

test('desktop recycle bin: soft delete, restore, permanent delete with password', async (t) => {
  const options = {
    modules: true,
    script: (await build({ entryPoints: ['worker.js'], bundle: true, write: false, format: 'esm', target: 'es2022' })).outputFiles[0].text,
    compatibilityDate: '2026-06-01',
    d1Databases: ['DB'],
    ratelimits: {
      LOGIN_LIMIT: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
    },
    bindings: {
      ADMIN_USERNAME: 'test',
      ADMIN_PASSWORD: 'local-test-only',
      TOKEN_SECRET: 'local-test-secret-0123456789abcdef',
    },
  }
  const mf = new runtime.Miniflare(runtime.convertV4MiniflareOptions(options))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const path of ['0001_sync.sql', '0002_defaults.sql', '0003_desktop_admin.sql', '0004_settings.sql', '0005_delivery_item_keys.sql']) {
    const sql = await readFile('migrations/' + path, 'utf8')
    await db.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)))
  }
  const base = 'https://easysub.example'
  const login = await mf.dispatchFetch(base + '/api/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'test', password: 'local-test-only' }) })
  assert.equal(login.status, 200)
  const { access_token } = await login.json()
  const headers = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }
  const subRes = await mf.dispatchFetch(base + '/api/subscriptions', {
    method: 'POST', headers,
    body: JSON.stringify({ name: '回收站测试订阅', billing_type: 'recurring', cycle: 'month', cycle_count: 1, amount: 10, currency: 'CNY', start_date: '2026-11-01', next_renewal_date: '2026-12-01', is_active: true }),
  })
  assert.equal(subRes.status, 200)
  const sub = await subRes.json()
  const list = async (qs = '') => (await (await mf.dispatchFetch(base + '/api/subscriptions' + qs, { headers })).json())
  const detail = (id) => mf.dispatchFetch(base + '/api/subscriptions/' + id, { headers })

  // 删除（密码）= 移入回收站：列表消失、回收站可见、详情可读且带 deleted_at
  const del = await mf.dispatchFetch(base + '/api/subscriptions/' + sub.id, { method: 'DELETE', headers, body: JSON.stringify({ password: 'local-test-only' }) })
  assert.equal(del.status, 200)
  assert.ok(!(await list()).some((s) => s.id === sub.id), 'trashed subscription leaves the normal list')
  const trash = await list('?trash=only')
  assert.ok(trash.some((s) => s.id === sub.id && s.deleted_at), 'trash list holds the soft-deleted subscription')
  assert.ok((await (await detail(sub.id)).json()).deleted_at, 'detail still readable in trash mode')

  // 恢复（POST，无需密码）：回到普通列表。真实前端发的是无 body 的 POST，服务器必须按空对象处理（曾因此 500）
  const restore = await mf.dispatchFetch(base + '/api/subscriptions/' + sub.id + '/restore', { method: 'POST', headers })
  assert.equal(restore.status, 200)
  assert.ok((await list()).some((s) => s.id === sub.id), 'restored subscription returns to the list')
  assert.equal((await (await detail(sub.id)).json()).deleted_at, null)

  // 再删 + 彻底删除：无密码 403，带密码 200，之后详情 404、回收站清空
  await mf.dispatchFetch(base + '/api/subscriptions/' + sub.id, { method: 'DELETE', headers, body: JSON.stringify({ password: 'local-test-only' }) })
  const noPwd = await mf.dispatchFetch(base + '/api/subscriptions/' + sub.id + '/permanent', { method: 'DELETE', headers, body: JSON.stringify({}) })
  assert.equal(noPwd.status, 403, 'permanent delete requires the password')
  const purge = await mf.dispatchFetch(base + '/api/subscriptions/' + sub.id + '/permanent', { method: 'DELETE', headers, body: JSON.stringify({ password: 'local-test-only' }) })
  assert.equal(purge.status, 200)
  assert.equal((await detail(sub.id)).status, 404, 'permanently deleted subscription is gone')
  assert.ok(!(await list('?trash=only')).some((s) => s.id === sub.id), 'trash is empty after permanent delete')
})
