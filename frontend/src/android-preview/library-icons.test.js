import test from 'node:test'
import assert from 'node:assert/strict'
import { isSvgTile, letterTileDataUrl, libraryIconPath, libraryIconPathForName, resolveLibraryIcon, storedIconForService, SVG_TILE_PREFIX } from './library-icons.js'

test('uncached services resolve to the library path, never to an SVG tile', () => {
  assert.equal(libraryIconPathForName('BandwagonHost 搬瓦工'), '/api/icons/library/bandwagonhost_com.png')
  assert.equal(libraryIconPathForName('BandwagonHost 搬瓦工-备用'), '/api/icons/library/bandwagonhost_com.png')
  assert.equal(libraryIconPathForName('BandwagonHost'), null)
  assert.equal(libraryIconPathForName('不存在的服务'), null)
  assert.equal(libraryIconPathForName(null), null)
})

test('picking a service stores the library path when it has no cached PNG', () => {
  const tile = letterTileDataUrl('BandwagonHost 搬瓦工')
  assert.ok(isSvgTile(tile))
  assert.equal(storedIconForService({ slug: 'bandwagonhost_com', icon: tile }), '/api/icons/library/bandwagonhost_com.png')
  assert.equal(storedIconForService({ slug: 'netflix_com', icon: '/preview-icons/netflix_com.png' }), '/preview-icons/netflix_com.png')
  assert.equal(storedIconForService(null), '')
})

test('a stored library path displays as the real PNG when cached, as the letter tile when not', () => {
  assert.equal(resolveLibraryIcon('/api/icons/library/netflix_com.png', 'Netflix'), '/preview-icons/netflix_com.png')
  // A slug with no cached PNG (synthetic here, so the icon backfill can never flip this case).
  const tile = resolveLibraryIcon('/api/icons/library/no_such_service_xyz.png', 'No Such Service')
  assert.ok(tile.startsWith(SVG_TILE_PREFIX))
  assert.ok(tile.includes('N'))
  assert.equal(resolveLibraryIcon('/preview-icons/netflix_com.png', 'Netflix'), '/preview-icons/netflix_com.png')
  assert.equal(resolveLibraryIcon('🎬', 'Netflix'), '🎬')
  assert.equal(resolveLibraryIcon(null, 'Netflix'), null)
})

test('the letter tile uses the same artwork as the library endpoint', () => {
  const tile = letterTileDataUrl('BandwagonHost 搬瓦工')
  assert.ok(tile.includes('%3Csvg'))
  assert.ok(tile.includes('e3f3ec'))
  assert.ok(tile.includes('12805c'))
  assert.equal(letterTileDataUrl(''), SVG_TILE_PREFIX + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#e3f3ec"/><text x="32" y="43" text-anchor="middle" fill="#12805c" font-size="36" font-family="sans-serif">?</text></svg>'))
  assert.equal(libraryIconPath('bandwagonhost_com'), '/api/icons/library/bandwagonhost_com.png')
})
