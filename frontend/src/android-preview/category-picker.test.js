import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// 分类选择改造：
//  一、表单去掉分类下拉，改为名称/图标区下方的常驻分类行（显示当前分类，修改走弹窗）；
//  二、「按分类浏览」弹窗改「分类与商家」：分组标题行带「选此分类」与折叠开关，商家默认折叠、搜索强制展开；
//  三、弹窗吸底栏：新建分类（只填名字、重名直接选中）与不分类。
// 纯逻辑在 src/category-picker.js 用行为测试；Vue 组件接线按仓库惯例用源码断言。
class FakeStorage {
  constructor() { this.map = new Map() }
  get length() { return this.map.size }
  key(i) { return [...this.map.keys()][i] ?? null }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
  clear() { this.map.clear() }
}
globalThis.localStorage = new FakeStorage()

const { findCategoryByKey, findCategoryByName, nextCategorySort, groupItemsVisible, createCategory, unmatchedCategories } = await import('../category-picker.js')
const apiModule = await import('../api/index.js')
const api = apiModule.default

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const formSource = read('../components/SubscriptionForm.vue')
// 「分类与商家」弹窗已随拆分搬到 CategoryPickerDialog.vue，弹窗相关的源码断言改读该文件（断言内容不变）
const pickerSource = read('../components/CategoryPickerDialog.vue')

// 假传输层：只处理 POST /api/categories，记录请求以便断言 body 与次数
const postCalls = []
api.defaults.adapter = async (config) => {
  if (config.method === 'post' && config.url === '/api/categories') {
    const body = JSON.parse(config.data)
    postCalls.push(body)
    return { data: { id: 42, ...body }, status: 200, statusText: 'OK', headers: {}, config }
  }
  throw new Error(`unexpected request: ${config.method} ${config.url}`)
}

/* ---------- 一、表单本体（源码断言） ---------- */

test('the category select is gone from the classify block; the payment select stays', () => {
  assert.ok(!formSource.includes('sf-cat'), 'category select must be removed')
  assert.ok(!formSource.includes('v-model="form.category_id"'), 'nothing in the form body may bind category_id directly anymore')
  assert.ok(formSource.includes('id="sf-pay"'), 'payment select must stay')
  assert.ok(formSource.includes("t('sub.secClassify')"), 'the classify block title stays')
})

test('a persistent category row under the name/icon area shows the current category or 未分类', () => {
  assert.ok(formSource.includes('class="cat-row"'), 'category row must exist')
  assert.ok(formSource.includes('const currentCategory = computed('), 'row display derives from the loaded categories')
  assert.ok(formSource.includes("currentCategory.icon"), 'selected state shows the category icon and name')
  assert.ok(formSource.includes("t('sub.uncategorized')"), 'unselected state shows 未分类')
  assert.ok(formSource.includes("currentCategory ? t('sub.modify') : t('sub.choose')"), 'button reads 修改 when selected, 选择 when not')
  const browseBtn = formSource.indexOf('browse-btn')
  const catRow = formSource.indexOf('class="cat-row"')
  const iconLib = formSource.indexOf('class="icon-lib"')
  assert.ok(browseBtn < catRow && catRow < iconLib, 'the row sits in the name/icon area, right after the browse button')
})

test('a categories load failure surfaces a retry on the category row and inside the dialog', () => {
  const occurrences = (formSource + pickerSource).split("refState.categories === 'err'").length - 1
  assert.ok(occurrences >= 2, 'categories retry must appear both on the row and at the top of the dialog')
  assert.ok((formSource + pickerSource).includes("@click=\"retryRef('categories')\""), 'retry reloads only categories')
})

/* ---------- 二、弹窗「分类与商家」（源码断言） ---------- */

test('group headers wire 选此分类 (only when matched) and the fold toggle; the grid is gated', () => {
  assert.ok(pickerSource.includes('class="lib-group-head"'), 'group header becomes a row')
  assert.ok(pickerSource.includes('v-if="categoryIdForGroup(g)"'), '选此分类 shows only when the group matches a user category')
  assert.ok(pickerSource.includes("@click=\"pickCategory(g)\""), 'header button picks the category')
  assert.ok(pickerSource.includes("t('sub.pickCategory')"))
  assert.ok(pickerSource.includes("groupShown(g) ? t('sub.foldServices') : t('sub.moreServices')"), 'toggle label flips between 更多商家 and 折叠商家')
  assert.ok(pickerSource.includes('v-if="groupShown(g)" class="svc-grid"'), 'merchant grid renders only when the group is shown')
  assert.ok(pickerSource.includes("@click=\"pickFromBrowser(s)\""), 'picking a merchant keeps its existing behaviour')
})

