import { thumbnailUrl } from '../../../services/image-url'
import type { Garment } from '../../../types/fitting-room'
import { appLocale, t } from '../../../i18n'

/** Phần của một bộ gợi ý mà thẻ Lookbook cần (bộ từ máy chủ hoặc bộ cũ đều dùng được). */
export type LookbookOutfit = {
  id: string
  score: number
  title: string
  tags: string[]
  explanation: string
  slots: {
    tops?: Garment | null
    bottoms?: Garment | null
    onepiece?: Garment | null
    outerwear?: Garment | null
    shoes?: Garment | null
    accessories?: Garment[]
  }
}

/**
 * Vẽ hình chữ nhật bo tròn an toàn (tương thích cả trình duyệt không hỗ trợ roundRect hoặc canvas trong jsdom).
 */
function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    return
  }
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/**
 * Tải ảnh an toàn cho Canvas, hỗ trợ fallback khi ảnh lỗi hoặc môi trường headless.
 */
async function loadLookbookImage(url?: string | null): Promise<HTMLImageElement> {
  if (!url || typeof url !== 'string' || !url.trim()) {
    throw new Error(t('Không có URL ảnh'))
  }

  const thumb640 = thumbnailUrl(url, 640)
  const urlsToTry = [thumb640, url].filter(Boolean) as string[]

  for (const u of urlsToTry) {
    try {
      const res = await fetch(u, { credentials: 'include' })
      if (res.ok) {
        const blob = await res.blob()
        const blobUrl = URL.createObjectURL(blob)
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          const timer = setTimeout(() => reject(new Error('Image load timeout')), 3000)
          el.onload = () => {
            clearTimeout(timer)
            resolve(el)
          }
          el.onerror = (e) => {
            clearTimeout(timer)
            reject(e)
          }
          el.src = blobUrl
        })
        URL.revokeObjectURL(blobUrl)
        return img
      }
    } catch {
      // Thử URL tiếp theo nếu có lỗi mạng
    }
  }

  // Fallback qua thẻ Image thông thường
  return new Promise((resolve, reject) => {
    const img = new Image()
    const timer = setTimeout(() => reject(new Error(`Timeout loading ${url}`)), 3000)
    if (url.startsWith('http')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => {
      clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      clearTimeout(timer)
      reject(new Error(`Failed to load ${url}`))
    }
    img.src = url
  })
}

/**
 * Xuất thẻ Lookbook thời trang chất lượng cao từ một bộ gợi ý bằng HTML5 Canvas.
 * Có thể tải về dưới dạng PNG hoặc dùng để chia sẻ lên Bảng tin.
 */
