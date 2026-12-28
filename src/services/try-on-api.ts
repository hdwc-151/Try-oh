import { shrinkPhoto } from '../lib/shrink-photo'
import type { KocFeedPost, KocRemixRef } from '../../server/koc/types'
import { applyOutfitCustomizations, removeOutfitCustomization } from './outfit-customizations'
import type { CreditStatus, GeneratedTryOnResult, SavedOutfit, TryOnAngle, TryOnResult } from '../types/fitting-room'
import { apiFetch, shareInflight } from './api-client'
import { accountHeaders } from './current-account'
import { t, tServer } from '../i18n'
import { waitForGenerationReceipt, type PendingGeneration } from '../shared/pending-generation'

/** Chọn quá số món của gói hiện tại (gói vừa đổi mà trang còn giữ thông tin cũ): kèm giới hạn đúng từ máy chủ. */
export class SelectionLimitError extends Error {
  constructor(message: string, public readonly limit: number) {
    super(message)
    this.name = 'SelectionLimitError'
  }
}

const OUTFIT_CACHE_TTL_MS = 10_000
let cachedOutfits: SavedOutfit[] | null = null
let outfitsExpireAt = 0
let outfitsRequest: Promise<SavedOutfit[]> | null = null
let outfitsEpoch = 0
const generationKeys = new Map<string, string>()
const generationRequests = new Map<string, Promise<GeneratedTryOnResult>>()
/**
 * Món tạm không nằm trong tủ đồ gửi kèm yêu cầu tạo ảnh: món từ bài KOC (một bài, sắp theo position)
 * hoặc một "Bộ phối sẵn" của Tủ đồ mẫu.
 */
export type GenerationRemix = { kocItems: KocRemixRef[]; creditInspiration: boolean; sampleLookId?: string }
const resumedRequests = new Map<string, Promise<GeneratedTryOnResult>>()
type GenerationReceipt = { status: number | null; body?: GeneratedTryOnResult & { message?: string } }

async function readGenerationReceipt(key: string): Promise<GenerationReceipt | null> {
  for (const delay of [2_000, 6_000, 12_000, 20_000]) {
    await new Promise(resolve => setTimeout(resolve, delay))
    const receipt = await apiFetch('/api/generations/receipt', {
      headers: { 'Idempotency-Key': key }, cache: 'no-store', signal: AbortSignal.timeout(5_000),
    })
      .then(async response => response.status === 200 ? await response.json() as GenerationReceipt : null)
      .catch(() => null)
    if (receipt && Number.isInteger(receipt.status) && receipt.body) return receipt
  }
  return null
}

/** Không đọc được (mất mạng, máy chủ khởi động lại) thì coi như còn chờ để hỏi lại. */
async function readReceiptOnce(key: string): Promise<GenerationReceipt | 'pending' | 'missing'> {
  try {
    const response = await apiFetch('/api/generations/receipt', {
      headers: { 'Idempotency-Key': key }, cache: 'no-store', signal: AbortSignal.timeout(10_000),
    })
    if ([400, 401, 403, 404].includes(response.status)) return 'missing'
    if (response.status !== 200) return 'pending'
    const receipt = await response.json() as GenerationReceipt
    return receipt.status !== null && receipt.body ? receipt : 'pending'
  } catch {
    return 'pending'
  }
}

const unconfirmedError = () => new Error(t('Chưa xác nhận được kết quả. Hãy kiểm tra mục Outfit hoặc thử lại cùng lựa chọn.'))

const invalidateOutfits = () => {
  outfitsEpoch += 1
  cachedOutfits = null
  outfitsExpireAt = 0
  outfitsRequest = null
}

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return tServer(data.message) ?? t('Không thể tạo ảnh.')
  } catch {
    return t('Không thể tạo ảnh.')
  }
}