test('the sticky bar wires 新建分类 input state, 不分类, and resets on open', () => {
  assert.ok(pickerSource.includes('class="browser-bar"'), 'sticky bottom bar must exist')
  assert.ok(pickerSource.includes("t('sub.newCategory')"), 'bar offers 新建分类')
  assert.ok(pickerSource.includes("t('sub.noCategory')"), 'bar offers 不分类')
  assert.ok(pickerSource.includes('@click="pickNoCategory"'), '不分类 clears the category')
  assert.ok(pickerSource.includes("t('common.confirm')") && pickerSource.includes("t('common.cancel')"), 'input state reuses the shared confirm/cancel labels')
  assert.ok(pickerSource.includes('@keyup.enter="confirmNewCategory"'), 'enter confirms the new category')
  const openBrowser = pickerSource.slice(pickerSource.indexOf('function openBrowser'), pickerSource.indexOf('// 分组商家默认折叠'))
  assert.ok(openBrowser.includes("catBarMode.value = 'default'"), 'opening the dialog resets the bar to its default state')
  const confirm = pickerSource.slice(pickerSource.indexOf('async function confirmNewCategory'), pickerSource.indexOf('const groupedLib'))
  assert.ok(confirm.includes('createCategory(api, categories.value, newCatName.value)'), 'confirm goes through the shared create helper')
  assert.ok(confirm.includes('if (res.created) categories.value.push(res.category)'), 'a created category is appended locally; a duplicate is not')
  assert.ok(confirm.includes("toast("), 'creation failure reports via the form toast and stays in the dialog')
})

/* ---------- 二、匹配与选分类（行为测试） ---------- */

const CATS = [
  { id: 1, name: '流媒体 / Streaming', icon: '📺', sort: 0 },
  { id: 2, name: 'VPS / 服务器', icon: '🖥️', sort: 1 },
  { id: 3, name: '音乐 / Music', icon: '🎵', sort: 2 }
]

test('findCategoryByKey maps library group keys onto user categories', () => {
  assert.equal(findCategoryByKey(CATS, 'streaming'), 1)
  assert.equal(findCategoryByKey(CATS, 'vps'), 2)
  assert.equal(findCategoryByKey(CATS, 'music'), 3)
  assert.equal(findCategoryByKey(CATS, 'gaming'), null, 'no matching user category -> null (button hidden)')
  assert.equal(findCategoryByKey(CATS, 'other'), null, 'unknown keys never match')
  assert.equal(findCategoryByKey([], 'vps'), null, 'categories not loaded yet -> null')
})

// 与 SubscriptionForm.pickCategory / pickNoCategory 相同的接线模式
function applyPickCategory(form, categories, group) {
  const cid = findCategoryByKey(categories, group.key)
  if (!cid) return false
  form.category_id = cid
  return true
}

test('picking a category writes only category_id; name, icon and url are untouched', () => {
  const form = { name: '某新 VPS 商家', icon: '⭐', url: 'https://example.com', category_id: null }
  assert.equal(applyPickCategory(form, CATS, { key: 'vps' }), true)
  assert.equal(form.category_id, 2)
  assert.equal(form.name, '某新 VPS 商家')
  assert.equal(form.icon, '⭐')
  assert.equal(form.url, 'https://example.com')
  assert.equal(applyPickCategory(form, CATS, { key: 'gaming' }), false, 'an unmatched group changes nothing')
  assert.equal(form.category_id, 2)
  form.category_id = null // pickNoCategory 的接线：清空即未分类
  assert.equal(form.category_id, null)
})

/* ---------- 二、分组折叠（行为测试） ---------- */

test('groups start collapsed, expand on toggle, and search forces them open', () => {
  const expanded = new Set()
  assert.equal(groupItemsVisible(expanded, 'vps', ''), false, 'default is collapsed')
  expanded.add('vps')
  assert.equal(groupItemsVisible(expanded, 'vps', ''), true, 'toggled group shows its merchants')
  assert.equal(groupItemsVisible(expanded, 'music', ''), false, 'other groups stay collapsed')
  assert.equal(groupItemsVisible(new Set(), 'music', 'spotify'), true, 'a search query forces hit groups open')
  assert.equal(groupItemsVisible(new Set(), 'music', '   '), false, 'a blank query counts as no search')
})

