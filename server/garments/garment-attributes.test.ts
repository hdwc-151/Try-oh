// @vitest-environment node
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { ALL_ATTRIBUTE_FIELDS, ATTRIBUTE_FIELDS_BY_VERSION, attributesAfterCategoryChange, defaultAttributesFor, fieldsToAnalyze, mergeAnalyzedAttributes, parseStoredAttributes, sanitizeGarmentAttributes } from './garment-attributes.js'
import type { GarmentRecord } from './garment.js'
import { PostgresGarmentRepository } from './postgres-garment-repository.js'
import { SqliteGarmentRepository } from './sqlite-garment-repository.js'

describe('sanitizeGarmentAttributes', () => {
  it('giữ giá trị hợp lệ và bỏ rác từ model vision', () => {
    const attributes = sanitizeGarmentAttributes({
      styles: ['Traditional', 'party', 'spaceship'],
      formality: 4.6,
      warmth: '9',
      colors: ['Black', 'red', '<script>', 'gold', 'white'],
      pattern: 'floral',
      seasons: ['spring', 'monsoon'],
      coverage: ['torso', 'arms', 'legs', 'tail'],
      layer: 'base',
    }, 'onepiece', 'vision', 'set-1')

    expect(attributes).toEqual({
      styles: ['traditional', 'party'],
      formality: 5,
      warmth: 5,
      colors: ['black', 'red', 'gold'],
      pattern: 'floral',
      seasons: ['spring'],
      coverage: ['torso', 'arms', 'legs'],
      layer: 'base',
      setId: 'set-1',
      source: 'vision',
      version: 2,
    })
  })

  it('giữ thuộc tính phiên bản 2 hợp lệ (kiểu món, phom, độ dài, chất liệu, chống nước, cỡ họa tiết)', () => {
    const attributes = sanitizeGarmentAttributes({ subType: 'Polo', fit: 'LOOSE', length: 'crop', material: 'linen', waterproof: true, patternScale: 'large' }, 'tops', 'vision')
    expect(attributes).toMatchObject({ subType: 'polo', fit: 'loose', length: 'crop', material: 'linen', waterproof: true, patternScale: 'large', version: 2 })
  })

  it('bỏ hẳn trường phiên bản 2 không hợp lệ thay vì để undefined', () => {
    const attributes = sanitizeGarmentAttributes({ fit: 'baggy', waterproof: 'yes', subType: 'spaceship' }, 'tops', 'vision')
    expect('fit' in attributes).toBe(false)
    expect('waterproof' in attributes).toBe(false)
    expect('subType' in attributes).toBe(false)
  })

  it('thuộc tính cũ trong DB không có version được đọc là phiên bản 1', () => {
    const legacy = JSON.stringify({ styles: ['casual'], formality: 2, warmth: 2, colors: [], pattern: 'solid', seasons: [], coverage: ['torso'], layer: 'base', setId: null, source: 'vision' })
    expect(parseStoredAttributes(legacy, 'tops')?.version).toBe(1)
  })

  it('dữ liệu trống hoặc hỏng cho ra mặc định theo loại đồ', () => {
    expect(sanitizeGarmentAttributes('garbage', 'bottoms', 'vision')).toMatchObject({ coverage: ['legs'], layer: null, styles: ['casual'] })
    expect(sanitizeGarmentAttributes(null, 'outerwear', 'inferred')).toMatchObject({ coverage: ['torso', 'arms'], layer: 'outer' })
    expect(defaultAttributesFor('onepiece').coverage).toEqual(['torso', 'legs'])
  })

  it('lớp áo chỉ giữ khi món che thân trên', () => {
    expect(sanitizeGarmentAttributes({ coverage: ['waist'], layer: 'outer' }, 'accessories', 'vision').layer).toBeNull()
    expect(sanitizeGarmentAttributes({ coverage: ['torso'], layer: 'mid' }, 'tops', 'vision').layer).toBe('mid')
  })

  it('đọc lại từ DB: JSON hỏng coi như chưa có', () => {
    expect(parseStoredAttributes(null, 'tops')).toBeNull()
    expect(parseStoredAttributes('{not json', 'tops')).toBeNull()
    expect(parseStoredAttributes(JSON.stringify({ styles: ['sport'], source: 'vision' }), 'tops')).toMatchObject({ styles: ['sport'], source: 'vision' })
  })
})

