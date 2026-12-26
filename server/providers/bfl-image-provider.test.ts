import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import type { ImageStorage } from '../storage/image-storage.js'
import { BflImageProvider, type BflImageProviderOptions } from './bfl-image-provider.js'
import { ImageProviderError } from './image-provider-error.js'

const pngBytes = await sharp({
  create: { width: 32, height: 32, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
}).png().toBuffer()
const jpegBytes = await sharp(pngBytes).jpeg().toBuffer()

const SUBMIT_URL = 'https://api.bfl.ai/v1/flux-3-image-klein'
const POLL_URL = 'https://api.eu.bfl.ai/v1/get_result?id=task-1'
const SAMPLE_URL = 'https://delivery-eu.bfl.ai/results/task-1/sample.jpeg?sig=abc'

const localStorage = () => ({
  save: vi.fn(async () => 'generated.jpg'),
  read: vi.fn(async () => ({ buffer: pngBytes, mimeType: 'image/png' })),
  delete: vi.fn(async () => undefined),
  publicUrl: vi.fn((key: string) => `/uploads/${key}`),
}) satisfies ImageStorage

const r2Storage = () => ({
  ...localStorage(),
  createReadUrl: vi.fn(async (key: string) => `https://bucket.acc.r2.cloudflarestorage.com/${key}?X-Amz-Signature=x`),
  isDirectReadReady: () => true,
}) satisfies ImageStorage

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
})

const input = {
  personImageUrl: '/uploads/person.png',
  garmentImageUrls: ['/uploads/top.png', '/uploads/pants.png'],
  angle: 'front' as const,
}

const createProvider = (fetchImpl: typeof fetch, storage: ImageStorage, extra: Partial<BflImageProviderOptions> = {}) =>
  new BflImageProvider({
    apiKey: 'bfl-key',
    model: 'flux-3-image-klein',
    resolution: '768sq',
    aspectRatio: '4:5',
    safetyTolerance: 2,
    baseUrl: 'http://127.0.0.1:8787',
    outputStorage: storage,
    pollIntervalMs: 1,
    sleep: async () => undefined,
    fetchImpl,
    ...extra,
  })