/* ---------- 三、新建分类（行为测试） ---------- */

test('createCategory posts name with default icon/color and sort last', async () => {
  postCalls.length = 0
  const res = await createCategory(api, CATS, '  播客  ')
  assert.equal(res.created, true)
  assert.equal(res.category.id, 42)
  assert.equal(res.category.name, '播客')
  assert.deepEqual(postCalls, [{ name: '播客', icon: '📦', color: '#6b7280', sort: 3 }], 'sort is max existing sort + 1')
  assert.equal(nextCategorySort([]), 0, 'with no categories the first sort is 0')
})

test('createCategory with a duplicate name selects the existing category without posting', async () => {
  postCalls.length = 0
  const res = await createCategory(api, CATS, 'vps / 服务器')
  assert.equal(res.created, false)
  assert.equal(res.category.id, 2)
  assert.equal(postCalls.length, 0, 'a duplicate name must not issue a POST')
  assert.equal(findCategoryByName(CATS, ' VPS / 服务器 ').id, 2, 'matching trims and ignores case')
})

test('createCategory refuses a blank name without posting', async () => {
  postCalls.length = 0
  assert.equal(await createCategory(api, CATS, '   '), null)
  assert.equal(await createCategory(api, CATS, ''), null)
  assert.equal(postCalls.length, 0)
})

/* ---------- 二、底部自建分类行（行为测试） ---------- */

const CATS_PLUS = [
  ...CATS,
  { id: 4, name: '测试分类', icon: '📦', sort: 5 },
  { id: 5, name: '播客', icon: '🎙️', sort: 4 }
]
const ALL_KEYS = ['streaming', 'music', 'ai', 'gaming', 'vps', 'carrier', 'cloud', 'software', 'domain', 'education', 'news', 'fitness', 'membership', 'other']

test('unmatchedCategories lists only categories no library group can match, sorted by sort', () => {
  assert.deepEqual(unmatchedCategories(CATS_PLUS, ALL_KEYS, '').map((c) => c.id), [5, 4], 'unmatched only, ascending sort (newest last)')
  assert.deepEqual(unmatchedCategories(CATS, ALL_KEYS, ''), [], 'fully matched categories never repeat at the bottom')
})

test('unmatchedCategories filters by category name while searching', () => {
  assert.deepEqual(unmatchedCategories(CATS_PLUS, ALL_KEYS, '测试').map((c) => c.id), [4])
  assert.deepEqual(unmatchedCategories(CATS_PLUS, ALL_KEYS, 'vps'), [], 'a matched category stays hidden even when the query hits its name')
  assert.deepEqual(unmatchedCategories(CATS_PLUS, ALL_KEYS, '   ').map((c) => c.id), [5, 4], 'a blank query counts as no search')
})

test('unmatchedCategories with an unloaded library lists everything (graceful fallback)', () => {
  assert.deepEqual(unmatchedCategories(CATS, [], '').map((c) => c.id), [1, 2, 3])
})

/* ---------- 二、底部行与删除分类（源码断言） ---------- */

test('the dialog lists unmatched user categories between the groups and the sticky bar', () => {
  assert.ok(pickerSource.includes('const ownCategories = computed('), 'bottom rows derive from unmatchedCategories')
  assert.ok(pickerSource.includes('unmatchedCategories('), 'the pure helper is used')
  assert.ok(pickerSource.includes('v-for="c in ownCategories"'), 'rows render for every unmatched category')
  assert.ok(pickerSource.includes('@click="pickOwnCategory(c)"'), 'a row picks its category directly by id')
  assert.ok(pickerSource.includes('form.category_id === c.id') && pickerSource.includes("t('sub.current')"), 'the current category carries a ✓ 当前 marker')
  const groupsAt = pickerSource.indexOf('v-for="g in groupedLib"')
  const ownAt = pickerSource.indexOf('v-for="c in ownCategories"')
  const barAt = pickerSource.indexOf('class="browser-bar"')
  assert.ok(groupsAt < ownAt && ownAt < barAt, 'rows sit between the groups and the sticky bar')
})

