// @vitest-environment node
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { ANALYSIS_BATCH, ANALYSIS_IMAGE_SIZE, DAILY_ANALYSIS_ITEMS, GarmentAttributeAnalyzer } from './attribute-analyzer.js'
import { sanitizeGarmentAttributes } from './garment-attributes.js'
import type { GarmentRecord } from './garment.js'
import type { AttributeAnalysisInput, GarmentExtractorService } from './garment-extractor.js'
import { SqliteGarmentRepository } from './sqlite-garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'

const image = (color: string, size = 1200) => sharp({ create: { width: size, height: size, channels: 3, background: color } }).png().toBuffer()

let red: Buffer
let blue: Buffer
beforeAll(async () => {
  red = await image('#ff0000')
  blue = await image('#0000ff')
})

const record = (id: string, key: string, overrides: Partial<GarmentRecord> = {}): GarmentRecord => ({
  id, userId: 'user-1', name: id, category: 'tops',
  frontOriginalKey: key, frontProcessedKey: key, backOriginalKey: null, backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00.000Z', attributes: null,
  ...overrides,
})

const setup = () => {
  const repository = new SqliteGarmentRepository(':memory:')
  const files: Record<string, Buffer> = { red, blue, red2: red }
  const images = { read: async (key: string) => ({ buffer: files[key]!, contentType: 'image/png' }) } as unknown as ImageStorage
  const calls: AttributeAnalysisInput[][] = []
  const extractor = {
    analyzeGarments: async (inputs: AttributeAnalysisInput[]) => {
      calls.push(inputs)
      return inputs.map((input) => sanitizeGarmentAttributes({ styles: ['sport'], fit: 'loose', material: 'knit' }, input.category, 'vision'))
    },
  } as unknown as GarmentExtractorService
  const analyzer = new GarmentAttributeAnalyzer(repository, images, () => extractor)
  return { repository, analyzer, calls }
}

