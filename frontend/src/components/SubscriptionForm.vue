<!--
  订阅添加/编辑表单（共享组件）：订阅管理页与仪表盘共用，宿主页通过 ref 调 openNew/openEdit，
  保存成功后 emit('saved') 由宿主刷新自身数据。参考数据（币种/分类/支付方式/套装）首次打开时自加载、各样独立成败可单独重试；
  图标库按需懒加载（名称联想 / 图标折叠区 / 分类与商家弹窗三个入口触发）。
  分类不在表单里直接下拉选择：常驻分类行只显示当前分类，修改统一走「分类与商家」弹窗
  （选此分类 / 点商家带出 / 吸底栏新建分类或不分类）。
-->
<template>
  <div>
    <!-- 添加/编辑订阅 -->
    <BaseModal v-if="showForm" :page="!!androidPreview" :heading="androidPreview ? (form.id ? t('sub.edit') : t('sub.add')) : undefined" :submit-label="androidPreview ? t('sub.save') : undefined" :busy="saving" @submit="save" @close="closeForm" v-slot="{ titleId }">
        <h3 v-if="!androidPreview" :id="titleId">{{ form.id ? t('sub.edit') : t('sub.add') }}</h3>

        <div class="block">
          <div class="block-t">{{ t('sub.secService') }}</div>
          <div class="row">
            <div class="icon-pick">
              <SubIcon :icon="form.icon" :name="form.name" :size="40" />
            </div>
            <div style="flex:2;position:relative">
              <label for="sf-name">{{ t('sub.name') }}</label>
              <input id="sf-name" v-model="form.name" @input="onNameInput" @keydown.esc="closeSuggest" autocomplete="off" />
              <div v-if="suggestions.length" class="suggest">
                <button v-for="s in suggestions" :key="s.slug" type="button" class="suggest-i" @click="pickService(s)">
                  <img :src="s.icon" alt="" class="ico" loading="lazy" decoding="async" /> {{ s.name }}
                </button>
              </div>
            </div>
            <div style="flex:1">
              <label for="sf-plan">{{ t('sub.plan') }}</label>
              <input id="sf-plan" v-model="form.plan" :placeholder="t('sub.planPh')" />
            </div>
          </div>
          <label for="sf-remark">{{ t('sub.remark') }}</label>
          <input id="sf-remark" v-model="form.remark" :placeholder="t('sub.remarkPh')" />

          <!-- VPS：IP 地址（选填） -->
          <template v-if="isVpsCategory">
            <label for="sf-ipv4">{{ t('sub.ipLabel') }}</label>
            <div class="row">
              <div style="flex:1">
                <input id="sf-ipv4" v-model="form.ipv4" :placeholder="t('sub.ipv4')" />
              </div>
              <div style="flex:1">
                <input v-model="form.ipv6" :aria-label="t('sub.ipv6')" :placeholder="t('sub.ipv6')" />
              </div>
            </div>
          </template>

          <button class="btn ghost sm browse-btn" @click="openBrowser"><span class="i" v-html="icon('library')"></span>{{ t('sub.browse') }}</button>

          <!-- 常驻分类行：分类的查看与修改统一走「分类与商家」弹窗 -->
          <div class="cat-row">
            <span class="cat-label">{{ t('sub.category') }}：</span>
            <span v-if="currentCategory" class="cat-name">{{ currentCategory.icon }} {{ currentCategory.name }}</span>
            <span v-else class="cat-name muted">{{ t('sub.uncategorized') }}</span>
            <button v-if="refState.categories === 'err'" type="button" class="ref-retry" @click="retryRef('categories')">{{ t('common.loadFailedRetry') }}</button>
            <button type="button" class="btn ghost sm cat-btn" @click="openBrowser">{{ currentCategory ? t('sub.modify') : t('sub.choose') }}</button>
          </div>

          <details class="icon-lib" @toggle="onIconLibToggle">
            <summary>{{ t('sub.icon') }} — {{ t('sub.iconLibrary') }} / URL / {{ t('sub.uploadIcon') }}</summary>
            <input v-model="form.icon" :aria-label="t('sub.icon')" placeholder="emoji / /static/... / https://..." style="margin:8px 0" />
            <div class="row" style="margin-bottom:8px">
              <input v-if="!workerWeb" v-model="iconUrl" :aria-label="t('sub.iconUrl')" :placeholder="t('sub.iconUrl')" style="flex:1" />
              <button v-if="!workerWeb" class="btn ghost sm" @click="importIconUrl">{{ t('sub.iconUrlImport') }}</button>
              <label class="btn ghost sm" style="width:auto">{{ t('sub.uploadIcon') }}
                <input type="file" accept="image/*" hidden @change="uploadIcon" />
              </label>
            </div>
            <div class="lib-grid">
              <button v-for="it in iconLib" :key="it.slug" type="button" class="lib-ico" :title="it.name"
                      :aria-label="it.name" :aria-pressed="form.icon === it.icon" @click="form.icon = it.icon">
                <img :src="it.icon" alt="" loading="lazy" decoding="async" />
              </button>
            </div>
            <p v-if="iconLibState === 'loading'" class="muted" role="status" style="font-size:13px">{{ t('common.loading') }}</p>
            <button v-else-if="iconLibState === 'err'" type="button" class="ref-retry" @click="retryIconLib">{{ t('common.loadFailedRetry') }}</button>
          </details>
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secBilling') }}</div>
          <div class="row">
            <div style="flex:1">
              <label for="sf-billing">{{ t('sub.billingType') }}</label>
              <select id="sf-billing" v-model="form.billing_type">
                <option value="recurring">{{ t('sub.recurring') }}</option>
                <option value="one_time">{{ t('sub.oneTime') }}</option>
              </select>
            </div>
            <template v-if="form.billing_type === 'recurring'">
              <div style="flex:1">
                <label for="sf-cycle-count">{{ t('sub.cycleCount') }}</label>
                <input id="sf-cycle-count" v-model.number="form.cycle_count" type="number" min="1" />
              </div>
              <div style="flex:1">
                <label for="sf-cycle">{{ t('sub.cycle') }}</label>
                <select id="sf-cycle" v-model="form.cycle">
                  <option value="day">{{ t('sub.day') }}</option>
                  <option value="week">{{ t('sub.week') }}</option>
                  <option value="month">{{ t('sub.month') }}</option>
                  <option value="year">{{ t('sub.year') }}</option>
                </select>
              </div>
            </template>
          </div>
          <div class="row">
            <div style="flex:1">
              <label for="sf-start">{{ t('sub.startDate') }}（{{ t('sub.startHint') }}）</label>
              <input id="sf-start" v-model="form.start_date" type="date" />
            </div>
            <div style="flex:1" v-if="form.billing_type === 'recurring'">
              <label for="sf-next">{{ t('sub.nextRenewal') }}（{{ t('sub.nextHint') }}）</label>
              <input id="sf-next" v-model="form.next_renewal_date" type="date" />
            </div>
          </div>
          <div class="row" v-if="form.billing_type === 'recurring'">
            <div style="flex:1">
              <label for="sf-remind">{{ t('sub.remindDays') }}</label>
              <input id="sf-remind" v-model="form.remind_days_before" placeholder="7,6,5,4,3,2,1,0,-1,-2,-3" />
            </div>
            <div style="flex:1">
              <label for="sf-active">{{ t('sub.active') }}</label>
              <select id="sf-active" v-model="form.is_active"><option :value="true">{{ t('sub.yes') }}</option><option :value="false">{{ t('sub.no') }}</option></select>
            </div>
            <div style="flex:1">
              <label for="sf-auto">{{ t('sub.autoRenew') }}</label>
              <select id="sf-auto" v-model="form.auto_renew"><option :value="true">{{ t('sub.yes') }}</option><option :value="false">{{ t('sub.no') }}</option></select>
            </div>
          </div>
          <div class="row" v-if="form.id">
            <div style="flex:1">
              <label for="sf-archived">{{ t('sub.archive') }}</label>
              <select id="sf-archived" v-model="form.archived"><option :value="false">{{ t('sub.no') }}</option><option :value="true">{{ t('sub.yes') }}</option></select>
            </div>
          </div>
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secPrice') }}</div>
          <div class="row">
            <div style="flex:1">
              <label for="sf-amount">{{ t('sub.amount') }}</label>
              <input id="sf-amount" v-model.number="form.amount" type="number" step="0.01" />
            </div>
            <div style="flex:1">
              <label for="sf-currency">{{ t('sub.currency') }}</label>
              <select id="sf-currency" v-model="form.currency">
                <option v-for="c in currencies" :key="c.code" :value="c.code">{{ androidPreview ? currencyName(c, locale) : c.code + ' ' + c.symbol }}</option>
              </select>
              <button v-if="refState.currencies === 'err'" type="button" class="ref-retry" @click="retryRef('currencies')">{{ t('common.loadFailedRetry') }}</button>
            </div>
          </div>
          <template v-if="form.billing_type === 'recurring'">
            <div class="row">
              <div style="flex:1">
                <label for="sf-premium">{{ t('sub.premium') }}</label>
                <input id="sf-premium" v-model.number="form.premium_amount" type="number" step="0.01" />
              </div>
              <div style="flex:1">
                <label :aria-hidden="true">&nbsp;</label>
                <select v-model="form.currency" :aria-label="t('sub.currency')">
                  <option v-for="c in currencies" :key="c.code" :value="c.code">{{ androidPreview ? currencyName(c, locale) : c.code + ' ' + c.symbol }}</option>
                </select>
              </div>
            </div>
            <div class="row">
              <div style="flex:1">
                <label for="sf-remaining">{{ t('sub.remaining') }}（<button type="button" class="est-link" @click.prevent="estimateRemaining">{{ t('sub.estimateRemaining') }}</button>）</label>
                <input id="sf-remaining" v-model.number="form.remaining_value" type="number" step="0.01" :placeholder="form.amount" />
              </div>
              <div style="flex:1">
                <label :aria-hidden="true">&nbsp;</label>
                <select v-model="form.currency" :aria-label="t('sub.currency')">
                  <option v-for="c in currencies" :key="c.code" :value="c.code">{{ androidPreview ? currencyName(c, locale) : c.code + ' ' + c.symbol }}</option>
                </select>
              </div>
            </div>
            <div class="row">
              <div style="flex:1">
                <label>{{ t('sub.firstCycle') }}</label>
                <div class="num" style="padding:8px 0">{{ firstCycle.toFixed(2) }}</div>
              </div>
              <div style="flex:1">
                <label :aria-hidden="true">&nbsp;</label>
                <select v-model="form.currency" :aria-label="t('sub.currency')">
                  <option v-for="c in currencies" :key="c.code" :value="c.code">{{ androidPreview ? currencyName(c, locale) : c.code + ' ' + c.symbol }}</option>
                </select>
              </div>
            </div>
          </template>
        </div>

        <div class="block" v-if="form.billing_type === 'recurring'">
          <div class="block-t">{{ t('sub.secTrialCard') }}</div>
          <div class="row">
            <div style="flex:1"><label for="sf-trial">{{ t('sub.trialEnd') }}</label><input id="sf-trial" type="date" v-model="form.trial_end" /></div>
            <div style="flex:1"><label for="sf-cancel-by">{{ t('sub.cancelBy') }}</label><input id="sf-cancel-by" type="date" v-model="form.cancel_by" /></div>
          </div>
          <div class="row">
            <div style="flex:1"><label for="sf-card4">{{ t('sub.cardLast4') }}</label><input id="sf-card4" v-model="form.card_last4" maxlength="4" placeholder="4242" /></div>
            <div style="flex:1"><label for="sf-card-exp">{{ t('sub.cardExpiry') }}</label><input id="sf-card-exp" v-model="form.card_expiry" placeholder="MM/YY" /></div>
          </div>
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secClassify') }}</div>
          <div class="row">
            <div style="flex:1">
              <select id="sf-pay" v-model="form.payment_method_id" :aria-label="t('sub.payment')">
                <option :value="null">—</option>
                <option v-for="p in methods" :key="p.id" :value="p.id">{{ p.icon }} {{ androidPreview ? paymentName(p, locale) : p.name }}</option>
              </select>
              <button v-if="refState.methods === 'err'" type="button" class="ref-retry" @click="retryRef('methods')">{{ t('common.loadFailedRetry') }}</button>
            </div>
          </div>
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secFamily') }}</div>
          <div class="chips">
            <span v-for="(m, i) in form.family_members" :key="i" class="chip">
              {{ m }} <button class="chip-x" :aria-label="t('sub.delete')" @click="form.family_members.splice(i, 1)" v-html="icon('x')"></button>
            </span>
          </div>
          <div class="row">
            <input v-model="newMember" :aria-label="t('sub.familyPh')" :placeholder="t('sub.familyPh')" @keyup.enter="addMember" style="flex:1" />
            <button class="btn ghost sm" @click="addMember">{{ t('sub.familyAdd') }}</button>
          </div>
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secBundle') }}</div>
          <div class="row radio-row">
            <label class="rb"><input type="radio" value="none" v-model="bundleMode" /> {{ t('sub.bundleNone') }}</label>
            <label class="rb"><input type="radio" value="join" v-model="bundleMode" /> {{ t('sub.bundleJoin') }}</label>
            <label class="rb"><input type="radio" value="create" v-model="bundleMode" /> {{ t('sub.bundleCreate') }}</label>
          </div>
          <select v-if="bundleMode === 'join'" :aria-label="t('sub.bundleJoin')" v-model="form.bundle_id">
            <option :value="null">—</option>
            <option v-for="b in bundles" :key="b.id" :value="b.id">{{ b.name }}</option>
          </select>
          <button v-if="refState.bundles === 'err'" type="button" class="ref-retry" @click="retryRef('bundles')">{{ t('common.loadFailedRetry') }}</button>
          <input v-if="bundleMode === 'create'" v-model="newBundleName" :aria-label="t('sub.bundleName')" :placeholder="t('sub.bundleName')" />
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secExtra') }}</div>
          <label for="sf-url">{{ t('sub.website') }}</label>
          <input id="sf-url" v-model="form.url" placeholder="https://..." />
          <label for="sf-notes">{{ t('sub.notes') }}</label>
          <textarea id="sf-notes" v-model="form.notes" rows="2"></textarea>
        </div>

        <div class="block">
          <div class="block-t">{{ t('sub.secCalendar') }}</div>
          <label class="rb"><input type="checkbox" v-model="form.show_in_calendar" /> {{ t('sub.showInCalendar') }}</label>
        </div>

        <p v-if="formErr" ref="formErrEl" class="err" role="alert" tabindex="-1">{{ formErr }}</p>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button class="btn ghost" @click="closeForm">{{ t('sub.cancel') }}</button>
          <button class="btn" :disabled="saving" @click="save">{{ t('sub.save') }}</button>
        </div>
    </BaseModal>

    <!-- 保存时新归档的确认框（防误归档，挂在表单弹窗之上） -->
    <SubscriptionArchiveDialog ref="archiveDlg" />

    <!-- 分类与商家：选分类（分组标题行）或选商家（展开后点商家），底部吸底栏可新建分类 / 不分类 -->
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

    <div class="toast-wrap" role="status" aria-live="polite">
      <div v-for="tst in toasts" :key="tst.id" class="toast" :class="tst.type"
           :role="tst.type === 'err' ? 'alert' : null">{{ tst.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { todayYMD } from '../billing-date.js'
import { computed, inject, nextTick, reactive, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../api'
import { icon } from '../icons'
import SubIcon from './SubIcon.vue'
import BaseModal from './BaseModal.vue'
import SubscriptionArchiveDialog from './SubscriptionArchiveDialog.vue'
import { findCategoryByKey, groupItemsVisible, createCategory, unmatchedCategories } from '../category-picker.js'
import { paymentName, currencyName } from '../android-preview/display-names.js'

const { t, locale } = useI18n()
const emit = defineEmits(['saved'])
const androidPreview = inject('preview', null)
const showForm = ref(false)
const archiveDlg = ref(null)

// 参考数据由组件自加载：首次打开时拉取，仪表盘与订阅管理页共用同一组件。
// 四样轻选项各自独立加载、独立成败：一项失败只影响自己的控件并可单独重试，不连累其他项；
// 图标库最重，移出捆绑加载，改由 ensureIconLib() 按需懒加载。
const currencies = ref([])
const categories = ref([])
const methods = ref([])
const bundles = ref([])
const iconLib = ref([])
const REF_DEFS = [
  { key: 'currencies', url: '/api/currencies', target: currencies },
  { key: 'categories', url: '/api/categories', target: categories },
  { key: 'methods', url: '/api/payment-methods', target: methods },
  { key: 'bundles', url: '/api/bundles', target: bundles }
]
// 每样参考数据的状态：idle 未加载 | loading 加载中 | ok 已加载 | err 失败待重试
const refState = reactive(Object.fromEntries(REF_DEFS.map((d) => [d.key, 'idle'])))
async function loadRef(def) {
  if (refState[def.key] === 'loading' || refState[def.key] === 'ok') return
  refState[def.key] = 'loading'
  try {
    const { data } = await api.get(def.url)
    def.target.value = data
    refState[def.key] = 'ok'
  } catch { refState[def.key] = 'err' }
}
function retryRef(key) {
  const def = REF_DEFS.find((d) => d.key === key)
  if (def) { refState[key] = 'idle'; return loadRef(def) }
}
function ensureLoaded() { return Promise.all(REF_DEFS.map(loadRef)) }

// 图标库懒加载：名称联想、图标折叠区、「按分类浏览」三个入口哪个先用哪个触发，只拉一次；
// 失败只影响图标相关区域（联想 / 网格 / 分类浏览），带自己的重试，表单其余部分照常可用。
const iconLibState = ref('idle')
async function ensureIconLib() {
  if (iconLibState.value === 'loading' || iconLibState.value === 'ok') return
  iconLibState.value = 'loading'
  try {
    const { data } = await api.get('/api/icons/library')
    iconLib.value = data
    iconLibState.value = 'ok'
    onNameInput() // 联想可能在库加载完成前就已触发过，数据到位后按当前输入补算一次
  } catch { iconLibState.value = 'err' }
}
function retryIconLib() { iconLibState.value = 'idle'; return ensureIconLib() }
function onIconLibToggle(e) { if (e.target.open) ensureIconLib() }

const toasts = ref([])
let toastId = 0
function toast(msg, type = 'ok') {
  const id = ++toastId
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== id) }, 2600)
}

