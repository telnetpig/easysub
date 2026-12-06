import { addCycle, subCycle, todayYMD } from '../billing-date.js'
export { addCycle } from '../billing-date.js'
import { codedError } from '../errors.js'
// 核心记录（Subscription / Payment / StoreState 等）的字段字典见 ../types.js，改字段先改那里
// Isolated, in-memory design preview. Never connects to the production API.
import seed from './seed.json' with { type: 'json' }
import cachedIcons from './cached-icons.json' with { type: 'json' }

const copy = x => JSON.parse(JSON.stringify(x))
const isoToday = todayYMD
const round = x => Math.round(x * 100) / 100
const csvCell = x => /[",\r\n]/.test(String(x ?? '')) ? `"${String(x).replaceAll('"', '""')}"` : String(x ?? '')
const csv = rows => '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')
function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false
  text = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++ } else quoted = !quoted }
    else if (ch === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (quoted) throw codedError('CSV_UNCLOSED_QUOTE')
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const headers = rows.shift() || []
  if (!headers.includes('name')) throw codedError('CSV_MISSING_NAME_COLUMN')
  return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] || ''])))
}


/**
 * @param {Partial<import('../types.js').Subscription>} s
 * @returns {import('../types.js').Subscription}
 */
function normalize(s, today, opts = {}) {
  const out = { name: '', amount: 0, premium_amount: 0, remaining_value: null, currency: 'CNY', billing_type: 'recurring', cycle: 'year', cycle_count: 1,
    plan: null, icon: null, url: null, notes: null, remark: null, ipv4: null, ipv6: null,
    category_id: null, payment_method_id: null, bundle_id: null, start_date: today, end_date: null,
    billing_anchor_day: null, next_renewal_date: today, last_renewed_at: null, trial_end: null, cancel_by: null,
    card_last4: '', card_expiry: '', family_members: [], remind_days_before: '7,6,5,4,3,2,1,0,-1,-2,-3',
    is_active: true, auto_renew: false, show_in_calendar: true, sort: 0, created_at: new Date().toISOString(),
    archived: false, archived_at: null, archived_via: null, auto_archived_for: null, deleted_at: null, ...s }
  if (typeof out.name !== 'string' || !out.name.trim()) throw codedError('NAME_REQUIRED')
  if (!Number.isFinite(Number(out.amount)) || Number(out.amount) < 0) throw codedError('AMOUNT_MUST_BE_NON_NEGATIVE')
  if (!['recurring', 'one_time'].includes(out.billing_type) || !['day', 'week', 'month', 'year'].includes(out.cycle)) throw codedError('BILLING_CYCLE_INVALID')
  if (!Number.isInteger(Number(out.cycle_count)) || out.cycle_count < 1) throw codedError('CYCLE_COUNT_INVALID')
  out.amount = Number(out.amount); out.cycle_count = Number(out.cycle_count)
  out.premium_amount = Number(out.premium_amount ?? 0)
  if (!Number.isFinite(out.premium_amount)) throw codedError('PREMIUM_INVALID')
  // 溢价币种与订阅币种解耦（电话卡案例：溢价付人民币、订阅美元计价）；缺省跟随订阅币种
  out.premium_currency = typeof out.premium_currency === 'string' && out.premium_currency ? out.premium_currency : out.currency
  if (out.remaining_value != null) {
    out.remaining_value = Number(out.remaining_value)
    if (!Number.isFinite(out.remaining_value) || out.remaining_value < 0) throw codedError('REMAINING_VALUE_INVALID')
  }
  // 剩余价值币种同样与订阅币种解耦（余额型/异币种实付：剩余按实付币种记账）；缺省跟随订阅币种
  out.remaining_currency = typeof out.remaining_currency === 'string' && out.remaining_currency ? out.remaining_currency : out.currency
  if (out.billing_type === 'one_time') { out.premium_amount = 0; out.remaining_value = null; out.premium_currency = out.currency; out.remaining_currency = out.currency }
  // 不做「溢价 + 剩余 ≥ 0」合计把关：合计是否合理由录入者把关（EDDY 2026-12-05 拍板，合计校验整体删除）；
  // 跨币种更不能按基准币合计卡：溢价是历史时点的差额、折算用的是录入时汇率，跨年波动会误杀真实录入
  if (out.family_members == null) out.family_members = []
  if (!Array.isArray(out.family_members)) throw codedError('FAMILY_MEMBERS_FORMAT')
  out.archived = !!out.archived
  if (![null, 'auto', 'manual'].includes(out.archived_via ?? null)) throw codedError('ARCHIVED_VIA_INVALID')
  for (const k of ['start_date', 'end_date', 'next_renewal_date', 'trial_end', 'cancel_by', 'last_renewed_at', 'archived_at', 'deleted_at']) {
    if (out[k] && (!/^\d{4}-\d{2}-\d{2}$/.test(out[k]) || Number.isNaN(Date.parse(out[k])) || new Date(out[k]).toISOString().slice(0, 10) !== out[k])) throw codedError('DATE_FORMAT_INVALID')
  }
  if (out.card_last4 && !/^\d{4}$/.test(out.card_last4)) throw codedError('CARD_LAST4_INVALID')
  if (out.card_expiry && !/^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/.test(out.card_expiry)) throw codedError('CARD_EXPIRY_INVALID')
  if (out.billing_type === 'one_time') { out.next_renewal_date = null; out.auto_renew = false }
  if (!['month', 'year'].includes(out.cycle)) out.billing_anchor_day = null
  else if (!Object.hasOwn(s, 'billing_anchor_day') || s.billing_anchor_day === '') out.billing_anchor_day = Number((s.next_renewal_date || out.start_date).slice(8))
  else if (out.billing_anchor_day != null) {
    out.billing_anchor_day = Number(out.billing_anchor_day)
    if (!Number.isInteger(out.billing_anchor_day) || out.billing_anchor_day < 1 || out.billing_anchor_day > 31) throw codedError('ANCHOR_DAY_INVALID')
  }
  // 下次续费日期改为手动填写，不再从开始日期自动推导（开始日期 = 支付实际发生日期，收购场景下并非周期起点）。
  // 仅 CSV 批量导入允许缺失（导入后为待补全状态，编辑保存时仍会强制要求填写）。
  delete out.__allow_missing_renewal
  if (out.billing_type === 'recurring' && !out.next_renewal_date && !opts.allowMissingRenewal) throw codedError('RENEWAL_DATE_REQUIRED')
  return out
}