describe('BflImageProvider', () => {
  it('gửi URL ký của R2, hỏi kết quả tới khi Ready rồi lưu ảnh', async () => {
    const storage = r2Storage()
    const calls: string[] = []
    let polls = 0
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      calls.push(target)
      const headers = new Headers(init?.headers)
      if (target === SUBMIT_URL) {
        expect(headers.get('x-key')).toBe('bfl-key')
        const body = JSON.parse(String(init?.body)) as Record<string, unknown> & { images: string[] }
        expect(body.resolution).toBe('768sq')
        expect(body.aspect_ratio).toBe('4:5')
        expect(body.safety_tolerance).toBe(2)
        expect(body.images).toHaveLength(3)
        // Ảnh người đứng đầu: BFL sửa trên ảnh đầu tiên.
        expect(body.images[0]).toContain('r2.cloudflarestorage.com/person.png')
        expect(body.images.every((item) => item.startsWith('https://'))).toBe(true)
        return json({ id: 'task-1', polling_url: POLL_URL, cost: 0.8 })
      }
      if (target === POLL_URL) {
        expect(headers.get('x-key')).toBe('bfl-key')
        polls += 1
        return json(polls < 3 ? { status: polls === 1 ? 'Pending' : 'Generating' } : { status: 'Ready', result: { sample: SAMPLE_URL } })
      }
      if (target === SAMPLE_URL) {
        // Không được gửi khoá API tới link ký của BFL.
        expect(headers.get('x-key')).toBeNull()
        return new Response(jpegBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })
      }
      throw new Error(`unexpected ${target}`)
    }) as unknown as typeof fetch

    const result = await createProvider(fetchImpl, storage).generate(input)

    expect(result).toEqual({ imageUrl: '/uploads/generated.jpg', storageKey: 'generated.jpg' })
    expect(storage.save).toHaveBeenCalledWith(expect.any(Buffer), 'image/jpeg')
    expect(storage.read).not.toHaveBeenCalled()
    expect(polls).toBe(3)
    expect(calls.at(-1)).toBe(SAMPLE_URL)
  })

  it('rơi về base64 khi kho ảnh không ký được URL (chạy local)', async () => {
    const storage = localStorage()
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      if (target === SUBMIT_URL) {
        const body = JSON.parse(String(init?.body)) as { images: string[] }
        expect(body.images).toHaveLength(3)
        expect(body.images.every((item) => !item.startsWith('http') && Buffer.from(item, 'base64').subarray(8, 12).toString('ascii') === 'WEBP')).toBe(true)
        return json({ id: 'task-1', polling_url: POLL_URL })
      }
      if (target === POLL_URL) return json({ status: 'Ready', result: { sample: SAMPLE_URL } })
      return new Response(jpegBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    }) as unknown as typeof fetch

    await createProvider(fetchImpl, storage).generate(input)
    expect(storage.read).toHaveBeenCalledTimes(3)
  })

  it('góc sau đặt ảnh góc trước lên đầu', async () => {
    const storage = r2Storage()
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      if (target === SUBMIT_URL) {
        const body = JSON.parse(String(init?.body)) as { images: string[] }
        expect(body.images[0]).toContain('/front.png')
        expect(body.images.at(-1)).toContain('/person.png')
        return json({ id: 'task-1', polling_url: POLL_URL })
      }
      if (target === POLL_URL) return json({ status: 'Ready', result: { sample: SAMPLE_URL } })
      return new Response(jpegBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    }) as unknown as typeof fetch

    await createProvider(fetchImpl, storage).generate({ ...input, angle: 'back', referenceImageUrl: '/uploads/front.png' })
  })

  it('báo bị chặn nội dung khi BFL trả Content Moderated', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => String(url) === SUBMIT_URL
      ? json({ id: 'task-1', polling_url: POLL_URL })
      : json({ status: 'Content Moderated' })) as unknown as typeof fetch

    await expect(createProvider(fetchImpl, r2Storage()).generate(input)).rejects.toMatchObject({
      code: 'content_rejected',
      statusCode: 422,
    })
  })

  it('đọc status trong thân HTTP 503 thay vì coi là sự cố mạng', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => String(url) === SUBMIT_URL
      ? json({ id: 'task-1', polling_url: POLL_URL })
      : json({ status: 'Error', details: { reason: 'boom' } }, 503)) as unknown as typeof fetch

    await expect(createProvider(fetchImpl, r2Storage()).generate(input)).rejects.toMatchObject({
      code: 'provider_unavailable',
      statusCode: 502,
    })
  })

  it('không gửi khoá API tới polling_url không thuộc bfl.ai', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url) === SUBMIT_URL) return json({ id: 'task-1', polling_url: 'https://evil.example/poll' })
      throw new Error('must not poll a foreign host')
    }) as unknown as typeof fetch

    await expect(createProvider(fetchImpl, r2Storage()).generate(input)).rejects.toBeInstanceOf(ImageProviderError)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('hết credit trả lỗi quota_exceeded', async () => {
    const fetchImpl = vi.fn(async () => json({ detail: 'Insufficient credits' }, 402)) as unknown as typeof fetch

    await expect(createProvider(fetchImpl, r2Storage()).generate(input)).rejects.toMatchObject({
      code: 'quota_exceeded',
      statusCode: 402,
    })
  })

  it('dừng hỏi khi quá thời gian chờ', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => String(url) === SUBMIT_URL
      ? json({ id: 'task-1', polling_url: POLL_URL })
      : json({ status: 'Pending' })) as unknown as typeof fetch
    const provider = createProvider(fetchImpl, r2Storage(), {
      timeoutMs: 30,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      pollIntervalMs: 5,
    })

    await expect(provider.generate(input)).rejects.toMatchObject({ code: 'timeout', statusCode: 504 })
  })

  it('thiếu BFL_API_KEY thì báo chưa cấu hình', async () => {
    const provider = createProvider(vi.fn() as unknown as typeof fetch, r2Storage(), { apiKey: ' ' })
    await expect(provider.generate(input)).rejects.toMatchObject({ code: 'provider_unavailable', statusCode: 503 })
  })

  it('gửi ảnh món KOC dạng buffer thành base64 webp', async () => {
    const storage = r2Storage()
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      if (target === SUBMIT_URL) {
        const body = JSON.parse(String(init?.body)) as { images: string[] }
        expect(body.images).toHaveLength(2)
        expect(body.images[0]).toContain('r2.cloudflarestorage.com/person.png')
        expect(Buffer.from(body.images[1]!, 'base64').subarray(8, 12).toString('ascii')).toBe('WEBP')
        return json({ id: 'task-1', polling_url: POLL_URL })
      }
      if (target === POLL_URL) return json({ status: 'Ready', result: { sample: SAMPLE_URL } })
      return new Response(jpegBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    }) as unknown as typeof fetch

    await createProvider(fetchImpl, storage).generate({ ...input, garmentImageUrls: [{ buffer: pngBytes, mimeType: 'image/png' }] })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })
})
