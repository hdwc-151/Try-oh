import type { OutfitAffinity } from '../features/outfits/recommendation/types'
import { apiFetch } from './api-client'

/**
 * Tín hiệu hành vi để gợi ý học theo gu (khớp /api/outfit-feedback ở máy chủ). Gửi nền, lỗi thì
 * bỏ qua: không bao giờ chặn thao tác của người dùng.
 */
export type OutfitFeedbackKind = 'applied' | 'skipped' | 'swapped'

const MAX_IDS = 8

export async function fetchOutfitAffinity(): Promise<OutfitAffinity | null> {
  try {
    const response = await apiFetch('/api/outfit-feedback/affinity')
    if (!response.ok) return null
    const body = await response.json() as Partial<OutfitAffinity>
    return { items: body.items ?? {}, pairs: body.pairs ?? {} }
  } catch {
    return null
  }
}

export function sendOutfitFeedback(kind: OutfitFeedbackKind, garmentIds: string[], removedId?: string): void {
  const ids = [...new Set(garmentIds)].slice(0, MAX_IDS)
  if (ids.length === 0 || (kind === 'swapped' && (!removedId || !ids.includes(removedId)))) return
  void apiFetch('/api/outfit-feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(kind === 'swapped' ? { kind, garmentIds: ids, removedId } : { kind, garmentIds: ids }),
  }).catch(() => undefined)
}