export async function generateLookbookImageBlob(outfit: LookbookOutfit): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const width = 800
  const height = 1000
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error(t('Không thể khởi tạo Canvas 2D'))

  ctx.fillStyle = '#faf9f6'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = '#e7e5e4'
  ctx.lineWidth = 2
  ctx.strokeRect(30, 30, width - 60, height - 60)

  ctx.fillStyle = '#1c1917'
  ctx.font = 'bold 32px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('FITSY LOOKBOOK', width / 2, 85)

  ctx.fillStyle = '#78716c'
  ctx.font = '14px sans-serif'
  const dateStr = new Date().toLocaleDateString(appLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  ctx.fillText(dateStr.toUpperCase(), width / 2, 115)

  ctx.strokeStyle = '#d6d3d1'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(120, 135)
  ctx.lineTo(width - 120, 135)
  ctx.stroke()

  const slotsToDraw: { item: NonNullable<typeof outfit.slots.tops>; label: string }[] = []
  if (outfit.slots.onepiece) slotsToDraw.push({ item: outfit.slots.onepiece, label: t('Đồ một mảnh') })
  if (outfit.slots.tops) slotsToDraw.push({ item: outfit.slots.tops, label: t('Áo') })
  if (outfit.slots.outerwear) slotsToDraw.push({ item: outfit.slots.outerwear, label: t('Áo khoác') })
  if (outfit.slots.bottoms) slotsToDraw.push({ item: outfit.slots.bottoms, label: t('Quần / Váy') })
  if (outfit.slots.shoes) slotsToDraw.push({ item: outfit.slots.shoes, label: t('Giày dép') })

  const count = slotsToDraw.length
  let gridPositions: { x: number; y: number; w: number; h: number }[] = []

  if (count === 4) {
    gridPositions = [
      { x: 80, y: 165, w: 300, h: 320 },
      { x: 420, y: 165, w: 300, h: 320 },
      { x: 80, y: 505, w: 300, h: 315 },
      { x: 420, y: 505, w: 300, h: 315 },
    ]
  } else if (count === 3) {
    gridPositions = [
      { x: 80, y: 165, w: 300, h: 320 },
      { x: 420, y: 165, w: 300, h: 320 },
      { x: 250, y: 505, w: 300, h: 315 },
    ]
  } else {
    gridPositions = [
      { x: 80, y: 280, w: 300, h: 380 },
      { x: 420, y: 280, w: 300, h: 380 },
    ]
  }

  for (let i = 0; i < slotsToDraw.length && i < gridPositions.length; i++) {
    const { item, label } = slotsToDraw[i]!
    const pos = gridPositions[i]!
    const imgUrl = item.frontProcessedUrl || item.frontOriginalUrl

    ctx.fillStyle = '#ffffff'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.05)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetY = 4
    drawRoundRect(ctx, pos.x, pos.y, pos.w, pos.h, 18)
    ctx.fill()
    ctx.shadowColor = 'transparent'

    ctx.strokeStyle = '#e7e5e4'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = '#a8a29e'
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(label.toUpperCase(), pos.x + 18, pos.y + 26)

    try {
      const img = await loadLookbookImage(imgUrl)
      const padding = 24
      const maxW = pos.w - padding * 2
      const maxH = pos.h - padding * 2 - 32
      const ratio = Math.min(maxW / (img.width || 1), maxH / (img.height || 1))
      const drawW = (img.width || 1) * ratio
      const drawH = (img.height || 1) * ratio
      const drawX = pos.x + (pos.w - drawW) / 2
      const drawY = pos.y + 35 + (maxH - drawH) / 2

      ctx.drawImage(img, drawX, drawY, drawW, drawH)
    } catch {
      ctx.fillStyle = '#f5f5f4'
      ctx.fillRect(pos.x + 20, pos.y + 35, pos.w - 40, pos.h - 80)
    }

    ctx.fillStyle = '#292524'
    ctx.font = '600 12px sans-serif'
    ctx.textAlign = 'center'
    const itemName = item.name || t('Trang phục')
    const cleanName = itemName.length > 28 ? `${itemName.slice(0, 27)}…` : itemName
    ctx.fillText(cleanName, pos.x + pos.w / 2, pos.y + pos.h - 14)
  }

  ctx.fillStyle = '#ffffff'
  drawRoundRect(ctx, 80, 845, width - 160, 100, 16)
  ctx.fill()

  ctx.strokeStyle = '#e7e5e4'
  ctx.strokeRect(80, 845, width - 160, 100)

  ctx.fillStyle = '#15803d'
  ctx.font = 'bold 14px sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(t('★ {0}% HÀI HÒA', outfit.score), 105, 878)

  ctx.fillStyle = '#57534e'
  ctx.font = '12px sans-serif'
  const tagsText = (outfit.tags || []).join(' • ')
  ctx.fillText(tagsText, 250, 878)

  ctx.fillStyle = '#78716c'
  ctx.font = 'italic 12px sans-serif'
  const explanation = outfit.explanation || ''
  const quoteText =
    explanation.length > 85 ? `"${explanation.slice(0, 82)}…"` : `"${explanation}"`
  ctx.fillText(quoteText, 105, 915)

  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Canvas toBlob failed'))
      }, 'image/png')
    } else if (typeof canvas.toDataURL === 'function') {
      try {
        const dataUrl = canvas.toDataURL('image/png')
        const base64 = dataUrl.split(',')[1] || ''
        const binStr = atob(base64)
        const len = binStr.length
        const arr = new Uint8Array(len)
        for (let i = 0; i < len; i++) {
          arr[i] = binStr.charCodeAt(i)
        }
        resolve(new Blob([arr], { type: 'image/png' }))
      } catch (e) {
        reject(e)
      }
    } else {
      reject(new Error('Canvas export is not supported in this environment'))
    }
  })
}

/** Tải file PNG Lookbook về máy của người dùng. */
export async function downloadLookbookImage(outfit: LookbookOutfit): Promise<void> {
  const blob = await generateLookbookImageBlob(outfit)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `fitsy-lookbook-${Date.now()}.png`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  // Trì hoãn việc hủy blob URL để trình duyệt kịp tải
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
