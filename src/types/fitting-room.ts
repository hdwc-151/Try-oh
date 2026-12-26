import type { KocFeedItem, KocFeedProduct, OutfitInspiration, OutfitKocItem } from '../../server/koc/types'
import { t } from '../i18n'

// onepiece: đồ một mảnh che cả thân trên lẫn thân dưới (váy liền, jumpsuit, kimono, áo dài…).
export type GarmentCategory = 'tops' | 'outerwear' | 'bottoms' | 'onepiece' | 'shoes' | 'accessories'

export type GarmentStyle = 'casual' | 'street' | 'sport' | 'office' | 'formal' | 'party' | 'traditional' | 'cosplay' | 'loungewear'
export type BodyZone = 'head' | 'neck' | 'torso' | 'arms' | 'waist' | 'legs' | 'feet' | 'hands' | 'carry'
export type GarmentLayer = 'base' | 'mid' | 'outer'

/** Thuộc tính AI đọc từ ảnh lúc tách đồ (khớp server/garments/garment-attributes.ts). */
export type GarmentAttributes = {
  styles: GarmentStyle[]
  formality: 1 | 2 | 3 | 4 | 5
  warmth: 1 | 2 | 3 | 4 | 5
  colors: string[]
  pattern: 'solid' | 'striped' | 'checked' | 'floral' | 'graphic' | 'print' | 'other'
  seasons: Array<'spring' | 'summer' | 'autumn' | 'winter'>
  coverage: BodyZone[]
  layer: GarmentLayer | null
  /** Các món tách từ cùng một ảnh outfit có chung mã bộ. */
  setId: string | null
  source: 'vision' | 'inferred' | 'user'
  /** 2: có phom, độ dài, chất liệu… (bộ luật gợi ý dùng); thiếu hoặc 1: cần phân tích lại. */
  version?: 1 | 2
}

export type Garment = {
  id: string
  name: string
  category: GarmentCategory
  frontOriginalUrl: string
  frontProcessedUrl: string
  backOriginalUrl: string | null
  backProcessedUrl: string | null
  createdAt: string
  /** null/thiếu: món thêm trước khi có tính năng, bộ máy gợi ý tự suy ra từ tên. */
  attributes?: GarmentAttributes | null
  /** Cặp tên AI đặt: ô tìm trong tủ khớp cả hai ngôn ngữ. */
  names?: { vi: string; en: string } | null
}

export type OutfitSelection = {
  tops: string | null
  outerwear: string | null
  bottoms: string | null
  /** Chọn đồ một mảnh thì bỏ áo trong và quần; chọn áo trong hoặc quần thì bỏ đồ một mảnh. */
  onepiece: string | null
  shoes: string | null
  accessories: string[]
}

export const MAX_SELECTED_GARMENTS = 9
export const MAX_WARDROBE_GARMENTS = 20
export const MAX_SAVED_OUTFITS = 10

export type PersonImage = {
  id: 'current'
  imageUrl: string
  width: number
  height: number
  warnings: string[]
  createdAt: string
}

/** Một ảnh toàn thân đã dùng gần đây (tối đa 5, tính cả ảnh đang dùng). */
export type PersonImageHistoryItem = {
  id: string
  imageUrl: string
  width: number
  height: number
  createdAt: string
  lastUsedAt: string
  active: boolean
  /** Ảnh này đã có kết quả thử đồ sẽ hiện lại khi chọn. */
  hasResults: boolean
}

export type TryOnAngle = 'front' | 'back'

export type TryOnResult = {
  angle: TryOnAngle
  imageUrl: string
  createdAt: string
}

export type CreditStatus = {
  remaining: number | null
  limit: number
  unlimited: boolean
}

export type GeneratedTryOnResult = TryOnResult & {
  credits: CreditStatus
}

export type SavedOutfit = {
  title?: string
  id: string
  frontImageUrl: string
  backImageUrl: string | null
  garmentIds: string[]
  createdAt: string
  /** Món tạm từ bài KOC đã dùng khi tạo (ảnh chụp lúc tạo, không nằm trong tủ đồ). */
  kocItems?: OutfitKocItem[]
  /** Bộ đồ phối lại từ bài KOC; chỉ chủ bộ đồ thấy. */
  inspiration?: OutfitInspiration | null
}

/** Một món trong khay "Từ bài KOC": luôn có sản phẩm đang bán và có ảnh. */
export type KocTrayItem = KocFeedItem & { product: KocFeedProduct & { imageUrl: string } }

/** Khay món tạm từ bài KOC trong phòng thử. Không ghi vào tủ đồ; món đang chọn được nhớ trên trình duyệt (useSelectionPersistence). */
export type KocTray = {
  postId: string
  kocName: string
  items: KocTrayItem[]
  /** Số món trong bài không thử được (chưa gắn sản phẩm, hết hàng hoặc thiếu ảnh). */
  unavailableCount: number
}

export type AngleGenerationState = {
  status: 'idle' | 'loading' | 'success' | 'error'
  result: TryOnResult | null
  error: string | null
  /** Lỗi do đã đầy số outfit được lưu: giao diện dẫn tới Bộ đồ của tôi thay vì nút Thử lại. */
  limitReached?: boolean
  /** Lúc bắt đầu tạo (ms), để vòng số đếm tiếp khi chuyển trang hay tải lại trang. */
  startedAt?: number
}

export const garmentCategoryLabels: Record<GarmentCategory, string> = {
  tops: t('Áo trong'),
  outerwear: t('Áo khoác'),
  bottoms: t('Quần'),
  onepiece: t('Đồ một mảnh'),
  shoes: t('Giày'),
  accessories: t('Phụ kiện'),
}
