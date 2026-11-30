<template>
  <div class="subs" :class="{ 'app-compact-subs': androidPreview }">
    <header class="page-head">
      <div>
        <h1>{{ t('nav.subscriptions') }}</h1>
        <p class="lede">
          <button v-if="lateN" type="button" class="lede-late lede-btn" @click="applyStatusFilter('expired')">{{ t('dashboard.summaryLate', { n: lateN }) }}</button>
          <button v-if="soonN" type="button" class="lede-soon lede-btn" @click="applyStatusFilter('soon7')">{{ t('dashboard.summarySoon', { n: soonN }) }}</button>
          <span v-if="!lateN && !soonN && subs.length && filter !== 'archived'" class="lede-ok">{{ t('dashboard.summaryClear') }}</span>
        </p>
      </div>
      <button v-if="!androidPreview" class="btn" @click="openNew"><span class="i" v-html="icon('plus')"></span>{{ t('sub.add') }}</button>
    </header>

    <div v-if="archiveNoticeItems.length && filter !== 'archived'" class="card archive-banner" role="status">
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
      </div>
      <button v-if="androidPreview" class="btn ghost app-tools-toggle" :aria-label="t('nav.more')" :aria-expanded="toolsOpen" @click="toolsOpen = !toolsOpen"><span class="i" aria-hidden="true" v-html="icon('more')"></span></button>
      <label class="search">
        <span class="i" v-html="icon('search')"></span>
        <input v-model="search" type="search" :placeholder="t('sub.searchPh')" :aria-label="t('sub.searchPh')" />
      </label>
      <div v-show="!androidPreview || toolsOpen" class="tb-right">
        <button class="btn ghost sm" :class="{ on: manage === 'sort' }" :aria-pressed="manage === 'sort'"
                :disabled="!subs.length" @click="setManage('sort')">
          <span class="i" v-html="icon('grip')"></span>{{ t('sub.sortMode') }}</button>
        <button class="btn ghost sm" :class="{ on: manage === 'select' }" :aria-pressed="manage === 'select'"
                :disabled="!subs.length" @click="setManage('select')">
          <span class="i" v-html="icon('check')"></span>{{ t('sub.selectMode') }}</button>
        <button class="btn ghost sm" @click="exportCsv"><span class="i" v-html="icon('download')"></span>CSV</button>
        <label class="btn ghost sm"><span class="i" v-html="icon('upload')"></span>CSV
          <input type="file" accept=".csv,text/csv" hidden @change="importCsv" />
        </label>
      </div>
    </div>
    <p v-if="manage === 'sort'" class="drag-hint mode-hint muted" role="status">
      <span class="i" v-html="icon('grip')"></span>{{ t('sub.sortHint') }}</p>
    <p v-else class="drag-hint muted"><span class="i" v-html="icon('grip')"></span>{{ t('sub.dragHint') }}</p>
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
      <b>{{ filter === 'archived' ? t('sub.noArchived') : t('dashboard.none') }}</b>
      <button v-if="filter !== 'archived'" class="btn" style="margin-top:12px" @click="openNew"><span class="i" v-html="icon('plus')"></span>{{ t('sub.add') }}</button>
    </div>

    <MobileSubscriptionList v-if="androidPreview && !manage" :subscriptions="compactSubs" @renew="askRenew" @edit="openEdit" @unarchive="unarchiveCard" @archive="archiveCard" />
    <template v-if="!androidPreview || manage">
    <!-- 按分类分组 -->
    <section v-for="(g, gi) in grouped" :key="g.key" class="cat-group"
         :class="{ 'drop-cat': dragOverCat === g.key }"
         :draggable="!manage"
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
        <article v-for="(s, i) in g.items" :key="s.id" class="sub-card"
             :class="['is-' + statusOf(s), { inactive: !s.is_active, 'drop-card': dragOverSub === s.id,
                      picked: manage === 'select' && selected.has(s.id) }]"
             :draggable="!manage"
             @dragstart.stop="onCardDragStart(g.key, s.id, $event)"
             @dragover.prevent.stop="onCardDragOver(g.key, s.id)"
             @dragend="onDragEnd"
             @drop.stop="onCardDrop(g.key, s.id)"
             @click="onCardClick(s, $event)">
          <div class="sc-head">
            <input v-if="manage === 'select'" type="checkbox" class="sc-check" :checked="selected.has(s.id)"
                   :aria-label="t('sub.selectOne', { name: s.name })" @change="toggleSel(s.id)" />
            <SubIcon :icon="s.icon" :name="s.name" :size="44" />
            <div class="sc-title">
              <div class="sc-name" :title="s.name">{{ s.name }}</div>
              <div class="sc-plan muted" v-if="s.plan">{{ s.plan }}</div>
            </div>
            <span v-if="s.archived" class="tag">{{ s.archived_via === 'auto' ? t('sub.autoArchived') : t('sub.manualArchived') }}<template v-if="s.archived_at"> · {{ s.archived_at }}</template></span>
            <span v-else-if="statusOf(s) === 'late'" class="tag late"><span class="i" v-html="icon('alert')"></span>{{ t('sub.expiredTag') }}</span>
            <span v-else-if="statusOf(s) === 'soon'" class="tag soon"><span class="i" v-html="icon('clock')"></span>{{ t('sub.soonTag') }}</span>
            <span v-else-if="s.billing_type === 'one_time'" class="tag">{{ t('sub.oneTime') }}</span>
          </div>

          <p v-if="s.remark" class="sc-remark">{{ s.remark }}</p>

          <div class="sc-money">
            <span class="amt num">{{ s.amount.toFixed(2) }}</span>
            <span class="cur">{{ s.currency }}</span>
            <span v-if="s.billing_type === 'recurring'" class="cycle">/ {{ cycleText(s) }}</span>
          </div>

          <div v-if="s.billing_type === 'recurring' && s.next_renewal_date" class="sc-count">
            <div class="sc-count-t">
              <span class="left" :class="statusOf(s)">{{ dueText(s) }}</span>
              <span class="date num muted">{{ t('sub.nextRenewal') }} {{ s.next_renewal_date }}</span>
            </div>
            <div v-bind="lifeAttrs(s, i)"><i :style="lifeBar(s).fill"></i></div>
          </div>

          <dl class="sc-facts">
            <div v-if="s.ipv4"><dt>IPv4</dt><dd class="mono">{{ s.ipv4 }}</dd></div>
            <div v-if="s.ipv6"><dt>IPv6</dt><dd class="mono">{{ s.ipv6 }}</dd></div>
            <div v-if="payName(s)"><dt>{{ t('sub.payment') }}</dt><dd>{{ payName(s) }}</dd></div>
            <div v-if="s.billing_type === 'recurring'"><dt>{{ t('sub.autoRenew') }}</dt>
              <dd><span class="i yn" :class="{ on: s.auto_renew }" v-html="icon(s.auto_renew ? 'check' : 'x')"></span></dd></div>
            <div v-if="s.family_members && s.family_members.length"><dt>{{ t('sub.family') }}</dt><dd>{{ s.family_members.join('、') }}</dd></div>
          </dl>

          <div v-if="manage === 'sort'" class="sc-acts">
            <button class="btn sm ghost" :disabled="i === 0" :aria-label="t('sub.moveUp') + ' · ' + s.name"
                    @click="moveSub(g.key, s.id, -1)"><span class="i" v-html="icon('chevronU')"></span>{{ t('sub.moveUp') }}</button>
            <button class="btn sm ghost" :disabled="i === g.items.length - 1" :aria-label="t('sub.moveDown') + ' · ' + s.name"
                    @click="moveSub(g.key, s.id, 1)"><span class="i" v-html="icon('chevronD')"></span>{{ t('sub.moveDown') }}</button>
          </div>
          <div v-else-if="manage !== 'select'" class="sc-acts">
            <button v-if="s.billing_type === 'recurring'" class="btn sm renew" @click="askRenew(s)">
              <span class="i" v-html="icon('renew')"></span>{{ t('sub.renew') }}</button>
            <button class="btn sm ghost" @click="openEdit(s)"><span class="i" v-html="icon('edit')"></span>{{ t('sub.edit') }}</button>
            <button v-if="!s.archived" class="btn sm ghost" @click="archiveCard(s)"><span class="i" v-html="icon('archive')"></span>{{ t('sub.archive') }}</button>
            <button v-if="s.archived" class="btn sm ghost" @click="unarchiveCard(s)"><span class="i" v-html="icon('archive')"></span>{{ t('sub.unarchive') }}</button>
            <button class="btn sm ghost danger icon" :aria-label="t('sub.delete')" :title="t('sub.delete')" @click="askDelete(s)">
              <span class="i" v-html="icon('trash')"></span></button>
          </div>
        </article>
      </div>
    </section>
    </template>

    <!-- 多选模式：批量操作条 -->
    <div v-if="manage === 'select'" class="bulk-bar" role="toolbar" :aria-label="t('sub.selectMode')">
      <span class="bulk-n num" role="status">{{ t('sub.selectedN', { n: selected.size }) }}</span>
      <button class="btn sm ghost" @click="toggleAllVisible">
        {{ allVisibleSelected ? t('sub.selectNone') : t('sub.selectAll') }}</button>
      <span class="bulk-sep"></span>
      <button v-if="filter !== 'archived'" class="btn sm" :disabled="!selectedRecurring.length || bulkBusy" @click="askBulkRenew">
        <span class="i" v-html="icon('renew')"></span>{{ t('sub.renew') }}</button>
      <button v-if="filter !== 'archived'" class="btn sm ghost" :disabled="!selected.size || bulkBusy" @click="bulkSetActive(true)">{{ t('sub.enable') }}</button>
      <button v-if="filter !== 'archived'" class="btn sm ghost" :disabled="!selected.size || bulkBusy" @click="bulkSetActive(false)">{{ t('sub.disable') }}</button>
      <select v-if="filter !== 'archived'" class="bulk-cat" :disabled="!selected.size || bulkBusy" :aria-label="t('sub.moveToCat')"
              :value="''" @change="bulkSetCategory($event)">
        <option value="" disabled>{{ t('sub.moveToCat') }}</option>
        <option value="none">— {{ t('sub.uncategorized') }}</option>
        <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.icon }} {{ c.name }}</option>
      </select>
      <button v-if="filter !== 'archived'" class="btn sm ghost" :disabled="!selected.size || bulkBusy" @click="bulkSetArchived(true)">{{ t('sub.batchArchive') }}</button>
      <button v-else class="btn sm ghost" :disabled="!selected.size || bulkBusy" @click="bulkSetArchived(false)">{{ t('sub.batchUnarchive') }}</button>
      <button class="btn sm ghost danger" :disabled="!selected.size || bulkBusy" @click="askBulkDelete">
        <span class="i" v-html="icon('trash')"></span>{{ t('sub.delete') }}</button>
      <button class="btn sm ghost bulk-done" @click="setManage('select')">{{ t('sub.done') }}</button>
    </div>

    <!-- 续费确认弹窗（单个 / 批量） -->
    <BaseModal v-if="renewTarget || renewBulk" style="width:460px" @close="closeRenew" v-slot="{ titleId }">
        <h3 :id="titleId">{{ t('sub.renewTitle') }}</h3>
        <p style="font-size:14px;line-height:1.6">{{ renewBulk
          ? t('sub.bulkRenewMsg', { n: selectedRecurring.length })
          : t('sub.renewMsg', { name: renewTarget.name }) }}</p>
        <label class="opt" :class="{ on: renewMode === 'today' }">
          <input type="radio" value="today" v-model="renewMode" />
          <div>
            <div>{{ t('sub.renewToday') }}</div>
            <div v-if="!renewBulk" class="muted opt-d num">{{ t('sub.nextRenewal') }}：{{ previewToday }}</div>
          </div>
        </label>
        <label class="opt" :class="{ on: renewMode === 'due' }">
          <input type="radio" value="due" v-model="renewMode" />
          <div>
            <div>{{ t('sub.renewDue') }}</div>
            <div v-if="!renewBulk" class="muted opt-d num">{{ t('sub.nextRenewal') }}：{{ previewDue }}</div>
          </div>
        </label>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button class="btn ghost" @click="closeRenew">{{ t('sub.cancel') }}</button>
          <button class="btn" :disabled="renewing" @click="confirmRenew">{{ t('sub.confirm') }}</button>
        </div>
    </BaseModal>

    <!-- 删除确认（需验证密码；单个 / 批量） -->
    <BaseModal v-if="delTarget || delBulk" style="width:420px" @close="closeDelete" v-slot="{ titleId }">
        <h3 :id="titleId">{{ t('sub.deleteTitle') }}</h3>
        <p id="del-tip" style="font-size:14px;line-height:1.6">{{ androidPreview ? t('mobile.deleteHint') : delBulk
          ? t('sub.bulkDeleteTip', { n: selected.size })
          : t('sub.deletePwdTip', { name: delTarget.name }) }}</p>
        <ul v-if="androidPreview" class="app-delete-identities"><li v-for="s in deleteRows" :key="s.id"><strong>{{ s.name }}</strong><span>{{ s.remark || s.plan }}</span><span>{{ Number(s.amount).toFixed(2) }} {{ s.currency }}</span></li></ul>
        <input v-else v-model="delPwd" :type="androidPreview ? 'text' : 'password'" :autocomplete="androidPreview ? 'off' : 'current-password'" :aria-label="t(androidPreview ? 'sync.confirmationText' : 'sub.pwdPh')"
               aria-describedby="del-tip" :placeholder="androidPreview ? 'preview' : t('sub.pwdPh')" @keyup.enter="confirmDelete" />
        <p v-if="delErr" class="err" role="alert">{{ delErr }}</p>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button v-if="!androidPreview" class="btn ghost" @click="closeDelete">{{ t('sub.cancel') }}</button>
          <button class="btn danger" :disabled="deleting || (!androidPreview && !delPwd)" @click="confirmDelete">{{ t('sub.delete') }}</button>
        </div>
    </BaseModal>

    <SubscriptionForm ref="subForm" @saved="load" />
    <SubscriptionRenewDialog ref="renewDlg" @done="load" />
    <SubscriptionDeleteDialog ref="delDlg" @done="onDlgDone" />
    <SubscriptionArchiveDialog ref="archiveDlg" />

    <div class="toast-wrap" role="status" aria-live="polite">
      <div v-for="tst in toasts" :key="tst.id" class="toast" :class="tst.type"
           :role="tst.type === 'err' ? 'alert' : null">{{ tst.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { addCycle, todayYMD } from '../billing-date.js'
import { computed, inject, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import { createLoadGuard } from '../load-guard.js'
import { useAuth } from '../stores/auth'
import { icon } from '../icons'
import { categoryIconName } from '../android-preview/bitmap-renderer.js'
import { daysLeft, isImg, lifeBar, statusOf } from '../lifeline'
import SubIcon from '../components/SubIcon.vue'
import MobileSubscriptionList from '../android-preview/MobileSubscriptionList.vue'
import { paymentName, currencyName } from '../android-preview/display-names.js'
import BaseModal from '../components/BaseModal.vue'
import SubscriptionForm from '../components/SubscriptionForm.vue'
import SubscriptionRenewDialog from '../components/SubscriptionRenewDialog.vue'
import SubscriptionDeleteDialog from '../components/SubscriptionDeleteDialog.vue'
import SubscriptionArchiveDialog from '../components/SubscriptionArchiveDialog.vue'

const { t, locale } = useI18n()
const auth = useAuth()
const loading = ref(true)
const subs = ref([])
const categories = ref([])
const methods = ref([])
const filter = ref('')
const statusFilter = ref('')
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
const delPwd = ref('')
const delErr = ref('')
const deleting = ref(false)

// 管理模式：'' 常规 | 'sort' 按钮排序（键盘 / 触屏可用） | 'select' 多选批量操作
const manage = ref('')
const toolsOpen = ref(false)
const compactSubs = computed(() => grouped.value.flatMap(group => group.items))
const selected = reactive(new Set())
const bulkBusy = ref(false)

const toasts = ref([])
let toastId = 0
function toast(msg, type = 'ok') {
  const id = ++toastId
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== id) }, 2600)
}

