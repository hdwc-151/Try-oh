import { CITIES } from './cities.js'
import { STARTER_CLOSET_ITEMS as catalog } from './catalog.js'
import { occasionGroups } from './occasions.js'
import { evaluateOutfit } from './engine.js'
import { nextStarterOutfit } from './nextStarterOutfit.js'
import { compareOutfitScores } from './score-comparison.js'
import { mixModes, scoreCreativeMix, type MixMode } from './creative-score.js'

export type Closet = { itemIds: string[]; revision: number }
export const emptyCloset = (): Closet => ({ itemIds: [], revision: 0 })

export function validCloset(ids: unknown): ids is string[] {
  if (!Array.isArray(ids) || ids.length < 4 || new Set(ids).size !== ids.length) return false
  const items = catalog.filter(item => ids.includes(item.id))
  return items.length === ids.length && items.some(i => i.category === 'top') && items.some(i => i.category === 'bottom')
}

export function closetOptions(closet: Closet) {
  return { ...closet, catalog: catalog.map(({ id, name, category, dominantHex }) => ({ id, name, category, dominantHex })), occasions: occasionGroups, cities: CITIES.map(({ id, name }) => ({ id, name })) }
}

export function preview(closet: Closet, body: Record<string, unknown>) {
  const available = catalog.filter(i => !closet.revision || closet.itemIds.includes(i.id))
  const ids = body.itemIds
  if (!Array.isArray(ids) || !Array.isArray(body.lockedIds)) return null
  const items = available.filter(i => ids.includes(i.id))
  if (items.length !== ids.length || !items.some(i => i.category === 'top') || !items.some(i => i.category === 'bottom')
      || new Set(items.map(i => i.category)).size !== items.length || !body.lockedIds.every(id => ids.includes(id))) return null
  const t = body.temperatureC
  if (t != null && (typeof t !== 'number' || !Number.isFinite(t) || Math.abs(t) > 60)) return null
  const weather = typeof t === 'number' ? { temperatureC: t } : undefined
  const occasion = typeof body.occasion === 'string' ? body.occasion : undefined
  const locks = body.lockedIds
  const locked = new Set(items.filter(i => locks.includes(i.id)).map(i => i.category))
  const mode = mixModes.find(mode => mode === body.mode)
  const recent = Array.isArray(body.recent)
    ? body.recent.slice(-8).filter((key): key is string => typeof key === 'string' && key.length <= 160)
    : []
  const mix = mode ? { mode, recent } : undefined
  const next = body.suggest === true ? nextStarterOutfit(available, items, locked, occasion, weather, mix) : undefined
  const selected = next ?? items
  const evaluation = evaluateOutfit(selected, { occasion, weather })
  const comparison = next ? compareOutfitScores(evaluateOutfit(items, { occasion, weather }), evaluation) : undefined
  const creative = mode && next ? scoreCreativeMix(evaluation.score, selected, items, mode, recent) : undefined
  return { itemIds: selected.map(i => i.id), changed: Boolean(next), evaluation, comparison, creative }
}

export type StarterClosetOptions = ReturnType<typeof closetOptions>
export type StarterPreviewResult = NonNullable<ReturnType<typeof preview>>
export type StarterMixMode = MixMode
