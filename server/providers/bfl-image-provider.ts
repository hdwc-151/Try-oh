import sharp from 'sharp'
import { buildTryOnPrompt } from '../prompts/try-on-prompt.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { AiQueueBusyError, tryOnSemaphore } from './ai-concurrency.js'
import type { GarmentImageSource, GenerateImageInput, GeneratedImage, ImageProvider } from './image-provider.js'
import { ImageProviderError } from './image-provider-error.js'

/**
 * Gọi thẳng API Black Forest Labs (FLUX 3 Image Klein), không qua OpenRouter.
 *
 * Khác OpenRouter ở hai điểm:
 * - Ảnh tham chiếu trong R2 được gửi bằng URL ký ngắn hạn: BFL tự tải ảnh, máy chủ không phải
 *   tải về, nén lại và mã hoá base64 (nhẹ RAM/CPU trên Render). Khi chạy local (ảnh nằm trên đĩa,
 *   BFL không với tới) thì mới rơi về base64 như cũ.
 * - API bất đồng bộ: gửi yêu cầu nhận `polling_url`, hỏi lại tới khi `Ready`, rồi tải ảnh từ
 *   `result.sample` (link ký chỉ sống 1 giờ) và lưu ngay vào kho ảnh của mình.
 */

const BFL_API_BASE = 'https://api.bfl.ai'
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_INPUT_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_OUTPUT_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_REFERENCE_IMAGES = 10
const MAX_REFERENCE_EDGE = 1_024
/** Đủ dài cho cả thời gian chờ hàng đợi lẫn tạo ảnh; R2 giới hạn 60–3600 giây. */
const REFERENCE_URL_TTL_SECONDS = 900
const IN_PROGRESS_STATUSES = new Set(['Pending', 'Queued', 'Reasoning', 'Generating', 'Processing'])
const MODERATED_STATUSES = new Set(['Request Moderated', 'Content Moderated'])

