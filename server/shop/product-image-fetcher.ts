import sharp from 'sharp'
import { normalizeImageUrl } from './product-input.js'

/*
 * Tải ảnh sản phẩm shop (CDN Shopee) cho "Phối lại" từ bài KOC.
 * - URL chỉ lấy từ dòng sản phẩm trong DB, không bao giờ từ client; vẫn kiểm tra lại host bằng normalizeImageUrl.
 * - Không đi theo chuyển hướng (redirect: 'error') để CDN không thể trỏ sang máy nội bộ.
 * - Đọc dạng luồng với giới hạn byte cứng (không tin content-length), hết giờ sau 8 giây.
 * - sharp kiểm tra nội dung thật (jpeg/png/webp, tối đa 24M điểm ảnh) rồi mã hoá lại sang webp
 *   (bỏ metadata và mọi nội dung lạ chèn kèm).
 * - Bộ nhớ đệm LRU trong RAM (~1 giờ, ~32 MB) và gộp các yêu cầu trùng đang chạy.
 */

export type ProductImage = Readonly<{ buffer: Buffer; mimeType: 'image/webp' }>

export type ProductImageErrorReason = 'host' | 'redirect' | 'status' | 'too-large' | 'type' | 'timeout' | 'network'

export class ProductImageError extends Error {
  constructor(readonly reason: ProductImageErrorReason, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ProductImageError'
  }
}

export type ProductImageFetcherOptions = {
  fetchImpl?: typeof fetch
  timeoutMs?: number
  /** Giới hạn byte tải về cho một ảnh. */
  maxBytes?: number
  /** Tổng byte (sau khi mã hoá lại) giữ trong bộ nhớ đệm. */
  cacheBytes?: number
  cacheEntries?: number
  ttlMs?: number
  /** Cạnh dài nhất sau khi mã hoá lại. */
  maxEdge?: number
  now?: () => number
}

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp'])
const MAX_INPUT_PIXELS = 24_000_000

type Entry = { value: ProductImage; expiresAt: number }

export class ProductImageFetcher {
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly maxBytes: number
  private readonly cacheBytes: number
  private readonly cacheEntries: number
  private readonly ttlMs: number
  private readonly maxEdge: number
  private readonly now: () => number
  private readonly cache = new Map<string, Entry>()
  private readonly pending = new Map<string, Promise<ProductImage>>()
  private bytes = 0

  constructor(options: ProductImageFetcherOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch
    this.timeoutMs = options.timeoutMs ?? 8_000
    this.maxBytes = options.maxBytes ?? 8 * 1024 * 1024
    this.cacheBytes = options.cacheBytes ?? 32 * 1024 * 1024
    this.cacheEntries = options.cacheEntries ?? 256
    this.ttlMs = options.ttlMs ?? 60 * 60 * 1000
    this.maxEdge = options.maxEdge ?? 1536
    this.now = options.now ?? Date.now
  }

  /** Ảnh webp đã kiểm tra. Lỗi luôn là ProductImageError. */
  async fetch(rawUrl: string): Promise<ProductImage> {
    let url: string | null
    try {
      url = normalizeImageUrl(rawUrl)
    } catch (error) {
      throw new ProductImageError('host', 'Ảnh sản phẩm không nằm trên máy chủ được phép.', { cause: error })
    }
    if (!url) throw new ProductImageError('host', 'Sản phẩm không có ảnh.')

    const cached = this.cache.get(url)
    if (cached) {
      if (cached.expiresAt > this.now()) {
        this.cache.delete(url)
        this.cache.set(url, cached)
        return cached.value
      }
      this.remove(url)
    }
    const existing = this.pending.get(url)
    if (existing) return existing

    const operation = this.download(url).then((value) => {
      this.store(url, value)
      return value
    })
    this.pending.set(url, operation)
    try {
      return await operation
    } finally {
      if (this.pending.get(url) === operation) this.pending.delete(url)
    }
  }

