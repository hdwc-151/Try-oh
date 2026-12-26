export const TRY_ON_ANGLES = ['front', 'back'] as const
export type TryOnAngle = (typeof TRY_ON_ANGLES)[number]

export type GarmentPromptInfo = {
  name: string
  category: string
  /** Mô tả ngắn tiếng Anh từ thuộc tính AI đã đọc (loại cụ thể, màu, hoạ tiết, chất liệu, độ dài). */
  details?: string
  /** true: ảnh sản phẩm của shop (món từ bài KOC), có thể có người mẫu, nền, chữ hoặc nhiều màu. */
  shopPhoto?: boolean
}

/**
 * Ảnh một món đồ: URL (tủ đồ) hoặc ảnh đã tải sẵn trong bộ nhớ (ảnh sản phẩm từ bài KOC,
 * đã kiểm tra và chuyển sang webp). Provider phải xử lý cả hai; không được chuyển buffer thành chuỗi.
 */
export type GarmentImageSource = string | { buffer: Buffer; mimeType: string }

export type GenerateImageInput = {
  personImageUrl: string
  /** Cùng thứ tự với `garments`: món trong tủ đồ trước, món từ bài KOC sau. */
  garmentImageUrls: GarmentImageSource[]
  garments?: GarmentPromptInfo[]
  angle: TryOnAngle
  referenceImageUrl?: string
  preservePose?: boolean
  /** Tạo bằng VILAO_TRYON_MODEL nếu có cấu hình: gói Free, và admin để thử model. */
  preferVilao?: boolean
}

export type GeneratedImage = {
  imageUrl: string
  storageKey?: string
}

export interface ImageProvider {
  generate(input: GenerateImageInput): Promise<GeneratedImage>
  clearCache?(): void
}
