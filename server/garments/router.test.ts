// @vitest-environment node
import express, { type ErrorRequestHandler } from 'express'
import multer from 'multer'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import type { PublicUser } from '../auth/auth-store.js'
import { CreditService } from '../credits/credit-service.js'
import { MemoryCreditRepository } from '../credits/memory-credit-repository.js'
import { PlanService } from '../plans/plan-service.js'
import type { SocialService } from '../social/social-service.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { ExtractedGarment, ExtractTargetsOptions, GarmentExtractorService } from './garment-extractor.js'
import { sanitizeGarmentAttributes } from './garment-attributes.js'
import { createGarmentRouter } from './router.js'
import { SqliteGarmentRepository } from './sqlite-garment-repository.js'

const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'Lan', createdAt: '2026-01-01T00:00:00.000Z', role: 'user', status: 'active' }

const extracted = (key: string): ExtractedGarment => ({
  id: key, category: 'tops', name: `Áo ${key}`, description: '', studioImageUrl: `/uploads/${key}`, isAiGenerated: true,
  attributes: sanitizeGarmentAttributes(null, 'tops', 'inferred'),
})

type ExtractStub = (options: ExtractTargetsOptions) => ExtractedGarment[]

describe('garment router', () => {
  let server: Server | null = null
  let repository: SqliteGarmentRepository | null = null
  afterEach(async () => {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    server = null
    repository?.close()
    repository = null
  })

  const start = async (extract: ExtractStub, trackTemporaryImage = vi.fn(async () => undefined)) => {
    const garments = new SqliteGarmentRepository(':memory:')
    repository = garments
    const images = { publicUrl: (key: string) => `/uploads/${key}` } as unknown as ImageStorage
    const requested: ExtractTargetsOptions[] = []
    const extractor = {
      extractWithReport: async (_buffer: Buffer, _mimeType: string, _category: string, options: ExtractTargetsOptions) => {
        requested.push(options)
        return { items: extract(options), failed: [] }
      },
    } as unknown as GarmentExtractorService
    const plans = new PlanService({ getPlan: () => 'pro', close: () => undefined })
    const credits = new CreditService(new MemoryCreditRepository(), plans)
    const enqueue = vi.fn(async (_keys: Iterable<string>, _reason: string) => undefined)
    const app = express()
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api/garments', createGarmentRouter(garments, images, extractor, { trackTemporaryImage } as unknown as SocialService, plans, undefined, credits, { enqueue }))
    const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
      response.status(error instanceof AuthError ? error.statusCode : error instanceof multer.MulterError ? 400 : 500).json({ message: 'error' })
    }
    app.use(errorHandler)
    server = app.listen(0)
    await new Promise<void>(resolve => server!.once('listening', () => resolve()))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/garments`
    const send = async (path: string, fields: Record<string, string> = {}, file?: Blob) => {
      const form = new FormData()
      for (const [name, value] of Object.entries(fields)) form.set(name, value)
      const photo = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#336699' } }).png().toBuffer()
      form.set('file', file ?? new Blob([new Uint8Array(photo)], { type: 'image/png' }), 'photo.png')
      return fetch(base + path, { method: 'POST', body: form })
    }
    const remaining = async () => (await credits.status(user)).remaining
    return { garments, send, requested, enqueue, credits, remaining, trackTemporaryImage }
  }

  it('tách đồ xong chỉ trừ số món nhận được và ghi ảnh tạm để client lưu sau', async () => {
    const app = await start(() => [extracted('a.webp'), extracted('b.webp')])
    expect((await app.send('/ai-extract', { maxItems: '3' })).status).toBe(200)
    expect(app.requested[0]?.maxItems).toBe(3)
    expect(await app.remaining()).toBe(3)
    expect(app.trackTemporaryImage).toHaveBeenCalledTimes(2)
    expect(app.enqueue).not.toHaveBeenCalled()
  })

  it('máy chủ đang tắt: lượt chạy nền chưa lưu vào tủ được hoàn đủ, lượt đã lưu vào tủ vẫn tính', async () => {
    const app = await start(() => [extracted('a.webp'), extracted('b.webp')])
    app.credits.startDraining()
    expect((await app.send('/ai-extract', { background: 'true' })).status).toBe(202)
    await app.credits.waitForExtractions(5_000)
    expect(await app.remaining()).toBe(5)
    expect((await app.send('/ai-extract', { background: 'true', persist: 'true' })).status).toBe(202)
    await app.credits.waitForExtractions(5_000)
    expect(await app.remaining()).toBe(3)
  })

  it('không ghi được món vào tủ thì xoá ảnh chưa ai dùng và hoàn credit', async () => {
    const app = await start(() => [extracted('a.webp'), extracted('b.webp')])
    const create = app.garments.createIfBelowLimit.bind(app.garments)
    vi.spyOn(app.garments, 'createIfBelowLimit')
      .mockImplementationOnce(create)
      .mockImplementationOnce(() => { throw new Error('foreign key') })
    expect((await app.send('/ai-extract', { persist: 'true' })).status).toBe(500)
    expect(app.enqueue).toHaveBeenCalledWith(['b.webp'], 'extraction_failed')
    expect(await app.remaining()).toBe(5)
  })

  it('lượt tách bị huỷ giữa chừng thì xoá các ảnh đã vẽ', async () => {
    const app = await start((options) => {
      options.onAbandoned?.([extracted('a.webp')])
      throw new Error('quota')
    })
    expect((await app.send('/ai-extract')).status).toBe(500)
    expect(app.enqueue).toHaveBeenCalledWith(['a.webp'], 'extraction_failed')
    expect(await app.remaining()).toBe(5)
  })

  it('kiểm tra trùng từ chối tệp không phải ảnh thật trước khi giải mã', async () => {
    const app = await start(() => [])
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'], { type: 'image/png' })
    expect((await app.send('/duplicate-check', {}, svg)).status).toBe(400)
    expect((await app.send('/duplicate-check')).status).toBe(200)
  })
})