function payName(s) {
  const p = methods.value.find((x) => x.id === s.payment_method_id)
  return p ? `${p.icon || ''} ${androidPreview ? paymentName(p,locale.value) : p.name}`.trim() : ''
}
function cycleText(s) {
  const n = s.cycle_count > 1 ? s.cycle_count + ' ' : ''
  return n + t('sub.' + s.cycle)
}
function dueText(s) {
  const d = daysLeft(s)
  if (d === null) return ''
  if (d < 0) return t('dashboard.overdueDays', { n: -d })
  return d === 0 ? t('dashboard.today') : t('dashboard.daysLeft', { n: d })
}
function lifeAttrs(s, i) {
  const b = lifeBar(s, i)
  return { class: b.cls, style: b.style }
}
const lateN = computed(() => filter.value === 'archived' ? 0 : subs.value.filter((s) => statusOf(s) === 'late').length)
const soonN = computed(() => filter.value === 'archived' ? 0 : subs.value.filter((s) => statusOf(s) === 'soon').length)


/* ---------- 分组与拖拽排序 ---------- */
// orderMap: { catKey: [subId, ...] } ; catOrder: [catKey, ...]
const orderMap = reactive({})
const catOrder = ref([])
const NONE = 'none'

function catKeyOf(s) { return s.category_id == null ? NONE : String(s.category_id) }
function catMeta(key) {
  if (key === NONE) return { icon: '', name: t('sub.uncategorized') }
  const c = categories.value.find((x) => String(x.id) === key)
  return c ? { icon: c.icon || '', name: c.name } : { icon: '', name: key }
}

