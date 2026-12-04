<template>
  <div class="subs" :class="{ 'app-compact-subs': androidPreview }">
    <header class="page-head">
      <div>
        <h1>{{ t('nav.subscriptions') }}</h1>
        <p class="lede">
          <button v-if="lateN" type="button" class="lede-late lede-btn" @click="applyStatusFilter('expired')">{{ t('dashboard.summaryLate', { n: lateN }) }}</button>
          <button v-if="soonN" type="button" class="lede-soon lede-btn" @click="applyStatusFilter('soon7')">{{ t('dashboard.summarySoon', { n: soonN }) }}</button>
          <span v-if="!lateN && !soonN && subs.length && filter !== 'archived' && filter !== 'trash'" class="lede-ok">{{ t('dashboard.summaryClear') }}</span>
        </p>
      </div>
      <button v-if="!androidPreview" class="btn" @click="openNew"><span class="i" v-html="icon('plus')"></span>{{ t('sub.add') }}</button>
    </header>

    <div v-if="archiveNoticeItems.length && filter !== 'archived' && filter !== 'trash'" class="card archive-banner" role="status">
      <span>{{ t('dashboard.archiveNotice', { n: archiveNoticeItems.length, names: archiveNoticeItems.map(x => x.name).join('、') }) }}</span>
      <span class="ab-actions">
        <button class="btn ghost sm" @click="setFilter('archived')">{{ t('sub.viewArchived') }}</button>
        <button class="btn ghost sm" @click="dismissArchiveNotice">{{ t('common.gotIt') }}</button>
      </span>
    </div>

    <button v-if="androidPreview" class="app-add-fab btn" :aria-label="t('sub.add')" @click="openNew"><span aria-hidden="true" v-html="icon('plus')"></span></button>
    <div class="toolbar">
      <div class="seg">
        <button :class="{ on: filter === '' }" :aria-pressed="filter === ''" @click="setFilter('')">{{ t('sub.filterAll') }}</button>
        <button :class="{ on: filter === 'recurring' }" :aria-pressed="filter === 'recurring'" @click="setFilter('recurring')">{{ t('sub.filterRecurring') }}</button>
        <button :class="{ on: filter === 'one_time' }" :aria-pressed="filter === 'one_time'" @click="setFilter('one_time')">{{ t('sub.filterOneTime') }}</button>
        <button :class="{ on: filter === 'archived' }" :aria-pressed="filter === 'archived'" @click="setFilter('archived')">{{ t('sub.filterArchived') }}</button>
        <button :class="{ on: filter === 'trash' }" :aria-pressed="filter === 'trash'" @click="setFilter('trash')">{{ t('sub.filterTrash') }}</button>
      </div>
      <button v-if="androidPreview" class="btn ghost app-tools-toggle" :aria-label="t('nav.more')" :aria-expanded="toolsOpen" @click="toolsOpen = !toolsOpen"><span class="i" aria-hidden="true" v-html="icon('more')"></span></button>
      <label class="search">
        <span class="i" v-html="icon('search')"></span>
        <input v-model="search" type="search" :placeholder="t('sub.searchPh')" :aria-label="t('sub.searchPh')" />
      </label>
      <div v-show="(!androidPreview || toolsOpen)" class="tb-right">
        <button v-if="filter !== 'trash'" class="btn ghost sm" :class="{ on: manage === 'sort' }" :aria-pressed="manage === 'sort'"
                :disabled="!subs.length" @click="setManage('sort')">
          <span class="i" v-html="icon('grip')"></span>{{ t('sub.sortMode') }}</button>
        <button class="btn ghost sm" :class="{ on: manage === 'select' }" :aria-pressed="manage === 'select'"
                :disabled="!subs.length" @click="setManage('select')">
          <span class="i" v-html="icon('check')"></span>{{ t('sub.selectMode') }}</button>
        <button v-if="filter !== 'trash'" class="btn ghost sm" @click="exportCsv"><span class="i" v-html="icon('download')"></span>CSV</button>
        <label v-if="filter !== 'trash'" class="btn ghost sm"><span class="i" v-html="icon('upload')"></span>CSV
          <input type="file" accept=".csv,text/csv" hidden @change="importCsv" />
        </label>
      </div>
    </div>
    <p v-if="manage === 'sort' && filter !== 'trash'" class="drag-hint mode-hint muted" role="status">
      <span class="i" v-html="icon('grip')"></span>{{ t('sub.sortHint') }}</p>
    <p v-else-if="filter !== 'trash'" class="drag-hint muted"><span class="i" v-html="icon('grip')"></span>{{ t('sub.dragHint') }}</p>
    <p v-if="statusFilter" class="drag-hint mode-hint" role="status">
      {{ t('sub.viewing') }}：{{ statusFilter === 'active' ? t('dashboard.active') : statusFilter === 'soon' ? t('dashboard.upcoming') : statusFilter === 'soon7' ? t('dashboard.dueIn7') : t('dashboard.overdue') }}
      <button class="btn ghost sm" @click="clearStatusFilter">{{ t('sub.showAll') }}</button>
    </p>

    <div v-if="loading" class="card empty" role="status" aria-busy="true">
      <b>{{ t('common.loading') }}</b>
    </div>

    <div v-else-if="loadError && !subs.length" class="card empty" role="alert">
      <button class="btn" @click="load">{{ t('common.loadFailedRetry') }}</button>
    </div>

    <div v-else-if="!subs.length" class="card empty">
      <span v-html="icon('subscriptions')"></span>
      <b>{{ filter === 'archived' ? t('sub.noArchived') : filter === 'trash' ? t('sub.noTrash') : t('dashboard.none') }}</b>
      <button v-if="filter !== 'archived' && filter !== 'trash'" class="btn" style="margin-top:12px" @click="openNew"><span class="i" v-html="icon('plus')"></span>{{ t('sub.add') }}</button>
    </div>

    <MobileSubscriptionList v-if="androidPreview && !manage && filter !== 'trash'" :subscriptions="compactSubs" @renew="askRenew" @edit="openEdit" @unarchive="unarchiveCard" @archive="archiveCard" @del="askDelete" />
    <template v-if="!androidPreview || manage || filter === 'trash'">
    <!-- 按分类分组 -->
    <section v-for="(g, gi) in grouped" :key="g.key" class="cat-group"
         :class="{ 'drop-cat': dragOverCat === g.key }"
         :draggable="!manage && filter !== 'trash'"
         @dragstart="onCatDragStart(g.key, $event)"
         @dragover.prevent="onCatDragOver(g.key)"
         @dragend="clearDrag"
         @drop="onCatDrop(g.key)">
      <div class="cat-head">
        <span class="grip" v-html="icon('grip')"></span>
        <span class="cat-ico" v-if="g.icon"><span v-if="androidPreview && categoryIconName(g.icon)" class="category-bitmap" v-html="icon(categoryIconName(g.icon))"></span><template v-else>{{ g.icon }}</template></span>
        <h2 class="cat-name">{{ g.name }}</h2>
        <span class="tag num">{{ g.items.length }}</span>
        <span class="cat-line"></span>
        <!-- 排序模式：分类上移 / 下移（未分类固定在最后，不参与排序） -->
        <template v-if="manage === 'sort' && g.key !== NONE">
          <button class="btn sm ghost icon" :disabled="gi === 0"
                  :aria-label="t('sub.moveCatUp', { name: g.name })" :title="t('sub.moveCatUp', { name: g.name })"
                  @click="moveCat(g.key, -1)"><span class="i" v-html="icon('chevronU')"></span></button>
          <button class="btn sm ghost icon" :disabled="!canMoveCatDown(g.key)"
                  :aria-label="t('sub.moveCatDown', { name: g.name })" :title="t('sub.moveCatDown', { name: g.name })"
                  @click="moveCat(g.key, 1)"><span class="i" v-html="icon('chevronD')"></span></button>
        </template>
        <button v-if="manage === 'select'" class="btn sm ghost" @click="toggleGroup(g)">
          {{ g.items.every((s) => selected.has(s.id)) ? t('sub.selectNone') : t('sub.selectAll') }}</button>
      </div>

      <div class="sub-grid">
        <SubscriptionCard v-for="(s, i) in g.items" :key="s.id" :s="s" :index="i" :group-size="g.items.length"
             :manage="manage" :selected="selected" :methods="methods" :android-preview="androidPreview"
             :drag-over="dragOverSub === s.id"
             @drag-start="onCardDragStart(g.key, s.id, $event)"
             @drag-over="onCardDragOver(g.key, s.id)"
             @drag-end="onDragEnd"
             @drop="onCardDrop(g.key, s.id)"
             @card-click="onCardClick(s, $event)"
             @toggle-sel="toggleSel(s.id)"
             @move="moveSub(g.key, s.id, $event)"
             @renew="askRenew(s)"
             @edit="openEdit(s)"
             @archive="archiveCard(s)"
             @unarchive="unarchiveCard(s)"
             @del="askDelete(s)" @restore="restoreSub(s)" @purge="purgeDlg?.open(s)" />
      </div>
    </section>
    </template>

    <!-- 多选模式：批量操作条 -->
    <BulkBar v-if="manage === 'select'" :selected="selected" :recurring-count="selectedRecurring.length"
         :categories="categories" :filter="filter" :busy="bulkBusy" :all-visible-selected="allVisibleSelected"
         :trash="filter === 'trash'"
         @toggle-all="toggleAllVisible" @bulk-renew="askBulkRenew" @bulk-active="bulkSetActive"
         @bulk-category="bulkSetCategory" @bulk-archived="bulkSetArchived" @bulk-delete="askBulkDelete"
         @bulk-restore="bulkRestore" @bulk-purge="askBulkPurge"
         @done="setManage('select')" />

    <!-- 续费确认弹窗（单个 / 批量） -->
    <BulkRenewModal v-if="renewTarget || renewBulk" :target="renewTarget" :bulk="renewBulk"
         :count="selectedRecurring.length" :mode="renewMode" :renewing="renewing"
         :preview-today="previewToday" :preview-due="previewDue"
         @update:mode="renewMode = $event" @close="closeRenew" @confirm="confirmRenew" />

    <!-- 删除确认（需验证密码；单个 / 批量） -->
    <BulkDeleteModal v-if="delTarget || delBulk" :target="delTarget" :bulk="delBulk" :count="selected.size"
         :rows="deleteRows" :pwd="delPwd" :err="delErr" :deleting="deleting" :android-preview="androidPreview"
         :purge="delPurge" @update:pwd="delPwd = $event" @update:purge="delPurge = $event" @close="closeDelete" @confirm="confirmDelete" />

    <SubscriptionForm ref="subForm" @saved="load" />
    <SubscriptionRenewDialog ref="renewDlg" @done="load" />
    <SubscriptionDeleteDialog ref="delDlg" @done="onDlgDone" />
    <SubscriptionPurgeDialog ref="purgeDlg" @done="onDlgDone" />
    <SubscriptionArchiveDialog ref="archiveDlg" />

    <div class="toast-wrap" role="status" aria-live="polite">
      <div v-for="tst in toasts" :key="tst.id" class="toast" :class="tst.type"
           :role="tst.type === 'err' ? 'alert' : null">{{ tst.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { addCycle, todayYMD } from '../billing-date.js'
import { computed, inject, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import { createLoadGuard } from '../load-guard.js'
import { icon } from '../icons'
import { categoryIconName } from '../android-preview/bitmap-renderer.js'
import { statusOf } from '../lifeline'
import MobileSubscriptionList from '../android-preview/MobileSubscriptionList.vue'
import SubscriptionForm from '../components/SubscriptionForm.vue'
import SubscriptionRenewDialog from '../components/SubscriptionRenewDialog.vue'
import SubscriptionDeleteDialog from '../components/SubscriptionDeleteDialog.vue'
import SubscriptionPurgeDialog from '../components/SubscriptionPurgeDialog.vue'
import SubscriptionArchiveDialog from '../components/SubscriptionArchiveDialog.vue'
import SubscriptionCard from '../components/subscriptions/SubscriptionCard.vue'
import BulkBar from '../components/subscriptions/BulkBar.vue'
import BulkRenewModal from '../components/subscriptions/BulkRenewModal.vue'
import BulkDeleteModal from '../components/subscriptions/BulkDeleteModal.vue'
import { useSubscriptionList } from '../composables/useSubscriptionList.js'

const { t } = useI18n()
const loading = ref(true)
const subs = ref([])
const categories = ref([])
const methods = ref([])
const filter = ref('')
const statusFilter = ref('')
const search = ref('')
const router = useRouter()
const androidPreview = inject('preview', null)
const previewRevision = inject('previewRevision', null)
const route = useRoute()

const renewTarget = ref(null)
const renewBulk = ref(false)
const renewMode = ref('today')
const renewing = ref(false)

const delTarget = ref(null)
const deleteRows = computed(() => delBulk.value ? subs.value.filter(s=>selected.has(s.id)) : delTarget.value ? [delTarget.value] : [])
const delBulk = ref(false)
const delPurge = ref(false)
const delPwd = ref('')
const delErr = ref('')
const deleting = ref(false)

// 管理模式：'' 常规 | 'sort' 按钮排序（键盘 / 触屏可用） | 'select' 多选批量操作
const manage = ref('')
const toolsOpen = ref(false)
const selected = reactive(new Set())
const bulkBusy = ref(false)

const toasts = ref([])
let toastId = 0
function toast(msg, type = 'ok') {
  const id = ++toastId
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== id) }, 2600)
}

