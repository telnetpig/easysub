<template>
  <div>
    <!-- 分类与商家：选分类（分组标题行）或选商家（展开后点商家），底部吸底栏可新建分类 / 不分类
         （拆分自 SubscriptionForm.vue；form/categories/iconLib 经 computed 包装传入，内部逻辑与原文件逐字一致） -->
    <BaseModal v-if="showBrowser" mask-class="browser" @close="showBrowser = false" v-slot="{ titleId }">
        <div class="browser-head">
          <h3 :id="titleId" style="margin:0">{{ t('sub.browseTitle') }}</h3>
          <button class="btn ghost sm" @click="showBrowser = false">{{ t('common.close') }}</button>
        </div>
        <p class="muted" style="font-size:13px;margin-top:0">{{ t('sub.pickHint') }}</p>
        <input v-model="browserQ" type="search" :aria-label="t('sub.searchPh')" :placeholder="t('sub.searchPh')" style="margin-bottom:12px" />
        <button v-if="refState.categories === 'err'" type="button" class="ref-retry" @click="retryRef('categories')">{{ t('common.loadFailedRetry') }}</button>
        <p v-if="iconLibState === 'loading'" class="muted" role="status">{{ t('common.loading') }}</p>
        <button v-else-if="iconLibState === 'err'" type="button" class="ref-retry" @click="retryIconLib">{{ t('common.loadFailedRetry') }}</button>
        <div v-for="g in groupedLib" :key="g.key" class="lib-group">
          <div class="lib-group-head">
            <span class="lib-group-t">{{ g.label }}</span>
            <span class="lib-group-actions">
              <button v-if="categoryIdForGroup(g)" type="button" class="btn ghost sm" @click="pickCategory(g)">{{ t('sub.pickCategory') }}</button>
              <button v-if="categoryIdForGroup(g)" type="button" class="btn ghost sm" @click="askEditGroupCategory(g)">{{ t('sub.editBtn') }}</button>
              <button v-if="workerWeb && categoryIdForGroup(g)" type="button" class="btn ghost sm del-cat-btn" @click="askDeleteGroupCategory(g)">{{ t('sub.deleteCategory') }}</button>
              <button type="button" class="btn ghost sm" @click="toggleGroup(g.key)">{{ groupShown(g) ? t('sub.foldServices') : t('sub.moreServices') }}</button>
            </span>
          </div>
          <div v-if="groupShown(g)" class="svc-grid">
            <button v-for="s in g.items" :key="s.slug" class="svc" @click="pickFromBrowser(s)">
              <img :src="s.icon" alt="" class="svc-ico" loading="lazy" decoding="async" /> <span>{{ s.name }}</span>
            </button>
          </div>
        </div>
        <!-- 没有服务库分组能匹配到的用户分类（自建 / 改名）：逐行列在全部分组之后，可直接选 -->
        <template v-if="iconLibState !== 'loading'">
          <div v-for="c in ownCategories" :key="'cat-' + c.id" class="lib-group">
            <div class="lib-group-head">
              <span class="lib-group-t">{{ c.icon }} {{ c.name }} <span v-if="form.category_id === c.id" class="cat-current">✓ {{ t('sub.current') }}</span></span>
              <span class="lib-group-actions">
                <button type="button" class="btn ghost sm" @click="pickOwnCategory(c)">{{ t('sub.pickCategory') }}</button>
                <button type="button" class="btn ghost sm" @click="askEditCategory(c)">{{ t('sub.editBtn') }}</button>
                <button v-if="workerWeb" type="button" class="btn ghost sm del-cat-btn" @click="askDeleteCategory(c)">{{ t('sub.deleteCategory') }}</button>
              </span>
            </div>
          </div>
        </template>
        <p v-if="!groupedLib.length && !ownCategories.length && iconLibState === 'ok'" class="muted">{{ t('reports.empty') }}</p>
        <!-- 吸底栏：不随上方列表滚动 -->
        <div class="browser-bar">
          <template v-if="catBarMode === 'default'">
            <button type="button" class="btn ghost sm" @click="startNewCategory">＋{{ t('sub.newCategory') }}</button>
            <button type="button" class="btn ghost sm" @click="pickNoCategory">{{ t('sub.noCategory') }}</button>
          </template>
          <template v-else>
            <input v-model="newCatName" :aria-label="t('sub.newCategory')" :placeholder="t('sub.newCategory')" @keyup.enter="confirmNewCategory" style="flex:1" />
            <button type="button" class="btn sm" :disabled="creatingCat" @click="confirmNewCategory">{{ t('common.confirm') }}</button>
            <button type="button" class="btn ghost sm" @click="cancelNewCategory">{{ t('common.cancel') }}</button>
          </template>
        </div>
    </BaseModal>

    <!-- 编辑分类（分组头与自有分类行共用，两端都有入口）：改名称 / 图标 / 颜色，保存走 PUT，不需密码 -->
    <BaseModal v-if="editCatTarget" style="width:420px" @close="closeEditCategory" v-slot="{ titleId }">
      <h3 :id="titleId" style="margin:0">{{ t('sub.editCategory') }}</h3>
      <label class="cat-edit-label" for="cat-edit-name">{{ t('sub.name') }}</label>
      <input id="cat-edit-name" v-model="editName" :aria-label="t('sub.name')" @keyup.enter="confirmEditCategory" />
      <label class="cat-edit-label" for="cat-edit-icon">{{ t('sub.icon') }}</label>
      <div class="cat-icon-row">
        <input id="cat-edit-icon" v-model="editIcon" :aria-label="t('sub.icon')" :placeholder="t('sub.catIconHint')" maxlength="16" />
        <span class="cat-icon-preview" aria-hidden="true">{{ editIcon }}</span>
      </div>
      <span class="cat-edit-label" id="cat-edit-color-label">{{ t('sub.catColor') }}</span>
      <div class="cat-colors" role="radiogroup" :aria-labelledby="'cat-edit-color-label'">
        <button v-for="col in editSwatches" :key="col" type="button" class="cat-swatch" :class="{ on: editColor === col }"
                :style="{ background: col }" role="radio" :aria-checked="editColor === col" :aria-label="col" @click="editColor = col"></button>
      </div>
      <p v-if="editErr" class="err" role="alert">{{ editErr }}</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button type="button" class="btn ghost" @click="closeEditCategory">{{ t('common.cancel') }}</button>
        <button type="button" class="btn" :disabled="savingCat || !editName.trim()" @click="confirmEditCategory">{{ t('common.save') }}</button>
      </div>
    </BaseModal>

    <!-- 删除分类二次确认（仅桌面网页版有删除入口）：桌面删除接口要求复验登录密码，与删订阅 / 删付款记录一致 -->
    <BaseModal v-if="delCatTarget" style="width:420px" @close="closeDeleteCategory" v-slot="{ titleId }">
      <h3 :id="titleId" style="margin:0">{{ t('sub.deleteCategory') }}</h3>
      <p style="font-size:14px;line-height:1.6">{{ t('sub.deleteCategoryConfirm', { name: delCatTarget.name }) }}</p>
      <input v-model="delCatPwd" type="password" autocomplete="current-password" :aria-label="t('sub.pwdPh')" :placeholder="t('sub.pwdPh')" @keyup.enter="confirmDeleteCategory" />
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button type="button" class="btn ghost" @click="closeDeleteCategory">{{ t('common.cancel') }}</button>
        <button type="button" class="btn danger" :disabled="deletingCat || !delCatPwd" @click="confirmDeleteCategory">{{ t('sub.deleteConfirm') }}</button>
      </div>
    </BaseModal>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../api'
