import { garmentApi } from '../../../services/garment-api'
import { garmentCategoryLabels, type Garment } from '../../../types/fitting-room'
import type { DraftExtractedItem } from './photo-drafts'

const SAVE_CONCURRENCY = 3

/** Chạy `task` cho từng phần tử, tối đa `limit` việc cùng lúc; kết quả giữ đúng thứ tự. */
export async function mapLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      try {
        results[index] = { status: 'fulfilled', value: await task(items[index]!) }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }))
  return results
}

const extensionOf = (blob: Blob) => blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp'

/**
 * Lưu các món AI tách được vào tủ, 3 món cùng lúc. Ảnh studio làm luôn ảnh gốc (như khi máy chủ tự lưu
 * món tách được), không gửi lại ảnh cả bộ (tới 10MB) cho từng món.
 */
export async function saveExtractedItems(items: DraftExtractedItem[], expectedUserId?: string) {
  const outcomes = await mapLimited(items, SAVE_CONCURRENCY, (item) => {
    const image = new File([item.blob], `${item.id}.${extensionOf(item.blob)}`, { type: item.blob.type || 'image/webp' })
    return garmentApi.create({
      name: item.name.trim().slice(0, 80) || garmentCategoryLabels[item.category],
      category: item.category,
      frontOriginal: image,
      frontProcessed: image,
      backOriginal: null,
      backProcessed: null,
      expectedUserId,
      attributes: item.attributes ?? null,
      names: item.names ?? null,
    })
  })
  const saved: Array<{ id: string; garment: Garment }> = []
  let error: unknown = null
  outcomes.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') saved.push({ id: items[index]!.id, garment: outcome.value })
    else error ??= outcome.reason
  })
  return { saved, error }
}
