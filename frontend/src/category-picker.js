// 「分类与商家」弹窗的纯逻辑：服务库分组 → 用户分类的匹配、新建分类的去重与排序、分组展开判定。
// 抽成纯模块以便行为测试；SubscriptionForm.vue 只负责状态与接线。

// 服务库分类 key -> 在用户分类名中查找的关键字
export const CAT_KEYWORDS = {
  streaming: 'streaming', music: 'music', ai: 'ai', gaming: 'gaming', vps: 'vps',
  carrier: 'carrier', cloud: 'cloud', software: 'software', domain: 'domain',
  education: 'education', news: 'news', fitness: 'fitness', membership: 'membership'
}

// 按服务库分类 key 找用户分类 id；找不到（或 key 未知）返回 null
export function findCategoryByKey(categories, key) {
  const kw = CAT_KEYWORDS[key]
  if (!kw) return null
  const hit = (categories || []).find((c) => (c.name || '').toLowerCase().includes(kw))
  return hit ? hit.id : null
}

// 按名称找已有分类：trim 后不区分大小写完全一致才算重名
export function findCategoryByName(categories, name) {
  const target = (name || '').trim().toLowerCase()
  if (!target) return null
  return (categories || []).find((c) => (c.name || '').trim().toLowerCase() === target) || null
}

// 新分类的 sort：现有最大 sort + 1；无分类（或无有效 sort）时为 0
export function nextCategorySort(categories) {
  const sorts = (categories || []).map((c) => Number(c.sort)).filter((n) => Number.isFinite(n))
  return sorts.length ? Math.max(...sorts) + 1 : 0
}

// 分组商家是否显示：有搜索词时含命中商家的分组强制展开；无搜索词时看会话内的展开状态（默认折叠）
export function groupItemsVisible(expanded, key, query) {
  if ((query || '').trim()) return true
  return !!expanded && expanded.has(key)
}

// 新建分类：名字为空返回 null；重名直接返回已有分类、不发请求（created=false）；
// 否则 POST /api/categories 创建（默认图标/颜色，sort 排最后），返回 { category, created: true }。
export async function createCategory(api, categories, rawName) {
  const name = (rawName || '').trim()
  if (!name) return null
  const existing = findCategoryByName(categories, name)
  if (existing) return { category: existing, created: false }
  const { data } = await api.post('/api/categories', { name, icon: '📦', color: '#6b7280', sort: nextCategorySort(categories) })
  return { category: data, created: true }
}
