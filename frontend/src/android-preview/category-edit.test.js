import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')

const picker = read('../components/CategoryPickerDialog.vue')
const i18n = read('../i18n/index.js')

test('picker: edit button on matched group headers and own-category rows (not gated to worker web)', () => {
  assert.ok(picker.includes('@click="askEditGroupCategory(g)"'))
  assert.ok(picker.includes('@click="askEditCategory(c)"'))
  // 编辑按钮出现两次（分组头 + 自有行），且都不带 workerWeb 门槛（删除才有）
  assert.equal(picker.split("t('sub.editBtn')").length - 1, 2)
  assert.ok(!picker.includes('workerWeb && categoryIdForGroup(g)" type="button" class="btn ghost sm" @click="askEditGroupCategory'))
})

test('edit dialog: name / icon with live preview / color swatches, save via PUT without password', () => {
  assert.ok(picker.includes("t('sub.editCategory')"))
  assert.ok(picker.includes('v-model="editName"'))
  assert.ok(picker.includes('v-model="editIcon"'))
  assert.ok(picker.includes('cat-icon-preview'))
  assert.ok(picker.includes('{{ editIcon }}'))
  assert.ok(picker.includes('editSwatches'))
  assert.ok(picker.includes('api.put(`/api/categories/${id}`'))
  // 编辑弹窗里没有密码框（与删除分类的密码确认分开）
  const editBlock = picker.slice(picker.indexOf('v-if="editCatTarget"'), picker.indexOf('v-if="delCatTarget"'))
  assert.ok(!editBlock.includes('type="password"'))
})

test('edit save: duplicate-name guard, in-place list replacement, saved toast', () => {
  assert.ok(picker.includes('findCategoryByName(categories.value, name)'))
  assert.ok(picker.includes("t('sub.catNameDup')"))
  assert.ok(picker.includes("t('sub.catNameRequired')"))
  assert.ok(picker.includes('categories.value[i] = data'))
  assert.ok(picker.includes("toast(t('sub.catSaved'))"))
  // 当前颜色不在色板时排最前，保证老分类的已选颜色可见
  assert.ok(picker.includes('!CAT_COLORS.includes(editColor.value)'))
})

test('i18n: edit-category keys exist in zh', () => {
  assert.ok(i18n.includes("editCategory: '编辑分类'"))
  assert.ok(i18n.includes("editBtn: '编辑'"))
  assert.ok(i18n.includes("catColor: '颜色'"))
})
