// @vitest-environment node
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { randomUUID } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { createGarmentRouter } from './router.js'
import { GarmentExtractorService } from './garment-extractor.js'
import { SqliteGarmentRepository } from './sqlite-garment-repository.js'
import { SqliteGenerationRequestStore } from '../services/generation-requests.js'
import type { ImageStorage } from '../storage/image-storage.js'

describe('Saving the pieces from a wardrobe photo', () => {
  it('replays the saved IDs after a lost response and blocks duplicate concurrent writes', async () => {
    const listing = [
      { name: 'Áo sơ mi', category: 'tops', box_2d: [30, 30, 465, 465], attributes: { itemType: 'shirt', tags: ['cotton'] } },
      { name: 'Áo hoodie', category: 'tops', box_2d: [30, 535, 465, 970], attributes: { itemType: 'hoodie', tags: ['casual'] } },
      { name: 'Quần jeans', category: 'bottoms', box_2d: [535, 30, 970, 465], attributes: { itemType: 'jeans', tags: ['denim'] } },
    ]
    const marker = Promise.withResolvers<void>()
    const worker = Promise.withResolvers<void>()
    const vision = vi.fn(async () => {
      marker.resolve()
      await worker.promise
      return Response.json({ choices: [{ message: { content: JSON.stringify({ items: listing }) } }] })
    })
    const storage: ImageStorage = {
      save: async () => randomUUID() + '.png',
      read: vi.fn(),
      delete: vi.fn(),
      publicUrl: key => '/uploads/' + key,
    }
    const repo = new SqliteGarmentRepository(':memory:')
    const receipts = new SqliteGenerationRequestStore(':memory:')
    const extractor = new GarmentExtractorService(storage, { openrouterApiKey: 'fixture', visionModel: 'fixture', fetchImpl: vision })
    const app = express()
    app.use((request, _response, next) => {
      request.authUser = { id: 'owner', email: 'fixture@example.com', displayName: 'Owner', role: 'user', status: 'active', createdAt: '' }
      next()
    })
    app.use(createGarmentRouter(repo, storage, extractor, undefined, undefined, undefined, undefined, undefined, receipts))
    const errors: ErrorRequestHandler = (_error, _request, response, _next) => { response.sendStatus(500) }
    app.use(errors)
    const port = app.listen(0, '127.0.0.1')
    await once(port, 'listening')
    const base = 'http://127.0.0.1:' + (port.address() as AddressInfo).port
    const photo = await sharp({ create: { width: 260, height: 260, channels: 3, background: '#bd7755' } }).png().toBuffer()
    const send = async (key?: string, language = 'vi') => {
      const body = new FormData()
      body.set('file', new Blob([new Uint8Array(photo)], { type: 'image/png' }), 'look.png')
      for (const [name, value] of Object.entries({ category: 'auto', output: 'crop', persist: 'true', language })) body.set(name, value)
      return fetch(base + '/ai-extract', { method: 'POST', body, headers: key ? { 'Idempotency-Key': key } : undefined })
    }
    try {
      const firstRequest = send()
      await marker.promise
      const concurrent = await send()
      expect(concurrent.status).toBe(409)
      expect(await concurrent.json()).toMatchObject({ code: 'photo_import_in_progress' })
      worker.resolve()
      const first = await firstRequest
      expect(first.status).toBe(200)
      const result = await first.json()
      expect(result.garments).toHaveLength(3)
      expect(result.garments.map((garment: { attributes: { itemType: string } }) => garment.attributes.itemType)).toEqual(['shirt', 'hoodie', 'jeans'])
      const replay = await send()
      expect(replay.headers.get('idempotency-replayed')).toBe('true')
      expect(await replay.json()).toEqual(result)
      expect(vision).toHaveBeenCalledTimes(1)
      expect(await repo.count('owner')).toBe(3)

      // A deliberate new import has its own key, and a failed attempt before saving can be retried.
      const explicit = 'new-wardrobe-import'
      vision.mockImplementationOnce(async () => new Response(null, { status: 503 }))
      expect((await send(explicit)).status).toBe(500)
      expect((await send(explicit)).status).toBe(200)
      const mismatch = await send(explicit, 'en')
      expect(mismatch.status).toBe(409)
      expect(await mismatch.json()).toMatchObject({ code: 'idempotency_conflict' })
      expect(await repo.count('owner')).toBe(6)
    } finally {
      worker.resolve()
      await new Promise<void>(resolve => port.close(() => resolve()))
      receipts.close()
      repo.close()
    }
  })
})
