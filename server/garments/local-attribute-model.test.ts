// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { defaultAttributesFor, sanitizeGarmentAttributes } from './garment-attributes.js'
import type { GarmentRecord } from './garment.js'
import { LOCAL_MODEL_ID, LocalAttributeModel, mergeLocalPrediction, needsLocalAttributes, pickLabels, type LocalPrediction } from './local-attribute-model.js'
import { SqliteGarmentRepository } from './sqlite-garment-repository.js'

describe('local attribute model (không cần tải model)', () => {
  it('chỉ chọn nhãn vượt ngưỡng tin cậy', () => {
    const labels = new Map<string, number[]>([
      ['a photo of a pair of jeans', [1, 0]],
      ['a photo of a skirt', [0, 1]],
    ])
    const confident = pickLabels([1, 0], 'bottoms', labels)
    expect(confident.prediction.subType).toBe('jeans')
    // Ảnh không giống nhãn nào: xác suất chia đều, dưới ngưỡng, để trống.
    const unsure = pickLabels([0, 1], 'bottoms', new Map([['a photo of a pair of jeans', [1, 0]]]))
    expect(unsure.prediction.subType).toBeUndefined()
  })

  it('chỉ điền trường đang trống, giữ nguồn và trường người dùng đã chỉnh', () => {
    const user = { ...defaultAttributesFor('tops'), source: 'user' as const, fit: 'loose' as const }
    const merged = mergeLocalPrediction(user, 'tops', { subType: 't_shirt', fit: 'tight', material: 'cotton' })
    expect(merged).toMatchObject({ source: 'user', subType: 't_shirt', fit: 'loose', material: 'cotton' })
    expect(mergeLocalPrediction({ ...user, subType: 'shirt', material: 'linen' }, 'tops', { fit: 'tight' })).toBeNull()
    expect(mergeLocalPrediction(null, 'shoes', { subType: 'boots' })).toMatchObject({ source: 'inferred', subType: 'boots' })
  })

  it('không đụng món AI đã chấm theo phiên bản hiện tại, nhưng điền món AI chấm bản 1', () => {
    expect(needsLocalAttributes({ category: 'tops', attributes: { ...defaultAttributesFor('tops'), source: 'vision' } })).toBe(false)
    expect(needsLocalAttributes({ category: 'tops', attributes: { ...defaultAttributesFor('tops'), source: 'vision', version: 1 } })).toBe(true)
    expect(needsLocalAttributes({ category: 'tops', attributes: null })).toBe(true)
    expect(needsLocalAttributes({ category: 'tops', attributes: { ...defaultAttributesFor('tops'), localChecked: LOCAL_MODEL_ID } })).toBe(false)
  })

  it('quét món cũ mọi tài khoản: chỉ điền trường thiếu, đánh dấu đã xem, lần sau không xếp lại', async () => {
    const repository = new SqliteGarmentRepository(':memory:')
    const base = { name: 'x', frontOriginalKey: 'a.png', frontProcessedKey: 'b.png', backOriginalKey: null, backProcessedKey: null, createdAt: '2026-01-01T00:00:00.000Z' }
    const v1 = { ...sanitizeGarmentAttributes({ styles: ['sport'], colors: ['red'] }, 'bottoms', 'vision'), version: 1 as const }
    const full = sanitizeGarmentAttributes({ subType: 'jeans', fit: 'regular', material: 'denim' }, 'bottoms', 'vision')
    const user = { ...defaultAttributesFor('tops'), source: 'user' as const, fit: 'loose' as const }
    const records: GarmentRecord[] = [
      { ...base, id: 'old-vision', userId: 'u1', category: 'bottoms', attributes: v1 },
      { ...base, id: 'empty', userId: 'u2', category: 'tops', attributes: null },
      { ...base, id: 'full', userId: 'u1', category: 'bottoms', attributes: full },
      { ...base, id: 'user', userId: 'u3', category: 'tops', attributes: user },
      { ...base, id: 'unsure', userId: 'u3', category: 'shoes', attributes: null },
    ]
    for (const record of records) repository.create(record)
    const images = { read: async () => ({ buffer: Buffer.from('img'), mimeType: 'image/png' }) }
    const model = new LocalAttributeModel(repository, images as never, (userId) => userId !== 'blocked', { enabled: true, log: () => {} })
    const predictions: Record<string, LocalPrediction> = { bottoms: { subType: 'shorts', fit: 'loose', material: 'cotton' }, tops: { subType: 't_shirt', fit: 'tight', material: 'linen' }, shoes: {} }
    const predict = vi.spyOn(model, 'predict').mockImplementation(async (_buffer, category) => predictions[category] ?? {})

    expect(await model.backfillAll()).toBe(4)
    await vi.waitFor(() => expect(predict).toHaveBeenCalledTimes(4))
    await vi.waitFor(() => expect(repository.findById('u3', 'unsure')?.attributes?.localChecked).toBe(LOCAL_MODEL_ID))

    expect(repository.findById('u1', 'old-vision')?.attributes).toMatchObject({ source: 'vision', version: 1, styles: ['sport'], colors: ['red'], subType: 'shorts', fit: 'loose', material: 'cotton', localChecked: LOCAL_MODEL_ID })
    expect(repository.findById('u2', 'empty')?.attributes).toMatchObject({ source: 'inferred', subType: 't_shirt', localChecked: LOCAL_MODEL_ID })
    expect(repository.findById('u1', 'full')?.attributes).toEqual(full)
    expect(repository.findById('u3', 'user')?.attributes).toMatchObject({ source: 'user', fit: 'loose', subType: 't_shirt', material: 'linen' })
    expect(repository.findById('u3', 'unsure')?.attributes?.subType).toBeUndefined()

    expect(await model.backfillAll()).toBe(0)
    await model.unload()
  })

  it('tắt mặc định: không xếp hàng việc nào', () => {
    const model = new LocalAttributeModel(null as never, null as never, () => true, { enabled: false })
    expect(() => model.enqueue('u1', [{ id: 'a', category: 'tops', attributes: null }])).not.toThrow()
  })
})