const lateN = computed(() => (filter.value === 'archived' || filter.value === 'trash') ? 0 : subs.value.filter((s) => statusOf(s) === 'late').length)
const soonN = computed(() => (filter.value === 'archived' || filter.value === 'trash') ? 0 : subs.value.filter((s) => statusOf(s) === 'soon').length)

// 分组、过滤与排序（逻辑在 composable，页面持有原始状态）
const {
  NONE, grouped, compactSubs, rebuild,
  dragOverCat, dragOverSub, lastDragEnd, clearDrag,
  onCatDragStart, onCatDragOver, onCatDrop,
  onCardDragStart, onCardDragOver, onCardDrop, onDragEnd,
  canMoveCatDown, moveCat, moveSub
} = useSubscriptionList({ subs, categories, search, statusFilter, androidPreview, previewRevision })

function setManage(m) {
  manage.value = manage.value === m ? '' : m
  selected.clear()
  // 排序按完整列表计算，搜索过滤会让「上移」看起来没反应，进入排序时清空搜索
  if (manage.value === 'sort') search.value = ''
}

const archiveNoticeItems = ref([])
async function dismissArchiveNotice() {
  archiveNoticeItems.value = []
  try { await api.patch('/api/me', { archive_notice_dismissed_at: todayYMD() }) } catch { /* 保存失败则下次打开再提示 */ }
}
function applySubs(data) {
  subs.value = data
  rebuild()
  // 已删除或被筛选掉的订阅不再保留选中
  const ids = new Set(data.map((s) => s.id))
  for (const id of [...selected]) if (!ids.has(id)) selected.delete(id)
}
// 列表加载失败且无数据可显示时置真，列表区显示重试入口；已有数据时刷新失败保留已显示内容
const loadError = ref(false)
// 时序守卫：快速切换筛选会连发多次 load，先发后到的旧响应（及缓存的迟到刷新回调）不得覆盖当前列表
const subsLoadGuard = createLoadGuard()
async function load() {
  const seq = subsLoadGuard.next()
  const params = filter.value === 'archived' ? { archived: 'only' } : filter.value === 'trash' ? { trash: 'only' } : filter.value ? { billing_type: filter.value } : {}
  api.get('/api/archive-notice', { onCacheRefresh: (fresh) => { archiveNoticeItems.value = fresh.items || [] } }).then(r => { archiveNoticeItems.value = r.data.items || [] }).catch(() => {})
  const applyIfCurrent = (data) => { if (subsLoadGuard.isCurrent(seq)) applySubs(data) }
  try {
    // onCacheRefresh：命中网页缓存时先用缓存渲染，后台刷新出新数据时重新套用（同样过时序守卫）
    const { data } = await api.get('/api/subscriptions', { params, onCacheRefresh: applyIfCurrent })
    if (!subsLoadGuard.isCurrent(seq)) return
    applySubs(data)
    loadError.value = false
  } catch {
    if (subsLoadGuard.isCurrent(seq) && !subs.value.length) loadError.value = true
  } finally { if (subsLoadGuard.isCurrent(seq)) loading.value = false }
}
function setFilter(f) { filter.value = f; if ((f === 'archived' || f === 'trash') && statusFilter.value) clearStatusFilter(); if (f === 'trash' && manage.value) setManage(''); load() }
function applyStatusFilter(v) {
  statusFilter.value = v
  router.replace({ query: { ...route.query, status: v } })
}
// 卡片点击进详情：管理模式（排序/多选）下不跳；点在按钮/输入等交互元素上不跳；刚拖拽完或正在划选文字时不跳
function onCardClick(s, e) {
  if (manage.value) return
  if (Date.now() - lastDragEnd.value < 250) return
  if (window.getSelection && window.getSelection().toString()) return
  if (e.target.closest('button, a, input, select, textarea, label')) return
  router.push(`/subscriptions/${s.id}`)
}
function clearStatusFilter() {
  statusFilter.value = ''
  const q = { ...route.query }; delete q.status
  router.replace({ query: q })
}