  clear() {
    this.cache.clear()
    this.pending.clear()
    this.bytes = 0
  }

  private async download(url: string): Promise<ProductImage> {
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: { accept: 'image/webp,image/jpeg,image/png' },
      })
    } catch (error) {
      const name = error instanceof Error ? error.name : ''
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ProductImageError('timeout', 'Tải ảnh sản phẩm quá lâu.', { cause: error })
      }
      // fetch ném TypeError khi gặp chuyển hướng với redirect: 'error' (hoặc lỗi mạng).
      throw new ProductImageError('network', 'Không tải được ảnh sản phẩm.', { cause: error })
    }
    if (response.redirected || (response.status >= 300 && response.status < 400)) {
      await response.body?.cancel().catch(() => undefined)
      throw new ProductImageError('redirect', 'Ảnh sản phẩm bị chuyển hướng.')
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined)
      throw new ProductImageError('status', `Không tải được ảnh sản phẩm (${response.status}).`)
    }
    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    if (contentType && !contentType.startsWith('image/')) {
      await response.body?.cancel().catch(() => undefined)
      throw new ProductImageError('type', 'Tệp tải về không phải ảnh.')
    }
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (Number.isFinite(declared) && declared > this.maxBytes) {
      await response.body?.cancel().catch(() => undefined)
      throw new ProductImageError('too-large', 'Ảnh sản phẩm quá lớn.')
    }

    const buffer = await this.readCapped(response)
    let format: string | undefined
    try {
      format = (await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format
    } catch (error) {
      throw new ProductImageError('type', 'Tệp tải về không phải ảnh hợp lệ.', { cause: error })
    }
    if (!format || !ALLOWED_FORMATS.has(format)) {
      throw new ProductImageError('type', 'Ảnh sản phẩm phải là JPG, PNG hoặc WebP.')
    }
    try {
      const encoded = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .resize({ width: this.maxEdge, height: this.maxEdge, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 88, effort: 3 })
        .toBuffer()
      return Object.freeze({ buffer: encoded, mimeType: 'image/webp' as const })
    } catch (error) {
      throw new ProductImageError('type', 'Không xử lý được ảnh sản phẩm.', { cause: error })
    }
  }

  /** Đọc thân phản hồi, dừng ngay khi vượt giới hạn (kể cả khi content-length nói dối hoặc không có). */
  private async readCapped(response: Response): Promise<Buffer> {
    const body = response.body
    if (!body) throw new ProductImageError('network', 'Không tải được ảnh sản phẩm.')
    const reader = body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > this.maxBytes) {
          await reader.cancel().catch(() => undefined)
          throw new ProductImageError('too-large', 'Ảnh sản phẩm quá lớn.')
        }
        chunks.push(value)
      }
    } catch (error) {
      if (error instanceof ProductImageError) throw error
      const name = error instanceof Error ? error.name : ''
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ProductImageError('timeout', 'Tải ảnh sản phẩm quá lâu.', { cause: error })
      }
      throw new ProductImageError('network', 'Không tải được ảnh sản phẩm.', { cause: error })
    } finally {
      reader.releaseLock()
    }
    if (total === 0) throw new ProductImageError('type', 'Ảnh sản phẩm trống.')
    return Buffer.concat(chunks, total)
  }

  private store(url: string, value: ProductImage) {
    const size = value.buffer.length
    if (size > this.cacheBytes) return
    this.remove(url)
    while (this.bytes + size > this.cacheBytes || this.cache.size >= this.cacheEntries) {
      const oldest = this.cache.keys().next().value
      if (oldest === undefined) break
      this.remove(oldest)
    }
    this.cache.set(url, { value, expiresAt: this.now() + this.ttlMs })
    this.bytes += size
  }

  private remove(url: string) {
    const entry = this.cache.get(url)
    if (!entry) return
    this.cache.delete(url)
    this.bytes -= entry.value.buffer.length
  }
}
