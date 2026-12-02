// 订阅列表的分组、搜索/状态过滤与拖拽/按钮排序逻辑（拆分自 views/Subscriptions.vue，逻辑原样）。
// 入参是页面持有的响应式状态（subs/categories/search/statusFilter 与预览注入），
// 本 composable 只负责由它们派生分组结果并维护顺序（orderMap/catOrder）及其持久化。
import { computed, nextTick, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../api'
import { useAuth } from '../stores/auth'
import { todayYMD } from '../billing-date.js'
import { daysLeft, statusOf } from '../lifeline'

export function useSubscriptionList({ subs, categories, search, statusFilter, androidPreview, previewRevision }) {
  const { t } = useI18n()
  const auth = useAuth()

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
  const compactSubs = computed(() => grouped.value.flatMap(group => group.items))

  // 拖拽状态
  let dragCatKey = null
  let dragCard = null
  const dragOverCat = ref(null)
  const dragOverSub = ref(null)
  const lastDragEnd = ref(0)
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
  function onDragEnd() { lastDragEnd.value = Date.now(); clearDrag() }

  return {
    NONE, orderMap, catOrder, grouped, compactSubs, rebuild,
    dragOverCat, dragOverSub, lastDragEnd, clearDrag,
    onCatDragStart, onCatDragOver, onCatDrop,
    onCardDragStart, onCardDragOver, onCardDrop, onDragEnd,
    canMoveCatDown, moveCat, moveSub
  }
}
