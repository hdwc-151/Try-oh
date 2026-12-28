import type { GarmentAttributes } from './garment-attributes.js'

// onepiece: đồ một mảnh che cả thân trên lẫn thân dưới (váy liền, jumpsuit, kimono, áo dài…).
export const GARMENT_CATEGORIES = ['tops', 'outerwear', 'bottoms', 'onepiece', 'shoes', 'accessories'] as const

export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number]

/** Tên món bằng cả hai ngôn ngữ giao diện (do AI đặt khi tạo món). */
export type GarmentNames = { vi: string; en: string }
export type GarmentNameLanguage = keyof GarmentNames

/** Đọc ngôn ngữ giao diện từ header X-App-Language; thiếu hoặc lạ thì undefined (trả tên đã lưu). */
export const parseGarmentNameLanguage = (value: unknown): GarmentNameLanguage | undefined =>
  value === 'vi' || value === 'en' ? value : undefined

/** Làm sạch cặp tên (chuỗi JSON hoặc object): cần đủ cả hai tên, mỗi tên 1..80 ký tự. */
export function parseGarmentNames(value: unknown): GarmentNames | null {
  let input = value
  if (typeof input === 'string') {
    try { input = JSON.parse(input) } catch { return null }
  }
  if (!input || typeof input !== 'object') return null
  const { vi, en } = input as Record<string, unknown>
  if (typeof vi !== 'string' || typeof en !== 'string') return null
  const names = { vi: vi.trim().slice(0, 80), en: en.trim().slice(0, 80) }
  return names.vi && names.en ? names : null
}

/**
 * Giữ cặp tên chỉ khi tên chính vẫn là một trong hai tên AI đặt.
 * Người dùng tự đặt tên khác thì bỏ cặp tên, để tên của họ hiện ở mọi ngôn ngữ.
 */
export const namesMatching = (name: string, names: GarmentNames | null | undefined): GarmentNames | null =>
  names && (names.vi === name || names.en === name) ? names : null

export type GarmentRecord = {
  id: string
  userId: string
  name: string
  /** Tên theo từng ngôn ngữ; null khi người dùng tự đặt tên hoặc món cũ. */
  names?: GarmentNames | null
  category: GarmentCategory
  frontOriginalKey: string
  frontProcessedKey: string
  backOriginalKey: string | null
  backProcessedKey: string | null
  createdAt: string
  /** Thuộc tính do AI đọc từ ảnh; null với đồ cũ chưa phân tích. */
  attributes?: GarmentAttributes | null
}

export type GarmentResponse = {
  id: string
  name: string
  category: GarmentCategory
  frontOriginalUrl: string
  frontProcessedUrl: string
  backOriginalUrl: string | null
  backProcessedUrl: string | null
  createdAt: string
  attributes: GarmentAttributes | null
  /** Cặp tên AI đặt (nếu có), để ô tìm trong tủ khớp cả tên tiếng Việt lẫn tiếng Anh. */
  names?: GarmentNames | null
}

export type UpdateGarmentInput = {
  name?: string
  /** undefined: giữ nguyên; null: xoá cặp tên. */
  names?: GarmentNames | null
  category?: GarmentCategory
  attributes?: GarmentAttributes
}
