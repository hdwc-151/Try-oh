// @vitest-environment node
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import type { ImageStorage } from '../storage/image-storage.js'
import { averageColor, dominantPalette, GarmentColorCache, nameColor } from './garment-colors.js'

const solid = (r: number, g: number, b: number, alpha = 1) =>
  sharp({ create: { width: 40, height: 40, channels: 4, background: { r, g, b, alpha } } }).png().toBuffer()

describe('garment colors', () => {
  it('names common clothing colors in Vietnamese', () => {
    expect(nameColor(250, 250, 250)).toBe('Trắng')
    expect(nameColor(20, 20, 24)).toBe('Đen')
    expect(nameColor(128, 128, 130)).toBe('Xám')
    expect(nameColor(200, 30, 40)).toBe('Đỏ')
    expect(nameColor(40, 70, 160)).toBe('Xanh dương')
    expect(nameColor(110, 70, 40)).toBe('Nâu')
    expect(nameColor(225, 205, 175)).toBe('Be')
    expect(nameColor(190, 220, 60)).toBe('Xanh lá')
  })

  it('ignores the transparent background left by background removal', async () => {
    const garment = await sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await solid(30, 60, 170), top: 10, left: 10 }])
      .png().toBuffer()
    expect((await averageColor(garment))?.name).toBe('Xanh dương')
    expect(await averageColor(await solid(0, 0, 0, 0))).toBeNull()
  })

  it('reads each image once and survives broken images', async () => {
    const red = await solid(210, 30, 30)
    const read = vi.fn(async (key: string) => {
      if (key.startsWith('broken')) throw new Error('missing')
      return { buffer: red, mimeType: 'image/png' }
    })
    const cache = new GarmentColorCache({ read } as unknown as ImageStorage)
    expect((await cache.colorsOf(['a', 'broken', 'a'])).map(item => item?.name ?? null)).toEqual(['Đỏ', null, 'Đỏ'])
    await cache.colorOf('a')
    expect(read.mock.calls.filter(([key]) => key === 'a').length).toBeLessThanOrEqual(2)
  })
})

describe('dominantPalette (k-means)', () => {
  const stripes = async () => {
    // Nửa trên đỏ, nửa dưới xanh, viền trong suốt (ảnh đã tách nền).
    const red = await sharp({ create: { width: 40, height: 20, channels: 4, background: { r: 200, g: 30, b: 40, alpha: 1 } } }).png().toBuffer()
    const blue = await sharp({ create: { width: 40, height: 20, channels: 4, background: { r: 30, g: 60, b: 170, alpha: 1 } } }).png().toBuffer()
    return sharp({ create: { width: 60, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: red, top: 10, left: 10 }, { input: blue, top: 30, left: 10 }])
      .png()
      .toBuffer()
  }

  it('tách được hai màu của món hai màu, bỏ nền trong suốt', async () => {
    const palette = await dominantPalette(await stripes())
    expect(palette).toHaveLength(2)
    expect(palette.map((color) => color.hex).sort()).toEqual(['#1e3caa', '#c81e28'])
    expect(palette[0]!.share + palette[1]!.share).toBeCloseTo(1, 1)
  })

  it('món trắng trên ảnh đã tách nền vẫn có màu trắng', async () => {
    const white = await sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await solid(252, 252, 252), top: 0, left: 0, blend: 'over' }])
      .extend({ top: 10, bottom: 10, left: 10, right: 10, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png().toBuffer()
    expect((await dominantPalette(white))[0]?.hex).toBe('#fcfcfc')
  })

  it('ảnh nền trắng: bỏ nền, lấy màu món', async () => {
    const shirt = await sharp({ create: { width: 60, height: 60, channels: 3, background: { r: 255, g: 255, b: 255 } } })
      .composite([{ input: await solid(30, 120, 60), top: 10, left: 10 }])
      .png().toBuffer()
    const palette = await dominantPalette(shirt)
    expect(palette).toHaveLength(1)
    expect(palette[0]!.hex).toMatch(/^#1[ef]783c$/)
  })
})