const subForm = ref(null)
const renewDlg = ref(null)
const delDlg = ref(null)
const purgeDlg = ref(null)
const archiveDlg = ref(null)
function onDlgDone(payload) {
  if (payload && payload.id) selected.delete(payload.id)
  if (payload && Array.isArray(payload.ids)) for (const id of payload.ids) selected.delete(id)
  load()
}
// 回收站批量恢复（免验证，与单条同一接口逐个调用）
function bulkRestore() {
  runBulk([...selected], (id) => androidPreview
    ? androidPreview.request('post', `/api/subscriptions/${id}/restore`)
    : api.post(`/api/subscriptions/${id}/restore`))
}
// 回收站批量彻底删除：共享弹窗输一次密码（真机过一次应用锁）后逐个彻删
function askBulkPurge() {
  const rows = subs.value.filter((s) => selected.has(s.id))
  if (rows.length) purgeDlg.value?.openBulk(rows)
}
// 回收站恢复（免验证）：清标记后订阅与随行流水原样回到删除前状态
async function restoreSub(s) {
  try {
    if (androidPreview) await androidPreview.request('post', `/api/subscriptions/${s.id}/restore`)
    else await api.post(`/api/subscriptions/${s.id}/restore`)
    toast(t('sub.restoreOk'))
    load()
  } catch (e) { toast(e.response?.data?.detail || e.message || 'Error', 'err') }
}
function openNew() { subForm.value?.openNew() }
function openEdit(s) { subForm.value?.openEdit(s) }


