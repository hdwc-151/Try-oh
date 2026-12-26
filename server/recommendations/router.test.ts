// @vitest-environment node
import express from 'express'
import sharp from 'sharp'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { GarmentAttributeAnalyzer } from '../garments/attribute-analyzer.js'
import { sanitizeGarmentAttributes } from '../garments/garment-attributes.js'
import type { GarmentRecord } from '../garments/garment.js'
import { SqliteGarmentRepository } from '../garments/sqlite-garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { SqliteUserDataRepository } from '../user-data/sqlite-user-data-repository.js'
import { resetPaletteAttempts } from '../garments/garment-enrichment.js'
import { recommendOutfits, TIME_BUDGET_MS } from './engine.js'
import { createRecommendationRouter } from './router.js'

vi.mock('./engine.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('./engine.js')>()
  return { ...original, recommendOutfits: vi.fn(original.recommendOutfits) }
})

const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'User', createdAt: new Date().toISOString(), role: 'user', status: 'active' }
const images = {
  publicUrl: (key: string) => `/uploads/${encodeURIComponent(key)}`,
  read: async () => ({
    buffer: await sharp({ create: { width: 20, height: 20, channels: 4, background: { r: 30, g: 60, b: 170, alpha: 1 } } }).png().toBuffer(),
    mimeType: 'image/png',
  }),
} as unknown as ImageStorage

const record = (id: string, category: GarmentRecord['category'], attributes: Record<string, unknown>, userId = 'user-1'): GarmentRecord => ({
  id, userId, name: id, category,
  frontOriginalKey: `${id}.png`, frontProcessedKey: `${id}.webp`, backOriginalKey: null, backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  attributes: sanitizeGarmentAttributes(attributes, category, 'vision'),
})