export function createPreviewStore(fixedDay = null) {
  const currentDay = () => fixedDay ?? isoToday()
  const today = currentDay()
  let next = 1000
  let state = {
    user: { id: 1, username: '本地用户', email: '', is_admin: false, locale: 'zh', theme: 'light', base_currency: 'CNY', monthly_budget: 600, category_order: [], notify_settings: { quiet_start: '22:00', quiet_end: '08:00', digest_enabled: false, digest_weekday: 0 }, totp_enabled: false },
    categories: seed.CATEGORIES.map(([name, icon, color], i) => ({ id: i + 1, name, icon, color, sort: i, is_system: true })),
    payment_methods: seed.PAYMENT_METHODS.map(([name, icon], i) => ({ id: i + 1, name, icon, is_system: true })),
    currencies: seed.CURRENCIES.map(([code, name, symbol]) => ({ code, name, symbol, is_custom: false })),
    rates: { CNY: 1, USD: 1 / 7.2, EUR: 1 / 7.8, HKD: 1 / .92 }, rates_updated_at: null,
    bundles: [{ id: 1, name: '家庭娱乐', note: '家庭共享订阅' }], config: copy(seed.notify), logs: [], notifications: [], subscriptions: [], payments: []
  }
  const demos = [['Netflix', 98, 1, 'month', 2, '🎬'], ['ChatGPT Plus', 20, 2, 'month', 16, '🤖'], ['iCloud+', 21, 8, 'month', 5, '☁️'], ['Spotify', 38, 7, 'month', 11, '🎵'], ['SIM 保号', 10, 5, 'month', -2, '📱'], ['买断软件', 199, 6, 'year', 0, '🧩']]
  state.subscriptions = demos.map(([name, amount, cat, cycle, days, icon], i) => { const nr = addDays(today, days); return normalize({ id: i + 1, name, amount, category_id: cat, cycle, icon, currency: name === 'ChatGPT Plus' ? 'USD' : 'CNY', start_date: subCycle(nr, cycle, 1), last_renewed_at: i === 5 ? null : today, next_renewal_date: nr, billing_type: i === 5 ? 'one_time' : 'recurring', remark: name === 'SIM 保号' ? '过期演示：请处理续费' : '设计预览数据', notes: '详细笔记与简短备注独立保存。', payment_method_id: 1, bundle_id: i === 0 ? 1 : null, family_members: i === 0 ? ['家人'] : [], trial_end: i === 1 ? addDays(today, 3) : null }, today) })
  for (const sub of state.subscriptions) {
    const service = seed.catalog.find(s => s.name === sub.name || sub.name.startsWith(s.name))
    if (service && cachedIcons.includes(service.slug)) sub.icon = `/preview-icons/${service.slug}.png`
  }
  function log(action, detail) { state.logs.push({ id: next++, action, detail, user: '本地用户', level: 'info', created_at: new Date().toISOString() }); if (state.logs.length > 100) state.logs.splice(0, state.logs.length - 100) }
  function converted(s) {
    const from = state.rates[s.currency], to = state.rates[state.user.base_currency]
    return from && to ? round(s.amount / from * to) : null
  }
  const out = s => ({ ...copy(s), amount_in_base: converted(s) })
  function convertAmount(amount, currency) {
    const from = state.rates[currency], to = state.rates[state.user.base_currency]
    return from && to ? round(amount / from * to) : null
  }
  // 首期金额 = 溢价 + 剩余价值（剩余价值为空表示官方正价购买，取续费金额）；买断即金额本身
  const firstCycleAmount = s => s.billing_type === 'one_time' ? s.amount : round((Number(s.premium_amount) || 0) + (s.remaining_value ?? s.amount))
  // 首期流水的派生规格：由订阅的首付相关字段唯一决定，新建生成与编辑同步共用同一口径
  function initialPaymentSpecs(item) {
    if (item.billing_type === 'one_time') return [{ amount: item.amount, currency: item.currency, type: 'one_time', group_id: null }]
    // 剩余价值的生效值与生效币种：留空 = 官方正价，取续费金额、按订阅币种记（所选剩余币种不生效）；
    // 填了才按 remaining_currency 记（缺省跟随订阅币种）
    const remAmount = item.remaining_value ?? item.amount
    const remCurrency = item.remaining_value != null ? (item.remaining_currency || item.currency) : item.currency
    const premCurrency = item.premium_currency || item.currency
    // 溢价 > 0 恒拆；溢价 < 0 时与剩余币种不同才拆：两笔绑定行各记各的币种与入账快照；
    // 跨币种负溢价 = 折价买入（如 40 元买下剩余价值 10 美元的域名），溢价行以负数入账、在支出合计里抵扣
    if (item.premium_amount > 0 || (item.premium_amount < 0 && premCurrency !== remCurrency)) {
      const g = `init-${item.id}`
      return [
        { amount: item.premium_amount, currency: premCurrency, type: 'premium', group_id: g },
        { amount: remAmount, currency: remCurrency, type: 'remaining', group_id: g },
      ]
    }
    // 无溢价（或与剩余同币种的折价净额，合计可为负、不做校验）：一笔「全部金额」，按剩余币种记
    return [{ amount: round((Number(item.premium_amount) || 0) + remAmount), currency: remCurrency, type: 'initial', group_id: null }]
  }
  function writeInitialPayments(item) {
    for (const spec of initialPaymentSpecs(item)) addPayment(item, { paid_date: item.start_date, ...spec })
  }
  // 编辑同步首付流水：首付相关字段变了、且现有首付流水仍是新建时生成的原样（没被手动删改过）时，按新值
  // 重新生成——纠正误填的币种/金额时账面自动跟上；用户手动删过、补过的流水一律不碰（流水为源不变）。
  // 原样比对不比币种：币种填错正是靠编辑纠正的情形，流水币种与字段不一致不能当作「手动改过」的证据
  // （v1 比币种把已分叉的记录永久锁死，EDDY 两次踩中，2026-12-05 改）；金额/类型/日期/绑定组才是原样证据
  const FIRST_PAY_FIELDS = ['amount', 'currency', 'premium_amount', 'premium_currency', 'remaining_value', 'remaining_currency', 'start_date', 'billing_type']
  function syncInitialPayments(before, after) {
    // 币种字段比对须套缺省：存量记录可能没有 premium_currency / remaining_currency（字段上线前创建），
    // 缺省即订阅币种——不能把「字段从无到有、值仍是缺省」误判为改动而重写流水、刷新冻结的 amount_in_base 快照
    const fieldVal = (rec, k) => (k === 'premium_currency' || k === 'remaining_currency') ? (rec[k] || rec.currency) : rec[k]
    if (!FIRST_PAY_FIELDS.some(k => !Object.is(fieldVal(before, k), fieldVal(after, k)))) return
    if (before.last_renewed_at) return // 已续费过：首期已成历史，改首付字段是面向未来的调整，不回写首期流水（按期摊定稿 2026-12-05）
    if (after.end_date && after.start_date > after.end_date) return // 新行会撞 PAID_DATE_AFTER_END 时不硬来，保留旧行
    const specs = initialPaymentSpecs(before)
    const rows = state.payments.filter(p => p.subscription_id === after.id && !p.deleted_at && ['initial', 'premium', 'remaining', 'one_time'].includes(p.type))
    if (!rows.length || rows.length !== specs.length) return
    // 绑定组只验「成对同组」：组号不必等于当前订阅的 init-<id>——数据清空后从备份恢复/导入可能给
    // 订阅换了新编号而流水组号不变，等值比对会把自愈永久锁死（2026-12-06 T-Mobile 溢价币种改不动）；
    // 类型/金额/日期/行数照旧严验，手动删改过的流水仍不会被重写
    const groupOk = specs.length > 1
      ? rows.every(r => r.group_id && r.group_id === rows[0].group_id)
      : !rows[0].group_id
    const pristine = groupOk && specs.every(spec => rows.some(r => r.type === spec.type && r.amount === round(spec.amount) && r.paid_date === before.start_date))
    if (!pristine) return
    state.payments = state.payments.filter(p => !rows.includes(p))
    writeInitialPayments(after)
  }
  /** @returns {import('../types.js').Payment} */
  function addPayment(s, { paid_date, amount, currency, type, note = null, operation_id = null, group_id = null }) {
    if (type !== 'legacy' && s.end_date && paid_date > s.end_date) throw codedError('PAID_DATE_AFTER_END')
    const row = { id: next++, subscription_id: s.id, name_snapshot: s.name, plan_snapshot: s.plan || null, paid_date, amount: round(amount), currency, amount_in_base: convertAmount(amount, currency), type, operation_id, note, group_id, created_at: new Date().toISOString(), deleted_at: null }
    state.payments.push(row)
    return row
  }
  // 存量播种（方案 A）：每个订阅至多两行 legacy——开始日期的首付行 + 最后续费行；靠订阅上的
  // ledger_seeded 标记保证只播一次，用户删掉播种行也不会被重新播回。
  function seedLegacy() {
    for (const s of state.subscriptions) {
      if (s.ledger_seeded || s.deleted_at) continue
      s.ledger_seeded = true
      if (!state.payments.some(p => p.operation_id === `legacy-initial-${s.id}`))
        addPayment(s, { paid_date: s.start_date, amount: firstCycleAmount(s), currency: s.currency, type: 'legacy', operation_id: `legacy-initial-${s.id}` })
      if (s.last_renewed_at && s.last_renewed_at !== s.start_date && !state.payments.some(p => p.operation_id === `legacy-renew-${s.id}`))
        addPayment(s, { paid_date: s.last_renewed_at, amount: s.amount, currency: s.currency, type: 'legacy', operation_id: `legacy-renew-${s.id}` })
    }
  }
  // 加 n 个自然月，月末钳制（如 1-31 + 1 月 = 2-28，3-31 + 1 月 = 4-30）
  function addMonthsClamped(day, n) {
    const [y, m, d] = day.split('-').map(Number)
    const total = m - 1 + n, ny = y + Math.floor(total / 12), nm = total % 12 + 1
    const nd = Math.min(d, new Date(Date.UTC(ny, nm, 0)).getUTCDate())
    return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
  }
  // 自动归档：周期订阅过期满一个自然月（续费日 + 1 个自然月，次日起）自动归档；买断与无续费
  // 日期者永不触发，已停用者同样适用；现金流水不动。与播种同触发点、同落盘方式。
  // archived_at 取“应归档日”（阈值次日），是续费日期的纯函数：桌面端 GET 不落盘时每次重建
  // 都得到同一日期，横幅已读水位因此稳定。auto_archived_for 记触发时的续费日期：手动取消
  // 归档后日期不变不再重复触发；续费使日期变化后，未来再过期超月重新适用。
  function autoArchive() {
    const today = currentDay()
    for (const s of state.subscriptions) {
      if (s.archived || s.deleted_at || s.billing_type !== 'recurring' || !s.next_renewal_date) continue
      if (s.auto_archived_for === s.next_renewal_date) continue
      const threshold = addMonthsClamped(s.next_renewal_date, 1)
      if (today > threshold) {
        s.archived = true; s.archived_via = 'auto'; s.archived_at = addDays(threshold, 1); s.auto_archived_for = s.next_renewal_date
      }
    }
  }
  // 自动归档横幅数据：已读水位（偏好 archive_notice_dismissed_at，全端同步）之后的自动归档项
  function archiveNotice() {
    const dismissed = state.user.archive_notice_dismissed_at || ''
    return state.subscriptions.filter(s => s.archived && !s.deleted_at && s.archived_via === 'auto' && (s.archived_at || '') > dismissed)
      .map(s => ({ id: s.id, name: s.name, archived_at: s.archived_at }))
  }
  // 彻底删除（回收站到期或手动彻删共用）：带 deleted_at 的流水一并硬删，其余流水变孤儿行保留
  function hardDelete(s) {
    state.payments = state.payments.filter(p => !(p.subscription_id === s.id && p.deleted_at))
    for (const p of state.payments) if (p.subscription_id === s.id) p.subscription_id = null
    state.subscriptions = state.subscriptions.filter(x => x.id !== s.id)
    state.notifications = state.notifications.filter(x => x.subscription_id !== s.id)
  }
  // 回收站满 30 天自动彻底删除（懒执行，与自动归档同触发点；系统执行既定规则，不再验证）
  function autoPurgeTrash() {
    const today = currentDay()
    for (const s of [...state.subscriptions]) if (s.deleted_at && dayDiff(s.deleted_at, today) >= 30) { hardDelete(s); log('subscription.purge', `「${s.name}」回收站满 30 天自动彻底删除`) }
  }
  // 现金口径：按付款日期归属年月汇总已付金额（回款为负数行，自然冲减）；不按订阅是否生效过滤
  function cashSpend(prefix) {
    return round(state.payments.filter(p => !p.deleted_at && p.paid_date.startsWith(prefix)).reduce((a, p) => a + (p.amount_in_base ?? 0), 0))
  }
  const catName = s => state.categories.find(c => c.id === s.category_id)?.name || '未分类 / Uncategorized'
  // 导出行序与管理页显示顺序一致（useSubscriptionList.rebuild 同口径）：按保存的分类顺序分组，
  // 未保存的分类按分类 sort、未分类置底；组内按订阅 sort、id
  function displayOrdered(list) {
    const byCat = new Map()
    for (const s of list) { const k = s.category_id == null ? 'none' : String(s.category_id); if (!byCat.has(k)) byCat.set(k, []); byCat.get(k).push(s) }
    for (const items of byCat.values()) items.sort((a, b) => (a.sort - b.sort) || (a.id - b.id))
    const present = new Set(byCat.keys())
    const keys = []
    for (const k of (state.user?.category_order || []).map(String)) if (present.has(k)) { keys.push(k); present.delete(k) }
    const rest = [...present].filter(k => k !== 'none').sort((a, b) => {
      const ca = state.categories.find(c => String(c.id) === a), cb = state.categories.find(c => String(c.id) === b)
      return ((ca?.sort ?? 999) - (cb?.sort ?? 999)) || (Number(a) - Number(b))
    })
    keys.push(...rest)
    if (present.has('none')) keys.push('none')
    return keys.flatMap(k => byCat.get(k))
  }
  // 两个日期之间的跨度（月）：月/年按自然月算（整月 + 零头天数按零头所在月折算），日/周按
  // 旧公式的换算常数折算——跨度恰为一个周期时结果与旧公式严丝合缝，普通订阅平摊不变
  function spanMonths(t0, t1, cycle) {
    const days = dayDiff(t0, t1)
    if (cycle === 'day') return days / 30
    if (cycle === 'week') return days * 12 / 364
    let m = (Number(t1.slice(0, 4)) - Number(t0.slice(0, 4))) * 12 + (Number(t1.slice(5, 7)) - Number(t0.slice(5, 7)))
    let anchor = addMonthsClamped(t0, m)
    if (anchor > t1) { m -= 1; anchor = addMonthsClamped(t0, m) }
    if (anchor === t1) return m
    const dim = new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0)).getUTCDate()
    return m + dayDiff(anchor, t1) / dim
  }
  // 按期摊（EDDY 2026-12-05 定稿）：平摊 = 当前期实付 ÷ 当前期时长，每笔钱只摊在它买下的
  // 那段时间里。当前期：未续费过 = [开始日期, 下次续费日]；续费过 = 以下次续费日回退一个
  // 周期为起。实付本金：首期组（initial/premium/remaining 或 legacy 首付行），续费后取最近
  // 一笔续费行（renewal 或 legacy 续费行）；再加当期窗口内的补计、减当期窗口内的回款。
  // 推导不出（无流水、跨度异常、本金行无基准币快照）返回 null，外层退回原公式兜底
  function termMonthly(s) {
    if (!s.start_date || !s.next_renewal_date) return null
    const t1 = s.next_renewal_date
    const renewed = !!s.last_renewed_at
    const t0 = renewed ? subCycle(t1, s.cycle, s.cycle_count, s.billing_anchor_day) : s.start_date
    if (dayDiff(t0, t1) <= 0) return null
    const rows = state.payments.filter(p => p.subscription_id === s.id && !p.deleted_at)
    let principal = null
    if (renewed) {
      const list = rows.filter(p => p.type === 'renewal' || (p.type === 'legacy' && p.operation_id === `legacy-renew-${s.id}`))
      if (list.length) principal = list[list.length - 1].amount_in_base
    } else {
      const first = rows.filter(p => ['initial', 'premium', 'remaining'].includes(p.type) || (p.type === 'legacy' && p.operation_id === `legacy-initial-${s.id}`))
      if (first.length && first.every(p => p.amount_in_base != null)) principal = first.reduce((a, p) => a + p.amount_in_base, 0)
    }
    let extra = 0, hasExtra = false
    for (const p of rows) if ((p.type === 'backfill' || p.type === 'refund') && p.paid_date >= t0 && p.paid_date < t1 && p.amount_in_base != null) { extra += p.amount_in_base; hasExtra = true }
    if (principal == null) { if (!hasExtra || extra <= 0) return null; principal = 0 }
    return Math.max(0, principal + extra) / spanMonths(t0, t1, s.cycle)
  }
  const monthly = s => { const amount = converted(s); if (amount == null) return null; return termMonthly(s) ?? amount * ({ day: 30, week: 52 / 12, month: 1, year: 1 / 12 }[s.cycle]) / s.cycle_count }
  function insights() {
    const map = new Map()
    state.subscriptions.filter(s => s.is_active && !s.archived && !s.deleted_at && s.billing_type === 'recurring').forEach(s => map.set(catName(s), (map.get(catName(s)) || 0) + (monthly(s) || 0)))
    const total = [...map.values()].reduce((a, n) => a + n, 0)
    const unconverted = state.subscriptions.filter(s => s.is_active && !s.archived && !s.deleted_at && s.billing_type === 'recurring' && converted(s) == null).length
    return { base_currency: state.user.base_currency, monthly_total: unconverted ? null : round(total), unconverted_count: unconverted, breakdown: [...map].map(([category, value]) => ({ category, monthly: round(value), percent: total ? round(value / total * 100) : 0 })).sort((a, b) => b.monthly - a.monthly) }
  }
  const backup = () => copy({ app: 'EasySub', export_version: 2, exported_at: new Date().toISOString(), user: { ...state.user, notify_config: state.config }, ...Object.fromEntries(['subscriptions', 'categories', 'payment_methods', 'currencies', 'bundles', 'rates', 'rates_updated_at', 'notifications', 'payments'].map(k => [k, state[k]])) })
  function restore(data, replace = false) {
    const today = currentDay()
    if (!data || !Array.isArray(data.subscriptions)) throw codedError('BACKUP_NO_SUBSCRIPTIONS')
    const candidate = copy(state)
    if (replace) { candidate.subscriptions = []; candidate.notifications = [] }
    const maps = {}
    for (const key of ['categories', 'payment_methods', 'bundles']) {
      maps[key] = new Map()
      if (data[key] != null && !Array.isArray(data[key])) throw codedError('BACKUP_RELATED_FORMAT')
      for (const entity of data[key] || []) {
        if (!entity?.name || typeof entity.name !== 'string') throw codedError('BACKUP_ENTITY_NAME_REQUIRED')
        let target = candidate[key].find(e => e.name === entity.name)
        if (!target) { target = { ...copy(entity), id: next++, is_system: false }; candidate[key].push(target) }
        else if (replace) Object.assign(target, { ...copy(entity), id: target.id })
        maps[key].set(entity.id, target.id)
      }
    }
    for (const c of data.currencies || []) if (!candidate.currencies.some(e => e.code === c.code)) {
      candidate.currencies.push({ ...copy(c), is_custom: c.is_custom ?? !seed.CURRENCIES.some(([code]) => code === c.code) })
    }
    let skipped = 0
    const subscriptionIds = new Map()
    for (const source of data.subscriptions) {
      const s = normalize(source, today)
      for (const [field, key] of [['category_id', 'categories'], ['payment_method_id', 'payment_methods'], ['bundle_id', 'bundles']]) s[field] = maps[key].get(source[field]) ?? null
      const match = replace ? null : candidate.subscriptions.find(e => e.name === s.name && e.amount === s.amount && e.currency === s.currency && e.next_renewal_date === s.next_renewal_date)
      if (match) { subscriptionIds.set(source.id, match.id); skipped++; continue }
      const id = next++
      subscriptionIds.set(source.id, id)
      candidate.subscriptions.push({ ...s, id })
    }
    candidate.payments = replace ? [] : candidate.payments || []
    // 流水判重（两层）：有 operation_id 的按它判；没有的（多数界面新建流水）按
    // 「订阅+日期+金额+币种+类型」指纹判。本地已有的跳过，避免追加恢复把同一笔款
    // 重复计入；本地真缺的（如别处补计的一笔）照常导入，并挂到映射后的订阅
    // （新导入的订阅，或判重命中的现有订阅）
    const existingOps = new Set(candidate.payments.map(p => p.operation_id).filter(Boolean))
    const printOf = (subId, p) => `${subId ?? 'null'}|${p.paid_date}|${p.amount}|${p.currency}|${p.type}`
    const existingPrints = new Set(candidate.payments.map(p => printOf(p.subscription_id, p)))
    for (const p of data.payments || []) {
      const subId = subscriptionIds.get(p.subscription_id) ?? p.subscription_id ?? null
      if (p.operation_id && existingOps.has(p.operation_id)) continue
      if (existingPrints.has(printOf(subId, p))) continue
      if (p.operation_id) existingOps.add(p.operation_id)
      existingPrints.add(printOf(subId, p))
      candidate.payments.push({ ...copy(p), id: next++, subscription_id: subId })
    }
    for (const s of candidate.subscriptions) if (candidate.payments.some(p => p.subscription_id === s.id)) s.ledger_seeded = true
    if (replace && data.user) {
      for (const k of ['locale', 'theme', 'base_currency', 'monthly_budget', 'notify_settings']) if (data.user[k] !== undefined) candidate.user[k] = copy(data.user[k])
      candidate.user.category_order = (data.user.category_order || []).map(id => maps.categories.get(id)).filter(Boolean)
    }
    if (data.user?.notify_config) candidate.config = { ...candidate.config, ...copy(data.user.notify_config) }
    if (data.rates) candidate.rates = { ...candidate.rates, ...copy(data.rates) }
    candidate.rates_updated_at = data.rates_updated_at || candidate.rates_updated_at
    if (replace) {
      candidate.logs = copy(data.logs || []).map(l => ({ ...l, id: next++ })).slice(-100)
      candidate.notifications = copy(data.notifications || []).filter(l => subscriptionIds.has(l.subscription_id)).map(l => ({ ...l, id: next++, subscription_id: subscriptionIds.get(l.subscription_id) }))
    }
    state = candidate; log('backup.import', '恢复预览数据（未写入正式应用）')
    return { ok: true, imported: data.subscriptions.length - skipped, skipped }
  }
  async function request(method, path, body = {}, params = {}) {
    const today = currentDay()
    method = method.toLowerCase(); path = path.split('?')[0]
    // 播种与自动归档只在读取支出/仪表盘的入口触发，避免在订阅列表等无关请求里改动订阅记录（会污染同步队列）
    if (path === '/api/dashboard' || path.startsWith('/api/reports/') || path === '/api/payments') { seedLegacy(); autoArchive(); autoPurgeTrash() }
    if (path === '/api/auth/me') return copy(state.user)
    if (path === '/api/me' && method === 'patch') { Object.assign(state.user, body); log('preferences.update', '更新偏好'); return copy(state.user) }
    if (path === '/api/icons/library') return seed.catalog.map(s => ({ ...s, icon: cachedIcons.includes(s.slug) ? `/preview-icons/${s.slug}.png` : 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#e3f3ec"/><text x="32" y="43" text-anchor="middle" fill="#12805c" font-size="36" font-family="sans-serif">${s.name.slice(0,1).replace(/[<>&]/g,'')}</text></svg>`) }))
    if (path === '/api/notifications/config') {
      if (method === 'put') { state.config = copy(body.config); log('notifications.config', '保存渠道配置（未记录密钥内容）') }
      return { config: copy(state.config), channels: Object.keys(seed.notify) }
    }
    if (path === '/api/notifications/logs') return copy(state.notifications).reverse()
    if (path === '/api/notifications/run-scan') {
      const items = state.subscriptions.filter(s => s.is_active && !s.archived && !s.deleted_at && s.next_renewal_date && (s.remind_days_before || '').split(',').map(Number).includes(dayDiff(today, s.next_renewal_date)))
      for (const s of items) if (!state.notifications.some(n => n.subscription_id === s.id && n.sent_at.startsWith(today))) state.notifications.push({ id: next++, subscription_id: s.id, channel: 'preview', status: 'failed', days_before: dayDiff(today, s.next_renewal_date), sent_at: today + 'T09:00:00', message: `${s.name}：交互预览，不发送系统或外部通知` })
      return { sent: 0, failed: items.length }
    }
    if (path.startsWith('/api/notifications/')) throw codedError('PREVIEW_NOTIFICATIONS_UNSUPPORTED')
    if (path === '/api/logs') return copy(state.logs.filter(l => !params.after || l.id > params.after)).slice(-(params.limit || 100))
    if (path === '/api/archive-notice') return { items: archiveNotice(), dismissed_at: state.user.archive_notice_dismissed_at || null }
    if (path === '/api/currencies/rate-table') return { base: state.user.base_currency, updated_at: state.rates_updated_at, items: state.currencies.filter(c => c.code !== state.user.base_currency).map(c => ({ ...c, per_unit_in_base: state.rates[c.code] && state.rates[state.user.base_currency] ? round(state.rates[state.user.base_currency] / state.rates[c.code]) : '未缓存' })) }
    if (path === '/api/currencies/rates/refresh' && method === 'post') {
      let x
      try { const r = await fetch('https://open.er-api.com/v6/latest/CNY', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('rates http ' + r.status); x = await r.json() } catch { throw codedError('RATES_REFRESH_FAILED') }
      if (x.result !== 'success' || x.rates?.CNY !== 1) throw codedError('RATES_REFRESH_FAILED')
      Object.assign(state.rates, x.rates)
      state.rates_updated_at = x.time_last_update_unix ? new Date(x.time_last_update_unix * 1000).toISOString() : new Date().toISOString()
      log('rates.refresh', '联网刷新汇率')
      return { ok: true, updated_at: state.rates_updated_at }
    }
    if (path.startsWith('/api/currencies/rates/')) throw codedError('PREVIEW_RATES_UNSUPPORTED')
    if (path === '/api/subscriptions/reorder') { body.ordered_ids.forEach((id, sort) => { const s = state.subscriptions.find(s => s.id === id); if (s) s.sort = sort }); return { ok: true } }
    if (path === '/api/subscriptions/export.csv') return csv([['name', 'plan', 'category', 'amount', 'currency', 'billing_type', 'cycle', 'cycle_count', 'start_date', 'next_renewal_date', 'remark', 'url', 'remind_days_before', 'billing_anchor_day', 'icon'], ...displayOrdered(state.subscriptions.filter(s => !s.deleted_at)).map(s => [s.name, s.plan, s.category_id == null ? '' : catName(s), s.amount, s.currency, s.billing_type, s.cycle, s.cycle_count, s.start_date, s.next_renewal_date, s.remark, s.url, s.remind_days_before, s.billing_anchor_day, s.icon])])
    if (path === '/api/subscriptions/import-csv') {
      const before = copy(state)
      try {
        const rows = parseCsv(body.content)
        let imported = 0, skipped = 0
        for (const row of rows) {
          // 旧版导出把无分类写成显示名「未分类 / Uncategorized」，导入时按空处理，避免建出假分类
          const categoryName = row.category && row.category !== '未分类 / Uncategorized' ? row.category : ''
          const amount = round(Number(row.amount || 0))
          const renewal = row.next_renewal_date || null
          // 四项相同（名称+金额+币种+下次续费日期）判重：与 JSON 追加恢复同一口径，回收站中的不算
          if (state.subscriptions.some(s => !s.deleted_at && s.name === row.name && s.amount === amount && s.currency === row.currency && (s.next_renewal_date || null) === renewal)) { skipped++; continue }
          const cat = categoryName ? await request('post', '/api/categories', { name: categoryName }) : null
          await request('post', '/api/subscriptions', { ...row, category: categoryName, category_id: cat?.id || null, amount, cycle_count: Number(row.cycle_count || 1), start_date: row.start_date || today, next_renewal_date: renewal, __allow_missing_renewal: !row.next_renewal_date })
          imported++
        }
        return { ok: true, imported, skipped }
      } catch (e) { state = before; throw e }
    }
    const payMatch = path.match(/^\/api\/payments(?:\/(\d+))?$/)
    if (payMatch) {
      const pid = Number(payMatch[1]); const row = state.payments.find(p => p.id === pid)
      if (!pid && method === 'get') {
        if (params.subscription_id != null) {
          const forSub = state.subscriptions.find(x => x.id === Number(params.subscription_id))
          if (!forSub) return []
          return copy(state.payments.filter(p => p.subscription_id === forSub.id && (!params.year || p.paid_date.startsWith(String(params.year)))).sort((a, b) => b.paid_date.localeCompare(a.paid_date) || b.id - a.id))
        }
        return copy(state.payments
          .filter(p => !p.deleted_at && (!params.year || p.paid_date.startsWith(String(params.year))))
          .map(p => (p.subscription_id != null && state.subscriptions.find(x => x.id === p.subscription_id)?.deleted_at) ? { ...p, subscription_id: null } : p)
          .sort((a, b) => b.paid_date.localeCompare(a.paid_date) || b.id - a.id))
      }
      if (!pid && method === 'post') {
        const s = state.subscriptions.find(x => x.id === Number(body.subscription_id))
        if (!s) throw codedError('SUBSCRIPTION_NOT_FOUND')
        if (s.deleted_at) throw codedError('SUBSCRIPTION_IN_TRASH')
        const type = body.type || 'backfill'
        if (!['backfill', 'refund'].includes(type)) throw codedError('PAYMENT_TYPE_INVALID')
        if (!/^\d{4}-\d{2}-\d{2}$/.test(body.paid_date || '') || Number.isNaN(Date.parse(body.paid_date))) throw codedError('PAID_DATE_INVALID')
        let amount = Number(body.amount)
        if (!Number.isFinite(amount) || amount === 0) throw codedError('AMOUNT_INVALID')
        if (type === 'refund') amount = -Math.abs(amount)
        const created = addPayment(s, { paid_date: body.paid_date, amount, currency: body.currency || s.currency, type, note: body.note || null })
        log('payment.create', `${type === 'refund' ? '回款' : '补计'}「${s.name}」${created.amount} ${created.currency}`)
        return copy(created)
      }
      if (!row) throw codedError('PAYMENT_NOT_FOUND')
      if (method === 'put') {
        const s = state.subscriptions.find(x => x.id === row.subscription_id)
        if (body.paid_date !== undefined) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(body.paid_date) || Number.isNaN(Date.parse(body.paid_date))) throw codedError('PAID_DATE_INVALID')
          if (s && s.end_date && body.paid_date > s.end_date) throw codedError('PAID_DATE_AFTER_END')
          row.paid_date = body.paid_date
        }
        if (body.amount !== undefined) {
          let amount = Number(body.amount)
          if (!Number.isFinite(amount) || amount === 0) throw codedError('AMOUNT_INVALID')
          if (row.type === 'refund') amount = -Math.abs(amount)
          row.amount = round(amount)
        }
        if (body.note !== undefined) row.note = body.note || null
        row.amount_in_base = convertAmount(row.amount, row.currency)
        return copy(row)
      }
      if (method === 'delete') { state.payments = state.payments.filter(p => p.id !== pid); log('payment.delete', `删除付款记录「${row.name_snapshot}」${row.paid_date}`); return { ok: true } }
      return copy(row)
    }
    const subMatch = path.match(/^\/api\/subscriptions(?:\/(\d+))?(\/renew|\/restore|\/permanent)?$/)
    if (subMatch) {
      const id = Number(subMatch[1]); const s = state.subscriptions.find(s => s.id === id)
      if (!id && method === 'get') {
        if (params.trash === 'only') { autoPurgeTrash(); return state.subscriptions.filter(s => !!s.deleted_at).sort((a, b) => (b.deleted_at || '').localeCompare(a.deleted_at || '')).map(out) }
        return state.subscriptions.filter(s => !s.deleted_at && (params.archived === 'only' ? !!s.archived : (params.include_archived === true || params.include_archived === 'true') ? true : !s.archived) && (params.active == null || s.is_active === params.active) && (!params.billing_type || s.billing_type === params.billing_type)).sort((a, b) => a.sort - b.sort || (a.next_renewal_date || '9999').localeCompare(b.next_renewal_date || '9999')).map(out)
      }
      if (!id && method === 'post') { const item = normalize({ ...body, id: next++ }, today, { allowMissingRenewal: body.__allow_missing_renewal === true }); item.ledger_seeded = true; state.subscriptions.push(item)
        writeInitialPayments(item)
        log('subscription.create', `新增「${item.name}」`); return out(item) }
      if (!s) throw codedError('SUBSCRIPTION_NOT_FOUND')
      if (subMatch[2] === '/restore') {
        if (s.deleted_at) { s.deleted_at = null; for (const p of state.payments) if (p.subscription_id === id) p.deleted_at = null; log('subscription.restore', `恢复「${s.name}」`) }
        return out(s)
      }
      if (subMatch[2] === '/permanent') {
        if (method !== 'delete') throw codedError('PREVIEW_OPERATION_UNSUPPORTED', { method, path })
        const trashedPays = state.payments.filter(p => p.subscription_id === id && p.deleted_at).length
        hardDelete(s)
        log('subscription.delete', `彻底删除「${s.name}」${trashedPays ? `，并删除付款记录 ${trashedPays} 条` : ''}`)
        return { ok: true }
      }
      if (subMatch[2]) {
        if (s.deleted_at) throw codedError('SUBSCRIPTION_IN_TRASH')
        if (s.billing_type === 'one_time') throw codedError('ONE_TIME_NO_RENEWAL')
        // 续费即恢复：已归档订阅被续费时自动取消归档（新周期已付款，不再是闲置订阅）
        if (s.archived) { s.archived = false; s.archived_at = null; s.archived_via = null }
        if (body.mode !== 'due') s.billing_anchor_day = ['month', 'year'].includes(s.cycle) ? Number(today.slice(8)) : null
        s.next_renewal_date = addCycle(body.mode === 'due' ? s.next_renewal_date || today : today, s.cycle, s.cycle_count, s.billing_anchor_day)
        if (body.mode !== 'due') s.start_date = today
        s.last_renewed_at = today; addPayment(s, { paid_date: today, amount: s.amount, currency: s.currency, type: 'renewal' }); log('subscription.renew', `续费「${s.name}」，${body.mode === 'due' ? '原到期日' : '今天'}起算`); return out(s)
      }
      if (method === 'put') { if (s.deleted_at) throw codedError('SUBSCRIPTION_IN_TRASH'); const anchor = body.next_renewal_date !== undefined && body.next_renewal_date !== s.next_renewal_date ? Number((body.next_renewal_date || today).slice(8)) : s.billing_anchor_day; const before = { ...s }; Object.assign(s, normalize({ ...s, ...body, billing_anchor_day: anchor, id: s.id }, today)); syncInitialPayments(before, s); log('subscription.update', `编辑「${s.name}」`); return out(s) }
      if (method === 'delete') {
        // 删除 = 移入回收站（软删）：打 deleted_at 标记，30 天内可恢复，满 30 天自动彻底删除
        if (s.deleted_at) throw codedError('SUBSCRIPTION_IN_TRASH')
        s.deleted_at = today
        // purge_payments：勾选时流水随订阅一起进回收站（恢复时一起回来，彻删时一并硬删）；不勾则流水保持关联、现金照计
        let trashed = 0
        if (body.purge_payments) for (const p of state.payments) if (p.subscription_id === id && !p.deleted_at) { p.deleted_at = today; trashed++ }
        log('subscription.trash', `删除「${s.name}」移入回收站${trashed ? `，并带付款记录 ${trashed} 条` : ''}`); return { ok: true }
      }
      return out(s)
    }
    const entityMatch = path.match(/^\/api\/(categories|payment-methods|bundles|currencies)(?:\/([^/]+))?$/)
    if (entityMatch) {
      const key = entityMatch[1].replace('-', '_'), id = entityMatch[2], list = state[key]
      const identity = key === 'currencies' ? 'code' : 'id'
      const item = list.find(x => String(x[identity]) === id)
      if (method === 'get') return copy(list)
      if (method === 'post') {
        if (!body.name?.trim()) throw codedError('NAME_REQUIRED')
        const existing = list.find(x => key === 'currencies' ? x.code === body.code?.toUpperCase() : x.name === body.name)
        if (existing) {
          if (key === 'currencies' && Number(body.rate_to_base) > 0) state.rates[existing.code] = Number(body.rate_to_base)
          return copy(existing)
        }
        const obj = { ...copy(body), is_system: false, is_custom: true, ...(key === 'currencies' ? { code: String(body.code || '').toUpperCase() } : { id: next++ }) }
        if (key === 'currencies') { if (!/^[A-Z0-9]{2,8}$/.test(obj.code) || !(body.rate_to_base > 0)) throw codedError('CURRENCY_CODE_OR_RATE_INVALID'); state.rates[obj.code] = Number(body.rate_to_base) }
        list.push(obj); log('entity.create', `新增${body.name}`); return copy(obj)
      }
      if (!item) throw codedError('ITEM_NOT_FOUND')
      if (method === 'put') { Object.assign(item, body, { [identity]: item[identity] }); return copy(item) }
      if (key === 'currencies' && (state.user.base_currency === id || state.subscriptions.some(s => s.currency === id))) throw codedError('CURRENCY_IN_USE')
      state[key] = list.filter(x => x !== item)
      const field = { categories: 'category_id', payment_methods: 'payment_method_id', bundles: 'bundle_id' }[key]
      if (field) state.subscriptions.forEach(s => { if (String(s[field]) === id) s[field] = null })
      log('entity.delete', `删除${item.name}并解除关联`); return { ok: true }
    }
    const active = state.subscriptions.filter(s => s.is_active && !s.archived && !s.deleted_at), recurring = active.filter(s => s.billing_type === 'recurring')
    const upcoming = recurring.filter(s => s.next_renewal_date && dayDiff(today, s.next_renewal_date) >= 0 && dayDiff(today, s.next_renewal_date) <= Number(params.days || 30)).sort((a, b) => a.next_renewal_date.localeCompare(b.next_renewal_date))
    // 仪表盘本月/本年支出为现金口径（流水汇总）；monthly_cost 保留平摊口径供预算使用
    if (path === '/api/dashboard') return { base_currency: state.user.base_currency, month_spend: cashSpend(today.slice(0, 7)), year_spend: cashSpend(today.slice(0, 4)), monthly_cost: insights().monthly_total, active_count: active.length, monthly_budget: state.user.monthly_budget, auto_archived: archiveNotice(), upcoming: upcoming.slice(0, 8).map(out), recent: [...active].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8).map(out) }
    if (path === '/api/reports/insights') return insights()
    if (path === '/api/reports/ranking') return [...recurring].sort((a, b) => monthly(b) - monthly(a)).map(s => ({ ...out(s), amount_in_base: round(monthly(s) || 0) }))
    if (path === '/api/reports/one-time') return state.subscriptions.filter(s => !s.archived && !s.deleted_at && s.billing_type === 'one_time').map(out)
    if (path === '/api/reports/upcoming') return upcoming.map(out)
    if (path === '/api/reports/expired') return state.subscriptions.filter(s => !s.archived && !s.deleted_at && s.billing_type === 'recurring' && s.next_renewal_date < today).map(out)
    if (path === '/api/reports/recent-payments') return { base_currency: state.user.base_currency, items: state.payments.filter(p => !p.deleted_at).map(p => { const found = state.subscriptions.find(x => x.id === p.subscription_id); const s = found && !found.deleted_at ? found : null; return { id: p.id, subscription_id: s ? p.subscription_id : null, name: p.name_snapshot, plan: p.plan_snapshot || (s ? s.plan : null), category: s ? catName(s) : '—', date: p.paid_date, amount: p.amount, currency: p.currency, amount_in_base: p.amount_in_base, type: p.type, icon: s?.icon || null } }).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id) }
    if (path === '/api/reports/category-detail') {
      const group = type => [...new Set(active.filter(s => s.billing_type === type).map(catName))].map(category => {
        const items = active.filter(s => s.billing_type === type && catName(s) === category)
        return { category, count: items.length, [type === 'recurring' ? 'monthly' : 'total']: round(items.reduce((a, s) => a + (type === 'recurring' ? monthly(s) || 0 : converted(s) || 0), 0)) }
      })
      const recurring = group('recurring'), one_time = group('one_time')
      return { recurring, one_time, recurring_monthly_total: insights().monthly_total, one_time_total: round(one_time.reduce((a, s) => a + s.total, 0)) }
    }
    if (path === '/api/reports/export.csv') return csv([['name', 'currency', 'amount', 'monthly_in_base', 'yearly_in_base'], ...displayOrdered(state.subscriptions.filter(s => !s.archived && !s.deleted_at)).map(s => [s.name, s.currency, s.amount, s.billing_type === 'recurring' ? round(monthly(s) || 0) : 0, s.billing_type === 'recurring' ? round((monthly(s) || 0) * 12) : 0])])
    throw codedError('PREVIEW_OPERATION_UNSUPPORTED', { method, path })
  }
  log('preview.start', '打开完整功能预览；刷新重置，不连接正式 API')
  function loadState(value) {
    state = copy(value)
    if (!Array.isArray(state.payments)) state.payments = []
    for (const currency of state.currencies) currency.is_custom ??= !seed.CURRENCIES.some(([code]) => code === currency.code)
    next = Math.max(1000, ...['subscriptions', 'categories', 'payment_methods', 'bundles', 'logs', 'notifications', 'payments'].flatMap(k => (state[k] || []).map(r => Number(r.id) + 1)))
  }
  return { get state() { return state }, request, backup, restore, loadState }
}

function addDays(day, n) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
function dayDiff(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) }
// 备份加解密已抽到两端共用模块（统一格式 encrypted-v2，兼容旧格式解密）；此处转出保持既有 import 路径
export { encryptBackup, decryptBackup } from '../backup-crypto.js'
