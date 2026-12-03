<template>
  <div class="rep-page">
    <div class="page-head">
      <div>
        <h1>{{ t('reports.title') }}</h1>
      </div>
      <button class="btn ghost" type="button" @click="exportCsv">
        <span class="ico" v-html="icon('download')"></span>{{ t('reports.exportCsv') }}
      </button>
    </div>

    <div class="tabs-scroll">
      <div class="seg" role="tablist">
        <button v-for="tab in tabs" :key="tab" type="button" role="tab" :aria-selected="active === tab"
                :class="{ on: active === tab }" @click="active = tab">
          {{ t('reports.' + tab) }}
        </button>
      </div>
    </div>

    <div v-if="loading" class="card empty" role="status" aria-busy="true">
      <div>{{ t('common.loading') }}</div>
    </div>

    <!-- 总览（图表） -->
    <div v-else-if="active === 'overview'">
      <div class="card stats">
        <div class="stat">
          <div class="stat-l">{{ t('reports.monthlyTotal') }}</div>
          <button class="stat-v stat-btn num" type="button" :aria-expanded="drill === 'monthly'" :class="{ on: drill === 'monthly' }" @click="toggleDrill('monthly')"><span class="stat-val"><small>{{ cur }}</small> {{ (insights.monthly_total || 0).toFixed(2) }}</span><span class="stat-caret" :class="{ open: drill === 'monthly' }">▾</span></button>
        </div>
        <div class="stat">
          <div class="stat-l">{{ t('reports.yearlyTotal') }}</div>
          <button class="stat-v stat-btn num" type="button" :aria-expanded="drill === 'yearly'" :class="{ on: drill === 'yearly' }" @click="toggleDrill('yearly')"><span class="stat-val"><small>{{ cur }}</small> {{ ((insights.monthly_total || 0) * 12).toFixed(2) }}</span><span class="stat-caret" :class="{ open: drill === 'yearly' }">▾</span></button>
        </div>
        <div class="stat">
          <div class="stat-l">{{ t('reports.recurringSubs') }}</div>
          <button class="stat-v stat-btn num" type="button" :aria-expanded="drill === 'recurring'" :class="{ on: drill === 'recurring' }" @click="toggleDrill('recurring')"><span class="stat-val">{{ recurringCount }}</span><span class="stat-caret" :class="{ open: drill === 'recurring' }">▾</span></button>
        </div>
        <div class="stat">
          <div class="stat-l">{{ t('reports.permanentTotal') }}</div>
          <button class="stat-v stat-btn num" type="button" :aria-expanded="drill === 'onetime'" :class="{ on: drill === 'onetime' }" @click="toggleDrill('onetime')"><span class="stat-val"><small>{{ cur }}</small> {{ (detail.one_time_total || 0).toFixed(2) }}</span><span class="stat-caret" :class="{ open: drill === 'onetime' }">▾</span></button>
        </div>
      </div>

      <!-- 统计明细面板：点上方金额展开对应订阅列表（推开下方内容，不遮挡），再点收起 -->
      <div v-if="drill" class="card drill">
        <div class="drill-head">
          <span class="drill-sum num">{{ t('reports.drillCount', { n: drillRows.length }) }} · {{ drillLabel }} {{ cur }} {{ drillTotal }}</span>
          <button class="btn ghost sm" type="button" @click="drill = null">{{ t('reports.collapse') }}</button>
        </div>
        <div class="ledger">
          <RouterLink v-for="s in drillRows" :key="s.id" class="lr-row row-link" :to="'/subscriptions/' + s.id">
            <SubIcon :icon="s.icon" :name="s.name" :size="32" />
            <div class="lr-main">
              <div class="lr-name">{{ s.name }}<span v-if="s.plan" class="lr-plan"> · {{ s.plan }}</span></div>
              <div class="lr-sub">{{ catName(s.category_id) }}<template v-if="drill === 'onetime' && s.currency !== cur"> · {{ Number(s.amount).toFixed(2) }} {{ s.currency }}</template></div>
              <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
            </div>
            <div v-if="drill === 'onetime'" class="lr-side">
              <div class="lr-amt num">{{ cur }} {{ (s.amount_in_base || 0).toFixed(2) }}</div>
              <div class="lr-date num">{{ s.start_date }}</div>
            </div>
            <div v-else class="lr-amt num">{{ cur }} {{ drillAmt(s).toFixed(2) }}</div>
          </RouterLink>
          <div v-if="!drillRows.length" class="empty sm">{{ t('reports.empty') }}</div>
        </div>
      </div>

      <div class="grid two">
        <div class="card">
          <h3>{{ t('reports.byCategory') }}</h3>
          <div v-if="segments.length" class="donut-wrap">
            <div v-if="!androidPreview || segments.length <= 4" class="donut" :style="donutStyle" role="img" :aria-label="t('reports.byCategory')">
              <div class="donut-hole">
                <div class="dh-v num">{{ (insights.monthly_total || 0).toFixed(0) }}</div>
                <div class="dh-l">{{ cur }} {{ t('reports.donutMonthly') }}</div>
              </div>
            </div>
            <div v-if="!androidPreview || segments.length <= 4" class="legend">
              <div v-for="(b, i) in insights.breakdown" :key="b.category" class="lg">
                <span class="sw" :style="{ background: color(i) }"></span>
                <span class="lg-n">{{ b.category }}</span>
                <span class="lg-p num">{{ b.percent }}%</span>
              </div>
            </div>
            <div v-else class="ranked-categories">
              <div v-for="b in insights.breakdown" :key="b.category"><div class="category-line"><span>{{ b.category }}</span><span class="category-value">{{ cur }} {{ b.monthly.toFixed(2) }} · {{ b.percent }}%</span></div><div class="category-track"><i :style="{ width: barW(b) + '%' }"></i></div></div>
            </div>
          </div>
          <div v-else class="empty">
            <span class="empty-ico" v-html="icon('reports')"></span>
            <div>{{ t('reports.noData') }}</div>
          </div>
        </div>

        <div class="card">
          <h3>{{ t('reports.spendTrend') }}</h3>
          <div v-if="insights.breakdown?.length" class="bars">
            <div v-for="(b, i) in insights.breakdown" :key="b.category" class="bar-row">
              <div class="bar-top">
                <span class="bar-label" :title="b.category"><span class="sw" :style="{ background: color(i) }"></span>{{ b.category }}</span>
                <span class="bar-val num">{{ cur }} {{ b.monthly.toFixed(2) }}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" :style="{ width: barW(b) + '%', background: color(i) }"></div>
              </div>
            </div>
          </div>
          <div v-else class="empty">
            <span class="empty-ico" v-html="icon('reports')"></span>
            <div>{{ t('reports.empty') }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 支出洞察 -->
    <div v-else-if="active === 'insights'">
      <div class="card">
        <h3 class="sh"><span class="ico" v-html="icon('trending')"></span>{{ t('reports.ranking') }}</h3>
        <div class="ledger">
          <div v-for="(s, i) in ranking" :key="s.id" class="lr">
            <RouterLink class="lr-row row-link" :to="'/subscriptions/' + s.id">
              <span class="lr-rank num">{{ i + 1 }}</span>
              <SubIcon :icon="s.icon" :name="s.name" :size="32" />
              <div class="lr-main">
                <div class="lr-name">{{ s.name }}<span v-if="s.plan" class="lr-plan"> · {{ s.plan }}</span></div>
                <div class="lr-sub">{{ catName(s.category_id) }}</div>
                <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
              </div>
              <div class="lr-amt num">
                {{ cur }} {{ (s.amount_in_base || 0).toFixed(2) }}
                <small>{{ t('reports.monthly') }}</small>
              </div>
            </RouterLink>
            <div class="lr-bar"><i :style="{ width: rankW(s) + '%' }"></i></div>
          </div>
          <div v-if="!ranking.length" class="empty sm">{{ t('reports.empty') }}</div>
        </div>
      </div>

      <div class="grid two">
        <div class="card">
          <h3 class="sh"><span class="ico" v-html="icon('clock')"></span>{{ t('reports.upcoming') }}</h3>
          <div class="ledger">
            <RouterLink v-for="s in upcoming" :key="s.id" class="lr-row row-link" :to="'/subscriptions/' + s.id">
              <SubIcon :icon="s.icon" :name="s.name" :size="32" />
              <div class="lr-main">
                <div class="lr-name">{{ s.name }}</div>
                <div class="lr-sub">{{ s.plan ? s.plan + ' · ' : '' }}{{ catName(s.category_id) }}</div>
                <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
              </div>
              <div class="lr-side">
                <div class="lr-amt num">{{ s.amount.toFixed(2) }} {{ s.currency }}</div>
                <span class="tag num" :class="statusOf(s)">{{ s.next_renewal_date }}</span>
              </div>
            </RouterLink>
            <div v-if="!upcoming.length" class="empty sm">{{ t('reports.empty') }}</div>
          </div>
        </div>
        <div class="card">
          <h3 class="sh"><span class="ico" v-html="icon('alert')"></span>{{ t('reports.expired') }}</h3>
          <div class="ledger">
            <RouterLink v-for="s in expired" :key="s.id" class="lr-row row-link" :to="'/subscriptions/' + s.id">
              <SubIcon :icon="s.icon" :name="s.name" :size="32" />
              <div class="lr-main">
                <div class="lr-name">{{ s.name }}</div>
                <div class="lr-sub">{{ s.plan ? s.plan + ' · ' : '' }}{{ catName(s.category_id) }}</div>
                <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
              </div>
              <div class="lr-side">
                <div class="lr-amt num">{{ s.amount.toFixed(2) }} {{ s.currency }}</div>
                <span class="tag late num">{{ s.next_renewal_date }}</span>
              </div>
            </RouterLink>
            <div v-if="!expired.length" class="empty sm">{{ t('reports.empty') }}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <h3 class="sh"><span class="ico" v-html="icon('package')"></span>{{ t('reports.oneTime') }}</h3>
        <div class="ledger">
          <RouterLink v-for="s in oneTime" :key="s.id" class="lr-row row-link" :to="'/subscriptions/' + s.id">
            <SubIcon :icon="s.icon" :name="s.name" :size="32" />
            <div class="lr-main">
              <div class="lr-name">{{ s.name }}<span v-if="s.plan" class="lr-plan"> · {{ s.plan }}</span></div>
              <div class="lr-sub">{{ catName(s.category_id) }}</div>
              <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
            </div>
            <div class="lr-side">
              <div class="lr-amt num">{{ s.amount.toFixed(2) }} {{ s.currency }}</div>
              <div class="lr-date num" :title="t('sub.startDate')">{{ s.start_date }}</div>
            </div>
          </RouterLink>
          <div v-if="!oneTime.length" class="empty sm">{{ t('reports.empty') }}</div>
        </div>
      </div>
    </div>

    <!-- 分类明细 -->
    <div v-else-if="active === 'categoryDetail'">
      <div class="grid two">
        <div class="card">
          <h3 class="sh split">
            <span class="sh"><span class="ico" v-html="icon('renew')"></span>{{ t('reports.recurringSubs') }}</span>
            <span class="total num">{{ cur }} {{ (detail.recurring_monthly_total || 0).toFixed(2) }} / {{ t('reports.monthlySum') }}</span>
          </h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>{{ t('reports.category') }}</th><th class="r">{{ t('reports.count') }}</th><th class="r">{{ t('reports.monthly') }}</th></tr></thead>
              <tbody>
                <template v-for="r in detail.recurring" :key="r.category">
                  <tr class="cat-row" @click="toggleCat('recurring', r.category)">
                    <td>{{ r.category }}<span class="stat-caret" :class="{ open: expandedCat.recurring === r.category }">▾</span></td><td class="r">{{ r.count }}</td><td class="r">{{ cur }} {{ r.monthly.toFixed(2) }}</td>
                  </tr>
                  <tr v-if="expandedCat.recurring === r.category" class="cat-exp">
                    <td colspan="3">
                      <div class="ledger">
                        <RouterLink v-for="s in catRows('recurring', r.category)" :key="s.id" class="lr-row row-link" :to="'/subscriptions/' + s.id">
                          <SubIcon :icon="s.icon" :name="s.name" :size="32" />
                          <div class="lr-main">
                            <div class="lr-name">{{ s.name }}<span v-if="s.plan" class="lr-plan"> · {{ s.plan }}</span></div>
                            <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
                          </div>
                          <div class="lr-amt num">{{ cur }} {{ (s.amount_in_base || 0).toFixed(2) }}</div>
                        </RouterLink>
                        <div v-if="!catRows('recurring', r.category).length" class="empty sm">{{ t('reports.empty') }}</div>
                      </div>
                    </td>
                  </tr>
                </template>
                <tr v-if="!detail.recurring?.length"><td colspan="3" class="muted">{{ t('reports.empty') }}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <h3 class="sh split">
            <span class="sh"><span class="ico" v-html="icon('package')"></span>{{ t('reports.permanentBuy') }}</span>
            <span class="total num">{{ cur }} {{ (detail.one_time_total || 0).toFixed(2) }}</span>
          </h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>{{ t('reports.category') }}</th><th class="r">{{ t('reports.count') }}</th><th class="r">{{ t('reports.amount') }}</th></tr></thead>
              <tbody>
                <template v-for="r in detail.one_time" :key="r.category">
                  <tr class="cat-row" @click="toggleCat('onetime', r.category)">
                    <td>{{ r.category }}<span class="stat-caret" :class="{ open: expandedCat.onetime === r.category }">▾</span></td><td class="r">{{ r.count }}</td><td class="r">{{ cur }} {{ r.total.toFixed(2) }}</td>
                  </tr>
                  <tr v-if="expandedCat.onetime === r.category" class="cat-exp">
                    <td colspan="3">
                      <div class="ledger">
                        <RouterLink v-for="s in catRows('onetime', r.category)" :key="s.id" class="lr-row row-link" :to="'/subscriptions/' + s.id">
                          <SubIcon :icon="s.icon" :name="s.name" :size="32" />
                          <div class="lr-main">
                            <div class="lr-name">{{ s.name }}<span v-if="s.plan" class="lr-plan"> · {{ s.plan }}</span></div>
                            <div v-if="s.remark" class="lr-remark">{{ s.remark }}</div>
                          </div>
                          <div class="lr-side">
                            <div class="lr-amt num">{{ cur }} {{ (s.amount_in_base || 0).toFixed(2) }}</div>
                            <div class="lr-date num">{{ s.start_date }}</div>
                          </div>
                        </RouterLink>
                        <div v-if="!catRows('onetime', r.category).length" class="empty sm">{{ t('reports.empty') }}</div>
                      </div>
                    </td>
                  </tr>
                </template>
                <tr v-if="!detail.one_time?.length"><td colspan="3" class="muted">{{ t('reports.empty') }}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- 近期付款 -->
    <div v-else class="card">
      <h3 class="sh"><span class="ico" v-html="icon('wallet')"></span>{{ t('reports.recentPayments') }}</h3>
      <div class="ledger">
        <component :is="p.subscription_id ? RouterLink : 'div'" v-for="p in payments" :key="p.id + '-' + p.date" class="lr-row" :class="{ 'row-link': p.subscription_id }" :to="p.subscription_id ? '/subscriptions/' + p.subscription_id : undefined">
          <SubIcon :icon="p.icon" :name="p.name" :size="32" />
          <div class="lr-main">
            <div class="lr-name">{{ p.name }}<span v-if="p.plan" class="lr-plan"> · {{ p.plan }}</span></div>
            <div class="lr-sub">{{ p.category || catName(null) }} · {{ payLabel(p) }}</div>
            <div v-if="p.remark" class="lr-remark">{{ p.remark }}</div>
          </div>
          <div class="lr-side">
            <div class="lr-amt num">{{ p.amount.toFixed(2) }} {{ p.currency }}</div>
            <div class="lr-date num">{{ p.date }}</div>
          </div>
        </component>
        <div v-if="!payments.length" class="empty sm">{{ t('reports.empty') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import { useAuth } from '../stores/auth'
import { icon } from '../icons'
import { statusOf } from '../lifeline'
import SubIcon from '../components/SubIcon.vue'

const { t } = useI18n()
const androidPreview = inject('preview', null)
const auth = useAuth()
const tabs = ['overview', 'insights', 'categoryDetail', 'recentPayments']
const active = ref('overview')
const loading = ref(true)
const cur = auth.user?.base_currency || 'CNY'

const insights = ref({ breakdown: [] })
const detail = ref({ recurring: [], one_time: [] })
const ranking = ref([])
const oneTime = ref([])
const upcoming = ref([])
const expired = ref([])
const payments = ref([])
const cats = ref([])

const payTypeKeys = { initial: 'payInitial', premium: 'payPremium', remaining: 'payRemaining', renewal: 'payRenewal', backfill: 'payBackfill', one_time: 'payOneTime', legacy: 'payLegacy', refund: 'payRefundShort' }
function payLabel(p) {
  if (p.type && payTypeKeys[p.type]) return t('sub.' + payTypeKeys[p.type])
  return p.billing_type === 'recurring' ? t('sub.recurring') : t('sub.oneTime')
}
function catName(id) {
  if (id == null) return t('sub.uncategorized')
  const c = cats.value.find((x) => x.id === id)
  return c ? c.name : t('sub.uncategorized')
}

// 分类配色：刻意避开状态色（绿/琥珀/红），状态色只表示到期状态
const PALETTE = ['#3b6fd8', '#7a5af8', '#0e9aa7', '#c0408f', '#5b6b7f', '#3aa0e0', '#8a6d3b', '#9b7be0']
function color(i) { return PALETTE[i % PALETTE.length] }

const segments = computed(() => (insights.value.breakdown || []).filter((b) => b.percent > 0))
const donutStyle = computed(() => {
  const bd = insights.value.breakdown || []
  if (!bd.length) return { background: 'var(--border)' }
  let acc = 0
  const stops = []
  bd.forEach((b, i) => {
    const start = acc
    acc += b.percent
    stops.push(`${color(i)} ${start}% ${acc}%`)
  })
  if (acc < 100) stops.push(`var(--surface-2) ${acc}% 100%`)
  return { background: `conic-gradient(${stops.join(',')})` }
})
const maxMonthly = computed(() => Math.max(1, ...(insights.value.breakdown || []).map((b) => b.monthly)))
function barW(b) { return Math.round((b.monthly / maxMonthly.value) * 100) }
const maxRank = computed(() => Math.max(0.01, ...ranking.value.map((s) => s.amount_in_base || 0)))
function rankW(s) { return Math.max(1, Math.round(((s.amount_in_base || 0) / maxRank.value) * 100)) }
const recurringCount = computed(() => (detail.value.recurring || []).reduce((a, r) => a + r.count, 0))

// 统计明细面板：monthly/yearly/recurring 共用 ranking（生效未归档周期订阅，自带月平摊、已按金额降序）；
// onetime 用 one-time 列表按生效过滤（与永久购买总额口径一致）、按基准币金额降序。合计直接取被点的统计值，保证与上方数字对账；
// monthly_total 为 null（有未换算币种）时回退为列表行求和。
const drill = ref(null)
let drillDataLoaded = false
async function toggleDrill(kind) {
  drill.value = drill.value === kind ? null : kind
  if (drill.value && !drillDataLoaded) { drillDataLoaded = true; await loadInsights() }
}
const drillRows = computed(() => {
  if (!drill.value) return []
  if (drill.value === 'onetime') return oneTime.value.filter((s) => s.is_active).slice().sort((a, b) => (b.amount_in_base || 0) - (a.amount_in_base || 0))
  return ranking.value
})
function drillAmt(s) { return drill.value === 'yearly' ? (s.amount_in_base || 0) * 12 : (s.amount_in_base || 0) }
const drillLabel = computed(() => t('reports.' + { monthly: 'monthlyTotal', yearly: 'yearlyTotal', recurring: 'monthlyTotal', onetime: 'permanentTotal' }[drill.value] || 'monthlyTotal'))
const drillTotal = computed(() => {
  const rowSum = drillRows.value.reduce((a, s) => a + drillAmt(s), 0)
  if (drill.value === 'onetime') return (detail.value.one_time_total || 0).toFixed(2)
  const m = insights.value.monthly_total
  const base = m == null ? rowSum : (drill.value === 'yearly' ? m * 12 : m)
  return base.toFixed(2)
})

// 分类明细展开：按服务端分组口径（分类名，缺失时固定回退串）把 ranking / one-time 行对回各分类行，
// 保证展开条数与分类行「数量」一致；数据与总览面板共用同一批接口，第一次展开时才加载。
const expandedCat = ref({ recurring: null, onetime: null })
async function toggleCat(type, category) {
  expandedCat.value[type] = expandedCat.value[type] === category ? null : category
  if (expandedCat.value[type] && !drillDataLoaded) { drillDataLoaded = true; await loadInsights() }
}
const serverCatName = (s) => cats.value.find((c) => c.id === s.category_id)?.name || '未分类 / Uncategorized'
function catRows(type, category) {
  const src = type === 'recurring' ? ranking.value : oneTime.value.filter((s) => s.is_active).slice().sort((a, b) => (b.amount_in_base || 0) - (a.amount_in_base || 0))
  return src.filter((s) => serverCatName(s) === category)
}

async function loadOverview() {
  // onCacheRefresh：命中网页缓存时先用缓存渲染，后台刷新出新数据时按接口逐个重新套用
  const [ins, det] = await Promise.all([
    api.get('/api/reports/insights', { onCacheRefresh: (fresh) => { insights.value = fresh } }),
    api.get('/api/reports/category-detail', { onCacheRefresh: (fresh) => { detail.value = fresh } })
  ])
  insights.value = ins.data
  detail.value = det.data
}
async function loadInsights() {
  const [r, o, u, e] = await Promise.all([
    api.get('/api/reports/ranking', { onCacheRefresh: (fresh) => { ranking.value = fresh } }),
    api.get('/api/reports/one-time', { onCacheRefresh: (fresh) => { oneTime.value = fresh } }),
    api.get('/api/reports/upcoming', { onCacheRefresh: (fresh) => { upcoming.value = fresh } }),
    api.get('/api/reports/expired', { onCacheRefresh: (fresh) => { expired.value = fresh } })
  ])
  ranking.value = r.data; oneTime.value = o.data; upcoming.value = u.data; expired.value = e.data
}
async function loadDetail() { detail.value = (await api.get('/api/reports/category-detail', { onCacheRefresh: (fresh) => { detail.value = fresh } })).data }
async function loadPayments() { payments.value = (await api.get('/api/reports/recent-payments', { onCacheRefresh: (fresh) => { payments.value = fresh.items } })).data.items }

async function loadActive() {
  try {
    if (active.value === 'overview') await loadOverview()
    else if (active.value === 'insights') await loadInsights()
    else if (active.value === 'categoryDetail') await loadDetail()
    else await loadPayments()
  } finally { loading.value = false }
}

// 浏览器以 text 取回 CSV 时会吞掉开头的 BOM，拼下载文件时补回，Windows Excel 才能按 UTF-8 打开；已有则不重复加
const csvText = (text) => text.startsWith('\uFEFF') ? text : '\uFEFF' + text
async function exportCsv() {
  try {
    const { data } = await api.get('/api/reports/export.csv', { responseType: 'text' })
    const blob = new Blob([csvText(data)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'easysub-report.csv'
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
  } catch { /* ignore */ }
}

watch(active, loadActive)
onMounted(async () => {
  cats.value = (await api.get('/api/categories', { onCacheRefresh: (fresh) => { cats.value = fresh || [] } }).catch(() => ({ data: [] }))).data || []
  loadActive()
})
</script>

<style scoped>
.ico { display: inline-flex; width: 17px; height: 17px; flex-shrink: 0; }
.ico :deep(svg) { width: 100%; height: 100%; }
.num { font-variant-numeric: tabular-nums; }
.r { text-align: right; }

.tabs-scroll { overflow-x: auto; margin-bottom: 16px; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.tabs-scroll::-webkit-scrollbar { display: none; }
.seg button { white-space: nowrap; }

.two { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 16px; }
.two + .card { margin-top: 16px; }
.sh { display: flex; align-items: center; gap: 8px; }
.sh .ico { color: var(--text-soft); }
.sh.split { justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; }
.total { font-size: 13px; font-weight: 550; color: var(--text-soft); }

/* ---------- 指标条 ---------- */
.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 0; }
.stat { padding: 18px 20px; border-left: 1px solid var(--border); min-width: 0; }
.stat:first-child { border-left: none; }
.stat-l { font-size: 13px; color: var(--text-soft); }
.stat-v { font-size: 24px; font-weight: 650; letter-spacing: -.02em; margin-top: 4px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; }
.stat-v small { font-size: 13px; font-weight: 550; color: var(--text-soft); letter-spacing: 0; }
.stat-btn { background: none; border: none; font-family: inherit; color: inherit; cursor: pointer; text-align: left;
  display: flex; align-items: center; gap: 7px; width: 100%; }
.stat-btn:hover .stat-val { text-decoration: underline; text-underline-offset: 3px; }
.stat-btn.on { color: var(--primary); }
.stat-val { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.stat-caret { font-size: 11px; color: var(--text-soft); flex-shrink: 0; transition: transform .2s; }
.stat-caret.open { transform: rotate(180deg); }

/* ---------- 统计明细面板 ---------- */
.drill { margin-top: 16px; }
.drill-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 4px; }
.drill-sum { font-size: 13.5px; font-weight: 600; color: var(--text-soft); }
.row-link { color: inherit; text-decoration: none; cursor: pointer; }

/* ---------- 分类明细展开 ---------- */
.cat-row { cursor: pointer; }
.cat-row:hover { background: var(--surface-2); }
.cat-row .stat-caret { display: inline-block; margin-left: 5px; }
.cat-exp > td { padding: 0 10px; }
.cat-exp .lr-row:last-child { border-bottom: none; }

/* ---------- 环形图 ---------- */
.donut-wrap { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.donut { width: 156px; height: 156px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; }
.donut-hole { width: 104px; height: 104px; border-radius: 50%; background: var(--surface);
  display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.dh-v { font-size: 20px; font-weight: 650; letter-spacing: -.02em; }
.dh-l { font-size: 11.5px; color: var(--text-soft); }
.legend { flex: 1; min-width: 150px; display: flex; flex-direction: column; gap: 7px; }
.lg { display: flex; align-items: center; gap: 9px; font-size: 13.5px; }
.sw { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; display: inline-block; }
.lg-n { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lg-p { color: var(--text-soft); }

/* ---------- 横向条形 ---------- */
.bars { display: flex; flex-direction: column; gap: 12px; }
.bar-top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 5px; }
.bar-label { display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-val { font-size: 13px; color: var(--text-soft); flex-shrink: 0; }
.bar-track { background: var(--surface-2); border-radius: 999px; height: 8px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 999px; transition: width .5s var(--ease-out); }

/* ---------- 账本式列表 ---------- */
.ledger { display: flex; flex-direction: column; }
.lr { border-bottom: 1px solid var(--border); padding-bottom: 10px; }
.lr:last-child, .ledger > .lr-row:last-child { border-bottom: none; }
.lr .lr-row { border-bottom: none; padding-bottom: 6px; }
.lr-row { display: flex; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid var(--border); min-width: 0; }
.lr-rank { width: 20px; flex-shrink: 0; text-align: right; font-size: 13px; font-weight: 600; color: var(--text-soft); }
.lr-main { flex: 1; min-width: 0; line-height: 1.3; }
.lr-name { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lr-plan { font-weight: 500; color: var(--text-soft); }
.lr-sub, .lr-remark { font-size: 12.5px; color: var(--text-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lr-remark { font-style: italic; }
.lr-side { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0; }
.lr-amt { font-size: 14px; font-weight: 600; text-align: right; white-space: nowrap; flex-shrink: 0; }
.lr-amt small { display: block; font-size: 11.5px; font-weight: 500; color: var(--text-soft); }
.lr-date { font-size: 12.5px; color: var(--text-soft); }
.lr-bar { height: 4px; border-radius: 999px; margin-left: 32px; }
.lr-bar i { display: block; height: 100%; border-radius: inherit;
  background: color-mix(in srgb, var(--primary) 35%, transparent); transition: width .5s var(--ease-out); }

.empty { padding: 28px 12px; }
.empty.sm { padding: 18px 12px; font-size: 14px; }
.empty-ico { display: inline-flex; width: 32px; height: 32px; color: var(--text-faint); margin-bottom: 6px; }
.empty-ico :deep(svg) { width: 100%; height: 100%; margin: 0; }

@media (max-width: 860px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stat:nth-child(3) { border-left: none; }
  .stat:nth-child(n + 3) { border-top: 1px solid var(--border); }
  .two { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 720px) {
  .page-head .btn { min-height: 40px; }
  .seg button { min-height: 36px; }
  .stat { padding: 14px 16px; }
  .stat-v { font-size: 20px; }
  .donut-wrap { justify-content: center; }
  .legend { flex-basis: 100%; }
  .lr-row { gap: 10px; }
  .lr-bar { margin-left: 30px; }
}
</style>