describe('outfit recommendation routes', () => {
  let server: Server
  let baseUrl: string
  let garments: SqliteGarmentRepository
  let userData: SqliteUserDataRepository

  beforeEach(async () => {
    garments = new SqliteGarmentRepository(':memory:')
    userData = new SqliteUserDataRepository(':memory:')
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api/outfit-recommendations', createRecommendationRouter(garments, userData, images))
    server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', () => resolve()))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/outfit-recommendations`
  })
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve))
    garments.close()
    userData.close()
  })

  const post = (path: string, body: unknown) => fetch(baseUrl + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const weather = { temperatureC: 24, condition: 'cloudy' }

  const seed = () => {
    garments.create(record('tee', 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 1, colors: ['white'] }))
    garments.create(record('tee-2', 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 1, colors: ['black'] }))
    garments.create(record('jeans', 'bottoms', { subType: 'jeans', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'] }))
    garments.create(record('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }))
  }

  it('từ chối request rác với 400', async () => {
    expect((await post('', { vibe: 'party', weather })).status).toBe(400)
    expect((await post('', { vibe: 'everyday', weather: { temperatureC: 'hot', condition: 'cloudy' } })).status).toBe(400)
    expect((await post('', { vibe: 'everyday', weather: { temperatureC: 24, condition: 'stormy' } })).status).toBe(400)
    expect((await post('', { vibe: 'everyday', weather, limit: 0 })).status).toBe(400)
    expect((await post('', { vibe: 'everyday', weather, limit: 99 })).status).toBe(400)
    expect((await post('/swap', { vibe: 'everyday', weather, slot: 'hat', garmentIds: [] })).status).toBe(400)
  })

  it('gửi dồn dập thì trả 429, tính chung gợi ý và đổi món', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 40; i += 1) statuses.push((await post(i % 2 ? '' : '/swap', {})).status)
    expect(statuses[0]).toBe(400)
    expect(statuses.at(-1)).toBe(429)
  })

  it('tủ rỗng trả 200, không có bộ và nêu ô còn thiếu', async () => {
    const response = await post('', { vibe: 'everyday', weather })
    expect(response.status).toBe(200)
    const body = await response.json() as { outfits: unknown[]; gaps: Array<{ slot: string }>; missingShoes: boolean }
    expect(body.outfits).toEqual([])
    expect(body.gaps.map((gap) => gap.slot).sort()).toEqual(['bottoms', 'shoes', 'tops'])
    expect(body.missingShoes).toBe(true)
  })

  it('trả bộ kèm ảnh món đồ của người dùng', async () => {
    seed()
    const response = await post('', { vibe: 'everyday', weather, limit: 3 })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    const body = await response.json() as { outfits: Array<{ tier: string; slots: { tops?: { frontProcessedUrl: string }; shoes?: unknown; accessories: unknown[] } }> }
    expect(body.outfits.length).toBeGreaterThan(0)
    expect(body.outfits[0]!.slots.tops?.frontProcessedUrl.startsWith('/uploads/')).toBe(true)
    expect(body.outfits[0]!.slots.accessories).toEqual([])
  })

  it('trả analysisConsent: null khi chưa hỏi, true sau khi đồng ý; tủ mẫu không có trường này', async () => {
    seed()
    const before = await (await post('', { vibe: 'everyday', weather })).json() as { analysisConsent?: boolean | null; outfits: unknown[] }
    expect(before.analysisConsent).toBeNull()
    expect(before.outfits.length).toBeGreaterThan(0)
    userData.setWardrobeAnalysisConsent('user-1', true)
    const after = await (await post('', { vibe: 'everyday', weather })).json() as { analysisConsent?: boolean | null }
    expect(after.analysisConsent).toBe(true)
    const sample = await (await post('', { vibe: 'everyday', weather, sample: true })).json() as Record<string, unknown>
    expect('analysisConsent' in sample).toBe(false)
  })

  it('không trả lại bộ đã bỏ qua; lướt hết thì quay lại từ đầu', async () => {
    seed()
    const first = await (await post('', { vibe: 'everyday', weather })).json() as { outfits: Array<{ id: string }> }
    const skipped = first.outfits[0]!.id
    const next = await (await post('', { vibe: 'everyday', weather, excludeOutfitIds: [skipped, 42, 'x'.repeat(400)] })).json() as { outfits: Array<{ id: string }> }
    expect(next.outfits.map((outfit) => outfit.id)).not.toContain(skipped)
    const all = await (await post('', { vibe: 'everyday', weather, excludeOutfitIds: first.outfits.map((outfit) => outfit.id) })).json() as { outfits: unknown[] }
    expect(all.outfits.length).toBeGreaterThan(0)
  })

  it('lô còn lại chỉ một bộ: nối thêm bộ từ đầu, bộ chưa xem đứng trước', async () => {
    seed()
    const ask = async (body: Record<string, unknown>) => (await (await post('', { vibe: 'everyday', weather, ...body })).json() as { outfits: Array<{ id: string }> }).outfits
    // Lấy hết các bộ của tủ: xin từng bộ một, bỏ dần bộ đã thấy, tới khi máy chủ quay lại từ đầu.
    const pool: string[] = []
    for (let i = 0; i < 40; i += 1) {
      const [outfit] = await ask({ limit: 1, ...(pool.length ? { excludeOutfitIds: pool } : {}) })
      if (!outfit || pool.includes(outfit.id)) break
      pool.push(outfit.id)
    }
    expect(pool.length).toBeGreaterThanOrEqual(2)
    const remaining = pool[pool.length - 1]!
    const skipped = pool.slice(0, -1)
    const next = await ask({ excludeOutfitIds: skipped })
    expect(next[0]!.id).toBe(remaining)
    expect(next.length).toBeGreaterThanOrEqual(2)
    expect(new Set(next.map((outfit) => outfit.id)).size).toBe(next.length)
    // Lắc máy xin một bộ: còn một bộ chưa xem thì chỉ trả đúng bộ đó.
    expect((await ask({ limit: 1, excludeOutfitIds: skipped })).map((outfit) => outfit.id)).toEqual([remaining])
  })

  it('lượt nối thêm bộ từ đầu luôn còn phần thời gian riêng trong tổng chung', async () => {
    seed()
    const engine = vi.mocked(recommendOutfits)
    const seen: string[] = []
    // Bỏ dần các bộ đã thấy tới khi máy chủ phải chạy thêm lượt từ đầu.
    for (let i = 0; i < 20; i += 1) {
      engine.mockClear()
      const { outfits } = await (await post('', { vibe: 'everyday', weather, excludeOutfitIds: seen })).json() as { outfits: Array<{ id: string }> }
      if (engine.mock.calls.length > 1) break
      seen.push(...outfits.map((outfit) => outfit.id))
    }
    expect(engine).toHaveBeenCalledTimes(2)
    const [run, restart] = engine.mock.calls.map((call) => call[3]?.deadline ?? 0)
    expect(restart! - run!).toBeCloseTo(TIME_BUDGET_MS * 0.4)
  })

  it('ghi lượt gợi ý; chỉ lưu id bộ khi đã cho phép phân tích tủ đồ', async () => {
    seed()
    const spy = vi.spyOn(userData, 'addRecommendationImpression')
    await post('', { vibe: 'everyday', weather })
    expect(spy.mock.calls[0]![1]).toMatchObject({ vibe: 'everyday', outfitIds: null })
    userData.setWardrobeAnalysisConsent('user-1', true)
    await post('', { vibe: 'everyday', weather, excludeOutfitIds: ['a:b'] })
    expect(spy.mock.calls[1]![1].outfitIds?.length).toBeGreaterThan(0)
    expect(spy.mock.calls[1]![1].excluded).toBe(1)
    await post('', { vibe: 'everyday', weather, sample: true })
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('tính bù màu chủ đạo cho món cũ từ ảnh', async () => {
    resetPaletteAttempts()
    seed()
    await post('', { vibe: 'everyday', weather })
    expect(garments.findById('user-1', 'tee')?.attributes?.palette?.length).toBeGreaterThan(0)
  })

  it('tủ mẫu trả ít nhất một bộ dù tủ người dùng trống', async () => {
    const body = await (await post('', { vibe: 'everyday', weather, sample: true })).json() as { outfits: unknown[] }
    expect(body.outfits.length).toBeGreaterThan(0)
  })

  it('tủ mẫu dùng ảnh tĩnh, không qua kho ảnh (R2 từ chối khoá không có tiền tố môi trường)', async () => {
    const publicUrl = vi.spyOn(images, 'publicUrl')
    const response = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-App-Language': 'en' },
      body: JSON.stringify({ vibe: 'everyday', weather, sample: true }),
    })
    expect(response.status).toBe(200)
    const body = await response.json() as { outfits: Array<{ slots: { tops?: { name: string; frontProcessedUrl: string } } }> }
    const top = body.outfits.find((outfit) => outfit.slots.tops)?.slots.tops
    expect(top?.frontProcessedUrl).toMatch(/^\/sample-closet\/recommend\/sample-top-\d\.webp$/)
    expect(top?.name).not.toMatch(/[ăâđêôơư]/i)
    expect(publicUrl).not.toHaveBeenCalled()
    publicUrl.mockRestore()
  })

  it('bỏ màu người dùng đã cấm', async () => {
    seed()
    userData.saveStyleProfile('user-1', { favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: ['black'], comfortPriority: 3 })
    const body = await (await post('', { vibe: 'everyday', weather, limit: 6 })).json() as { outfits: Array<{ slots: { tops?: { id: string } } }> }
    expect(body.outfits.some((item) => item.slots.tops?.id === 'tee-2')).toBe(false)
  })

  it('đổi món: bỏ qua id của người khác, không lỗi 500', async () => {
    seed()
    garments.create(record('stranger-tee', 'tops', { styles: ['casual'], formality: 2, warmth: 1 }, 'user-2'))
    const response = await post('/swap', { vibe: 'everyday', weather, slot: 'tops', garmentIds: ['stranger-tee', 'jeans', 'sneakers'] })
    expect(response.status).toBe(200)
    const body = await response.json() as { outfit: { slots: { tops?: { id: string }; bottoms?: { id: string } } } | null }
    expect(body.outfit?.slots.tops?.id).not.toBe('stranger-tee')
    expect(body.outfit?.slots.bottoms?.id).toBe('jeans')
  })

  it('đổi món: chỉ đọc tín hiệu hành vi khi đã cho phép phân tích tủ đồ', async () => {
    seed()
    const spy = vi.spyOn(userData, 'listFeedbackSince')
    const swap = () => post('/swap', { vibe: 'everyday', weather, slot: 'tops', garmentIds: ['tee', 'jeans', 'sneakers'] })
    expect((await swap()).status).toBe(200)
    userData.setWardrobeAnalysisConsent('user-1', false)
    expect((await swap()).status).toBe(200)
    expect(spy).not.toHaveBeenCalled()
    userData.setWardrobeAnalysisConsent('user-1', true)
    expect((await swap()).status).toBe(200)
    expect(spy).toHaveBeenCalled()
  })
})

