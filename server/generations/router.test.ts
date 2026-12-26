// @vitest-environment node
import express, { type ErrorRequestHandler } from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import type { PublicUser } from '../auth/auth-store.js'
import { CreditService } from '../credits/credit-service.js'
import { MemoryCreditRepository } from '../credits/memory-credit-repository.js'
import type { GarmentRecord } from '../garments/garment.js'
import type { GarmentRepository } from '../garments/garment-repository.js'
import { generationIdempotency } from '../http/generation-idempotency.js'
import { MemoryRateLimitStore } from '../http/rate-limit.js'
import { createSpendingCeiling } from '../providers/spending-ceiling.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import type { KocRemixItem, KocRemixRef } from '../koc/types.js'
import { PlanService } from '../plans/plan-service.js'
import type { SubscriptionPlanId } from '../plans/types.js'
import type { GenerateImageInput, ImageProvider } from '../providers/image-provider.js'
import { MemoryGenerationRequestStore } from '../services/generation-requests.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { StorageCleanup } from '../storage/storage-cleanup.js'
import { SqliteUserDataRepository } from '../user-data/sqlite-user-data-repository.js'
import { createGenerationRateLimit, createGenerationRouter, sanitizeKocLabel, type GenerationRemixDeps } from './router.js'

const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'Lan', createdAt: '2026-01-01T00:00:00.000Z', role: 'user', status: 'active' }
const POST = 'aaaaaaaa-0000-4000-8000-000000000001'
const OTHER_POST = 'aaaaaaaa-0000-4000-8000-000000000002'
const WEBP = Buffer.from('RIFF0000WEBPVP8 ', 'latin1')

const garment = (id: string, category: GarmentRecord['category'] = 'tops'): GarmentRecord => ({
  id, userId: user.id, name: `Món ${id}`, category,
  frontOriginalKey: `${id}-o.png`, frontProcessedKey: `${id}.png`, backOriginalKey: null, backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00.000Z',
})

const remixItem = (ref: KocRemixRef, overrides: Partial<KocRemixItem> = {}): KocRemixItem => ({
  postId: ref.postId, position: ref.position, productId: `product-${ref.position}`, kocOwnerId: 'koc-1',
  label: `Chân váy "xếp ly"\nsố ${ref.position}`, title: `Chân váy xếp ly ${ref.position} SALE`,
  imageUrl: `https://down-vn.img.susercontent.com/file/p${ref.position}`, matchLevel: 'exact', category: 'bottoms',
  ...overrides,
})

type Setup = { plan?: SubscriptionPlanId; remix?: GenerationRemixDeps | null; providerError?: Error; dailyCalls?: number }