const record = (id: string, overrides: Partial<GarmentRecord> = {}): GarmentRecord => ({
  id,
  userId: 'user-1',
  name: id,
  category: 'tops',
  frontOriginalKey: id + '-original',
  frontProcessedKey: id + '-processed',
  backOriginalKey: null,
  backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('SqliteGarmentRepository: thuộc tính và đồ một mảnh', () => {
  it('lưu, đọc, cập nhật thuộc tính và liệt kê món chưa có thuộc tính', () => {
    const repository = new SqliteGarmentRepository(':memory:')
    const attributes = sanitizeGarmentAttributes({ styles: ['traditional'], coverage: ['torso', 'legs'] }, 'onepiece', 'vision', 'set-9')
    repository.create(record('kimono', { category: 'onepiece', attributes }))
    repository.create(record('old-shirt', { createdAt: '2026-01-02T00:00:00.000Z' }))

    expect(repository.findById('user-1', 'kimono')?.attributes).toEqual(attributes)
    expect(repository.listMissingAttributes('user-1', 10).map((item) => item.id)).toEqual(['old-shirt'])

    const tagged = sanitizeGarmentAttributes({ styles: ['sport'] }, 'tops', 'vision')
    expect(repository.update('user-1', 'old-shirt', { attributes: tagged })?.attributes).toEqual(tagged)
    expect(repository.listMissingAttributes('user-1', 10)).toEqual([])
    // Sửa tên không làm mất thuộc tính.
    expect(repository.update('user-1', 'old-shirt', { name: 'Áo đấu' })?.attributes).toEqual(tagged)
    repository.close()
  })

  it('liệt kê cả món có thuộc tính phiên bản 1 để phân tích lại', () => {
    const repository = new SqliteGarmentRepository(':memory:')
    const { version: _version, ...legacy } = sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision')
    repository.create(record('none', { createdAt: '2026-01-03T00:00:00.000Z' }))
    repository.create(record('v1', { createdAt: '2026-01-02T00:00:00.000Z', attributes: legacy as unknown as GarmentRecord['attributes'] }))
    repository.create(record('v2', { attributes: sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision') }))
    // Món tách đồ chỉ có thuộc tính mặc định (inferred) vẫn chờ AI chấm, giữ được mã bộ.
    repository.create(record('extracted', { createdAt: '2026-01-01T00:00:00.000Z', attributes: { ...sanitizeGarmentAttributes(null, 'tops', 'inferred'), setId: 'set-1' } }))
    repository.create(record('user-edited', { attributes: sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'user') }))
    expect(repository.listMissingAttributes('user-1', 10).map((item) => item.id)).toEqual(['none', 'v1', 'extracted'])
    repository.close()
  })

  it('nâng cấp bảng cũ (CHECK chưa có onepiece) mà không mất dữ liệu', () => {
    const directory = mkdtempSync(join(tmpdir(), 'garments-'))
    const path = join(directory, 'db.sqlite')
    try {
      const legacy = new Database(path)
      legacy.exec(`
        CREATE TABLE garments (
          id TEXT PRIMARY KEY, name TEXT NOT NULL,
          category TEXT NOT NULL CHECK (category IN ('tops', 'outerwear', 'bottoms', 'shoes', 'accessories')),
          front_original_key TEXT NOT NULL, front_processed_key TEXT NOT NULL,
          back_original_key TEXT, back_processed_key TEXT, created_at TEXT NOT NULL,
          user_id TEXT NOT NULL DEFAULT 'legacy'
        );
        INSERT INTO garments VALUES ('a', 'Áo', 'tops', 'o', 'p', NULL, NULL, '2026-01-01T00:00:00.000Z', 'user-1');
      `)
      legacy.close()

      const repository = new SqliteGarmentRepository(path)
      expect(repository.findById('user-1', 'a')).toMatchObject({ name: 'Áo', attributes: null })
      repository.create(record('dress', { category: 'onepiece' }))
      expect(repository.findById('user-1', 'dress')?.category).toBe('onepiece')
      repository.close()
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})

describe('PostgresGarmentRepository: thuộc tính và đồ một mảnh', () => {
  const USER = '00000000-0000-4000-8000-0000000000a1'
  const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
  let test: TestDatabase
  let repository: PostgresGarmentRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'garments@example.com')
    repository = new PostgresGarmentRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('lưu đồ một mảnh kèm thuộc tính, cập nhật và liệt kê món chưa có thuộc tính', async () => {
    const attributes = sanitizeGarmentAttributes({ styles: ['traditional'], colors: ['black'] }, 'onepiece', 'vision', 'set-1')
    await repository.create(record(id(1), { userId: USER, category: 'onepiece', attributes }))
    await repository.createIfBelowLimit(record(id(2), { userId: USER, createdAt: '2026-01-02T00:00:00.000Z' }), 10)

    expect((await repository.findById(USER, id(1)))?.attributes).toEqual(attributes)
    expect((await repository.list(USER)).find((item) => item.id === id(1))?.attributes).toEqual(attributes)
    expect((await repository.listMissingAttributes(USER, 10)).map((item) => item.id)).toEqual([id(2)])

    const tagged = sanitizeGarmentAttributes({ styles: ['sport'] }, 'tops', 'vision')
    expect((await repository.update(USER, id(2), { attributes: tagged }))?.attributes).toEqual(tagged)
    expect((await repository.update(USER, id(2), { name: 'Áo đấu' }))?.attributes).toEqual(tagged)
    expect(await repository.listMissingAttributes(USER, 10)).toEqual([])
  })

  it('liệt kê cả món có thuộc tính phiên bản 1 để phân tích lại', async () => {
    const { version: _version, ...legacy } = sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision')
    await repository.create(record(id(3), { userId: USER, createdAt: '2026-01-02T00:00:00.000Z', attributes: legacy as unknown as GarmentRecord['attributes'] }))
    await repository.create(record(id(4), { userId: USER, attributes: sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision') }))
    await repository.create(record(id(8), { userId: USER, createdAt: '2026-01-01T00:00:00.000Z', attributes: sanitizeGarmentAttributes(null, 'tops', 'inferred') }))
    expect((await repository.listMissingAttributes(USER, 10)).map((item) => item.id)).toEqual([id(3), id(8)])
  })

  it('chỉ xét N món mới nhất và tìm thuộc tính model theo mã băm ảnh', async () => {
    await repository.create(record(id(5), { userId: USER, createdAt: '2026-01-01T00:00:00.000Z' }))
    await repository.create(record(id(6), { userId: USER, createdAt: '2026-01-03T00:00:00.000Z' }))
    await repository.create(record(id(7), {
      userId: USER,
      createdAt: '2026-01-02T00:00:00.000Z',
      attributes: { ...sanitizeGarmentAttributes({ styles: ['sport'] }, 'tops', 'vision'), imageHash: HASH },
    }))
    expect((await repository.listMissingAttributes(USER, 10, 2)).map((item) => item.id)).toEqual([id(6)])
    expect((await repository.listMissingAttributes(USER, 10)).map((item) => item.id)).toEqual([id(6), id(5)])
    expect(parseStoredAttributes(await repository.findAttributesByImageHash(HASH), 'tops')?.styles).toEqual(['sport'])
    expect(await repository.findAttributesByImageHash('b'.repeat(64))).toBeNull()
  })
})

const HASH = 'a'.repeat(64)

describe('attributesAfterCategoryChange', () => {
  const HASH = 'c'.repeat(64)

  it('chưa được AI chấm: lấy mặc định của loại mới, giữ mã bộ, vẫn chờ AI chấm', () => {
    const before = { ...sanitizeGarmentAttributes(null, 'tops', 'inferred'), setId: 'set-1' }
    const after = attributesAfterCategoryChange(before, 'outerwear')
    expect(after).toEqual({ ...defaultAttributesFor('outerwear'), setId: 'set-1' })
    expect(fieldsToAnalyze(after)).toEqual(ALL_ATTRIBUTE_FIELDS)
  })

  it('AI đã chấm: giữ phần đọc từ ảnh, đặt lại phần theo loại và chờ AI chấm lại', () => {
    const before = {
      ...sanitizeGarmentAttributes({ styles: ['sport'], colors: ['red'], warmth: 1, material: 'synthetic', subType: 't_shirt', fit: 'loose', length: 'crop' }, 'tops', 'vision', 'set-2'),
      imageHash: HASH,
    }
    const after = attributesAfterCategoryChange(before, 'bottoms')
    expect(after).toMatchObject({ styles: ['sport'], colors: ['red'], warmth: 1, material: 'synthetic', coverage: ['legs'], layer: null, setId: 'set-2', source: 'inferred' })
    expect(after.subType).toBeUndefined()
    expect(after.fit).toBeUndefined()
    expect(after.length).toBeUndefined()
    expect(fieldsToAnalyze(after)).toEqual(ALL_ATTRIBUTE_FIELDS)
    // Đổi loại lần nữa khi chưa được chấm lại: vẫn giữ phần đọc từ ảnh.
    expect(attributesAfterCategoryChange(after, 'tops')).toMatchObject({ styles: ['sport'], colors: ['red'], material: 'synthetic', coverage: defaultAttributesFor('tops').coverage, source: 'inferred' })
  })

  it('người dùng tự chỉnh: giữ giá trị họ đặt, chỉ đổi vùng cơ thể và lớp áo', () => {
    const before = { ...sanitizeGarmentAttributes({ styles: ['office'], formality: 4, subType: 'shirt' }, 'tops', 'user'), imageHash: HASH }
    const after = attributesAfterCategoryChange(before, 'onepiece')
    expect(after).toMatchObject({ styles: ['office'], formality: 4, subType: 'shirt', coverage: ['torso', 'legs'], layer: 'base', source: 'user' })
    expect(after.imageHash).toBeUndefined()
  })
})

describe('fieldsToAnalyze', () => {
  it('chưa có thuộc tính hoặc chỉ là mặc định suy ra thì hỏi tất cả', () => {
    expect(fieldsToAnalyze(null)).toEqual(ALL_ATTRIBUTE_FIELDS)
    expect(fieldsToAnalyze(defaultAttributesFor('tops'))).toEqual(ALL_ATTRIBUTE_FIELDS)
  })

  it('đã có từ model ở phiên bản cũ thì chỉ hỏi trường mới', () => {
    const v1 = { ...sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision'), version: 1 as const }
    expect(fieldsToAnalyze(v1)).toEqual([...ATTRIBUTE_FIELDS_BY_VERSION[2]])
    expect(fieldsToAnalyze(sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision'))).toEqual([])
  })

  it('người dùng tự chỉnh thì bỏ qua trường họ đã có', () => {
    const v1 = { ...sanitizeGarmentAttributes({ styles: ['office'], fit: 'loose' }, 'tops', 'user'), version: 1 as const }
    expect(fieldsToAnalyze(v1)).not.toContain('fit')
    expect(fieldsToAnalyze(v1)).toContain('material')
  })
})

describe('mergeAnalyzedAttributes', () => {
  it('chỉ hỏi trường mới: giữ phần cũ và liên kết bộ gốc, gắn mã băm ảnh', () => {
    const previous = { ...sanitizeGarmentAttributes({ styles: ['traditional'], formality: 4 }, 'bottoms', 'vision', 'set-7'), version: 1 as const }
    const fresh = sanitizeGarmentAttributes({ styles: ['casual'], formality: 1, fit: 'loose' }, 'bottoms', 'vision')
    expect(mergeAnalyzedAttributes(previous, fresh, fieldsToAnalyze(previous), HASH))
      .toMatchObject({ styles: ['traditional'], formality: 4, setId: 'set-7', fit: 'loose', version: 2, imageHash: HASH })
  })

  it('thuộc tính người dùng tự chỉnh không bị ghi đè và không được dùng lại cho món khác', () => {
    const previous = { ...sanitizeGarmentAttributes({ styles: ['office'], formality: 4 }, 'tops', 'user'), version: 1 as const }
    const fresh = sanitizeGarmentAttributes({ styles: ['casual'], formality: 2, fit: 'regular' }, 'tops', 'vision')
    const merged = mergeAnalyzedAttributes(previous, fresh, fieldsToAnalyze(previous), HASH)
    expect(merged).toMatchObject({ styles: ['office'], formality: 4, fit: 'regular', source: 'user', version: 2 })
    expect(merged.imageHash).toBeUndefined()
  })

  it('hỏi tất cả thì lấy bản mới, vẫn giữ bộ gốc', () => {
    const previous = defaultAttributesFor('tops')
    const fresh = sanitizeGarmentAttributes({ styles: ['sport'] }, 'tops', 'vision')
    expect(mergeAnalyzedAttributes({ ...previous, setId: 'set-1' }, fresh, ALL_ATTRIBUTE_FIELDS)).toEqual({ ...fresh, setId: 'set-1' })
    expect(mergeAnalyzedAttributes(null, fresh, ALL_ATTRIBUTE_FIELDS)).toEqual(fresh)
  })
})

describe('imageHash', () => {
  it('client không gửi được mã băm; bản máy chủ lưu thì đọc lại được', () => {
    expect(sanitizeGarmentAttributes({ styles: ['casual'], imageHash: HASH }, 'tops', 'vision').imageHash).toBeUndefined()
    const stored = { ...sanitizeGarmentAttributes({ styles: ['casual'] }, 'tops', 'vision'), imageHash: HASH }
    expect(parseStoredAttributes(JSON.stringify(stored), 'tops')?.imageHash).toBe(HASH)
    expect(parseStoredAttributes(JSON.stringify({ ...stored, imageHash: 'not-a-hash' }), 'tops')?.imageHash).toBeUndefined()
  })
})

describe('SqliteGarmentRepository: giới hạn theo gói và dùng lại theo mã băm', () => {
  it('chỉ xét N món mới nhất và tìm thuộc tính model theo mã băm ảnh', () => {
    const repository = new SqliteGarmentRepository(':memory:')
    repository.create(record('old', { createdAt: '2026-01-01T00:00:00.000Z' }))
    repository.create(record('new', { createdAt: '2026-01-03T00:00:00.000Z' }))
    repository.create(record('tagged', {
      createdAt: '2026-01-02T00:00:00.000Z',
      attributes: { ...sanitizeGarmentAttributes({ styles: ['sport'] }, 'tops', 'vision'), imageHash: HASH },
    }))
    expect(repository.listMissingAttributes('user-1', 10, 2).map((item) => item.id)).toEqual(['new'])
    expect(repository.listMissingAttributes('user-1', 10).map((item) => item.id)).toEqual(['new', 'old'])
    expect(parseStoredAttributes(repository.findAttributesByImageHash(HASH), 'tops')?.styles).toEqual(['sport'])
    expect(repository.findAttributesByImageHash('b'.repeat(64))).toBeNull()
    repository.close()
  })
})