export const tryOnApi = {
  clearCache: () => {
    generationKeys.clear()
    generationRequests.clear()
    invalidateOutfits()
    outfitsRequest = null
  },
  listResults: (): Promise<TryOnResult[]> => shareInflight('/api/generations/results', async () => {
    const response = await apiFetch('/api/generations/results')
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { items: TryOnResult[] }).items
  }),

  getCredits: (): Promise<CreditStatus> => shareInflight('/api/generations/credits', async () => {
    const response = await apiFetch('/api/generations/credits', { cache: 'no-store' })
    if (!response.ok) throw new Error(await parseError(response))
    return response.json() as Promise<CreditStatus>
  }),

  async generateAngle(angle: TryOnAngle, garmentIds: string[], preservePose = true, privacyConfirmed = false, remix?: GenerationRemix, onKey?: (key: string) => void): Promise<GeneratedTryOnResult> {
    const kocBody = remix?.kocItems.length ? { kocItems: remix.kocItems, creditInspiration: remix.creditInspiration } : null
    const remixBody = remix?.sampleLookId ? { ...kocBody, sampleLookId: remix.sampleLookId } : kocBody
    const fingerprint = JSON.stringify([angle, garmentIds, preservePose, privacyConfirmed, remixBody])
    const pending = generationRequests.get(fingerprint)
    if (pending) return pending
    const key = generationKeys.get(fingerprint) ?? (crypto.randomUUID?.()
      ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''))
    generationKeys.set(fingerprint, key)
    onKey?.(key)
    const epoch = outfitsEpoch
    const run = async () => {
      try {
        const response = await apiFetch('/api/generations/angles/' + angle, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify({ garmentIds, privacyConfirmed, preservePose, ...remixBody }),
        })
        if (response.ok) {
          const result = await response.json() as GeneratedTryOnResult
          generationKeys.delete(fingerprint)
          if (epoch === outfitsEpoch) invalidateOutfits()
          return result
        }
        const problem = await response.json().catch(() => ({})) as { message?: string; code?: string; limit?: unknown }
        // Admin tắt "Thử đồ": máy chủ trả 503 feature_disabled trước khi nhận yêu cầu (không có biên nhận),
        // nên báo ngay thay vì chờ đọc biên nhận gần 40 giây rồi báo "chưa xác nhận được".
        if ((response.status < 500 && problem.code !== 'generation_in_progress') || problem.code === 'feature_disabled') {
          generationKeys.delete(fingerprint)
          const message = tServer(problem.message) ?? t('Không thể tạo ảnh.')
          if (problem.code === 'selection_limit' && typeof problem.limit === 'number') throw new SelectionLimitError(message, problem.limit)
          throw new Error(message)
        }
      } catch (error) {
        if (!(error instanceof TypeError) && !(error instanceof SyntaxError)) throw error
      }
      const receipt = await readGenerationReceipt(key)
      if (receipt?.status == null || !receipt.body) {
        throw unconfirmedError()
      }
      generationKeys.delete(fingerprint)
      if (receipt.status >= 300) throw new Error(tServer(receipt.body.message) ?? t('Không thể tạo ảnh.'))
      if (epoch === outfitsEpoch) invalidateOutfits()
      return receipt.body
    }
    const request = run()
    generationRequests.set(fingerprint, request)
    try { return await request }
    finally { if (generationRequests.get(fingerprint) === request) generationRequests.delete(fingerprint) }
  },

  /** Chờ tiếp kết quả của lượt đang tạo từ trước khi tải lại trang; không gửi yêu cầu tạo mới nên không trừ thêm lượt. */
  resumeGeneration(pending: PendingGeneration): Promise<GeneratedTryOnResult> {
    const running = resumedRequests.get(pending.key)
    if (running) return running
    const run = async () => {
      const receipt = await waitForGenerationReceipt(pending.startedAt, () => readReceiptOnce(pending.key))
      if (receipt?.status == null || !receipt.body) throw unconfirmedError()
      if (receipt.status >= 300) throw new Error(tServer(receipt.body.message) ?? t('Không thể tạo ảnh.'))
      invalidateOutfits()
      return receipt.body
    }
    const request = run().finally(() => resumedRequests.delete(pending.key))
    resumedRequests.set(pending.key, request)
    return request
  },

  async listOutfits(options?: { force?: boolean }): Promise<SavedOutfit[]> {
    if (!options?.force && cachedOutfits && Date.now() < outfitsExpireAt) {
      return applyOutfitCustomizations(cachedOutfits)
    }
    if (!outfitsRequest) {
      const epoch = outfitsEpoch
      const pending = apiFetch('/api/generations/outfits')
        .then(async (response) => {
          if (!response.ok) throw new Error(await parseError(response))
          const items = ((await response.json()) as { items: SavedOutfit[] }).items
          if (epoch === outfitsEpoch) {
            cachedOutfits = items
            outfitsExpireAt = Date.now() + OUTFIT_CACHE_TTL_MS
          }
          return items
        })
      outfitsRequest = pending
      const clearPending = () => { if (outfitsRequest === pending) outfitsRequest = null }
      void pending.then(clearPending, clearPending)
    }
    return applyOutfitCustomizations(await outfitsRequest)
  },

  async renameOutfit(id: string, title: string, onlyIfUnset = false): Promise<boolean> {
    const response = await apiFetch(`/api/generations/outfits/${encodeURIComponent(id)}/title`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, onlyIfUnset }),
    })
    if (!response.ok) throw new Error(t('Chưa lưu được tên outfit.'))
    const { updated } = await response.json() as { updated: boolean }
    invalidateOutfits()
    return updated
  },

  /** Bật/tắt "Ghi nguồn cảm hứng" của một bộ đồ phối lại từ bài KOC. */
  async setInspirationCredit(id: string, credit: boolean): Promise<boolean> {
    const response = await apiFetch(`/api/generations/outfits/${encodeURIComponent(id)}/inspiration`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credit }),
    })
    if (!response.ok) {
      const problem = await response.json().catch(() => ({})) as { message?: string }
      throw new Error(tServer(problem.message) ?? t('Chưa đổi được cách ghi nguồn.'))
    }
    const body = await response.json() as { credit: boolean }
    invalidateOutfits()
    return body.credit
  },

  /** Bài KOC đang hiển thị (để mở lại khay "Từ bài KOC"). Bài đã ẩn trả lỗi 404. */
  async getKocPost(id: string): Promise<KocFeedPost> {
    const response = await apiFetch(`/api/koc-feed/posts/${encodeURIComponent(id)}`, { cache: 'no-store' })
    const body = await response.json().catch(() => null) as (KocFeedPost & { message?: string }) | null
    if (!response.ok || !body) throw new Error(tServer(body?.message) ?? t('Bài không còn hiển thị.'))
    return body
  },

  /** Tải một ảnh bộ đồ lên trực tiếp (không gắn món trong tủ đồ). Máy chủ nén ảnh và lưu như bộ đồ thường. */
  async uploadOutfitPhoto(file: File): Promise<SavedOutfit> {
    const headers = accountHeaders()
    const form = new FormData()
    form.append('photo', await shrinkPhoto(file))
    const response = await apiFetch('/api/generations/outfit-photo', { method: 'POST', body: form, headers })
    if (!response.ok) throw new Error(await parseError(response))
    invalidateOutfits()
    return response.json() as Promise<SavedOutfit>
  },

  async deleteOutfit(id: string): Promise<void> {
    const epoch = outfitsEpoch
    const response = await apiFetch(`/api/generations/outfits/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) throw new Error(await parseError(response))
    if (epoch === outfitsEpoch) {
      const current = cachedOutfits
      invalidateOutfits()
      if (current) {
        cachedOutfits = current.filter((item) => item.id !== id)
        outfitsExpireAt = Date.now() + OUTFIT_CACHE_TTL_MS
      }
    }
    removeOutfitCustomization(id)
  },
}
