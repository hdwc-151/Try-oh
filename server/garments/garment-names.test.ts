import { describe, expect, it } from 'vitest'
import { namesMatching, parseGarmentNameLanguage, parseGarmentNames } from './garment.js'
import { toResponse } from './router.js'
import type { GarmentRecord } from './garment.js'
import type { ImageStorage } from '../storage/image-storage.js'

const images = { publicUrl: (key: string) => `/uploads/${key}` } as unknown as ImageStorage
const record: GarmentRecord = {
  id: 'g1', userId: 'u1', name: 'Áo sơ mi trắng', names: { vi: 'Áo sơ mi trắng', en: 'White shirt' },
  category: 'tops', frontOriginalKey: 'f', frontProcessedKey: 'p', backOriginalKey: null, backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00.000Z',
}

describe('tên món theo ngôn ngữ', () => {
  it('đọc cặp tên từ JSON hoặc object, bỏ cặp thiếu một tên', () => {
    expect(parseGarmentNames('{"vi":" Quần jean ","en":"Jeans"}')).toEqual({ vi: 'Quần jean', en: 'Jeans' })
    expect(parseGarmentNames({ vi: 'Quần jean', en: '' })).toBeNull()
    expect(parseGarmentNames('không phải json')).toBeNull()
    expect(parseGarmentNames(null)).toBeNull()
  })

  it('chỉ giữ cặp tên khi tên lưu vẫn là một trong hai tên AI đặt', () => {
    const names = { vi: 'Quần jean', en: 'Jeans' }
    expect(namesMatching('Jeans', names)).toEqual(names)
    expect(namesMatching('Quần yêu thích', names)).toBeNull()
    expect(namesMatching('Jeans', null)).toBeNull()
  })

  it('trả tên theo ngôn ngữ người gọi; thiếu ngôn ngữ hoặc tự đặt tên thì trả tên đã lưu', () => {
    expect(parseGarmentNameLanguage('en')).toBe('en')
    expect(parseGarmentNameLanguage('fr')).toBeUndefined()
    expect(toResponse(record, images, 'en').name).toBe('White shirt')
    expect(toResponse(record, images, 'vi').name).toBe('Áo sơ mi trắng')
    expect(toResponse(record, images).name).toBe('Áo sơ mi trắng')
    expect(toResponse({ ...record, name: 'Áo của tôi', names: null }, images, 'en').name).toBe('Áo của tôi')
  })
})
