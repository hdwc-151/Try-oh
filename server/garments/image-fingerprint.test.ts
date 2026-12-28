import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { differenceHash, hammingDistance } from './image-fingerprint.js'

/** Ảnh có các dải sáng tối; dọc và ngang cho hai vân ảnh khác hẳn nhau. */
const stripedImage = async (vertical: boolean, size = 240) => {
  const pixels = Buffer.alloc(size * size * 3)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const value = Math.floor(((vertical ? x : y) / size) * 5) % 2 ? 230 : 30
      pixels.fill(value, (y * size + x) * 3, (y * size + x) * 3 + 3)
    }
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer()
}

describe('image fingerprint', () => {
  it('stays close for the same photo resized and re-encoded, and far for a different photo', async () => {
    const original = await stripedImage(true)
    const resized = await sharp(original).resize(120, 120).jpeg({ quality: 70 }).toBuffer()
    const other = await stripedImage(false)
    const [a, b, c] = await Promise.all([original, resized, other].map(differenceHash))
    expect(hammingDistance(a!, b!)).toBeLessThanOrEqual(5)
    expect(hammingDistance(a!, c!)).toBeGreaterThan(5)
  })
})