let initialForm = ''
let initialArchived = false
function confirmFormExit() {
  return !androidPreview || !showForm.value || formSnapshot() === initialForm || window.confirm(t('mobile.unsaved'))
}
function closeForm() { if (confirmFormExit()) showForm.value = false }
onBeforeRouteLeave(() => confirmFormExit())
onBeforeRouteUpdate(() => confirmFormExit())

const formErr = ref('')
const formErrEl = ref(null)
const saving = ref(false)
const form = ref({})
const newMember = ref('')
const workerWeb = import.meta.env.VITE_WORKER_WEB
const iconUrl = ref('')
const bundleMode = ref('none')
const newBundleName = ref('')
function formSnapshot() { return JSON.stringify({ form: form.value, bundleMode: bundleMode.value, newBundleName: newBundleName.value, newMember: newMember.value, iconUrl: iconUrl.value }) }
const suggestions = ref([])

const showBrowser = ref(false)
const browserQ = ref('')

function blank() {
  return {
    id: null, name: '', plan: '', icon: '', amount: 0, premium_amount: 0, remaining_value: null, currency: 'CNY',
    category_id: null, payment_method_id: null, bundle_id: null, billing_type: 'recurring',
    cycle: 'month', cycle_count: 1, start_date: todayYMD(),
    next_renewal_date: '', end_date: null, url: '', notes: '', remark: '', ipv4: '', ipv6: '',
    remind_days_before: '7,6,5,4,3,2,1,0,-1,-2,-3', auto_renew: false, is_active: true, archived: false,
    show_in_calendar: true, family_members: [],
    trial_end: null, cancel_by: null, card_last4: '', card_expiry: ''
  }
}