describe('GarmentAttributeAnalyzer', () => {
  it('gộp nhiều món vào một lần gọi model, ảnh thu nhỏ', async () => {
    const { repository, analyzer, calls } = setup()
    repository.create(record('a', 'red', { createdAt: '2026-01-02T00:00:00.000Z' }))
    repository.create(record('b', 'blue'))
    const result = await analyzer.analyzePending('user-1')
    expect(calls).toHaveLength(1)
    expect(calls[0]).toHaveLength(2)
    const meta = await sharp(calls[0]![0]!.buffer).metadata()
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(ANALYSIS_IMAGE_SIZE)
    expect(result).toMatchObject({ remaining: 0 })
    expect(repository.findById('user-1', 'a')?.attributes).toMatchObject({ styles: ['sport'], version: 2 })
    repository.close()
  })

  it('ảnh giống hệt món đã chấm thì dùng lại, không gọi model', async () => {
    const { repository, analyzer, calls } = setup()
    repository.create(record('a', 'red', { createdAt: '2026-01-02T00:00:00.000Z' }))
    await analyzer.analyzePending('user-1')
    repository.create(record('copy', 'red2', { userId: 'user-2' }))
    await analyzer.analyzePending('user-2')
    expect(calls).toHaveLength(1)
    expect(repository.findById('user-2', 'copy')?.attributes).toMatchObject({ styles: ['sport'], source: 'vision', setId: null })
    repository.close()
  })

  it('món phiên bản cũ chỉ hỏi trường mới và giữ phần cũ', async () => {
    const { repository, analyzer, calls } = setup()
    const v1 = { ...sanitizeGarmentAttributes({ styles: ['office'], formality: 4 }, 'tops', 'vision', 'set-1'), version: 1 as const }
    repository.create(record('old', 'blue', { attributes: v1 }))
    await analyzer.analyzePending('user-1')
    expect(calls[0]![0]!.fields).not.toContain('styles')
    expect(calls[0]![0]!.fields).toContain('fit')
    expect(repository.findById('user-1', 'old')?.attributes).toMatchObject({ styles: ['office'], formality: 4, setId: 'set-1', fit: 'loose', version: 2 })
    repository.close()
  })

  it('chỉ chấm trong N món mới nhất theo gói', async () => {
    const { repository, analyzer } = setup()
    repository.create(record('old', 'red'))
    repository.create(record('new', 'blue', { createdAt: '2026-01-05T00:00:00.000Z' }))
    await analyzer.analyzePending('user-1', 1)
    expect(repository.findById('user-1', 'new')?.attributes?.version).toBe(2)
    expect(repository.findById('user-1', 'old')?.attributes).toBeNull()
    repository.close()
  })

  it('báo còn món chờ khi vượt một lượt; chạy nền xử lý hết, mỗi người một lần chạy', async () => {
    const { repository, analyzer, calls } = setup()
    for (let index = 0; index < ANALYSIS_BATCH + 2; index++) {
      repository.create(record(`g${index}`, index % 2 ? 'red' : 'blue', { createdAt: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z` }))
    }
    // Chỉ dò thêm một món để biết còn hàng chờ (remaining là cận dưới, không đếm đủ).
    expect((await analyzer.analyzePending('user-1')).remaining).toBe(1)
    const first = analyzer.schedule('user-1')
    expect(analyzer.schedule('user-1')).toBe(first)
    await first
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(repository.listMissingAttributes('user-1', 100)).toEqual([])
    // Lượt đầu gọi model một lần, mỗi ảnh khác nhau gửi một lần; phần còn lại dùng lại theo mã băm.
    expect(calls).toHaveLength(1)
    expect(calls[0]).toHaveLength(2)
    repository.close()
  })

  it('hết lượt trong ngày thì bỏ qua model, món vẫn chờ và không lặp tiếp', async () => {
    const repository = new SqliteGarmentRepository(':memory:')
    repository.create(record('a', 'red', { createdAt: '2026-01-02T00:00:00.000Z' }))
    repository.create(record('b', 'blue'))
    const images = { read: async (key: string) => ({ buffer: key === 'red' ? red : blue, contentType: 'image/png' }) } as unknown as ImageStorage
    const sent: number[] = []
    const extractor = {
      analyzeGarments: async (inputs: AttributeAnalysisInput[]) => {
        sent.push(inputs.length)
        return inputs.map((input) => sanitizeGarmentAttributes({ styles: ['sport'] }, input.category, 'vision'))
      },
    } as unknown as GarmentExtractorService
    let count = DAILY_ANALYSIS_ITEMS - 1
    const store = { consume: async () => ({ count: ++count, resetAt: Date.now() + 1_000 }), reset: async () => undefined }
    const analyzer = new GarmentAttributeAnalyzer(repository, images, () => extractor, undefined, store)
    expect((await analyzer.analyzePending('user-1')).updated.map((item) => item.id)).toEqual(['a'])
    expect(await analyzer.analyzePending('user-1')).toEqual({ updated: [], remaining: 0 })
    expect(sent).toEqual([1])
    expect(repository.findById('user-1', 'b')?.attributes).toBeNull()
    repository.close()
  })

  it('chưa được phép phân tích thì không đọc ảnh, không gọi model', async () => {
    const repository = new SqliteGarmentRepository(':memory:')
    repository.create(record('a', 'red'))
    let read = 0
    const images = { read: async () => { read++; return { buffer: red, contentType: 'image/png' } } } as unknown as ImageStorage
    let extractorCalls = 0
    const extractor = { analyzeGarments: async () => { extractorCalls++; return [] } } as unknown as GarmentExtractorService
    const analyzer = new GarmentAttributeAnalyzer(repository, images, () => extractor, async () => false)
    expect(await analyzer.analyzePending('user-1')).toEqual({ updated: [], remaining: 0 })
    expect(extractorCalls).toBe(0)
    expect(read).toBe(0)
    expect(repository.findById('user-1', 'a')?.attributes).toBeNull()
    repository.close()
  })
})
