import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { closestPortraitAspect, outputAspectRatio } from './aspect-ratio.js'

describe('closestPortraitAspect', () => {
  it('chọn tỉ lệ dọc gần nhất với ảnh người', () => {
    expect(closestPortraitAspect(675, 1024)).toBe('2:3')
    expect(closestPortraitAspect(800, 1000)).toBe('4:5')
    expect(closestPortraitAspect(394, 1024)).toBe('1:2')
    expect(closestPortraitAspect(1080, 1440)).toBe('3:4')
  })

  it('ảnh ngang hoặc vuông dùng 1:1', () => {
    expect(closestPortraitAspect(1600, 900)).toBe('1:1')
    expect(closestPortraitAspect(1000, 1000)).toBe('1:1')
  })
})

describe('outputAspectRatio', () => {
  it('cấu hình cố định thì giữ nguyên; "match" thì đo ảnh đầu tiên', async () => {
    const image = (await sharp({ create: { width: 60, height: 90, channels: 3, background: '#888' } }).webp().toBuffer()).toString('base64')
    expect(await outputAspectRatio('4:5', image)).toBe('4:5')
    expect(await outputAspectRatio('match', image)).toBe('2:3')
    expect(await outputAspectRatio('match', undefined)).toBe('4:5')
    expect(await outputAspectRatio('match', 'không phải ảnh')).toBe('4:5')
  })
})
