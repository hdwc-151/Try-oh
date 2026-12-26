import sharp from 'sharp'
import type { ImageStorage } from '../storage/image-storage.js'
import { thumbnailKey, WARM_THUMBNAIL_WIDTH } from '../storage/thumbnails.js'

export type GarmentColor = { hex: string; name: string }

const toHex = (value: number) => Math.round(value).toString(16).padStart(2, '0')

/** Tên màu tiếng Việt theo HSL, đủ thô để gom nhóm "màu chủ đạo" của tủ đồ. */
export function nameColor(r: number, g: number, b: number): string {
  const red = r / 255
  const green = g / 255
  const blue = b / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const lightness = (max + min) / 2
  const delta = max - min
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))
  let hue = 0
  if (delta) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6)
    else if (max === green) hue = 60 * ((blue - red) / delta + 2)
    else hue = 60 * ((red - green) / delta + 4)
  }
  if (hue < 0) hue += 360
  if (saturation < 0.15 || delta < 0.08) {
    if (lightness > 0.82) return 'Trắng'
    if (lightness < 0.22) return 'Đen'
    return 'Xám'
  }
  if (lightness < 0.16) return 'Đen'
  if (hue >= 20 && hue < 60 && saturation < 0.5 && lightness > 0.62) return 'Be'
  if (hue >= 10 && hue < 45 && lightness < 0.45) return 'Nâu'
  if (hue < 12 || hue >= 345) return 'Đỏ'
  if (hue < 40) return 'Cam'
  if (hue < 68) return 'Vàng'
  if (hue < 165) return 'Xanh lá'
  if (hue < 200) return 'Xanh ngọc'
  if (hue < 255) return 'Xanh dương'
  if (hue < 295) return 'Tím'
  return 'Hồng'
}

/** Màu trung bình của phần có hình (bỏ nền trong suốt) trên ảnh đã thu nhỏ. */
export async function averageColor(buffer: Buffer): Promise<GarmentColor | null> {
  const { data, info } = await sharp(buffer, { limitInputPixels: 24_000_000 })
    .resize(32, 32, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let r = 0
  let g = 0
  let b = 0
  let count = 0
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] < 128) continue
    // Bỏ các điểm gần trắng tinh: nền trắng còn sót sau khi tách nền.
    if (data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245) continue
    r += data[i]
    g += data[i + 1]
    b += data[i + 2]
    count += 1
  }
  if (count < 8) return null
  r /= count
  g /= count
  b /= count
  return { hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`, name: nameColor(r, g, b) }
}

/** Một màu chủ đạo của món: mã hex và tỉ lệ điểm ảnh thuộc cụm màu đó (0–1). */
export type PaletteColor = { hex: string; share: number }

/** Số cụm k-means và số vòng lặp: ảnh 48 px, 3 cụm là đủ cho áo một màu, kẻ sọc hai màu, hoạ tiết ba màu. */
const PALETTE_CLUSTERS = 3
const PALETTE_ITERATIONS = 8
const PALETTE_SIDE = 48

/**
 * Màu chủ đạo của món bằng k-means trên các điểm có hình (bỏ nền trong suốt và nền trắng sót lại).
 * Khởi tạo tâm cụm theo kiểu k-means++ nhưng xác định (luôn chọn điểm xa nhất), để cùng ảnh luôn ra
 * cùng kết quả. Cụm dưới 8% điểm ảnh bị bỏ (viền, bóng). Chạy hoàn toàn trên máy chủ, không gọi AI.
 */
export async function dominantPalette(buffer: Buffer, clusters = PALETTE_CLUSTERS): Promise<PaletteColor[]> {
  const { data, info } = await sharp(buffer, { limitInputPixels: 24_000_000 })
    .resize(PALETTE_SIDE, PALETTE_SIDE, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let points: Array<[number, number, number]> = []
  const whites: Array<[number, number, number]> = []
  let transparent = 0
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3]! < 128) {
      transparent += 1
      continue
    }
    const point: [number, number, number] = [data[i]!, data[i + 1]!, data[i + 2]!]
    if (point[0] > 245 && point[1] > 245 && point[2] > 245) whites.push(point)
    else points.push(point)
  }
  // Ảnh đã tách nền (có vùng trong suốt): màu trắng là của món đồ, giữ lại. Ảnh nền trắng: chỉ dùng
  // điểm trắng khi món gần như toàn trắng.
  if (transparent > 0 || points.length < 8) points = [...points, ...whites]
  if (points.length < 8) return []
  const distance = (a: readonly number[], b: readonly number[]) => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2
  const mean = points.reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1], sum[2] + point[2]], [0, 0, 0]).map((value) => value / points.length)
  // Tâm đầu: điểm gần màu trung bình nhất; các tâm sau: điểm xa mọi tâm đã có nhất.
  const centers: number[][] = [[...points.reduce((best, point) => (distance(point, mean) < distance(best, mean) ? point : best))]]
  while (centers.length < clusters) {
    let far = points[0]!
    let farDistance = -1
    for (const point of points) {
      const nearest = Math.min(...centers.map((center) => distance(point, center)))
      if (nearest > farDistance) {
        farDistance = nearest
        far = point
      }
    }
    // Ảnh gần như một màu: không tách thêm cụm.
    if (farDistance < 400) break
    centers.push([...far])
  }
  const assignment = new Array<number>(points.length).fill(0)
  for (let round = 0; round < PALETTE_ITERATIONS; round++) {
    let moved = false
    points.forEach((point, index) => {
      let best = 0
      for (let c = 1; c < centers.length; c++) if (distance(point, centers[c]!) < distance(point, centers[best]!)) best = c
      if (assignment[index] !== best) moved = true
      assignment[index] = best
    })
    const sums = centers.map(() => [0, 0, 0, 0])
    points.forEach((point, index) => {
      const sum = sums[assignment[index]!]!
      sum[0]! += point[0]
      sum[1]! += point[1]
      sum[2]! += point[2]
      sum[3]! += 1
    })
    sums.forEach((sum, c) => {
      if (sum[3]) centers[c] = [sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!]
    })
    if (!moved && round > 0) break
  }
  const counts = centers.map((_, c) => assignment.filter((value) => value === c).length)
  return centers
    .map((center, c) => ({ hex: `#${toHex(center[0]!)}${toHex(center[1]!)}${toHex(center[2]!)}`, share: Math.round((counts[c]! / points.length) * 100) / 100 }))
    .filter((color) => color.share >= 0.08)
    .sort((a, b) => b.share - a.share)
}