import BaseModal from './BaseModal.vue'
import { findCategoryByKey, findCategoryByName, groupItemsVisible, createCategory, unmatchedCategories } from '../category-picker.js'

const props = defineProps({
  form: { type: Object, required: true },
  categories: { type: Array, required: true },
  iconLib: { type: Array, required: true },
  iconLibState: { type: String, default: 'idle' },
  refState: { type: Object, required: true },
  retryRef: { type: Function, required: true }
})
const emit = defineEmits(['update:categories', 'pick-service', 'ensure-icon-lib', 'retry-icon-lib', 'notify'])
const { t } = useI18n()
const workerWeb = import.meta.env.VITE_WORKER_WEB

// 与宿主共享状态的 computed 包装：读法与原文件一致（.value），categories 可回写（删除分类时整体替换）
const form = computed(() => props.form)
const categories = computed({ get: () => props.categories, set: (v) => emit('update:categories', v) })
const iconLib = computed(() => props.iconLib)
const iconLibState = computed(() => props.iconLibState)
const refState = computed(() => props.refState)
const retryRef = props.retryRef
function ensureIconLib() { emit('ensure-icon-lib') }
function retryIconLib() { emit('retry-icon-lib') }
function toast(msg, type = 'ok') { emit('notify', msg, type) }

