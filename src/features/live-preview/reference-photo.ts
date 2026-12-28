import { t } from '../../i18n'

const MAX_EDGE = 1536

/**
 * Ảnh tải lên đi thẳng từ trình duyệt tới Decart, nên phải vẽ lại để bỏ EXIF (vị trí chụp, kiểu máy).
 * Không vẽ lại được thì báo lỗi, không bao giờ trả về ảnh gốc.
 */
export async function prepareReferencePhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('canvas is unavailable')
      context.imageSmoothingQuality = 'high'
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
      if (!blob) throw new Error('canvas could not be encoded')
      return new File([blob], 'garment.jpg', { type: 'image/jpeg' })
    } finally {
      bitmap.close()
    }
  } catch {
    throw new Error(t('Không thể đọc ảnh.'))
  }
}
