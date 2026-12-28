import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { optimizeImageForStorage, withImageDecode } from './optimize-image.js'

describe('optimizeImageForStorage', () => {
  it('chuyển PNG lớn sang WebP khi dung lượng nhỏ hơn', async () => {
    const png = await sharp({
      create: { width: 512, height: 512, channels: 4, background: { r: 80, g: 130, b: 95, alpha: 0.7 } },
    }).png({ compressionLevel: 0 }).toBuffer()

    const result = await optimizeImageForStorage(png, 'image/png')

    expect(result.mimeType).toBe('image/webp')
    expect(result.buffer.length).toBeLessThan(png.length)
    expect((await sharp(result.buffer).metadata()).format).toBe('webp')
  })

  it('chuẩn hóa JPG sang WebP để giảm dung lượng và loại metadata', async () => {
    const jpeg = await sharp({
      create: { width: 320, height: 240, channels: 3, background: { r: 120, g: 80, b: 50 } },
    }).jpeg({ quality: 95 }).toBuffer()
    const result = await optimizeImageForStorage(jpeg, 'image/jpeg')
    expect(result.mimeType).toBe('image/webp')
    expect((await sharp(result.buffer).metadata()).format).toBe('webp')
  })

  const noise = (width: number, height: number) => sharp({
    create: { width, height, channels: 3, background: '#888888', noise: { type: 'gaussian', mean: 128, sigma: 12 } },
  })

  it('giữ nguyên WebP đã gọn, không nén lại', async () => {
    const webp = await noise(512, 512).webp({ quality: 60 }).toBuffer()
    expect((await optimizeImageForStorage(webp, 'image/webp')).buffer).toBe(webp)
  })

  it('vẫn nén lại WebP còn metadata, có dữ liệu gắn thêm hoặc quá lớn', async () => {
    const plain = await noise(512, 512).webp({ quality: 60 }).toBuffer()
    const withExif = await sharp(plain).withExif({ IFD0: { Copyright: 'secret' } }).webp({ quality: 60 }).toBuffer()
    const cleaned = await optimizeImageForStorage(withExif, 'image/webp')
    expect((await sharp(cleaned.buffer).metadata()).exif).toBeUndefined()

    const trailing = Buffer.concat([plain, Buffer.from('extra')])
    expect((await optimizeImageForStorage(trailing, 'image/webp')).buffer).not.toBe(trailing)

    const large = await sharp({ create: { width: 2_400, height: 300, channels: 3, background: '#336699' } }).webp().toBuffer()
    expect((await sharp((await optimizeImageForStorage(large, 'image/webp')).buffer).metadata()).width).toBe(2_048)
  })
})

describe('withImageDecode', () => {
  it('chỉ chạy một việc mỗi lúc, việc lỗi không làm kẹt hàng', async () => {
    let running = 0
    let peak = 0
    const work = (fail: boolean) => withImageDecode(async () => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running -= 1
      if (fail) throw new Error('hỏng')
      return 'xong'
    })
    const results = await Promise.allSettled([work(false), work(true), work(false)])
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
    expect(peak).toBe(1)
    expect(await work(false)).toBe('xong')
  })
})
