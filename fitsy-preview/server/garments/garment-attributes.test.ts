// @vitest-environment node
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { defaultAttributesFor, parseStoredAttributes, sanitizeGarmentAttributes } from './garment-attributes.js'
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
    })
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
})
