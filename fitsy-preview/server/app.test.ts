// @vitest-environment node
// End-to-end checks of the HTTP layer on the local (SQLite + disk) backends.
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from './app.js'
import { AuthService } from './auth/auth-service.js'
import { AuthStore } from './auth/auth-store.js'
import { MockImageProvider } from './providers/mock-image-provider.js'
import type { ImageStorage } from './storage/image-storage.js'
import { LocalImageStorage } from './storage/local-image-storage.js'
import { SqliteGarmentRepository } from './garments/sqlite-garment-repository.js'
import { SqliteUserDataRepository } from './user-data/sqlite-user-data-repository.js'

const MUTATION = { 'X-Fitting-Room-Request': '1' }

describe('HTTP API', () => {
  let directory: string
  let server: Server
  let baseUrl: string
  let cookie: string
  let ownerId: string
  let savedLooks: SqliteUserDataRepository
  let storedImages: ImageStorage
  let failDeletes: boolean
  let closers: Array<() => void>

  beforeEach(async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'fitsy-app-'))
    const databasePath = path.join(directory, 'test.sqlite')
    const authStore = new AuthStore(databasePath)
    const garments = new SqliteGarmentRepository(databasePath)
    const userData = new SqliteUserDataRepository(databasePath)
    savedLooks = userData
    const disk = new LocalImageStorage(path.join(directory, 'uploads'))
    await disk.ensureReady()
    failDeletes = false
    // Storage whose deletes can be made to fail, as R2 does during an outage.
    const images: ImageStorage = {
      save: (buffer, mimeType) => disk.save(buffer, mimeType),
      read: (key) => disk.read(key),
      saveWithKey: (key, buffer, mimeType) => disk.saveWithKey(key, buffer, mimeType),
      exists: (key) => disk.exists(key),
      publicUrl: (key) => disk.publicUrl(key),
      delete: async (key) => {
        if (failDeletes) throw new Error('storage unavailable')
        await disk.delete(key)
      },
    }
    storedImages = images
    const app = createApp(garments, userData, images, path.join(directory, 'uploads'), new MockImageProvider(0), new AuthService(authStore))
    server = app.listen(0)
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    closers = [() => authStore.close(), () => garments.close(), () => userData.close()]

    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { ...MUTATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', displayName: 'User', password: 'password-123' }),
    })
    expect(registered.status).toBe(201)
    ownerId = (await registered.json() as { user: { id: string } }).user.id
    cookie = registered.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  })

  afterEach(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()))
    for (const close of closers) close()
    rmSync(directory, { recursive: true, force: true })
  })

  const photo = async (color: string) => {
    const buffer = await sharp({ create: { width: 64, height: 96, channels: 3, background: color } }).png().toBuffer()
    const form = new FormData()
    form.set('personImage', new Blob([new Uint8Array(buffer)], { type: 'image/png' }), 'photo.png')
    return form
  }

  it('treats a missing or malformed body as a client error, not a server error', async () => {
    const empty = await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: MUTATION })
    expect(empty.status).toBeGreaterThanOrEqual(400)
    expect(empty.status).toBeLessThan(500)

    const malformed = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { ...MUTATION, 'Content-Type': 'application/json' }, body: '{"email":',
    })
    expect(malformed.status).toBe(400)

    const oversized = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { ...MUTATION, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'x'.repeat(40_000) }),
    })
    expect(oversized.status).toBe(413)
  })

  it('marks API responses as private and sends the security headers', async () => {
    const response = await fetch(`${baseUrl}/api/garments`, { headers: { Cookie: cookie } })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-request-id')).toBeTruthy()
  })

  it('ignores a cookie with a broken escape sequence instead of failing the request', async () => {
    const response = await fetch(`${baseUrl}/api/garments`, { headers: { Cookie: 'fitting_room_session=%E0%A4%A' } })
    expect(response.status).toBe(401)
  })

  it('recovers both saved photos from stable keys and preserves authentication for web and app', async () => {
    const png = await sharp({ create: { width: 80, height: 100, channels: 3, background: '#af5933' } }).png().toBuffer()
    const frontKey = await storedImages.save(png, 'image/png')
    const backKey = await storedImages.save(png, 'image/png')
    const record = {
      id: randomUUID(), frontImageKey: frontKey, backImageKey: backKey,
      frontImageUrl: 'https://old.example/expired-front.webp', backImageUrl: null,
      title: 'Bộ thử', garmentIds: [], createdAt: new Date().toISOString(),
    }
    savedLooks.saveOutfit(ownerId, record)
    savedLooks.renameOutfit(ownerId, record.id, record.title)
    savedLooks.upsertTryOnResult(ownerId, {
      angle: 'front', imageKey: frontKey, imageUrl: record.frontImageUrl, createdAt: record.createdAt,
    })
    const mockUrl = '/api/mock-images/back.svg?seed=aabbccddeeff'
    savedLooks.upsertTryOnResult(ownerId, { angle: 'back', imageKey: null, imageUrl: mockUrl, createdAt: record.createdAt })
    const token = decodeURIComponent(cookie.split(';')[0]!.split('=')[1]!)
    const appHeaders = { Authorization: 'Bearer ' + token }
    const front = storedImages.publicUrl(frontKey)
    const back = storedImages.publicUrl(backKey)
    const outfitPath = '/api/generations/outfits?q=bo+thu&angle=complete'
    for (const headers of [{ Cookie: cookie }, appHeaders]) {
      const result = await fetch(baseUrl + outfitPath, { headers })
      expect(await result.json()).toMatchObject({ items: [{ id: record.id, frontImageUrl: front, backImageUrl: back }] })
      for (const url of [front + '?proxy=1', back + '?proxy=1', mockUrl]) {
        const response = await fetch(baseUrl + url, { headers })
        expect(response.status).toBe(200)
        expect(response.headers.get('content-type')).toMatch(/^image\//)
        expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(10)
      }
    }
    const results = await fetch(baseUrl + '/api/generations/results', { headers: appHeaders })
    expect((await results.json()).items).toEqual(expect.arrayContaining([
      expect.objectContaining({ angle: 'front', imageUrl: front }),
      expect.objectContaining({ angle: 'back', imageUrl: mockUrl }),
    ]))
    expect((await fetch(baseUrl + front + '?proxy=1')).status).toBe(401)
    expect((await fetch(baseUrl + mockUrl)).status).toBe(401)
  })

  it('serves a cached WebP thumbnail for ?w= and never exposes thumbnail keys directly', async () => {
    const big = await sharp({ create: { width: 640, height: 960, channels: 3, background: '#336699' } }).png().toBuffer()
    const form = new FormData()
    form.set('personImage', new Blob([new Uint8Array(big)], { type: 'image/png' }), 'photo.png')
    const uploaded = await fetch(`${baseUrl}/api/person-image`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: form })
    const { imageUrl } = await uploaded.json() as { imageUrl: string }

    const thumb = await fetch(`${baseUrl}${imageUrl}?w=160`, { headers: { Cookie: cookie } })
    expect(thumb.status).toBe(200)
    expect(thumb.headers.get('content-type')).toContain('image/webp')
    expect((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).width).toBe(160)
    // A second request reuses the stored file.
    expect((await fetch(`${baseUrl}${imageUrl}?w=160`, { headers: { Cookie: cookie } })).status).toBe(200)
    // Unknown widths fall back to the original.
    const original = await fetch(`${baseUrl}${imageUrl}?w=999`, { headers: { Cookie: cookie } })
    expect((await sharp(Buffer.from(await original.arrayBuffer())).metadata()).width).toBeGreaterThan(160)

    const key = decodeURIComponent(imageUrl.split('/uploads/')[1]!)
    const thumbKey = key.replace(/\.[a-z0-9]+$/i, '') + '__w160.webp'
    expect((await fetch(`${baseUrl}/uploads/${encodeURIComponent(thumbKey)}`, { headers: { Cookie: cookie } })).status).toBe(404)
    // Another account cannot read the thumbnail either.
    const other = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { ...MUTATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@example.com', displayName: 'Other', password: 'password-123' }),
    })
    const otherCookie = other.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    expect((await fetch(`${baseUrl}${imageUrl}?w=160`, { headers: { Cookie: otherCookie } })).status).toBe(404)
  })

  it('keeps the new person photo when removing the old one fails', async () => {
    const upload = async (color: string) => fetch(`${baseUrl}/api/person-image`, {
      method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: await photo(color),
    })
    const first = await upload('#336699')
    expect(first.status).toBe(201)

    failDeletes = true
    const second = await upload('#996633')
    expect(second.status).toBe(201)
    const { imageUrl } = await second.json() as { imageUrl: string }

    // The stored photo must still be readable: it is the one the database points at.
    const current = await fetch(`${baseUrl}/api/person-image`, { headers: { Cookie: cookie } })
    expect((await current.json() as { item: { imageUrl: string } }).item.imageUrl).toBe(imageUrl)
    const image = await fetch(`${baseUrl}${imageUrl}`, { headers: { Cookie: cookie } })
    expect(image.status).toBe(200)
  })

  it('keeps earlier person photos in a history the owner can reuse and delete', async () => {
    type HistoryItem = { id: string; imageUrl: string; active: boolean; hasResults: boolean }
    const upload = async (color: string) => (await fetch(`${baseUrl}/api/person-image`, {
      method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: await photo(color),
    })).json() as Promise<{ imageUrl: string }>
    const first = await upload('#123456')
    const second = await upload('#654321')

    const listed = await fetch(`${baseUrl}/api/person-images`, { headers: { Cookie: cookie } })
    const { items, max } = await listed.json() as { items: HistoryItem[]; max: number }
    expect(max).toBe(5)
    expect(items.slice(0, 2).map((item) => [item.imageUrl, item.active])).toEqual([[second.imageUrl, true], [first.imageUrl, false]])
    // The previous photo stays readable for its owner while it is in the history.
    expect((await fetch(`${baseUrl}${first.imageUrl}`, { headers: { Cookie: cookie } })).status).toBe(200)

    const old = items[1]!
    const other = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { ...MUTATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'history-other@example.com', displayName: 'Other', password: 'password-123' }),
    })
    const otherCookie = other.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    expect((await fetch(`${baseUrl}/api/person-images/${old.id}/activate`, { method: 'POST', headers: { ...MUTATION, Cookie: otherCookie } })).status).toBe(404)
    expect((await fetch(`${baseUrl}${first.imageUrl}`, { headers: { Cookie: otherCookie } })).status).toBe(404)

    const activated = await fetch(`${baseUrl}/api/person-images/${old.id}/activate`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie } })
    expect(activated.status).toBe(200)
    const current = await fetch(`${baseUrl}/api/person-image`, { headers: { Cookie: cookie } })
    expect((await current.json() as { item: { imageUrl: string } }).item.imageUrl).toBe(first.imageUrl)

    const secondEntry = (await (await fetch(`${baseUrl}/api/person-images`, { headers: { Cookie: cookie } })).json() as { items: HistoryItem[] })
      .items.find((item) => item.imageUrl === second.imageUrl)!
    const removed = await fetch(`${baseUrl}/api/person-images/${secondEntry.id}`, { method: 'DELETE', headers: { ...MUTATION, Cookie: cookie } })
    expect(removed.status).toBe(200)
    expect((await removed.json() as { items: HistoryItem[] }).items.some((item) => item.imageUrl === second.imageUrl)).toBe(false)
    expect((await fetch(`${baseUrl}/api/person-images/not-a-uuid`, { method: 'DELETE', headers: { ...MUTATION, Cookie: cookie } })).status).toBe(404)
  })

  it('deletes the person photo record even when storage cannot delete the file', async () => {
    await fetch(`${baseUrl}/api/person-image`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: await photo('#224466') })
    failDeletes = true
    const removed = await fetch(`${baseUrl}/api/person-image`, { method: 'DELETE', headers: { ...MUTATION, Cookie: cookie } })
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ deleted: true })
  })
})