export type BflImageProviderOptions = {
  apiKey: string
  /** Tên endpoint, vd. flux-3-image-klein. */
  model: string
  resolution: string
  aspectRatio: string
  safetyTolerance: number
  baseUrl: string
  outputStorage: ImageStorage
  timeoutMs?: number
  pollIntervalMs?: number
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

type SubmitResponse = {
  id?: string
  polling_url?: string
  cost?: number | null
}

type PollResponse = {
  status?: string
  result?: { sample?: string } | null
  details?: unknown
}

const normalizeMimeType = (value: string | null | undefined): string =>
  value?.split(';', 1)[0]?.trim().toLowerCase() ?? ''

const detectMimeType = (buffer: Buffer): string => {
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png'
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg'
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp'
  }
  return ''
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const responseDetail = async (response: Response): Promise<string> => {
  const text = await response.text().catch(() => '')
  return text.slice(0, 500)
}

/** Chỉ gửi khoá API tới máy chủ của BFL, không bao giờ tới host lạ trong `polling_url`. */
const isBflHost = (url: URL) => url.protocol === 'https:' && (url.hostname === 'bfl.ai' || url.hostname.endsWith('.bfl.ai'))

const mapHttpError = (status: number, detail: string): ImageProviderError => {
  const cause = { cause: new Error(detail) }
  if (status === 401 || status === 403) {
    return new ImageProviderError('provider_unavailable', 502, 'BFL API key không hợp lệ hoặc không có quyền dùng model này.', cause)
  }
  if (status === 402) {
    return new ImageProviderError('quota_exceeded', 402, 'Tài khoản BFL đã hết credit. Hãy nạp thêm credit rồi thử lại.', cause)
  }
  if (status === 429) {
    return new ImageProviderError('quota_exceeded', 429, 'Dịch vụ tạo ảnh đang giới hạn tốc độ. Vui lòng đợi một lát rồi thử lại.', cause)
  }
  if (status === 400 || status === 413 || status === 422) {
    return new ImageProviderError('invalid_input', 400, 'Dịch vụ chưa xử lý được ảnh này, vui lòng thử ảnh khác.', cause)
  }
  if (status === 408 || status === 504) {
    return new ImageProviderError('timeout', 504, 'Dịch vụ tạo ảnh xử lý quá thời gian. Vui lòng thử lại.', cause)
  }
  return new ImageProviderError('provider_unavailable', 502, 'Không thể kết nối dịch vụ tạo ảnh. Vui lòng thử lại.', cause)
}

const mapUnknownError = (error: unknown): ImageProviderError => {
  if (error instanceof ImageProviderError) return error
  if (error instanceof AiQueueBusyError) {
    return new ImageProviderError('provider_unavailable', 503, error.message, { cause: error })
  }
  if (
    (error instanceof DOMException && error.name === 'TimeoutError')
    || (error instanceof Error && error.message.toLowerCase().includes('timeout'))
  ) {
    return new ImageProviderError('timeout', 504, 'Dịch vụ tạo ảnh xử lý quá thời gian. Vui lòng thử lại.', { cause: error })
  }
  return new ImageProviderError('provider_unavailable', 502, 'Không thể kết nối dịch vụ tạo ảnh. Vui lòng thử lại.', { cause: error })
}

export class BflImageProvider implements ImageProvider {
  private readonly fetchImpl: typeof fetch
  private readonly sleep: (ms: number) => Promise<void>
  private readonly timeoutMs: number
  private readonly pollIntervalMs: number

  constructor(private readonly options: BflImageProviderOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch
    this.sleep = options.sleep ?? defaultSleep
    this.timeoutMs = options.timeoutMs ?? 120_000
    this.pollIntervalMs = options.pollIntervalMs ?? 1_000
  }

  async generate(input: GenerateImageInput): Promise<GeneratedImage> {
    if (!this.options.apiKey.trim()) {
      throw new ImageProviderError('provider_unavailable', 503, 'BFL_API_KEY chưa được cấu hình ở backend.')
    }
    if (!/^[a-z0-9][a-z0-9.-]*$/.test(this.options.model)) {
      throw new ImageProviderError('provider_unavailable', 503, 'BFL_IMAGE_MODEL không hợp lệ.')
    }
    if (input.garmentImageUrls.length === 0) {
      throw new ImageProviderError('invalid_input', 400, 'Cần ít nhất một ảnh món đồ.')
    }

    // BFL coi ảnh đầu tiên là ảnh được sửa: góc trước là ảnh người, góc sau là ảnh góc trước.
    const referenceUrls = input.angle === 'back' && input.referenceImageUrl
      ? (input.referenceImageUrl === input.personImageUrl
          ? [input.referenceImageUrl, ...input.garmentImageUrls]
          : [input.referenceImageUrl, ...input.garmentImageUrls, input.personImageUrl])
      : [
          input.personImageUrl,
          ...input.garmentImageUrls,
          ...(input.referenceImageUrl ? [input.referenceImageUrl] : []),
        ]
    if (referenceUrls.length > MAX_REFERENCE_IMAGES) {
      throw new ImageProviderError('invalid_input', 400, 'FLUX chỉ nhận tối đa 10 ảnh tham chiếu.')
    }

    try {
      return await tryOnSemaphore.run(async () => {
        const deadline = Date.now() + this.timeoutMs
        const images = await Promise.all(referenceUrls.map((url) => this.referenceFor(url)))
        const submitted = await this.submit(input, images, deadline)
        const sampleUrl = await this.poll(submitted.pollingUrl, deadline)
        const { buffer, mimeType } = await this.download(sampleUrl, deadline)
        const storageKey = await this.options.outputStorage.save(buffer, mimeType)
        if (typeof submitted.cost === 'number' && Number.isFinite(submitted.cost)) {
          // 1 credit = 0,01 USD.
          console.info(`BFL image generated [${input.angle}] model=${this.options.model} cost=$${(submitted.cost / 100).toFixed(4)}`)
        }
        return { imageUrl: this.options.outputStorage.publicUrl(storageKey), storageKey }
      })
    } catch (error) {
      throw mapUnknownError(error)
    }
  }

  private remaining(deadline: number): number {
    const left = deadline - Date.now()
    if (left <= 0) {
      throw new ImageProviderError('timeout', 504, 'Dịch vụ tạo ảnh xử lý quá thời gian. Vui lòng thử lại.')
    }
    return left
  }

  private async submit(input: GenerateImageInput, images: string[], deadline: number) {
    const response = await this.fetchImpl(`${BFL_API_BASE}/v1/${this.options.model}`, {
      method: 'POST',
      headers: { 'x-key': this.options.apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        prompt: buildTryOnPrompt({
          angle: input.angle,
          garmentCount: input.garmentImageUrls.length,
          hasReferenceImage: Boolean(input.referenceImageUrl),
          garments: input.garments,
          preservePose: input.preservePose,
          hasOriginalPersonImage: Boolean(input.referenceImageUrl) && input.referenceImageUrl !== input.personImageUrl,
        }),
        images,
        resolution: this.options.resolution,
        aspect_ratio: this.options.aspectRatio,
        safety_tolerance: this.options.safetyTolerance,
        output_format: 'jpeg',
      }),
      signal: AbortSignal.timeout(Math.min(this.remaining(deadline), 30_000)),
    })
    if (!response.ok) throw mapHttpError(response.status, await responseDetail(response))
    const payload = await response.json() as SubmitResponse
    let pollingUrl: URL
    try {
      pollingUrl = new URL(payload.polling_url ?? '')
    } catch {
      throw new ImageProviderError('provider_unavailable', 502, 'Dịch vụ tạo ảnh trả về phản hồi không hợp lệ.')
    }
    if (!isBflHost(pollingUrl)) {
      throw new ImageProviderError('provider_unavailable', 502, 'Dịch vụ tạo ảnh trả về địa chỉ kết quả không hợp lệ.')
    }
    return { pollingUrl, cost: payload.cost ?? undefined }
  }

  private async poll(pollingUrl: URL, deadline: number): Promise<URL> {
    for (;;) {
      const response = await this.fetchImpl(pollingUrl, {
        headers: { 'x-key': this.options.apiKey, accept: 'application/json' },
        signal: AbortSignal.timeout(Math.min(this.remaining(deadline), 15_000)),
      })
      // Tác vụ lỗi có thể về dạng HTTP 503 kèm JSON bình thường: đọc status trước khi coi là sự cố mạng.
      const payload = await response.json().catch(() => null) as PollResponse | null
      const status = payload?.status
      if (!status) {
        if (response.status === 429 || response.status >= 500) {
          await this.sleep(Math.min(this.pollIntervalMs * 2, this.remaining(deadline)))
          continue
        }
        throw mapHttpError(response.status, JSON.stringify(payload ?? {}).slice(0, 500))
      }
      if (status === 'Ready') {
        const sample = payload?.result?.sample
        let sampleUrl: URL
        try {
          sampleUrl = new URL(sample ?? '')
        } catch {
          throw new ImageProviderError('content_rejected', 422, 'Dịch vụ tạo ảnh không trả về ảnh. Hãy thử ảnh đầu vào khác.')
        }
        if (sampleUrl.protocol !== 'https:') {
          throw new ImageProviderError('provider_unavailable', 502, 'Địa chỉ ảnh kết quả không hợp lệ.')
        }
        return sampleUrl
      }
      if (MODERATED_STATUSES.has(status)) {
        throw new ImageProviderError(
          'content_rejected',
          422,
          status === 'Request Moderated'
            ? 'Ảnh đầu vào bị bộ lọc nội dung chặn. Hãy thử ảnh khác.'
            : 'Ảnh tạo ra bị bộ lọc nội dung chặn. Hãy thử lại với món đồ hoặc ảnh khác.',
        )
      }
      if (!IN_PROGRESS_STATUSES.has(status)) {
        throw new ImageProviderError('provider_unavailable', 502, 'Dịch vụ tạo ảnh gặp lỗi khi xử lý. Vui lòng thử lại.', {
          cause: new Error(`BFL status ${status}: ${JSON.stringify(payload?.details ?? null).slice(0, 300)}`),
        })
      }
      await this.sleep(Math.min(this.pollIntervalMs, this.remaining(deadline)))
    }
  }

  /** Link ký của BFL: không gửi kèm x-key. */
  private async download(sampleUrl: URL, deadline: number) {
    const response = await this.fetchImpl(sampleUrl, {
      signal: AbortSignal.timeout(Math.min(this.remaining(deadline), 30_000)),
    })
    if (!response.ok) throw mapHttpError(response.status, await responseDetail(response))
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (declared > MAX_OUTPUT_IMAGE_BYTES) {
      throw new ImageProviderError('provider_unavailable', 502, 'Ảnh kết quả quá lớn.')
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length === 0 || buffer.length > MAX_OUTPUT_IMAGE_BYTES) {
      throw new ImageProviderError('content_rejected', 422, 'Dịch vụ tạo ảnh không trả về ảnh. Hãy thử ảnh đầu vào khác.')
    }
    const declaredType = normalizeMimeType(response.headers.get('content-type'))
    const mimeType = ALLOWED_IMAGE_TYPES.has(declaredType) && detectMimeType(buffer) === declaredType
      ? declaredType
      : detectMimeType(buffer)
    if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
      throw new ImageProviderError('provider_unavailable', 502, 'Định dạng ảnh kết quả không được hỗ trợ.')
    }
    return { buffer, mimeType }
  }

  /** URL ký (R2) nếu kho ảnh hỗ trợ, ngược lại base64 đã thu nhỏ. */
  private async referenceFor(source: GarmentImageSource): Promise<string> {
    if (typeof source !== 'string') {
      // Ảnh sản phẩm KOC đã tải sẵn trong bộ nhớ: kiểm tra lại rồi gửi base64.
      if (source.buffer.length === 0 || source.buffer.length > MAX_INPUT_IMAGE_BYTES) {
        throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào vượt quá 10MB hoặc không có dữ liệu.')
      }
      if (!ALLOWED_IMAGE_TYPES.has(source.mimeType) || detectMimeType(source.buffer) !== source.mimeType) {
        throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào có định dạng không hợp lệ.')
      }
      return this.toBase64(source.buffer)
    }
    let url: URL
    try {
      url = new URL(source, this.options.baseUrl)
    } catch (error) {
      throw new ImageProviderError('invalid_input', 400, 'URL ảnh đầu vào không hợp lệ.', { cause: error })
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new ImageProviderError('invalid_input', 400, 'URL ảnh đầu vào không được hỗ trợ.')
    }

    const baseUrl = new URL(this.options.baseUrl)
    if (url.origin === baseUrl.origin && url.pathname.startsWith('/uploads/')) {
      const encodedKey = url.pathname.slice('/uploads/'.length)
      if (!encodedKey || encodedKey.includes('/')) {
        throw new ImageProviderError('invalid_input', 400, 'Đường dẫn ảnh nội bộ không hợp lệ.')
      }
      let key: string
      try {
        key = decodeURIComponent(encodedKey)
      } catch (error) {
        throw new ImageProviderError('invalid_input', 400, 'Đường dẫn ảnh nội bộ không hợp lệ.', { cause: error })
      }
      const storage = this.options.outputStorage
      if (storage.createReadUrl && storage.isDirectReadReady?.() !== false) {
        try {
          const signed = await storage.createReadUrl(key, REFERENCE_URL_TTL_SECONDS)
          if (signed.startsWith('https://')) return signed
        } catch {
          // Không ký được URL thì gửi base64 như bình thường.
        }
      }
      try {
        const stored = await storage.read(key)
        if (stored.buffer.length === 0 || stored.buffer.length > MAX_INPUT_IMAGE_BYTES) {
          throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào vượt quá 10MB hoặc không có dữ liệu.')
        }
        const detected = detectMimeType(stored.buffer)
        if (!ALLOWED_IMAGE_TYPES.has(stored.mimeType) || detected !== stored.mimeType) {
          throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào có định dạng không hợp lệ.')
        }
        return await this.toBase64(stored.buffer)
      } catch (error) {
        if (error instanceof ImageProviderError) throw error
        throw new ImageProviderError('invalid_input', 400, 'Không thể đọc ảnh đầu vào trong kho lưu trữ.', { cause: error })
      }
    }

    const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(Math.min(this.timeoutMs, 30_000)) })
    if (!response.ok) {
      throw new ImageProviderError('invalid_input', 400, `Không thể đọc ảnh đầu vào (${response.status}).`)
    }
    if (Number(response.headers.get('content-length') ?? 0) > MAX_INPUT_IMAGE_BYTES) {
      throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào vượt quá 10MB.')
    }
    if (!ALLOWED_IMAGE_TYPES.has(normalizeMimeType(response.headers.get('content-type')))) {
      throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào phải là JPG, PNG hoặc WebP.')
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > MAX_INPUT_IMAGE_BYTES) {
      throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào vượt quá 10MB.')
    }
    return this.toBase64(buffer)
  }

  private async toBase64(buffer: Buffer): Promise<string> {
    const prepared = await sharp(buffer, { limitInputPixels: 24_000_000 })
      .rotate()
      .resize({ width: MAX_REFERENCE_EDGE, height: MAX_REFERENCE_EDGE, fit: 'inside', withoutEnlargement: true })
      // WebP giữ nền trong suốt của ảnh món đồ đã tách nền (JPEG sẽ biến nền thành đen).
      .webp({ quality: 86, effort: 3 })
      .toBuffer()
    if (prepared.length > MAX_INPUT_IMAGE_BYTES) {
      throw new ImageProviderError('invalid_input', 400, 'Ảnh đầu vào vượt quá giới hạn sau khi tối ưu.')
    }
    return prepared.toString('base64')
  }
}
