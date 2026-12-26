import type { GarmentRecord } from './garment.js'
import type { GarmentRepository } from './garment-repository.js'
import { defaultAttributesFor, type GarmentAttributes } from './garment-attributes.js'
import { dominantPalette, type PaletteColor } from './garment-colors.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { thumbnailKey, WARM_THUMBNAIL_WIDTH } from '../storage/thumbnails.js'

/** Gắn màu chủ đạo vào thuộc tính; món chưa có thuộc tính thì dùng mặc định theo loại (nguồn "inferred"). */
export const withPalette = (attributes: GarmentAttributes | null | undefined, category: string, palette: PaletteColor[]): GarmentAttributes => ({
  ...(attributes ?? defaultAttributesFor(category)),
  palette: palette.slice(0, 3),
})

/** Màu chủ đạo của ảnh đã lưu: đọc ảnh thu nhỏ 320 px trước (nhẹ), không có thì đọc ảnh gốc. */
export async function paletteOfStoredImage(images: ImageStorage, key: string): Promise<PaletteColor[]> {
  const buffer = await images.read(thumbnailKey(key, WARM_THUMBNAIL_WIDTH))
    .then((image) => image.buffer, () => images.read(key).then((image) => image.buffer))
  return dominantPalette(buffer)
}

/** Món đã thử tính màu trong tiến trình này (kể cả khi ảnh lỗi), để không đọc lại ảnh mỗi lần gợi ý. */
const attempted = new Set<string>()
const MAX_ATTEMPTED = 50_000

/**
 * Tính bù màu chủ đạo cho các món cũ chưa có, trong giới hạn thời gian, rồi lưu lại. Thay `records`
 * tại chỗ bằng bản đã có màu. Chỉ là phép tính trên điểm ảnh tại máy chủ, không gửi ảnh đi đâu.
 */
export async function backfillPalettes(
  records: GarmentRecord[],
  images: ImageStorage,
  repository: GarmentRepository,
  options: { budgetMs?: number; maxItems?: number; concurrency?: number } = {},
): Promise<number> {
  const started = Date.now()
  const budget = options.budgetMs ?? 1_500
  const queue = records
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => !record.attributes?.palette?.length && !attempted.has(record.id))
    .slice(0, options.maxItems ?? 12)
  let filled = 0
  const worker = async () => {
    while (queue.length && Date.now() - started < budget) {
      const { record, index } = queue.shift()!
      if (attempted.size >= MAX_ATTEMPTED) attempted.clear()
      attempted.add(record.id)
      try {
        const palette = await paletteOfStoredImage(images, record.frontProcessedKey || record.frontOriginalKey)
        if (!palette.length) continue
        // Đọc lại ngay trước khi ghi: lượt chấm AI chạy nền có thể vừa lưu thuộc tính mới.
        const latest = (await repository.findById(record.userId, record.id)) ?? record
        if (latest.attributes?.palette?.length) {
          records[index] = latest
          continue
        }
        const attributes = withPalette(latest.attributes, latest.category, palette)
        const saved = await repository.update(record.userId, record.id, { attributes })
        records[index] = saved ?? { ...latest, attributes }
        filled += 1
      } catch {
        // Ảnh lỗi hoặc đã xoá: bỏ qua, gợi ý vẫn chạy bằng tên màu (nếu có).
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(options.concurrency ?? 2, queue.length) }, worker))
  return filled
}

/** Chỉ dùng trong test. */
export const resetPaletteAttempts = () => attempted.clear()