// 浏览器以 text 取回 CSV 时会吞掉开头的 BOM，拼下载文件时补回，Windows Excel 才能按 UTF-8 打开；已有则不重复加
const csvText = (text) => text.startsWith('\uFEFF') ? text : '\uFEFF' + text
async function exportCsv() {
  try {
    const { data } = await api.get('/api/subscriptions/export.csv', { responseType: 'text' })
    const blob = new Blob([csvText(data)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'easysub-subscriptions.csv'
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
  } catch (e) { toast(e.response?.data?.detail || 'Error', 'err') }
}
async function importCsv(e) {
  const file = e.target.files[0]
  if (!file) return
  try {
    const content = await file.text()
    const { data } = await api.post('/api/subscriptions/import-csv', { content })
    toast(data.skipped ? t('sub.csvImportedSkipped', { n: data.imported, m: data.skipped }) : t('sub.csvImported', { n: data.imported }))
    load()
  } catch (err) { toast(err.response?.data?.detail || 'Error', 'err') } finally { e.target.value = '' }
}


/* ---------- 续费 ---------- */
function askRenew(s) { renewDlg.value?.open(s) }
function closeRenew() { renewTarget.value = null; renewBulk.value = false }
const previewToday = computed(() =>
  renewTarget.value ? addCycle(todayYMD(), renewTarget.value.cycle, renewTarget.value.cycle_count) : ''
)
const previewDue = computed(() => {
  if (!renewTarget.value) return ''
  const base = renewTarget.value.next_renewal_date || todayYMD()
  return addCycle(base, renewTarget.value.cycle, renewTarget.value.cycle_count, renewTarget.value.billing_anchor_day)
})
async function confirmRenew() {
  if (renewBulk.value) return confirmBulkRenew()
  if (!renewTarget.value || renewing.value) return
  renewing.value = true
  try {
    const { data } = await api.post(`/api/subscriptions/${renewTarget.value.id}/renew`, { mode: renewMode.value })
    toast(t('sub.renewOk', { date: data.next_renewal_date }))
    renewTarget.value = null
    load()
  } catch (e) {
    toast(e.response?.data?.detail || 'Error', 'err')
  } finally {
    renewing.value = false
  }
}

function askDelete(s) { delDlg.value?.open(s) }
function closeDelete() { delTarget.value = null; delBulk.value = false; delPurge.value = false }
async function confirmDelete() {
  if (androidPreview) {
    // 暂存撤销已退役（回收站即撤销机制）：过应用锁（弹窗内）后直接逐条移入回收站
    if (deleting.value || !deleteRows.value.length) return
    deleting.value = true
    delErr.value = ''
    try {
      for (const s of deleteRows.value) { await androidPreview.request('delete', `/api/subscriptions/${s.id}`, delPurge.value ? { purge_payments: true } : undefined); selected.delete(s.id) }
      closeDelete()
      load()
    } catch (e) { delErr.value = e.message || 'Error' } finally { deleting.value = false }
    return
  }
  if (delBulk.value) return confirmBulkDelete()
  if (!delTarget.value || deleting.value || !delPwd.value) return
  deleting.value = true
  delErr.value = ''
  try {
    await api.delete(`/api/subscriptions/${delTarget.value.id}`, { data: { password: delPwd.value } })
    delTarget.value = null
    toast(t('sub.delete'))
    load()
  } catch (e) {
    delErr.value = e.response?.data?.detail || 'Error'
  } finally {
    deleting.value = false
  }
}

/* ---------- 多选与批量操作（逐个调用现有接口，后端无需改动） ---------- */
function toggleSel(id) { selected.has(id) ? selected.delete(id) : selected.add(id) }
function toggleGroup(g) {
  const all = g.items.every((s) => selected.has(s.id))
  for (const s of g.items) all ? selected.delete(s.id) : selected.add(s.id)
}
const visibleIds = computed(() => grouped.value.flatMap((g) => g.items.map((s) => s.id)))
const allVisibleSelected = computed(() => visibleIds.value.length > 0 && visibleIds.value.every((id) => selected.has(id)))
function toggleAllVisible() {
  const all = allVisibleSelected.value
  for (const id of visibleIds.value) all ? selected.delete(id) : selected.add(id)
}
const selectedRecurring = computed(() =>
  subs.value.filter((s) => selected.has(s.id) && s.billing_type === 'recurring').map((s) => s.id))

// 顺序执行，避免一次性打满后端；done 为调用前已完成的数量（批量删除先删了一个校验密码）
async function runBulk(ids, fn, done = 0) {
  bulkBusy.value = true
  let ok = done
  let fail = 0
  try {
    for (const id of ids) {
      try { await fn(id); ok++ } catch { fail++ }
    }
  } finally {
    bulkBusy.value = false
  }
  toast(fail ? t('sub.bulkPartial', { ok, fail }) : t('sub.bulkDone', { n: ok }), fail ? 'err' : 'ok')
  await load()
  return { ok, fail }
}

function askBulkRenew() { renewTarget.value = null; renewBulk.value = true; renewMode.value = 'today' }
async function confirmBulkRenew() {
  if (renewing.value) return
  renewing.value = true
  const ids = [...selectedRecurring.value]
  const mode = renewMode.value
  closeRenew()
  try { await runBulk(ids, (id) => api.post(`/api/subscriptions/${id}/renew`, { mode })) } finally { renewing.value = false }
}
function bulkSetActive(active) {
  runBulk([...selected], (id) => api.put(`/api/subscriptions/${id}`, { is_active: active }))
}
async function bulkSetArchived(archived) {
  // 归档与取消归档都先过确认框防误操作
  if (!await archiveDlg.value.ask(archived ? { count: selected.size } : { count: selected.size, mode: 'unarchive' })) return
  const body = archived ? { archived: true, archived_via: 'manual', archived_at: todayYMD() } : { archived: false, archived_at: null, archived_via: null }
  runBulk([...selected], (id) => api.put(`/api/subscriptions/${id}`, body))
}
// 卡片/手机行内单条归档（与批量归档同一组字段）；先过确认框防误归档
async function archiveCard(s) {
  if (!await archiveDlg.value.ask({ sub: s })) return
  try { await api.put(`/api/subscriptions/${s.id}`, { archived: true, archived_via: 'manual', archived_at: todayYMD() }); load() }
  catch (e) { toast.error(e.message) }
}
// 卡片/行内单条取消归档（归档视图专用按钮，与批量取消归档同一组字段）
async function unarchiveCard(s) {
  if (!await archiveDlg.value.ask({ sub: s, mode: 'unarchive' })) return
  try { await api.put(`/api/subscriptions/${s.id}`, { archived: false, archived_at: null, archived_via: null }); load() }
  catch (e) { toast.error(e.message) }
}
function bulkSetCategory(e) {
  const v = e.target.value
  e.target.value = ''
  if (!v) return
  const category_id = v === 'none' ? null : Number(v)
  runBulk([...selected], (id) => api.put(`/api/subscriptions/${id}`, { category_id }))
}

function askBulkDelete() { delTarget.value = null; delBulk.value = true; delPwd.value = ''; delErr.value = ''; delPurge.value = false }
async function confirmBulkDelete() {
  if (deleting.value || !delPwd.value) return
  deleting.value = true
  delErr.value = ''
  const ids = [...selected]
  const password = delPwd.value
  const purgePayments = delPurge.value
  try {
    // 先删第一个来校验密码：密码错就停在弹窗里提示，不会对每一项都报一次错
    await api.delete(`/api/subscriptions/${ids[0]}`, { data: { password, purge_payments: purgePayments } })
    closeDelete()
    const { fail } = await runBulk(ids.slice(1), (id) => api.delete(`/api/subscriptions/${id}`, { data: { password, purge_payments: purgePayments } }), 1)
    if (!fail) selected.clear()
  } catch (e) {
    delErr.value = e.response?.data?.detail || 'Error'
  } finally {
    deleting.value = false
  }
}

onMounted(async () => {
  const [cat, m] = await Promise.all([
    api.get('/api/categories'),
    api.get('/api/payment-methods')
  ])
  categories.value = cat.data
  methods.value = m.data
  if (route.query.filter === 'archived') filter.value = 'archived'
  await load()
  if (route.query.status === 'active' || route.query.status === 'expired' || route.query.status === 'soon' || route.query.status === 'soon7') statusFilter.value = route.query.status
  if (route.query.new) openNew()
  else {
    const target = subs.value.find(s => s.id === Number(route.query.edit || route.query.renew || route.query.delete))
    if (target && route.query.edit) openEdit(target)
    else if (target && route.query.renew) askRenew(target)
    else if (target && route.query.delete) askDelete(target)
  }
})
</script>

<style scoped>
.i { display: inline-flex; width: 16px; height: 16px; flex-shrink: 0; }
.i :deep(svg) { width: 100%; height: 100%; }
.ico { width: 18px; height: 18px; vertical-align: middle; border-radius: 4px; }

.lede { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px !important; }
.lede span { display: inline-flex; align-items: center; gap: 7px; font-weight: 550; }
.lede span::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.lede-late { color: var(--late); }
.lede-btn { background: none; border: 0; padding: 0; font: inherit; cursor: pointer; }
.lede-btn:hover { text-decoration: underline; }
.lede-soon { color: var(--soon); }
.lede-ok { color: var(--ok); }

/* ---------- 工具栏 ---------- */
.toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.search { position: relative; flex: 1; min-width: 180px; max-width: 360px; margin: 0; }
.search .i { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--text-faint); pointer-events: none; }
.search input { padding-left: 34px; min-height: 38px; }
.tb-right { display: flex; gap: 8px; margin-left: auto; }
.tb-right label.btn { margin: 0; color: var(--text); }
.drag-hint { display: flex; align-items: center; gap: 6px; font-size: 12.5px; margin: 10px 0 18px; }
.drag-hint .i { width: 14px; height: 14px; }
.tb-right .btn.on { background: var(--primary-soft); border-color: var(--primary); color: var(--text); }
.mode-hint { color: var(--text); }

/* ---------- 分类分组 ---------- */
.cat-group { margin-bottom: 28px; border-radius: var(--radius); outline: 2px dashed transparent; outline-offset: 6px;
  transition: outline-color .12s; }
.cat-group.drop-cat { outline-color: var(--primary); }
.cat-head { display: flex; align-items: center; gap: 9px; margin-bottom: 12px; cursor: grab; }
.cat-head .grip { width: 16px; height: 16px; display: inline-flex; color: var(--text-faint); }
.cat-ico { font-size: 18px; line-height: 1; }
.cat-name { font-size: 17px; font-weight: 650; margin: 0; letter-spacing: -.01em; }
.cat-line { flex: 1; height: 1px; background: var(--border); }
.cat-group:not([draggable="true"]) .cat-head { cursor: default; }

/* ---------- 订阅卡网格 ---------- */
.sub-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }

@media (max-width: 720px) {
  .search { max-width: none; order: 3; flex-basis: 100%; }
  .tb-right { margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }
  .drag-hint:not(.mode-hint) { display: none; }
  .toolbar { margin-bottom: 20px; }
  .sub-grid { grid-template-columns: 1fr; gap: 12px; }
}
</style>
