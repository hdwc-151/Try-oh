import { GARMENT_CATEGORIES, type GarmentCategory } from '../garments/garment.js'
import type { OutfitKocItem } from '../koc/types.js'

export type SavedOutfitRecord = {
  title?: string
  id: string
  frontImageUrl: string
  frontImageKey: string | null
  backImageUrl: string | null
  backImageKey: string | null
  garmentIds: string[]
  createdAt: string
  /** Món tạm từ bài KOC dùng khi tạo ảnh (không nằm trong tủ đồ). Không có = []. */
  kocItems?: OutfitKocItem[]
  /** Bài KOC nguồn cảm hứng (null khi không phối lại hoặc bài đã xoá). */
  inspirationPostId?: string | null
  /** Chủ bộ đồ muốn ghi tên KOC khi chia sẻ. Mặc định false khi không có bài nguồn. */
  inspirationCredit?: boolean
}

// Local databases that predate outfit history use imported-<timestamp> for their first saved outfit.
export function isSavedOutfitId(id: unknown): id is string {
  return typeof id === 'string' && /^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|imported-[0-9]{1,16})$/i.test(id)
}

/** Nguồn cảm hứng đọc lúc trả về: chủ bài, tên hiển thị (null nếu không còn) và bài còn đăng hay không. */
export type OutfitInspirationSource = { kocId: string; kocName: string | null; published: boolean }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isInspirationPostId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

const text = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : ''

/** Đọc ảnh chụp món KOC đã lưu (JSON); bỏ qua mục hỏng thay vì làm hỏng cả danh sách bộ đồ. */
export function parseOutfitKocItems(value: unknown): OutfitKocItem[] {
  let raw = value
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch { return [] }
  }
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item): OutfitKocItem[] => {
    if (!item || typeof item !== 'object') return []
    const entry = item as Record<string, unknown>
    if (typeof entry.postId !== 'string' || typeof entry.productId !== 'string') return []
    if (typeof entry.position !== 'number' || !Number.isInteger(entry.position)) return []
    const category = GARMENT_CATEGORIES.includes(entry.category as GarmentCategory) ? entry.category as GarmentCategory : null
    return [{
      postId: entry.postId,
      position: entry.position,
      productId: entry.productId,
      label: text(entry.label, 120),
      title: text(entry.title, 300),
      imageUrl: typeof entry.imageUrl === 'string' && entry.imageUrl ? entry.imageUrl : null,
      category,
    }]
  })
}