const showBrowser = ref(false)
const browserQ = ref('')

function openBrowser() {
  ensureIconLib(); browserQ.value = ''
  catBarMode.value = 'default'; newCatName.value = '' // 每次打开弹窗，吸底栏回到默认状态
  showBrowser.value = true
}

// 分组商家默认折叠：展开状态按组 key 记在会话内（不持久化）；搜索时含命中商家的分组强制展开
const expandedGroups = ref(new Set())
function toggleGroup(key) {
  const s = new Set(expandedGroups.value)
  if (s.has(key)) s.delete(key); else s.add(key)
  expandedGroups.value = s
}
function groupShown(g) { return groupItemsVisible(expandedGroups.value, g.key, browserQ.value) }
function categoryIdForGroup(g) { return findCategoryByKey(categories.value, g.key) }
// 「选此分类」：只写分类，不动名称/图标/网址
function pickCategory(g) {
  const cid = categoryIdForGroup(g)
  if (!cid) return
  form.value.category_id = cid
  showBrowser.value = false
}
function pickNoCategory() { form.value.category_id = null; showBrowser.value = false }
// 底部自建分类行：直接按 id 选，不经服务库匹配
function pickOwnCategory(c) { form.value.category_id = c.id; showBrowser.value = false }

// 删除分类（仅桌面网页版显示入口）：二次确认后 DELETE；成功才从本地列表移除，弹窗保持打开
const delCatTarget = ref(null)
const delCatPwd = ref('')
const deletingCat = ref(false)
function askDeleteCategory(c) { delCatTarget.value = c; delCatPwd.value = '' }
function askDeleteGroupCategory(g) {
  const cid = categoryIdForGroup(g)
  const c = categories.value.find((x) => x.id === cid)
  if (c) askDeleteCategory(c)
}
function closeDeleteCategory() { delCatTarget.value = null; delCatPwd.value = '' }
async function confirmDeleteCategory() {
  if (!delCatTarget.value || deletingCat.value || !delCatPwd.value) return
  deletingCat.value = true
  try {
    const id = delCatTarget.value.id
    await api.delete(`/api/categories/${id}`, { data: { password: delCatPwd.value } })
    categories.value = categories.value.filter((c) => c.id !== id)
    if (form.value.category_id === id) form.value.category_id = null
    closeDeleteCategory()
  } catch (e) {
    toast(e.response?.data?.detail || e.message || 'Error', 'err') // 失败：分类保留，留在弹窗里
  } finally { deletingCat.value = false }
}