describe('outfit recommendation routes: phân tích tủ đồ cần được phép', () => {
  let server: Server
  let baseUrl: string
  let garments: SqliteGarmentRepository
  let userData: SqliteUserDataRepository
  const schedule = vi.fn(async () => {})

  beforeEach(async () => {
    schedule.mockClear()
    garments = new SqliteGarmentRepository(':memory:')
    userData = new SqliteUserDataRepository(':memory:')
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = user; next() })
    const analyzer = { schedule } as unknown as GarmentAttributeAnalyzer
    app.use('/api/outfit-recommendations', createRecommendationRouter(garments, userData, images, { analyzer }))
    server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', () => resolve()))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/outfit-recommendations`
  })
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve))
    garments.close()
    userData.close()
  })

  const request = () => fetch(baseUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ vibe: 'everyday', weather: { temperatureC: 24, condition: 'cloudy' } }),
  })

  it('không gọi bộ phân tích khi chưa hỏi hoặc đã từ chối', async () => {
    expect((await request()).status).toBe(200)
    userData.setWardrobeAnalysisConsent('user-1', false)
    const declined = await (await request()).json() as { analysisConsent: boolean | null }
    expect(declined.analysisConsent).toBe(false)
    expect(schedule).not.toHaveBeenCalled()
  })

  it('gọi bộ phân tích khi đã cho phép', async () => {
    userData.setWardrobeAnalysisConsent('user-1', true)
    expect((await request()).status).toBe(200)
    expect(schedule).toHaveBeenCalledTimes(1)
  })
})
