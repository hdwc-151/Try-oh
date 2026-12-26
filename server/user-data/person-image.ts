import type { TryOnResultRecord } from './try-on-result.js'

export type PersonImageRecord = {
  id: 'current'
  imageKey: string
  width: number
  height: number
  warnings: string[]
  createdAt: string
}

export type PersonImageResponse = {
  id: 'current'
  imageUrl: string
  width: number
  height: number
  warnings: string[]
  createdAt: string
}

/** Ảnh toàn thân gần đây nhất mỗi người giữ lại, tính cả ảnh đang dùng. */
export const MAX_PERSON_IMAGE_HISTORY = 5

/**
 * Một ảnh toàn thân từng dùng. `results` là kết quả thử đồ của chính ảnh này, chụp lại
 * lúc người dùng đổi sang ảnh khác; chọn lại ảnh thì kết quả được đưa về ô hiện tại.
 * Ảnh đang dùng có `results` rỗng: kết quả của nó đang nằm ở try_on_images.
 */
export type PersonImageHistoryRecord = {
  id: string
  imageKey: string
  width: number
  height: number
  warnings: string[]
  createdAt: string
  lastUsedAt: string
  active: boolean
  results: TryOnResultRecord[]
}

export type PersonImageHistoryResponse = {
  id: string
  imageUrl: string
  width: number
  height: number
  createdAt: string
  lastUsedAt: string
  active: boolean
  hasResults: boolean
}

/** Khoá ảnh (ảnh toàn thân và ảnh kết quả) mà một mục lịch sử còn giữ. */
export const historyImageKeys = (entries: Iterable<Pick<PersonImageHistoryRecord, 'imageKey' | 'results'>>): string[] => {
  const keys: string[] = []
  for (const entry of entries) {
    keys.push(entry.imageKey)
    for (const result of entry.results) if (result.imageKey) keys.push(result.imageKey)
  }
  return [...new Set(keys)]
}

/** Đọc ảnh kết quả đã chụp lại (cột jsonb / chuỗi JSON), bỏ qua phần tử sai dạng. */
export const parseHistoryResults = (value: unknown): TryOnResultRecord[] => {
  let raw = value
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch { return [] }
  }
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item): TryOnResultRecord[] => {
    if (!item || typeof item !== 'object') return []
    const { angle, imageUrl, imageKey, createdAt } = item as Record<string, unknown>
    if ((angle !== 'front' && angle !== 'back') || typeof imageUrl !== 'string' || typeof createdAt !== 'string') return []
    return [{ angle, imageUrl, imageKey: typeof imageKey === 'string' ? imageKey : null, createdAt }]
  })
}