function rebuild() {
  Object.keys(orderMap).forEach((k) => delete orderMap[k])
  const byCat = {}
  for (const s of subs.value) {
    const k = catKeyOf(s)
    ;(byCat[k] ||= []).push(s)
  }
  for (const k of Object.keys(byCat)) {
    byCat[k].sort((a, b) => (a.sort - b.sort) || (a.id - b.id))
    orderMap[k] = byCat[k].map((s) => s.id)
  }
  // 分类顺序：用户保存的顺序 → 其余出现的分类 → 未分类置底
  const present = new Set(Object.keys(orderMap))
  const saved = (auth.user?.category_order || []).map(String)
  const order = []
  for (const k of saved) if (present.has(k)) { order.push(k); present.delete(k) }
  const rest = [...present].filter((k) => k !== NONE)
    .sort((a, b) => {
      const ca = categories.value.find((x) => String(x.id) === a)
      const cb = categories.value.find((x) => String(x.id) === b)
      return ((ca?.sort ?? 999) - (cb?.sort ?? 999)) || (Number(a) - Number(b))
    })
  order.push(...rest)
  if (present.has(NONE)) order.push(NONE)
  catOrder.value = order
}

const search = ref('')
const grouped = computed(() => {
  if (previewRevision) previewRevision.value
  const hidden = androidPreview?.deletions.hiddenIds
  const q = search.value.trim().toLowerCase()
  const matchStatus = (s) => {
    if (!statusFilter.value) return true
    if (statusFilter.value === 'active') return !!s.is_active
    // soon 与仪表盘「即将到期」同口径：生效中、周期订阅、续费日在 0–30 天内（与管理页 7 天的 soon 标记不同）
    if (statusFilter.value === 'soon') { const d = daysLeft(s); return !!s.is_active && s.billing_type === 'recurring' && d !== null && d >= 0 && d <= 30 }
    // soon7 与仪表盘小结同口径：statusOf 的 soon（周期订阅、续费日在 0–7 天内，不看启用开关）
    if (statusFilter.value === 'soon7') return statusOf(s) === 'soon'
    return s.billing_type === 'recurring' && !!s.next_renewal_date && s.next_renewal_date < todayYMD()
  }
  const match = (s) => !hidden?.has(s.id) && matchStatus(s) && (!q || [s.name, s.plan, s.remark, s.url].some((v) => (v || '').toLowerCase().includes(q)))
  return catOrder.value
    .filter((k) => orderMap[k] && orderMap[k].length)
    .map((k) => {
      const meta = catMeta(k)
      const items = orderMap[k].map((id) => subs.value.find((s) => s.id === id)).filter(Boolean).filter(match)
      return { key: k, icon: meta.icon, name: meta.name, items }
    })
    .filter((g) => g.items.length)  // 搜索时隐藏空分类
})

