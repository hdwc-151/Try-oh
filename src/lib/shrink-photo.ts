import { withoutColorProfile } from './webp'

/** Máy chủ lưu ảnh cạnh dài tối đa 2048 px, gửi to hơn chỉ tốn mạng. */
const MAX_EDGE = 2048
const SMALL_ENOUGH_BYTES = 1_500_000

/**
 * Đổi ảnh sang WebP vừa cỡ trước khi tải lên: máy chủ cất thẳng WebP, còn JPEG và PNG thì phải tự nén lại rất chậm.
 * Ảnh đã đúng dạng, hoặc trình duyệt không xử lý được, thì giữ nguyên.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const small = file.size <= SMALL_ENOUGH_BYTES
  if ((small && file.type === 'image/webp') || typeof createImageBitmap !== 'function') return file
  try {
    const bitmap = await createImageBitmap(file)
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      const context = canvas.getContext('2d')
      if (!context) return file
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.9))
      let blob = await encode('image/webp')
      if (blob) blob = await withoutColorProfile(blob)
      // Safari không ghi được WebP. PNG và WebP có thể trong suốt nên không đổi sang JPEG.
      if (blob?.type !== 'image/webp') blob = file.type === 'image/jpeg' && !small ? await encode('image/jpeg') : null
      if (!blob || (blob.size >= file.size && !small)) return file
      const extension = blob.type === 'image/webp' ? '.webp' : '.jpg'
      return new File([blob], file.name.replace(/\.[^.]*$/, '') + extension, { type: blob.type })
    } finally {
      bitmap.close()
    }
  } catch {
    return file
  }
}