// 下次续费日期不再自动推导：由用户按原周期手动填写（开始日期是支付实际发生日期，收购场景下不是周期起点）
const firstCycle = computed(() => {
  const f = form.value
  if (f.billing_type === 'one_time') return Number(f.amount) || 0
  const remaining = f.remaining_value == null || f.remaining_value === '' ? Number(f.amount) || 0 : Number(f.remaining_value) || 0
  return (Number(f.premium_amount) || 0) + remaining
})
function minusOneCycle(ymd, cycle, count) {
  const [y, m, d] = ymd.split('-').map(Number)
  if (cycle === 'day' || cycle === 'week') {
    const dt = new Date(Date.UTC(y, m - 1, d)); dt.setUTCDate(dt.getUTCDate() - (cycle === 'week' ? 7 : 1) * count)
    return dt.toISOString().slice(0, 10)
  }
  const idx = (m - 1) - (cycle === 'year' ? 12 : 1) * count
  const yy = y + Math.floor(idx / 12), mm = ((idx % 12) + 12) % 12 + 1
  const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate()
  return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`
}
function estimateRemaining() {
  const f = form.value
  if (!f.start_date || !f.next_renewal_date) return
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
  const remain = days(f.start_date, f.next_renewal_date)
  const full = days(minusOneCycle(f.next_renewal_date, f.cycle, f.cycle_count), f.next_renewal_date)
  if (remain > 0 && full > 0) f.remaining_value = Math.round((Number(f.amount) || 0) * remain / full * 100) / 100
}

async function openNew() {
  await ensureLoaded()
  form.value = blank(); formErr.value = ''; bundleMode.value = 'none'
  newBundleName.value = ''; suggestions.value = []; showForm.value = true
  newMember.value = ''; iconUrl.value = ''
  initialForm = formSnapshot()
}
async function openEdit(s) {
  await ensureLoaded()
  initialArchived = !!s.archived
  form.value = { ...s, archived: !!s.archived, premium_amount: s.premium_amount ?? 0, remaining_value: s.remaining_value ?? null, next_renewal_date: s.next_renewal_date || '', family_members: [...(s.family_members || [])] }
  formErr.value = ''; suggestions.value = []
  bundleMode.value = s.bundle_id ? 'join' : 'none'
  newBundleName.value = ''
  newMember.value = ''; iconUrl.value = ''
  showForm.value = true
  initialForm = formSnapshot()
}

function onNameInput() {
  const q = (form.value.name || '').toLowerCase().trim()
  if (q.length >= 1) ensureIconLib() // 需要出服务联想时才拉图标库
  suggestions.value = q.length < 1 ? []
    : iconLib.value.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 6)
}
// 服务库分类 key -> 用户分类 id 的匹配在 category-picker.js（findCategoryByKey）
// 表单当前选中的分类（已加载分类里找不到时视为未选）
const currentCategory = computed(() => categories.value.find((c) => c.id === form.value.category_id) || null)
const isVpsCategory = computed(() => {
  const c = categories.value.find((x) => x.id === form.value.category_id)
  if (!c) return false
  return (c.name || '').toLowerCase().includes('vps') || (c.name || '').includes('服务器')
})

function pickService(s) {
  form.value.name = s.name
  form.value.icon = s.icon
  if (!form.value.url && s.website) form.value.url = s.website
  // 自动带出分类（按服务库分类映射到用户分类）
  if (s.category) {
    const cid = findCategoryByKey(categories.value, s.category)
    if (cid) form.value.category_id = cid
  }
  suggestions.value = []
}
// 联想列表打开时，Esc 只关列表，不关整个弹窗
function closeSuggest(e) {
  if (!suggestions.value.length) return
  e.stopPropagation()
  suggestions.value = []
}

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
function pickFromBrowser(s) { pickService(s); showBrowser.value = false }
// 没有任何服务库分组能匹配到的用户分类（自建 / 改名）：列在全部分组之后；匹配宇宙取服务库全部 key，与搜索过滤无关
const ownCategories = computed(() => unmatchedCategories(
  categories.value,
  [...new Set(iconLib.value.map((s) => s.category || 'other'))],
  browserQ.value
))

function addMember() {
  const v = newMember.value.trim()
  if (v) { form.value.family_members.push(v); newMember.value = '' }
}

async function importIconUrl() {
  if (!iconUrl.value.trim()) return
  try {
    const { data } = await api.post('/api/icons/from-url', { url: iconUrl.value.trim() })
    form.value.icon = data.url; iconUrl.value = ''
  } catch (e) { formErr.value = e.response?.data?.detail || 'Error' }
}
async function uploadIcon(e) {
  const file = e.target.files[0]
  if (!file) return
  const fd = new FormData()
  fd.append('file', file)
  try {
    const { data } = await api.post('/api/icons/upload', fd)
    form.value.icon = data.url
  } catch (err) { formErr.value = err.response?.data?.detail || 'Error' } finally { e.target.value = '' }
}

async function save() {
  if (saving.value) return
  saving.value = true
  formErr.value = ''
  try {
    if (bundleMode.value === 'create' && newBundleName.value.trim()) {
      const { data } = await api.post('/api/bundles', { name: newBundleName.value.trim() })
      form.value.bundle_id = data.id
      bundles.value.push(data)
    } else if (bundleMode.value === 'none') {
      form.value.bundle_id = null
    }
    const payload = { ...form.value }
    // 归档开关翻转时同步来源与日期；未翻转时保留订阅原有的归档信息（已随表单带入）
    if (payload.id) {
      if (payload.archived && !initialArchived) { payload.archived_via = 'manual'; payload.archived_at = todayYMD() }
      else if (!payload.archived && initialArchived) { payload.archived_at = null; payload.archived_via = null }
    }
    // 本次保存会变更归档状态时先过确认框防误操作；取消则中止保存、留在表单里
    if (payload.id && payload.archived && !initialArchived && !await archiveDlg.value.ask({ sub: payload })) { saving.value = false; return }
    if (payload.id && !payload.archived && initialArchived && !await archiveDlg.value.ask({ sub: payload, mode: 'unarchive' })) { saving.value = false; return }
    if (payload.billing_type === 'recurring' && !payload.next_renewal_date) { formErr.value = '请填写下次续费日期'; saving.value = false; return }
    if (!payload.next_renewal_date) delete payload.next_renewal_date
    if (payload.remaining_value === '' || payload.remaining_value == null) payload.remaining_value = null
    if (payload.premium_amount === '' || payload.premium_amount == null) payload.premium_amount = 0
    // 空日期串转 null，避免后端日期解析报错
    for (const k of ['trial_end', 'cancel_by']) if (!payload[k]) payload[k] = null
    for (const k of ['card_last4', 'card_expiry']) if (!payload[k]) payload[k] = null
    if (payload.id) await api.put(`/api/subscriptions/${payload.id}`, payload)
    else await api.post('/api/subscriptions', payload)
    showForm.value = false
    toast(t('settings.saved'))
    emit('saved')
  } catch (e) {
    formErr.value = e.response?.data?.detail || 'Error'
    // 表单很长，把焦点送到错误提示上（同时滚动到可见处），读屏也会立即播报
    await nextTick()
    formErrEl.value?.focus()
  } finally {
    saving.value = false
  }
}

defineExpose({ openNew, openEdit })
</script>

<style scoped>
.i { display: inline-flex; width: 16px; height: 16px; flex-shrink: 0; }
.i :deep(svg) { width: 100%; height: 100%; }
.err { color: var(--late); font-size: 13px; }
.ico { width: 18px; height: 18px; vertical-align: middle; border-radius: 4px; }
.est-link { background: none; border: 0; padding: 0; font: inherit; color: var(--primary); cursor: pointer; text-decoration: underline; }
.ref-retry { background: none; border: 0; padding: 2px 0; font: inherit; font-size: 12.5px; color: var(--late); cursor: pointer; text-decoration: underline; }

/* ---------- 表单 ---------- */
.block { padding: 4px 0 16px; margin-bottom: 14px; border-bottom: 1px solid var(--border); }
.block:last-of-type { border-bottom: 0; }
.block-t { font-size: 14px; font-weight: 650; color: var(--text); margin-bottom: 2px; }
.icon-pick { display: flex; align-items: flex-end; padding-bottom: 1px; }
.browse-btn { margin-top: 10px; }
.suggest { position: absolute; z-index: 5; left: 0; right: 0; background: var(--surface); border: 1px solid var(--border);
  border-radius: var(--radius-sm); box-shadow: var(--shadow-lg); margin-top: 4px; padding: 4px; }
.suggest-i { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; min-height: 38px; cursor: pointer;
  font: inherit; font-size: 14px; color: var(--text); text-align: left; border: 0; background: none; border-radius: 7px; }
.suggest-i:hover, .suggest-i:focus-visible { background: var(--surface-2); }
.icon-lib { margin-top: 10px; }
.icon-lib summary { cursor: pointer; font-size: 13px; color: var(--text-soft); padding: 6px 0; }
.icon-lib summary:hover { color: var(--text); }
.icon-lib .row label.btn { margin: 0; color: var(--text); }
.lib-grid { display: grid; grid-template-columns: repeat(auto-fill, 38px); gap: 6px; max-height: 160px; overflow: auto; }
.lib-ico { width: 38px; height: 38px; border-radius: 9px; padding: 6px; border: 1px solid var(--border); cursor: pointer;
  background: var(--surface); transition: border-color .12s, transform .12s; }
.lib-ico img { display: block; width: 100%; height: 100%; object-fit: contain; }
.lib-ico:hover, .lib-ico[aria-pressed="true"] { border-color: var(--primary); }
.lib-ico:hover { transform: scale(1.06); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.chips:empty { display: none; }
.chip { display: inline-flex; align-items: center; gap: 4px; background: var(--surface-2); color: var(--text);
  padding: 3px 4px 3px 10px; border-radius: 999px; font-size: 13px; }
.chip-x { width: 22px; height: 22px; display: inline-flex; padding: 5px; border: 0; border-radius: 50%; background: none;
  color: var(--text-soft); cursor: pointer; }
.chip-x:hover { background: var(--border); color: var(--text); }
.radio-row { gap: 18px; }
.rb { display: flex; align-items: center; gap: 8px; width: auto; margin: 6px 0; font-size: 14px; color: var(--text); cursor: pointer; }

/* ---------- 分类行 ---------- */
.cat-row { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 14px; }
.cat-label { color: var(--text-soft); }
.cat-name { color: var(--text); }
.cat-btn { margin-left: auto; }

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