// 编辑分类（分组头匹配到的分类与自有分类共用）：PUT 保存、原地替换本地列表项，弹窗保持打开；
// 改名若改掉关键字，该分类会从分组头掉到自有分类行（unmatchedCategories 的既有口径，不额外处理）
const CAT_COLORS = ['#6b7280', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0d9488', '#2563eb', '#7c3aed']
const editCatTarget = ref(null)
const editName = ref('')
const editIcon = ref('')
const editColor = ref('')
const editErr = ref('')
const savingCat = ref(false)
// 当前颜色不在色板里（导入的老分类）时把它排在最前，保证已选状态可见、可保留
const editSwatches = computed(() => editColor.value && !CAT_COLORS.includes(editColor.value) ? [editColor.value, ...CAT_COLORS] : CAT_COLORS)
function askEditCategory(c) {
  editCatTarget.value = c; editName.value = c.name || ''; editIcon.value = c.icon || ''
  editColor.value = c.color || CAT_COLORS[0]; editErr.value = ''
}
function askEditGroupCategory(g) {
  const cid = categoryIdForGroup(g)
  const c = categories.value.find((x) => x.id === cid)
  if (c) askEditCategory(c)
}
function closeEditCategory() { editCatTarget.value = null; editErr.value = '' }
async function confirmEditCategory() {
  if (!editCatTarget.value || savingCat.value) return
  const name = editName.value.trim()
  if (!name) { editErr.value = t('sub.catNameRequired'); return }
  const dup = findCategoryByName(categories.value, name)
  if (dup && dup.id !== editCatTarget.value.id) { editErr.value = t('sub.catNameDup'); return }
  savingCat.value = true; editErr.value = ''
  try {
    const id = editCatTarget.value.id
    const { data } = await api.put(`/api/categories/${id}`, { name, icon: editIcon.value.trim(), color: editColor.value })
    const i = categories.value.findIndex((c) => c.id === id)
    if (i >= 0) categories.value[i] = data
    closeEditCategory()
    toast(t('sub.catSaved'))
  } catch (e) {
    editErr.value = e.response?.data?.detail || e.message || 'Error' // 失败：留在编辑弹窗里可改后重试
  } finally { savingCat.value = false }
}

// 吸底栏新建分类：默认栏 <-> 输入状态原地切换
const catBarMode = ref('default')
const newCatName = ref('')
const creatingCat = ref(false)
function startNewCategory() { newCatName.value = ''; catBarMode.value = 'input' }
function cancelNewCategory() { catBarMode.value = 'default'; newCatName.value = '' }
async function confirmNewCategory() {
  if (creatingCat.value) return
  if (!newCatName.value.trim()) return // 名字为空不提交
  creatingCat.value = true
  try {
    const res = await createCategory(api, categories.value, newCatName.value)
    if (!res) return
    if (res.created) categories.value.push(res.category) // 重名时 res.category 是已有分类，不重复追加
    form.value.category_id = res.category.id
    showBrowser.value = false
  } catch (e) {
    toast(e.response?.data?.detail || e.message || 'Error', 'err') // 留在输入状态可重试
  } finally { creatingCat.value = false }
}
const groupedLib = computed(() => {
  const q = browserQ.value.toLowerCase().trim()
  const groups = new Map()
  for (const s of iconLib.value) {
    if (q && !s.name.toLowerCase().includes(q)) continue
    const key = s.category || 'other'
    if (!groups.has(key)) groups.set(key, { key, label: s.category_label || key, items: [] })
    groups.get(key).items.push(s)
  }
  return [...groups.values()]
})
function pickFromBrowser(s) { emit('pick-service', s); showBrowser.value = false }
// 没有任何服务库分组能匹配到的用户分类（自建 / 改名）：列在全部分组之后；匹配宇宙取服务库全部 key，与搜索过滤无关
const ownCategories = computed(() => unmatchedCategories(
  categories.value,
  [...new Set(iconLib.value.map((s) => s.category || 'other'))],
  browserQ.value
))

defineExpose({ openBrowser })
</script>

<style scoped>
.ref-retry { background: none; border: 0; padding: 2px 0; font: inherit; font-size: 12.5px; color: var(--late); cursor: pointer; text-decoration: underline; }
.err { color: var(--late); font-size: 13px; }

/* ---------- 编辑分类 ---------- */
.cat-edit-label { display: block; font-size: 13px; color: var(--text-soft); margin: 14px 0 5px; }
.cat-icon-row { display: flex; align-items: center; gap: 10px; }
.cat-icon-row input { flex: 1; }
.cat-icon-preview { width: 42px; height: 42px; flex: none; border: 1px solid var(--border); border-radius: 9px;
  background: var(--surface-2); display: flex; align-items: center; justify-content: center; font-size: 21px; }
.cat-colors { display: flex; gap: 9px; flex-wrap: wrap; }
.cat-swatch { width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; cursor: pointer; }
.cat-swatch.on { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--primary); }

/* ---------- 服务库 ---------- */
.browser .modal { width: 620px; }
.browser-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 8px; }
.lib-group { margin-bottom: 16px; }
.lib-group-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.lib-group-t { font-size: 13px; font-weight: 600; color: var(--text-soft); }
.lib-group-actions { display: inline-flex; gap: 6px; flex-shrink: 0; }
.cat-current { color: var(--primary); font-size: 12px; font-weight: 600; margin-left: 6px; }
.del-cat-btn { color: var(--late); }
.browser-bar { position: sticky; bottom: 0; display: flex; align-items: center; gap: 8px;
  margin-top: 14px; padding: 12px 0 2px; background: var(--surface); border-top: 1px solid var(--border); }
.svc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.svc { display: flex; align-items: center; gap: 9px; padding: 8px 10px; min-height: 42px; border: 1px solid var(--border);
  border-radius: var(--radius-sm); background: var(--surface); cursor: pointer; font: inherit; font-size: 13.5px;
  color: var(--text); text-align: left; transition: border-color .12s, background-color .12s, transform .12s; }
.svc:hover { border-color: var(--border-strong); background: var(--surface-2); transform: translateY(-1px); }
.svc-ico { width: 22px; height: 22px; border-radius: 5px; object-fit: contain; flex-shrink: 0; }
.svc span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

@media (max-width: 720px) {
  .svc-grid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }
}
</style>
