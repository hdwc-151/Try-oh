import type { Garment, GarmentAttributes, GarmentCategory } from '../types/fitting-room'
import type { GarmentTagId, GarmentTypeId } from '../shared/wardrobe/garment-catalog'
import type { WardrobeLanguage } from '../shared/wardrobe/ui-language'
import { apiFetch } from './api-client'

const GARMENT_CACHE_TTL_MS = 15_000
let cachedGarments: Garment[] | null = null
let garmentsExpireAt = 0
let garmentsRequest: Promise<Garment[]> | null = null
let garmentsEpoch = 0

const rememberGarments = (items: Garment[]) => {
  cachedGarments = items
  garmentsExpireAt = Date.now() + GARMENT_CACHE_TTL_MS
  return items
}

type GarmentListResponse = { items: Garment[] }

export class GarmentRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export type CreateGarmentInput = {
  name: string
  category: GarmentCategory
  frontOriginal: File
  frontProcessed: Blob
  backOriginal: File | null
  backProcessed: Blob | null
  expectedUserId?: string
  /** Thuộc tính AI của món (nếu lấy từ kết quả tách đồ). */
  attributes?: GarmentAttributes | null
  itemType?: GarmentTypeId | null
  tags?: GarmentTagId[]
}

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return data.message ?? 'Yêu cầu không thành công.'
  } catch {
    return 'Yêu cầu không thành công.'
  }
}

export type AiExtractedGarment = {
  id: string
  category: GarmentCategory
  name: string
  description: string
  studioImageUrl: string
  isAiGenerated: boolean
  attributes?: GarmentAttributes
}

export type AiExtractResponse = {
  items: AiExtractedGarment[]
  /** Món nhận ra nhưng không tạo được ảnh (không lưu, không tính lượt). Máy chủ cũ không gửi trường này. */
  failed?: Array<{ category: GarmentCategory; name: string; reason: 'moderated' | 'failed' | 'not_detected' }>
  /** Chỉ có khi gửi persist: các món đã được máy chủ lưu thẳng vào tủ. */
  garments?: Garment[]
}

export const garmentApi = {
  clearCache: () => {
    garmentsEpoch += 1
    cachedGarments = null
    garmentsExpireAt = 0
    garmentsRequest = null
  },
  async list(options?: { force?: boolean }): Promise<Garment[]> {
    if (!options?.force && cachedGarments && Date.now() < garmentsExpireAt) return cachedGarments
    if (!garmentsRequest) {
      const epoch = garmentsEpoch
      const pending = fetch('/api/garments')
        .then(async (response) => {
          if (!response.ok) throw new Error(await parseError(response))
          const items = ((await response.json()) as GarmentListResponse).items
          return epoch === garmentsEpoch ? rememberGarments(items) : items
        })
      garmentsRequest = pending
      const clearPending = () => { if (garmentsRequest === pending) garmentsRequest = null }
      void pending.then(clearPending, clearPending)
    }
    return garmentsRequest
  },

  async aiExtract(
    file: File,
    defaultCategory: GarmentCategory | 'auto',
    options?: { single?: boolean; persist?: boolean; extractOutfit?: boolean; extractAccessories?: boolean; expectedUserId?: string
      output?: 'studio' | 'crop' | 'original'; language?: WardrobeLanguage; itemType?: GarmentTypeId; importKey?: string },
  ): Promise<AiExtractResponse> {
    const form = new FormData()
    form.set('file', file)
    form.set('category', defaultCategory)
    // Chỉ tách 1 món đúng loại đã chọn, kể cả khi ảnh lộ các món khác.
    if (options?.single) form.set('mode', 'single')
    // Lưu thẳng các món tạo được vào tủ (luồng "Tách đồ từ outfit").
    if (options?.persist) form.set('persist', 'true')
    if (options?.output) form.set('output', options.output)
    if (options?.language) form.set('language', options.language)
    if (options?.itemType) form.set('itemType', options.itemType)
    if (options?.extractOutfit) {
      form.set('extractOutfit', 'true')
    }
    if (options?.extractAccessories) {
      form.set('extractAccessories', 'true')
    }
    const headers = new Headers()
    if (options?.expectedUserId) headers.set('X-Fitsy-Account', options.expectedUserId)
    if (options?.importKey) headers.set('Idempotency-Key', options.importKey)
    const response = await apiFetch('/api/garments/ai-extract', { method: 'POST', body: form, headers })
    if (!response.ok) throw new GarmentRequestError(await parseError(response), response.status)
    return (await response.json()) as AiExtractResponse
  },

  /** Bổ sung thuộc tính AI cho đồ cũ, từng lô; gọi lại tới khi remaining = 0. Không tốn lượt. */
  async backfillAttributes(): Promise<{ items: Garment[]; remaining: number }> {
    const response = await apiFetch('/api/garments/attributes/backfill', { method: 'POST' })
    if (!response.ok) throw new Error(await parseError(response))
    return (await response.json()) as { items: Garment[]; remaining: number }
  },

  async create(input: CreateGarmentInput): Promise<Garment> {
    const epoch = garmentsEpoch
    const form = new FormData()
    form.set('name', input.name)
    form.set('category', input.category)
    form.set('frontOriginal', input.frontOriginal)
    form.set('frontProcessed', input.frontProcessed, 'front-removed.webp')
    if (input.attributes) form.set('attributes', JSON.stringify(input.attributes))
    if (input.itemType !== undefined) form.set('itemType', input.itemType ?? '')
    if (input.tags !== undefined) form.set('tags', JSON.stringify(input.tags))
    if (input.backOriginal && input.backProcessed) {
      form.set('backOriginal', input.backOriginal)
      form.set('backProcessed', input.backProcessed, 'back-removed.webp')
    }

    const headers = input.expectedUserId ? { 'X-Fitsy-Account': input.expectedUserId } : undefined
    const response = await apiFetch('/api/garments', { method: 'POST', body: form, headers })
    if (!response.ok) throw new Error(await parseError(response))
    const garment = await response.json() as Garment
    if (epoch !== garmentsEpoch) return garment
    const current = cachedGarments
    garmentsEpoch += 1
    garmentsRequest = null
    if (current) rememberGarments([garment, ...current])
    return garment
  },

  async update(id: string, input: { name?: string; category?: GarmentCategory; itemType?: GarmentTypeId | null; tags?: GarmentTagId[] }): Promise<Garment> {
    const epoch = garmentsEpoch
    const response = await apiFetch(`/api/garments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    const garment = await response.json() as Garment
    if (epoch !== garmentsEpoch) return garment
    const current = cachedGarments
    garmentsEpoch += 1
    garmentsRequest = null
    if (current) rememberGarments(current.map((item) => item.id === id ? garment : item))
    return garment
  },

  async delete(id: string): Promise<void> {
    const epoch = garmentsEpoch
    const response = await apiFetch(`/api/garments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) throw new Error(await parseError(response))
    if (epoch !== garmentsEpoch) return
    const current = cachedGarments
    garmentsEpoch += 1
    garmentsRequest = null
    if (current) rememberGarments(current.filter((item) => item.id !== id))
  },
}