describe('generation router', () => {
  let server: Server | null = null
  let userData: SqliteUserDataRepository | null = null
  afterEach(async () => {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    server = null
    userData?.close()
    userData = null
  })

  const start = async (setup: Setup = {}) => {
    const repository = new SqliteUserDataRepository(':memory:')
    userData = repository
    repository.upsertPersonImage(user.id, { id: 'current', imageKey: 'person.jpg', width: 600, height: 900, warnings: [], createdAt: '2026-01-01T00:00:00.000Z' })
    const wardrobe = new Map(['g1', 'g2', 'g3'].map(id => [id, garment(id)]))
    const garments = {
      findById: vi.fn(async (_userId: string, id: string) => wardrobe.get(id) ?? null),
      list: vi.fn(async () => [...wardrobe.values()]),
    } as unknown as GarmentRepository
    const images = { publicUrl: (key: string) => `/uploads/${key}`, delete: vi.fn(async () => undefined), save: vi.fn(async () => 'photo.webp') }
    const cleanup = { enqueue: vi.fn(async () => undefined) } as unknown as StorageCleanup
    const plans = new PlanService({ getPlan: () => setup.plan ?? 'pro', close: () => undefined })
    const credits = new CreditService(new MemoryCreditRepository(), plans)
    const calls: GenerateImageInput[] = []
    let generated = 0
    const provider: ImageProvider = {
      generate: vi.fn(async (input: GenerateImageInput) => {
        calls.push(input)
        if (setup.providerError) throw setup.providerError
        generated += 1
        return { imageUrl: `/uploads/gen-${generated}.webp`, storageKey: `gen-${generated}.webp` }
      }),
    }
    const resolveRemixItems = vi.fn(async (refs: KocRemixRef[]) => refs.map(ref => remixItem(ref)))
    const fetchImage = vi.fn(async (_url: string) => ({ buffer: WEBP, mimeType: 'image/webp' }))
    const recordRemix = vi.fn(async (_userId: string, _refs: KocRemixRef[]) => {})
    const remix = setup.remix === null ? undefined : setup.remix ?? { koc: { resolveRemixItems, recordRemix }, productImages: { fetch: fetchImage } }

    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = user; next() })
    const requests = new MemoryGenerationRequestStore()
    const ceiling = createSpendingCeiling(new MemoryRateLimitStore(), setup.dailyCalls)
    app.post('/api/generations/angles/:angle', generationIdempotency(requests, true, createGenerationRateLimit(new MemoryRateLimitStore())))
    app.use('/api/generations', createGenerationRouter(provider, garments, repository, images as unknown as ImageStorage, credits, ceiling, plans, cleanup, remix))
    const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
      if (error instanceof AuthError || error instanceof ImageProviderError) response.status(error.statusCode).json({ message: error.publicMessage })
      else response.status(500).json({ message: error instanceof Error ? error.message : 'error' })
    }
    app.use(errorHandler)
    server = app.listen(0)
    await new Promise<void>(resolve => server!.once('listening', () => resolve()))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/generations`
    const request = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, headers: response.headers, body: await response.json() as Record<string, unknown> }
    }
    const generate = (angle: string, body: Record<string, unknown>, key?: string) =>
      request('POST', `/angles/${angle}`, { privacyConfirmed: true, ...body }, key ? { 'Idempotency-Key': key } : {})
    const remaining = async () => (await credits.status(user)).remaining
    return { repository, provider, calls, resolveRemixItems, recordRemix, fetchImage, request, generate, remaining, requests, images, base }
  }

  it('làm sạch tên món KOC trước khi đưa vào prompt', () => {
    expect(sanitizeKocLabel('Áo "croptop"\n\tđỏ `x` “y”')).toBe('Áo croptop đỏ x y')
    expect(sanitizeKocLabel('a'.repeat(120))).toHaveLength(80)
  })

  it('từ chối kocItems sai định dạng, nhiều bài, quá nhiều món hoặc khi chưa bật phối lại', async () => {
    const app = await start()
    const bad = [
      { kocItems: 'x' },
      { kocItems: [{ postId: 'not-a-uuid', position: 0 }] },
      { kocItems: [{ postId: POST, position: 20 }] },
      { kocItems: [{ postId: POST, position: 1.5 }] },
      { kocItems: [{ postId: POST, position: 0 }, { postId: OTHER_POST, position: 1 }] },
      { kocItems: Array.from({ length: 10 }, (_, position) => ({ postId: POST, position })) },
      { kocItems: [{ postId: POST, position: 0 }], creditInspiration: 'yes' },
    ]
    for (const body of bad) expect((await app.generate('front', { garmentIds: [], ...body })).status).toBe(400)
    expect((await app.generate('front', { garmentIds: [] })).body.message).toBe('Cần chọn ít nhất một món đồ.')
    expect(app.resolveRemixItems).not.toHaveBeenCalled()
    expect(await app.remaining()).toBe(5)

    const disabled = await start({ remix: null })
    const response = await disabled.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 0 }] })
    expect(response.status).toBe(400)
    expect(disabled.provider.generate).not.toHaveBeenCalled()
  })

  it('tính món KOC chung giới hạn món của gói', async () => {
    const app = await start({ plan: 'free' })
    const tooMany = await app.generate('front', { garmentIds: ['g1'], kocItems: [{ postId: POST, position: 0 }, { postId: POST, position: 1 }] })
    expect(tooMany.status).toBe(400)
    expect(tooMany.body.message).toBe('Chỉ được chọn tối đa 2 món đồ.')
    expect(app.resolveRemixItems).not.toHaveBeenCalled()
    // Vị trí trùng chỉ tính một lần.
    const ok = await app.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 3 }, { postId: POST, position: 3 }] })
    expect(ok.status).toBe(200)
    expect(app.calls[0]?.preferVilao).toBe(true)
    expect(app.resolveRemixItems).toHaveBeenCalledWith([{ postId: POST, position: 3 }], user.id)
  })

  it('không trừ credit khi món KOC không còn bán', async () => {
    const app = await start()
    app.resolveRemixItems.mockRejectedValueOnce(new AuthError(400, 'Món trong bài KOC không còn bán. Hãy tải lại bài.'))
    const response = await app.generate('front', { garmentIds: ['g1'], kocItems: [{ postId: POST, position: 0 }] })
    expect(response).toMatchObject({ status: 400, body: { message: 'Món trong bài KOC không còn bán. Hãy tải lại bài.' } })
    expect(app.fetchImage).not.toHaveBeenCalled()
    expect(app.provider.generate).not.toHaveBeenCalled()
    expect(await app.remaining()).toBe(5)
  })

  it('không trừ credit khi không tải được ảnh sản phẩm', async () => {
    const app = await start()
    app.fetchImage.mockRejectedValueOnce(new Error('redirect'))
    const response = await app.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 0 }] })
    expect(response.status).toBe(400)
    expect(String(response.body.message)).toContain('ảnh sản phẩm')
    expect(app.provider.generate).not.toHaveBeenCalled()
    expect(await app.remaining()).toBe(5)
    expect(app.repository.listSavedOutfits(user.id)).toEqual([])
  })

  it('gửi ảnh và tên món KOC cho provider theo đúng thứ tự, lưu ảnh chụp món ở góc trước và góc sau', async () => {
    const app = await start()
    const body = { garmentIds: ['g1'], kocItems: [{ postId: POST.toUpperCase(), position: 4 }, { postId: POST, position: 1 }], creditInspiration: false }
    const front = await app.generate('front', body)
    expect(front.status).toBe(200)
    expect(await app.remaining()).toBe(4)
    expect(app.resolveRemixItems).toHaveBeenCalledWith([{ postId: POST, position: 1 }, { postId: POST, position: 4 }], user.id)
    const input = app.calls[0]!
    expect(input.garmentImageUrls).toEqual(['/uploads/g1.png', { buffer: WEBP, mimeType: 'image/webp' }, { buffer: WEBP, mimeType: 'image/webp' }])
    expect(input.garments).toEqual([
      { name: 'Món g1', category: 'tops' },
      { name: 'Chân váy xếp ly số 1', category: 'bottoms', shopPhoto: true },
      { name: 'Chân váy xếp ly số 4', category: 'bottoms', shopPhoto: true },
    ])

    const [saved] = app.repository.listSavedOutfits(user.id)
    expect(saved).toMatchObject({ garmentIds: ['g1'], inspirationPostId: POST, inspirationCredit: false })
    expect(saved!.kocItems).toEqual([1, 4].map(position => ({
      postId: POST, position, productId: `product-${position}`, label: `Chân váy "xếp ly"\nsố ${position}`,
      title: `Chân váy xếp ly ${position} SALE`, imageUrl: `https://down-vn.img.susercontent.com/file/p${position}`, category: 'bottoms',
    })))

    // Góc sau dùng lại ảnh sản phẩm mặt trước và giữ nguyên ảnh chụp món, nguồn cảm hứng.
    const back = await app.generate('back', body)
    expect(back.status).toBe(200)
    expect(app.calls[1]!.garmentImageUrls.slice(1)).toEqual([{ buffer: WEBP, mimeType: 'image/webp' }, { buffer: WEBP, mimeType: 'image/webp' }])
    const outfits = app.repository.listSavedOutfits(user.id)
    expect(outfits).toHaveLength(1)
    expect(outfits[0]).toMatchObject({ id: saved!.id, backImageUrl: '/uploads/gen-2.webp', inspirationPostId: POST, inspirationCredit: false })
    expect(outfits[0]!.kocItems).toEqual(saved!.kocItems)
  })

  it('góc sau không gửi món KOC vẫn giữ ảnh chụp món của góc trước', async () => {
    const app = await start()
    await app.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 0 }] })
    await app.generate('back', { garmentIds: ['g1'] })
    const [outfit] = app.repository.listSavedOutfits(user.id)
    expect(outfit).toMatchObject({ garmentIds: ['g1'], inspirationPostId: POST, inspirationCredit: true })
    expect(outfit!.kocItems).toHaveLength(1)
  })

  it('trả kocItems và nguồn cảm hứng trong danh sách bộ đồ; bật/tắt ghi nguồn', async () => {
    const app = await start()
    await app.generate('front', { garmentIds: ['g1'] })
    await app.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 2 }] })
    const list = await app.request('GET', '/outfits')
    const items = list.body.items as Array<Record<string, unknown>>
    expect(items).toHaveLength(2)
    const remixed = items.find(item => (item.kocItems as unknown[]).length)!
    const plain = items.find(item => item !== remixed)!
    expect(plain).toMatchObject({ kocItems: [], inspiration: null })
    // Không có bảng koc_posts trong tệp thử: tên KOC null, bài coi như không còn đăng.
    expect(remixed.inspiration).toEqual({ postId: POST, kocName: null, credit: true, published: false })

    expect(await app.request('PUT', `/outfits/${String(remixed.id)}/inspiration`, { credit: false })).toMatchObject({ status: 200, body: { credit: false } })
    expect(app.repository.listSavedOutfits(user.id).find(outfit => outfit.id === remixed.id)?.inspirationCredit).toBe(false)
    expect((await app.request('PUT', `/outfits/${String(remixed.id)}/inspiration`, { credit: 'no' })).status).toBe(400)
    expect((await app.request('PUT', `/outfits/${String(plain.id)}/inspiration`, { credit: true })).status).toBe(404)
    expect((await app.request('PUT', '/outfits/bad-id/inspiration', { credit: true })).status).toBe(404)
  })

  it('hoàn credit khi provider lỗi', async () => {
    const app = await start({ providerError: new Error('provider down') })
    const response = await app.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 0 }] })
    expect(response.status).toBe(500)
    expect(await app.remaining()).toBe(5)
    expect(app.recordRemix).not.toHaveBeenCalled()
  })

  it('ghi số liệu phối lại cho KOC chỉ sau khi tạo góc trước thành công; lỗi ghi số liệu không làm hỏng kết quả', async () => {
    const app = await start()
    app.recordRemix.mockRejectedValueOnce(new Error('db down'))
    const front = await app.generate('front', { garmentIds: [], kocItems: [{ postId: POST, position: 2 }] })
    expect(front.status).toBe(200)
    expect(app.recordRemix).toHaveBeenCalledWith(user.id, [{ postId: POST, position: 2 }])
    await app.generate('front', { garmentIds: ['g1'] })
    expect(app.recordRemix).toHaveBeenCalledTimes(1)
  })

  it('gửi lại cùng mã yêu cầu thì trả kết quả cũ, không tạo ảnh hay trừ credit lần nữa', async () => {
    const app = await start()
    const body = { garmentIds: ['g1'], kocItems: [{ postId: POST, position: 0 }] }
    const first = await app.generate('front', body, 'remix-key-0001')
    const replay = await app.generate('front', body, 'remix-key-0001')
    expect(first.status).toBe(200)
    expect(replay.status).toBe(200)
    expect(replay.headers.get('Idempotency-Replayed')).toBe('true')
    expect(replay.body).toEqual(first.body)
    expect(app.provider.generate).toHaveBeenCalledTimes(1)
    expect(app.resolveRemixItems).toHaveBeenCalledTimes(1)
    expect(await app.remaining()).toBe(4)
    const conflict = await app.generate('front', { ...body, creditInspiration: false }, 'remix-key-0001')
    expect(conflict.status).toBe(409)
  })

  it('không lưu biên nhận cho lượt bị từ chối trước khi trừ credit', async () => {
    const app = await start()
    expect((await app.generate('front', { garmentIds: [] }, 'rejected-key-1')).status).toBe(400)
    expect(await app.requests.find(user.id, 'rejected-key-1')).toBeNull()
    // Hết credit: 402 mà không để lại biên nhận.
    for (let index = 0; index < 5; index += 1) expect((await app.generate('front', { garmentIds: ['g1'] }, `paid-key-000${index}`)).status).toBe(200)
    expect((await app.generate('front', { garmentIds: ['g1'] }, 'broke-key-0001')).status).toBe(402)
    expect(await app.requests.find(user.id, 'broke-key-0001')).toBeNull()
    expect(await app.requests.find(user.id, 'paid-key-0000')).toMatchObject({ status: 200 })
  })

  it('trần chi phí chỉ tính lượt đã trừ credit; chạm trần thì hoàn credit và không gọi provider', async () => {
    const app = await start({ dailyCalls: 1 })
    expect((await app.generate('front', { garmentIds: [] })).status).toBe(400)
    expect((await app.generate('front', { garmentIds: ['g1'] })).status).toBe(200)
    const blocked = await app.generate('front', { garmentIds: ['g1'] })
    expect(blocked.status).toBe(429)
    expect(app.provider.generate).toHaveBeenCalledTimes(1)
    expect(await app.remaining()).toBe(4)
  })

  it('ảnh bộ đồ: hết chỗ thì từ chối trước khi lưu ảnh; tab của tài khoản khác bị từ chối', async () => {
    const app = await start({ plan: 'free' })
    const count = vi.spyOn(app.repository, 'countSavedOutfits').mockReturnValue(10_000)
    const upload = async (headers: Record<string, string> = {}) => {
      const buffer = await sharp({ create: { width: 20, height: 30, channels: 3, background: '#336699' } }).png().toBuffer()
      const form = new FormData()
      form.set('photo', new Blob([new Uint8Array(buffer)], { type: 'image/png' }), 'photo.png')
      return fetch(`${app.base}/outfit-photo`, { method: 'POST', headers, body: form })
    }
    expect((await upload()).status).toBe(409)
    expect(app.images.save).not.toHaveBeenCalled()
    count.mockRestore()
    expect((await upload({ 'X-Fitsy-Account': 'someone-else' })).status).toBe(409)
    expect(app.images.save).not.toHaveBeenCalled()
    expect((await upload({ 'X-Fitsy-Account': user.id })).status).toBe(201)
  })
})