test('category deletion is desktop-only, confirmed with password re-verification, and wired to the API', () => {
  assert.ok(pickerSource.includes('v-if="workerWeb && categoryIdForGroup(g)"'), 'group delete shows only on desktop web and only when the group matches a category')
  assert.ok(pickerSource.includes('@click="askDeleteGroupCategory(g)"'), 'group delete asks for confirmation first')
  assert.ok(pickerSource.includes('@click="askDeleteCategory(c)"'), 'own-row delete asks for confirmation first')
  assert.ok(pickerSource.includes("t('sub.deleteCategoryConfirm', { name: delCatTarget.name })"), 'the confirm dialog names the category and the consequences')
  assert.ok(pickerSource.includes("t('sub.deleteConfirm')"), 'confirm button uses the danger label')
  assert.ok(pickerSource.includes('await api.delete(`/api/categories/${id}`, { data: { password: delCatPwd.value } })'), 'delete goes to the desktop API with the re-verified login password')
  assert.ok(pickerSource.includes('if (form.value.category_id === id) form.value.category_id = null'), 'deleting the selected category clears the form selection')
  assert.ok(pickerSource.includes('categories.value = categories.value.filter((c) => c.id !== id)'), 'a successful delete removes the category locally; the dialog stays open')
})

test('desktop detail page: the not-found line is an independent condition, not a truncated else-if', () => {
  const detail = read('../views/SubscriptionDetail.vue')
  assert.ok(detail.includes('v-if="!s && !loading"'), 'not-found shows only when there is no subscription and loading finished')
  assert.ok(detail.includes("t('sub.notFound')"), 'the line itself stays')
  assert.ok(!detail.includes('v-else-if="!loading"'), 'the else-if chain truncated by the delete-payment modal is gone')
})

/* ---------- i18n ---------- */

test('dialog and bar labels exist in all three locales; browse labels were renamed', () => {
  const i18n = read('../i18n/index.js')
  for (const s of [
    "pickCategory: '选此分类'", "moreServices: '更多商家'", "foldServices: '折叠商家'",
    "newCategory: '新建分类'", "noCategory: '不分类'", "modify: '修改'", "choose: '选择'",
    "pickCategory: 'Use this category'", "moreServices: 'More services'", "foldServices: 'Hide services'",
    "newCategory: 'New category'", "noCategory: 'No category'", "modify: 'Modify'", "choose: 'Select'",
    "pickCategory: 'Выбрать категорию'", "moreServices: 'Ещё сервисы'", "foldServices: 'Скрыть сервисы'",
    "newCategory: 'Новая категория'", "noCategory: 'Без категории'", "modify: 'Изменить'", "choose: 'Выбрать'",
    "browse: '分类与商家'", "browseTitle: '分类与商家'",
    "browse: 'Categories & Services'", "browseTitle: 'Categories & Services'",
    "browse: 'Категории и сервисы'", "browseTitle: 'Категории и сервисы'"
  ]) assert.ok(i18n.includes(s), `missing i18n entry: ${s}`)
  for (const old of ["browse: '按分类浏览'", "browseTitle: '选择服务'", "browse: 'Browse by category'", "browseTitle: 'Pick a service'", "browse: 'По категориям'", "browseTitle: 'Выбор сервиса'"]) {
    assert.ok(!i18n.includes(old), `stale browse label remains: ${old}`)
  }
})

test('secClassify now reads 付款方式 in all locales (bold block title, no field label); delete-category labels exist in all three', () => {
  const i18n = read('../i18n/index.js')
  assert.ok(!formSource.includes('<label for="sf-pay">'), 'the duplicate payment field label is gone')
  for (const s of [
    "secClassify: '付款方式'", "secClassify: 'Payment'", "secClassify: 'Оплата'",
    "deleteCategory: '删除分类'", "deleteConfirm: '确认删除'", "current: '当前'",
    "deleteCategory: 'Delete category'", "deleteConfirm: 'Confirm delete'", "current: 'Current'",
    "deleteCategory: 'Удалить категорию'", "deleteConfirm: 'Подтвердить удаление'", "current: 'Текущая'",
    '确认删除「{name}」？相关订阅会保留，分类将变回未分类。'
  ]) assert.ok(i18n.includes(s), `missing i18n entry: ${s}`)
  for (const old of ["secClassify: '分类与支付'", "secClassify: 'Category & Payment'", "secClassify: 'Категория и оплата'", "secClassify: '支付方式'"]) {
    assert.ok(!i18n.includes(old), `stale secClassify value remains: ${old}`)
  }
})
