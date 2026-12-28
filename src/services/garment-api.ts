import type { Garment, GarmentAttributes, GarmentCategory } from '../types/fitting-room'
import { apiFetch } from './api-client'
import { shrinkForExtract } from './upload-image'
import { shrinkPhoto } from '../lib/shrink-photo'
import { appLanguage, t, tServer } from '../i18n'

/** Máy chủ chỉ lấy vân ảnh 72×64 để tìm món trùng. */
const DUPLICATE_CHECK_EDGE = 512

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
  /** Tên AI đặt bằng cả hai ngôn ngữ; máy chủ chỉ giữ khi `name` vẫn là một trong hai tên này. */
  names?: GarmentNames | null
}

export type GarmentNames = { vi: string; en: string }

const abortableDelay = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason); return }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
  const onAbort = () => { clearTimeout(timer); reject(signal?.reason) }
  signal?.addEventListener('abort', onAbort, { once: true })
})

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return tServer(data.message) ?? t('Yêu cầu không thành công.')
  } catch {
    return t('Yêu cầu không thành công.')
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
  names?: GarmentNames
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
      const pending = apiFetch('/api/garments')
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
    defaultCategory: GarmentCategory,
    options?: { single?: boolean; persist?: boolean; maxItems?: number; extractOutfit?: boolean; extractAccessories?: boolean; expectedUserId?: string },
  ): Promise<AiExtractResponse> {
    const form = new FormData()
    form.set('file', await shrinkForExtract(file))
    form.set('category', defaultCategory)
    // Chỉ tách 1 món đúng loại đã chọn, kể cả khi ảnh lộ các món khác.
    // Tên món do AI đặt theo ngôn ngữ giao diện đang dùng.
    form.set('language', appLanguage())
    if (options?.single) form.set('mode', 'single')
    // Lưu thẳng các món tạo được vào tủ (luồng "Thêm nhiều món từ 1 ảnh").
    if (options?.persist) form.set('persist', 'true')
    // Tách cả bộ: số món người dùng chọn (máy chủ giới hạn lại theo gói).
    if (!options?.single && options?.maxItems !== undefined) form.set('maxItems', String(options.maxItems))
    if (options?.extractOutfit) {
      form.set('extractOutfit', 'true')
    }
    if (options?.extractAccessories) {
      form.set('extractAccessories', 'true')
    }
    const headers = options?.expectedUserId ? { 'X-Fitsy-Account': options.expectedUserId } : undefined
    const response = await apiFetch('/api/garments/ai-extract', { method: 'POST', body: form, headers })
    if (!response.ok) throw new Error(await parseError(response))
    return (await response.json()) as AiExtractResponse
  },

  /**
   * Bắt đầu tách đồ chạy nền ở máy chủ, trả mã lượt ngay. Lưu mã lượt rồi gọi `waitAiExtract`:
   * đóng cửa sổ hay tải lại trang vẫn lấy lại được kết quả bằng mã này.
   */
  async startAiExtract(
    file: File,
    defaultCategory: GarmentCategory,
    options?: { single?: boolean; maxItems?: number; expectedUserId?: string },
  ): Promise<string> {
    const form = new FormData()
    form.set('file', await shrinkForExtract(file))
    form.set('category', defaultCategory)
    form.set('language', appLanguage())
    form.set('background', 'true')
    if (options?.single) form.set('mode', 'single')
    if (!options?.single && options?.maxItems !== undefined) form.set('maxItems', String(options.maxItems))
    const headers = options?.expectedUserId ? { 'X-Fitsy-Account': options.expectedUserId } : undefined
    const response = await apiFetch('/api/garments/ai-extract', { method: 'POST', body: form, headers })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { jobId: string }).jobId
  },

  /** Chờ lượt tách chạy nền xong. `signal` huỷ việc chờ (đóng cửa sổ), lượt ở máy chủ vẫn chạy tiếp. */
  async waitAiExtract(jobId: string, options?: { signal?: AbortSignal; expectedUserId?: string }): Promise<AiExtractResponse> {
    const headers = options?.expectedUserId ? { 'X-Fitsy-Account': options.expectedUserId } : undefined
    for (let attempt = 0; ; attempt += 1) {
      // Hỏi dồn lúc đầu (món đơn giản xong nhanh), sau đó thưa dần.
      if (attempt > 0) await abortableDelay(attempt < 5 ? 1_500 : 3_000, options?.signal)
      const response = await apiFetch(`/api/garments/ai-extract/jobs/${encodeURIComponent(jobId)}`, { headers, signal: options?.signal })
      if (!response.ok) throw new Error(await parseError(response))
      const job = await response.json() as
        | { status: 'running' }
        | { status: 'done'; result: AiExtractResponse }
        | { status: 'failed'; message: string }
      if (job.status === 'done') return job.result
      if (job.status === 'failed') throw new Error(tServer(job.message) ?? t('Yêu cầu không thành công.'))
    }
  },

  /** Bổ sung thuộc tính AI cho đồ cũ, từng lô; gọi lại tới khi remaining = 0. Không tốn lượt. */
  async backfillAttributes(): Promise<{ items: Garment[]; remaining: number }> {
    const response = await apiFetch('/api/garments/attributes/backfill', { method: 'POST' })
    if (!response.ok) throw new Error(await parseError(response))
    return (await response.json()) as { items: Garment[]; remaining: number }
  },

  async create(input: CreateGarmentInput): Promise<Garment> {
    const epoch = garmentsEpoch
    // Hai ô cùng một ảnh thì gửi cùng một bản đã thu nhỏ, để máy chủ nhận ra và chỉ lưu một lần.
    const frontOriginal = await shrinkPhoto(input.frontOriginal)
    const form = new FormData()
    form.set('name', input.name)
    form.set('category', input.category)
    form.set('frontOriginal', frontOriginal)
    form.set('frontProcessed', input.frontProcessed === input.frontOriginal ? frontOriginal : input.frontProcessed, 'front-removed.webp')
    if (input.attributes) form.set('attributes', JSON.stringify(input.attributes))
    if (input.names) form.set('names', JSON.stringify(input.names))
    if (input.backOriginal && input.backProcessed) {
      form.set('backOriginal', await shrinkPhoto(input.backOriginal))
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

  async update(id: string, input: { name?: string; category?: GarmentCategory }): Promise<Garment> {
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

  /** Món đã có trong tủ mà ảnh gốc trông giống ảnh sắp thêm (rỗng khi không trùng hoặc máy chủ lỗi). */
  async checkDuplicate(file: File, signal?: AbortSignal): Promise<Array<{ id: string; name: string }>> {
    const form = new FormData()
    form.set('file', await shrinkForExtract(file, DUPLICATE_CHECK_EDGE))
    const response = await apiFetch('/api/garments/duplicate-check', { method: 'POST', body: form, signal })
    if (!response.ok) return []
    const { matches } = await response.json() as { matches?: Array<{ id: string; name: string }> }
    return Array.isArray(matches) ? matches : []
  },

  /** Xoá nhiều món một lần; trả về id các món máy chủ đã xoá (món không còn tồn tại thì bỏ qua). */
  async deleteMany(ids: string[]): Promise<string[]> {
    const epoch = garmentsEpoch
    const deleted: string[] = []
    // Máy chủ nhận tối đa 200 món mỗi lần.
    for (let start = 0; start < ids.length; start += 200) {
      const response = await apiFetch('/api/garments/delete-many', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ids.slice(start, start + 200) }),
      })
      if (!response.ok) throw new Error(await parseError(response))
      deleted.push(...(await response.json() as { deleted: string[] }).deleted)
    }
    if (epoch !== garmentsEpoch) return deleted
    const current = cachedGarments
    garmentsEpoch += 1
    garmentsRequest = null
    const gone = new Set(deleted)
    if (current) rememberGarments(current.filter((item) => !gone.has(item.id)))
    return deleted
  },
}
