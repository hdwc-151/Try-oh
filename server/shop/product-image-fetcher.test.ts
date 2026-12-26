import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { ProductImageError, ProductImageFetcher } from './product-image-fetcher.js'

const IMAGE_URL = 'https://down-vn.img.susercontent.com/file/vn-11134207-abc'

const jpegBytes = await sharp({
  create: { width: 40, height: 60, channels: 3, background: { r: 200, g: 40, b: 40 } },
}).jpeg().toBuffer()

const imageResponse = (body: BodyInit = jpegBytes, headers: Record<string, string> = { 'content-type': 'image/jpeg' }) =>
  new Response(body, { status: 200, headers })

const reasonOf = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ProductImageError)
    return (error as ProductImageError).reason
  }
  throw new Error('expected rejection')
}

describe('ProductImageFetcher', () => {
  it('tải, kiểm tra và mã hoá lại ảnh sang webp; không đi theo chuyển hướng', async () => {
    const fetchImpl = vi.fn(async () => imageResponse()) as unknown as typeof fetch
    const fetcher = new ProductImageFetcher({ fetchImpl })

    const image = await fetcher.fetch(IMAGE_URL)

    expect(image.mimeType).toBe('image/webp')
    expect(image.buffer.subarray(8, 12).toString('ascii')).toBe('WEBP')
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0]!
    expect(url).toBe(IMAGE_URL)
    expect(init?.redirect).toBe('error')
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('từ chối host không nằm trong danh sách mà không gọi mạng', async () => {
    const fetchImpl = vi.fn(async () => imageResponse()) as unknown as typeof fetch
    const fetcher = new ProductImageFetcher({ fetchImpl })

    expect(await reasonOf(fetcher.fetch('https://169.254.169.254/latest/meta-data'))).toBe('host')
    expect(await reasonOf(fetcher.fetch('http://down-vn.img.susercontent.com/file/x'))).toBe('host')
    expect(await reasonOf(fetcher.fetch('https://user:pass@down-vn.img.susercontent.com/file/x'))).toBe('host')
    expect(await reasonOf(fetcher.fetch(''))).toBe('host')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('từ chối phản hồi chuyển hướng và lỗi chuyển hướng của fetch', async () => {
    const redirect = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: redirect }).fetch(IMAGE_URL))).toBe('redirect')

    const throwing = vi.fn(async () => { throw new TypeError('fetch failed: unexpected redirect') }) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: throwing }).fetch(IMAGE_URL))).toBe('network')
  })

  it('dừng khi ảnh vượt giới hạn byte, kể cả khi content-length không có hoặc nói dối', async () => {
    const big = Buffer.alloc(2048, 1)
    const declared = vi.fn(async () => imageResponse(big, { 'content-type': 'image/jpeg', 'content-length': '2048' })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: declared, maxBytes: 1024 }).fetch(IMAGE_URL))).toBe('too-large')

    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1
        if (pulled > 100) controller.close()
        else controller.enqueue(new Uint8Array(512))
      },
    })
    const lying = vi.fn(async () => imageResponse(stream, { 'content-type': 'image/jpeg', 'content-length': '10' })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: lying, maxBytes: 1024 }).fetch(IMAGE_URL))).toBe('too-large')
    expect(pulled).toBeLessThan(10)
  })

  it('từ chối tệp không phải ảnh hoặc định dạng không cho phép', async () => {
    const html = vi.fn(async () => imageResponse('<html></html>', { 'content-type': 'text/html' })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: html }).fetch(IMAGE_URL))).toBe('type')

    const fake = vi.fn(async () => imageResponse(Buffer.from('not really an image'), { 'content-type': 'image/jpeg' })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: fake }).fetch(IMAGE_URL))).toBe('type')

    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } }).gif().toBuffer()
    const gifFetch = vi.fn(async () => imageResponse(gif, { 'content-type': 'image/gif' })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: gifFetch }).fetch(IMAGE_URL))).toBe('type')
  })

  it('báo lỗi khi máy chủ ảnh trả mã lỗi', async () => {
    const notFound = vi.fn(async () => new Response('missing', { status: 404 })) as unknown as typeof fetch
    expect(await reasonOf(new ProductImageFetcher({ fetchImpl: notFound }).fetch(IMAGE_URL))).toBe('status')
  })

  it('dùng lại bộ nhớ đệm, gộp yêu cầu trùng và tải lại khi hết hạn', async () => {
    let now = 1_000
    const fetchImpl = vi.fn(async () => imageResponse()) as unknown as typeof fetch
    const fetcher = new ProductImageFetcher({ fetchImpl, ttlMs: 60_000, now: () => now })

    const [one, two] = await Promise.all([fetcher.fetch(IMAGE_URL), fetcher.fetch(IMAGE_URL)])
    expect(one).toBe(two)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    await fetcher.fetch(IMAGE_URL)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    now += 60_001
    await fetcher.fetch(IMAGE_URL)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('không lưu lỗi vào bộ nhớ đệm và bỏ ảnh cũ nhất khi đầy', async () => {
    let fail = true
    const fetchImpl = vi.fn(async () => fail ? new Response('down', { status: 503 }) : imageResponse()) as unknown as typeof fetch
    const fetcher = new ProductImageFetcher({ fetchImpl, cacheEntries: 1 })

    await expect(fetcher.fetch(IMAGE_URL)).rejects.toBeInstanceOf(ProductImageError)
    fail = false
    await fetcher.fetch(IMAGE_URL)
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    await fetcher.fetch(`${IMAGE_URL}-2`)
    await fetcher.fetch(IMAGE_URL)
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })
})
