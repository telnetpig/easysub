// 内置服务库图标的三种形态：
// - 有缓存 PNG 的服务：记录里存 `/preview-icons/<slug>.png`（应用自带文件，离线可用）；
// - 无缓存 PNG 的服务：记录里存 `/api/icons/library/<slug>.png`（库路径）；
// - 字母兜底图：本地现生成的 SVG data URL，只用于显示，绝不写入记录、也绝不上传
//   （服务端只收 PNG/JPEG/WebP/GIF，上传 SVG 会让整批同步失败）。
import seed from './seed.json' with { type: 'json' }
import cachedIcons from './cached-icons.json' with { type: 'json' }

export const SVG_TILE_PREFIX = 'data:image/svg+xml,'
export const SUPPORTED_ICON_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export function isSvgTile(v) {
  return typeof v === 'string' && v.startsWith(SVG_TILE_PREFIX)
}

export function libraryIconPath(slug) {
  return `/api/icons/library/${slug}.png`
}

// 服务名 → 库路径；对不上服务库时返回 null（调用方保留原值）。
export function libraryIconPathForName(name) {
  const service = seed.catalog.find(s => s.name === name || name?.startsWith(s.name))
  return service ? libraryIconPath(service.slug) : null
}

// 字母兜底图：与服务库接口返回的占位图同一份画法（绿底 + 首字母）。
export function letterTileDataUrl(name) {
  const letter = (name || '?').slice(0, 1).replace(/[<>&]/g, '')
  return SVG_TILE_PREFIX + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#e3f3ec"/><text x="32" y="43" text-anchor="middle" fill="#12805c" font-size="36" font-family="sans-serif">${letter}</text></svg>`)
}

// 选服务时写入记录的图标：字母兜底图换成库路径，其余原样。
export function storedIconForService(service) {
  if (!service) return ''
  return isSvgTile(service.icon) ? libraryIconPath(service.slug) : service.icon
}

// 显示时把库路径解析成真正能画出来的图：有缓存 PNG 就用真图，没有就画字母兜底。
export function resolveLibraryIcon(icon, name) {
  const match = typeof icon === 'string' && icon.match(/^\/api\/icons\/library\/([\w.-]+)\.png$/)
  if (!match) return icon
  return cachedIcons.includes(match[1]) ? `/preview-icons/${match[1]}.png` : letterTileDataUrl(name)
}