// 拖拽状态
let dragCatKey = null
let dragCard = null
const dragOverCat = ref(null)
const dragOverSub = ref(null)
function clearDrag() { dragCatKey = null; dragCard = null; dragOverCat.value = null; dragOverSub.value = null }

function onCatDragStart(key, e) {
  // 仅当不是从卡片发起时才作为分类拖拽
  if (dragCard) return
  dragCatKey = key
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onCatDragOver(key) { if (dragCatKey && !dragCard) dragOverCat.value = key }
async function onCatDrop(key) {
  if (!dragCatKey || dragCard || dragCatKey === key) return clearDrag()
  const arr = [...catOrder.value]
  const from = arr.indexOf(dragCatKey)
  const to = arr.indexOf(key)
  if (from < 0 || to < 0) return clearDrag()
  arr.splice(to, 0, arr.splice(from, 1)[0])
  clearDrag()
  saveCatOrder(arr)
}
async function saveCatOrder(arr) {
  catOrder.value = arr
  // 持久化（只保存真实分类 id，未分类不存）
  const ids = arr.filter((k) => k !== NONE).map(Number)
  try { await auth.updateMe({ category_order: ids }) } catch { /* ignore */ }
}
async function saveSubOrder(catKey, arr) {
  orderMap[catKey] = arr
  try { await api.post('/api/subscriptions/reorder', { ordered_ids: arr }) } catch { /* ignore */ }
}

/* ---------- 排序模式：上移 / 下移（拖拽的键盘与触屏替代） ---------- */
function canMoveCatDown(key) {
  const arr = catOrder.value
  const next = arr[arr.indexOf(key) + 1]
  return next !== undefined && next !== NONE
}
function moveCat(key, dir) {
  const arr = [...catOrder.value]
  const from = arr.indexOf(key)
  const to = from + dir
  if (from < 0 || to < 0 || to >= arr.length || arr[to] === NONE) return
  ;[arr[from], arr[to]] = [arr[to], arr[from]]
  keepFocus(() => saveCatOrder(arr))
}
function moveSub(catKey, id, dir) {
  const arr = [...orderMap[catKey]]
  const from = arr.indexOf(id)
  const to = from + dir
  if (from < 0 || to < 0 || to >= arr.length) return
  ;[arr[from], arr[to]] = [arr[to], arr[from]]
  keepFocus(() => saveSubOrder(catKey, arr))
}
// 换位时 Vue 会移动 DOM 节点，被移动的按钮会失去焦点；重排后按 aria-label 找回同一个按钮。
// 若它移到了边界而被禁用，就聚焦旁边那个反方向按钮，保证键盘用户能连续操作。
function keepFocus(reorder) {
  const label = document.activeElement?.getAttribute('aria-label')
  reorder()
  if (!label) return
  nextTick(() => {
    const btn = [...document.querySelectorAll('.subs button[aria-label]')].find((b) => b.getAttribute('aria-label') === label)
    if (!btn) return
    if (!btn.disabled) btn.focus()
    else [...btn.parentElement.querySelectorAll('button')].find((b) => b !== btn && !b.disabled)?.focus()
  })
}

function setManage(m) {
  manage.value = manage.value === m ? '' : m
  selected.clear()
  // 排序按完整列表计算，搜索过滤会让「上移」看起来没反应，进入排序时清空搜索
  if (manage.value === 'sort') search.value = ''
}

function onCardDragStart(catKey, id, e) {
  dragCard = { catKey, id }
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onCardDragOver(catKey, id) {
  if (dragCard && dragCard.catKey === catKey) dragOverSub.value = id
}
async function onCardDrop(catKey, id) {
  if (!dragCard || dragCard.catKey !== catKey || dragCard.id === id) return clearDrag()
  const arr = [...orderMap[catKey]]
  const from = arr.indexOf(dragCard.id)
  const to = arr.indexOf(id)
  if (from < 0 || to < 0) return clearDrag()
  arr.splice(to, 0, arr.splice(from, 1)[0])
  orderMap[catKey] = arr
  clearDrag()
  try { await api.post('/api/subscriptions/reorder', { ordered_ids: arr }) } catch { /* ignore */ }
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
  const params = filter.value === 'archived' ? { archived: 'only' } : filter.value ? { billing_type: filter.value } : {}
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
function setFilter(f) { filter.value = f; if (f === 'archived' && statusFilter.value) clearStatusFilter(); load() }
function applyStatusFilter(v) {
  statusFilter.value = v
  router.replace({ query: { ...route.query, status: v } })
}
// 卡片点击进详情：管理模式（排序/多选）下不跳；点在按钮/输入等交互元素上不跳；刚拖拽完或正在划选文字时不跳
let dragEndedAt = 0
function onDragEnd() { dragEndedAt = Date.now(); clearDrag() }
function onCardClick(s, e) {
  if (manage.value) return
  if (Date.now() - dragEndedAt < 250) return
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
const archiveDlg = ref(null)
function onDlgDone(payload) { if (payload && payload.id) selected.delete(payload.id); load() }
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
    toast(t('sub.csvImported', { n: data.imported }))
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
function closeDelete() { delTarget.value = null; delBulk.value = false }
async function confirmDelete() {
  if (androidPreview) {
    if (deleting.value || !deleteRows.value.length) return
    androidPreview.deletions.stage(deleteRows.value)
    for (const s of deleteRows.value) selected.delete(s.id)
    closeDelete();return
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

function askBulkDelete() { delTarget.value = null; delBulk.value = true; delPwd.value = ''; delErr.value = '' }
async function confirmBulkDelete() {
  if (deleting.value || !delPwd.value) return
  deleting.value = true
  delErr.value = ''
  const ids = [...selected]
  const password = delPwd.value
  try {
    // 先删第一个来校验密码：密码错就停在弹窗里提示，不会对每一项都报一次错
    await api.delete(`/api/subscriptions/${ids[0]}`, { data: { password } })
    closeDelete()
    const { fail } = await runBulk(ids.slice(1), (id) => api.delete(`/api/subscriptions/${id}`, { data: { password } }), 1)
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
.err { color: var(--late); font-size: 13px; }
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

/* ---------- 多选批量操作条 ---------- */
.bulk-bar { position: sticky; bottom: 16px; z-index: 20; display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
  margin-top: 8px; padding: 10px 12px; background: var(--surface); border: 1px solid var(--border-strong);
  border-radius: var(--radius); box-shadow: var(--shadow-lg); }
.bulk-n { font-weight: 650; font-size: 14px; padding: 0 4px; }
.bulk-sep { flex: 1; }
.bulk-cat { width: auto; min-height: 32px; padding: 4px 10px; font-size: 13px; }
.sub-card.picked { border-color: var(--primary); box-shadow: 0 0 0 3px var(--primary-soft), var(--shadow); }
.sc-check { flex-shrink: 0; width: 20px; height: 20px; margin: 0; cursor: pointer; }

/* ---------- 分类分组 ---------- */
.cat-group { margin-bottom: 28px; border-radius: var(--radius); outline: 2px dashed transparent; outline-offset: 6px;
  transition: outline-color .12s; }
.cat-group.drop-cat { outline-color: var(--primary); }
.cat-head { display: flex; align-items: center; gap: 9px; margin-bottom: 12px; cursor: grab; }
.cat-head .grip { width: 16px; height: 16px; display: inline-flex; color: var(--text-faint); }
.cat-ico { font-size: 18px; line-height: 1; }
.cat-name { font-size: 17px; font-weight: 650; margin: 0; letter-spacing: -.01em; }
.cat-line { flex: 1; height: 1px; background: var(--border); }

/* ---------- 订阅卡 ---------- */
.sub-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.sub-card { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 18px 18px 14px;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow);
  cursor: grab; transition: transform .25s var(--ease-out), box-shadow .25s var(--ease-out), border-color .2s; }
.sub-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); border-color: var(--border-strong); }
.sub-card:hover :deep(.sub-icon) { transform: scale(1.06); }
.sub-card :deep(.sub-icon) { transition: transform .3s var(--ease-out); }
.sub-card:active { cursor: grabbing; }
.sub-card:not([draggable="true"]) { cursor: default; }
.cat-group:not([draggable="true"]) .cat-head { cursor: default; }
.sub-card.inactive { opacity: .55; }
.sub-card.drop-card { border-color: var(--primary); box-shadow: 0 0 0 3px var(--primary-soft); }
/* 过期：整张卡转为警示色，一眼可见 */
.sub-card.is-late { background: linear-gradient(var(--late-soft), var(--late-soft)) padding-box, var(--surface);
  border-color: color-mix(in srgb, var(--late) 45%, var(--border)); }
.sub-card.is-late:hover { border-color: var(--late); }
.sub-card.is-soon { border-color: color-mix(in srgb, var(--soon-bar) 60%, var(--border)); }
.sub-card.is-soon:hover { border-color: var(--soon-bar); }

.sc-head { display: flex; align-items: center; gap: 12px; }
.sc-title { flex: 1; min-width: 0; }
.sc-name { font-weight: 650; font-size: 16.5px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sc-plan { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sc-head .tag { flex-shrink: 0; }
.sc-head .tag .i { width: 13px; height: 13px; }
.sc-remark { margin: 0; padding: 7px 10px; border-radius: 8px; font-size: 13px; line-height: 1.45;
  background: var(--surface-2); color: var(--text); overflow-wrap: anywhere; }
.is-late .sc-remark { background: color-mix(in srgb, var(--surface) 70%, transparent); }

.sc-money { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.sc-money .amt { font-size: 26px; font-weight: 650; letter-spacing: -.025em; }
.sc-money .cur { font-size: 14px; font-weight: 550; color: var(--text-soft); }
.sc-money .cycle { font-size: 14px; color: var(--text-soft); }

.sc-count { display: flex; flex-direction: column; gap: 6px; }
.sc-count-t { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 13px; }
.sc-count .left { font-weight: 650; font-size: 14px; color: var(--ok); }
.sc-count .left.soon { color: var(--soon); }
.sc-count .left.late { color: var(--late); }
.sc-count .date { white-space: nowrap; }
.sc-count .life { height: 7px; }

.sc-facts { margin: 0; display: flex; flex-direction: column; gap: 5px; font-size: 13px; }
.sc-facts:empty { display: none; }
.sc-facts > div { display: flex; justify-content: space-between; gap: 12px; }
.sc-facts dt { color: var(--text-soft); flex-shrink: 0; }
.sc-facts dd { margin: 0; text-align: right; min-width: 0; overflow-wrap: anywhere; }
.mono { font-family: var(--mono); font-size: 12px; }
.yn { width: 15px; height: 15px; color: var(--text-faint); vertical-align: middle; }
.yn.on { color: var(--ok); }

.sc-acts { display: flex; gap: 8px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border); }
.sc-acts .btn:not(.icon) { flex: 1; }
.is-late .sc-acts { border-top-color: color-mix(in srgb, var(--late) 20%, var(--border)); }
.is-late .renew { background: var(--late); color: #fff; }

/* ---------- 续费弹窗 ---------- */
.opt { display: flex; align-items: flex-start; gap: 10px; border: 1px solid var(--border); border-radius: var(--radius-sm);
  padding: 12px 14px; margin-top: 10px; cursor: pointer; font-size: 14px; color: var(--text); width: auto;
  transition: border-color .15s, background-color .15s; }
.opt:hover { border-color: var(--border-strong); }
.opt.on { border-color: var(--primary); background: var(--primary-soft); }
.opt input { margin-top: 3px; }
.opt-d { font-size: 12.5px; margin-top: 3px; }


@media (max-width: 720px) {
  .search { max-width: none; order: 3; flex-basis: 100%; }
  .tb-right { margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }
  .drag-hint:not(.mode-hint) { display: none; }
  .bulk-bar { bottom: calc(84px + env(safe-area-inset-bottom)); }
  .toolbar { margin-bottom: 20px; }
  .sub-grid { grid-template-columns: 1fr; gap: 12px; }
  .sub-card { padding: 16px 16px 12px; }
  .sub-card:hover { transform: none; }
  .sc-money .amt { font-size: 23px; }
}
</style>
