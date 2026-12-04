import type { GarmentAttributes } from './garment-attributes.js'

// onepiece: đồ một mảnh che cả thân trên lẫn thân dưới (váy liền, jumpsuit, kimono, áo dài…).
export const GARMENT_CATEGORIES = ['tops', 'outerwear', 'bottoms', 'onepiece', 'shoes', 'accessories'] as const

export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number]

export type GarmentRecord = {
  id: string
  userId: string
  name: string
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
}

export type UpdateGarmentInput = {
  name?: string
  category?: GarmentCategory
  attributes?: GarmentAttributes
}
