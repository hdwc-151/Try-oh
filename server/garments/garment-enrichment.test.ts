// @vitest-environment node
import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GarmentRecord, UpdateGarmentInput } from './garment.js'
import type { GarmentRepository } from './garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { backfillPalettes, resetPaletteAttempts } from './garment-enrichment.js'

const record = (id: string, partial: Partial<GarmentRecord> = {}): GarmentRecord => ({
  id, userId: 'u1', name: id, names: null, category: 'tops', frontOriginalKey: `${id}.png`, frontProcessedKey: `${id}.png`,
  backOriginalKey: null, backProcessedKey: null, createdAt: '2026-01-01T00:00:00.000Z', attributes: null, ...partial,
})

describe('backfillPalettes', () => {
  beforeEach(() => resetPaletteAttempts())

  it('tính màu cho món chưa có, lưu lại và không tính lại món đã thử', async () => {
    const png = await sharp({ create: { width: 30, height: 30, channels: 4, background: { r: 200, g: 30, b: 40, alpha: 1 } } }).png().toBuffer()
    const images = { read: vi.fn(async (key: string) => (key.includes('__w') ? Promise.reject(new Error('no thumb')) : { buffer: png, mimeType: 'image/png' })) } as unknown as ImageStorage
    const stored = new Map<string, GarmentRecord>([['a', record('a')], ['b', record('b', { attributes: { ...(await import('./garment-attributes.js')).defaultAttributesFor('tops'), palette: [{ hex: '#000000', share: 1 }] } })]])
    const update = vi.fn((_user: string, id: string, input: UpdateGarmentInput) => {
      const next = { ...stored.get(id)!, attributes: input.attributes! }
      stored.set(id, next)
      return next
    })
    const repository = { update, findById: (_user: string, id: string) => stored.get(id) ?? null } as unknown as GarmentRepository
    const records = [...stored.values()]
    expect(await backfillPalettes(records, images, repository)).toBe(1)
    expect(update).toHaveBeenCalledTimes(1)
    expect(records[0]!.attributes?.palette?.[0]?.hex).toBe('#c81e28')
    expect(records[0]!.attributes?.source).toBe('inferred')
    expect(await backfillPalettes([record('a')], images, repository)).toBe(0)
  })
})
