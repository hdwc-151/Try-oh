// @vitest-environment node
// End-to-end checks of the HTTP layer on the local (SQLite + disk) backends.
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AdminService } from './admin/admin-service.js'
import { SqliteAdminRepository } from './admin/sqlite-admin-repository.js'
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
  let failDeletes: boolean
  let closers: Array<() => void>

  beforeEach(async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'fitsy-app-'))
    const databasePath = path.join(directory, 'test.sqlite')
    const authStore = new AuthStore(databasePath)
    const garments = new SqliteGarmentRepository(databasePath)
    const userData = new SqliteUserDataRepository(databasePath)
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

  it('does not give 5 more free credits to an address freed by an email change', async () => {
    const databasePath = path.join(directory, 'test.sqlite')
    const authStore = new AuthStore(databasePath)
    const garments = new SqliteGarmentRepository(databasePath)
    const userData = new SqliteUserDataRepository(databasePath)
    const adminRepository = new SqliteAdminRepository(databasePath)
    closers.push(() => authStore.close(), () => garments.close(), () => userData.close(), () => adminRepository.close())
    const admin = new AdminService(adminRepository, [], 0, 'test-secret')
    const app = createApp(garments, userData, new LocalImageStorage(path.join(directory, 'uploads')), '', new MockImageProvider(0),
      new AuthService(authStore), false, undefined, undefined, admin)
    await new Promise<void>(resolve => server.close(() => resolve()))
    server = app.listen(0)
    const authUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`
    const post = (route: string, body: object, session = '') => fetch(`${authUrl}${route}`, {
      method: 'POST', headers: { ...MUTATION, 'Content-Type': 'application/json', Cookie: session }, body: JSON.stringify(body),
    })
    const balance = (email: string) => adminRepository.listUsers({ search: email, exactEmail: true })[0]!.creditBalance

    expect((await post('/change-email', { newEmail: 'moved@example.com', password: 'password-123' }, cookie)).status).toBe(200)
    const again = await post('/register', { email: 'user@example.com', displayName: 'Again', password: 'password-123' })
    expect(again.status).toBe(201)
    await fetch(`${authUrl}/me`, { headers: { Cookie: again.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') } })
    expect(balance('user@example.com')).toBe(balance('moved@example.com') - 5)
  })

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

  // Ảnh có hoạ tiết (dải sáng tối) để vân ảnh khác nhau; ảnh một màu nào cũng cho cùng một vân.
  const stripes = async (vertical: boolean, size = 240) => {
    const pixels = Buffer.alloc(size * size * 3)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const value = Math.floor(((vertical ? x : y) / size) * 4) % 2 ? 230 : 30
        pixels.fill(value, (y * size + x) * 3, (y * size + x) * 3 + 3)
      }
    }
    return sharp(pixels, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer()
  }
  const addGarment = async (name: string, image: Buffer) => {
    const form = new FormData()
    form.set('name', name)
    form.set('category', 'tops')
    form.set('frontOriginal', new Blob([new Uint8Array(image)], { type: 'image/png' }), 'front.png')
    form.set('frontProcessed', new Blob([new Uint8Array(image)], { type: 'image/png' }), 'front.png')
    const response = await fetch(`${baseUrl}/api/garments`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: form })
    expect(response.status).toBe(201)
    return (await response.json() as { id: string }).id
  }

  it('warns when a photo looks like one already in the wardrobe, even resized and re-encoded', async () => {
    const vertical = await stripes(true)
    const id = await addGarment('Áo kẻ', vertical)
    const check = async (image: Buffer) => {
      const form = new FormData()
      form.set('file', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'photo.jpg')
      const response = await fetch(`${baseUrl}/api/garments/duplicate-check`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: form })
      expect(response.status).toBe(200)
      return (await response.json() as { matches: Array<{ id: string; name: string }> }).matches
    }
    const resized = await sharp(vertical).resize(120, 120).jpeg({ quality: 70 }).toBuffer()
    expect(await check(resized)).toEqual([{ id, name: 'Áo kẻ' }])
    expect(await check(await sharp(await stripes(false)).jpeg().toBuffer())).toEqual([])
  })

  it('stores one image when both garment slots receive the same file', async () => {
    const image = await stripes(true)
    const save = async (processed: Buffer) => {
      const form = new FormData()
      form.set('name', 'Áo')
      form.set('category', 'tops')
      form.set('frontOriginal', new Blob([new Uint8Array(image)], { type: 'image/png' }), 'front.png')
      form.set('frontProcessed', new Blob([new Uint8Array(processed)], { type: 'image/png' }), 'removed.png')
      const response = await fetch(`${baseUrl}/api/garments`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: form })
      expect(response.status).toBe(201)
      return await response.json() as { frontOriginalUrl: string; frontProcessedUrl: string }
    }
    const shared = await save(image)
    expect(shared.frontProcessedUrl).toBe(shared.frontOriginalUrl)
    const separate = await save(await stripes(false))
    expect(separate.frontProcessedUrl).not.toBe(separate.frontOriginalUrl)
  })

  it('deletes several garments at once and skips ids that are not the caller’s', async () => {
    const first = await addGarment('Áo 1', await stripes(true))
    const second = await addGarment('Áo 2', await stripes(false))
    const remove = (body: unknown) => fetch(`${baseUrl}/api/garments/delete-many`, {
      method: 'POST', headers: { ...MUTATION, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    expect((await remove({ ids: [] })).status).toBe(400)
    expect((await remove({ ids: 'x' })).status).toBe(400)
    const response = await remove({ ids: [first, 'missing', second, first] })
    expect(response.status).toBe(200)
    expect((await response.json() as { deleted: string[] }).deleted.sort()).toEqual([first, second].sort())
    const list = await fetch(`${baseUrl}/api/garments`, { headers: { Cookie: cookie } })
    expect((await list.json() as { items: unknown[] }).items).toEqual([])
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