/**
 * Màu của ảnh món đồ, có cache theo khoá ảnh: khoá ảnh không bao giờ đổi nội dung, nên
 * mỗi ảnh chỉ phải tính một lần trong vòng đời tiến trình.
 */
export class GarmentColorCache {
  private readonly cache = new Map<string, GarmentColor | null>()
  /** Các ảnh đang tính: nhiều request cùng lúc dùng chung một lần đọc ảnh. */
  private readonly inflight = new Map<string, Promise<GarmentColor | null>>()
  constructor(private readonly images: ImageStorage, private readonly maxEntries = 20_000) {}

  async colorOf(key: string): Promise<GarmentColor | null> {
    if (this.cache.has(key)) return this.cache.get(key) ?? null
    const pending = this.inflight.get(key)
    if (pending) return pending
    const run = this.compute(key).finally(() => this.inflight.delete(key))
    this.inflight.set(key, run)
    return run
  }

  private async compute(key: string): Promise<GarmentColor | null> {
    let color: GarmentColor | null = null
    try {
      // Ảnh thu nhỏ 320 px được tạo sẵn khi lưu: đọc nó nhẹ hơn ảnh gốc nhiều lần. Chưa có thì đọc ảnh gốc.
      const buffer = await this.images.read(thumbnailKey(key, WARM_THUMBNAIL_WIDTH))
        .then(image => image.buffer, () => this.images.read(key).then(image => image.buffer))
      color = await averageColor(buffer)
    } catch {
      // Ảnh lỗi hoặc đã bị xoá: không có màu, nhưng không làm hỏng cả danh sách.
      return null
    }
    if (this.cache.size >= this.maxEntries) this.cache.delete(this.cache.keys().next().value as string)
    this.cache.set(key, color)
    return color
  }

  /** Tính nhiều ảnh với số luồng giới hạn để không dồn hết lên R2 cùng lúc. */
  async colorsOf(keys: string[], concurrency = 6): Promise<(GarmentColor | null)[]> {
    const results: (GarmentColor | null)[] = new Array(keys.length).fill(null)
    let next = 0
    const worker = async () => {
      while (next < keys.length) {
        const index = next
        next += 1
        results[index] = await this.colorOf(keys[index]!)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, worker))
    return results
  }
}
