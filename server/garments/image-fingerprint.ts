import sharp from 'sharp'
import type { ImageStorage } from '../storage/image-storage.js'
import { thumbnailKey, WARM_THUMBNAIL_WIDTH } from '../storage/thumbnails.js'

/**
 * "Vân ảnh" 64 bit (difference hash): so độ sáng từng cặp điểm kề nhau trên ảnh xám 9×8.
 * Ảnh giống nhau dù bị thu nhỏ, nén lại hay đổi định dạng vẫn cho vân gần như trùng,
 * nên dùng để báo người dùng đang thêm lại một ảnh đã có trong tủ.
 */
export async function differenceHash(buffer: Buffer): Promise<bigint> {
  // Thu về 72×64 rồi tự lấy trung bình từng ô 8×8: lọc kiểu hộp ổn định hơn thu thẳng về 9×8,
  // vốn dễ lệch bit ở các mép sắc khi cùng một ảnh được nén hay thu nhỏ theo cách khác.
  const { data } = await sharp(buffer, { limitInputPixels: 24_000_000 })
    .flatten({ background: '#ffffff' })
    .greyscale()
    .resize(72, 64, { fit: 'fill' })
    .timeout({ seconds: 10 })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const cells = new Float64Array(9 * 8)
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 72; x += 1) cells[Math.floor(y / 8) * 9 + Math.floor(x / 8)]! += data[y * 72 + x]!
  }
  let hash = 0n
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      hash = (hash << 1n) | (cells[row * 9 + column]! > cells[row * 9 + column + 1]! ? 1n : 0n)
    }
  }
  return hash
}

export function hammingDistance(a: bigint, b: bigint): number {
  let value = a ^ b
  let count = 0
  while (value) {
    value &= value - 1n
    count += 1
  }
  return count
}

/** Vân ảnh của ảnh gốc từng món, đọc từ ảnh thu nhỏ có sẵn và giữ trong bộ nhớ. */
export class ImageFingerprintCache {
  private readonly cache = new Map<string, bigint | null>()
  private readonly inflight = new Map<string, Promise<bigint | null>>()
  constructor(private readonly images: ImageStorage, private readonly maxEntries = 20_000) {}

  async fingerprintOf(key: string): Promise<bigint | null> {
    if (this.cache.has(key)) return this.cache.get(key) ?? null
    const pending = this.inflight.get(key)
    if (pending) return pending
    const run = this.compute(key).finally(() => this.inflight.delete(key))
    this.inflight.set(key, run)
    return run
  }

  private async compute(key: string): Promise<bigint | null> {
    let hash: bigint | null = null
    try {
      const buffer = await this.images.read(thumbnailKey(key, WARM_THUMBNAIL_WIDTH))
        .then(image => image.buffer, () => this.images.read(key).then(image => image.buffer))
      hash = await differenceHash(buffer)
    } catch {
      return null
    }
    if (this.cache.size >= this.maxEntries) this.cache.delete(this.cache.keys().next().value as string)
    this.cache.set(key, hash)
    return hash
  }

  async fingerprintsOf(keys: string[], concurrency = 6): Promise<(bigint | null)[]> {
    const results: (bigint | null)[] = new Array(keys.length).fill(null)
    let next = 0
    const worker = async () => {
      while (next < keys.length) {
        const index = next
        next += 1
        results[index] = await this.fingerprintOf(keys[index]!)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, worker))
    return results
  }
}
