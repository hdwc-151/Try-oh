import { createCanvas } from '../lib/garment-normalizer/io/canvas'
import { withoutColorProfile } from '../lib/webp'

/** Cạnh dài máy chủ dùng để tách đồ (server/garments/router.ts thu ảnh về 1536 px): gửi to hơn chỉ tốn mạng. */
export const EXTRACT_UPLOAD_EDGE = 1536
/** Ảnh đã nhỏ hơn cỡ trên và nhẹ hơn ngần này thì gửi nguyên, khỏi mã hoá lại. */
const KEEP_ORIGINAL_BYTES = 1_500_000

/**
 * Thu nhỏ ảnh về cạnh dài `maxEdge` và mã hoá WebP trước khi tải lên tách đồ: ảnh điện thoại 5–10 MB
 * xuống còn vài trăm KB nên tải lên nhanh hơn nhiều. Trình duyệt không mã hoá được WebP thì dùng JPEG
 * trên nền trắng. Lỗi bất kỳ (định dạng lạ, thiếu canvas) thì gửi nguyên ảnh gốc.
 */
export async function shrinkForExtract(file: File, maxEdge = EXTRACT_UPLOAD_EDGE): Promise<File> {
  if (typeof createImageBitmap === 'undefined') return file
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const longEdge = Math.max(bitmap.width, bitmap.height)
    if (longEdge <= maxEdge && file.size <= KEEP_ORIGINAL_BYTES) return file
    const scale = Math.min(1, maxEdge / longEdge)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = createCanvas(width, height)
    canvas.ctx.imageSmoothingQuality = 'high'
    canvas.ctx.drawImage(bitmap, 0, 0, width, height)

    let blob: Blob | null = null
    try {
      blob = await withoutColorProfile(await canvas.toBlob('image/webp', 0.9))
    } catch {
      blob = null
    }
    if (!blob || blob.type !== 'image/webp') {
      // Không có WebP (Safari cũ): JPEG không có nền trong suốt nên lót nền trắng phía sau.
      canvas.ctx.globalCompositeOperation = 'destination-over'
      canvas.ctx.fillStyle = '#ffffff'
      canvas.ctx.fillRect(0, 0, width, height)
      blob = await canvas.toBlob('image/jpeg', 0.9)
    }
    if (blob.size >= file.size) return file
    const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.${extension}`, { type: blob.type })
  } catch {
    return file
  } finally {
    bitmap?.close()
  }
}
