// @vitest-environment node
// End-to-end checks of the HTTP layer on the local (SQLite + disk) backends.
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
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

  it('syncs the same closet across independent cookie and bearer sessions and detects stale edits', async () => {
    const asJson = { ...MUTATION, 'Content-Type':'application/json' }
    const login = await fetch(baseUrl+'/api/auth/login',{method:'POST',headers:asJson,body:JSON.stringify({email:'user@example.com',password:'password-123'})})
    expect(login.status).toBe(200)
    const pair = login.headers.getSetCookie().find(s=>s.startsWith('fitting_room_session='))!
    const token = decodeURIComponent(pair.split(';')[0]!.slice('fitting_room_session='.length))
    const mobile = { Authorization:'Bearer '+token }
    const web = {Cookie:cookie}
    const path = baseUrl+'/api/starter-closet'
    const read = (headers: Record<string,string>) => fetch(path,{headers}).then(r=>r.json())
    const save = (headers: Record<string,string>, itemIds:string[],revision:number) =>
      fetch(path,{method:'PUT',headers:{...asJson,...headers},body:JSON.stringify({itemIds,revision})})
    const initial = await read(web)
    expect(initial.revision).toBe(0)
    const ids = ['starter-black-tee','starter-white-tee','starter-blue-jeans','starter-white-shirt']
    expect((await save(web,ids,0)).status).toBe(200)
    expect((await read(mobile)).itemIds).toEqual(ids)
    const preview = (suggest: boolean) => fetch(path + '/preview', {
      method: 'POST', headers: { ...asJson, ...mobile },
      body: JSON.stringify({ itemIds: [ids[0], ids[2]], lockedIds: [ids[2]], temperatureC: 30, suggest }),
    })
    const baseline = await (await preview(false)).json()
    const proposed = await preview(true)
    expect(proposed.status).toBe(200)
    const alternative = await proposed.json()
    expect(alternative.changed).toBe(true)
    expect(alternative.itemIds).toContain(ids[2])
    expect(alternative.itemIds).not.toContain(ids[0])
    expect(alternative.comparison).toMatchObject({ before: baseline.evaluation.formattedScore, after: alternative.evaluation.formattedScore })
    expect(alternative.comparison.criteria).toHaveLength(5)
    const more = [...ids,'starter-black-loafers']
    expect((await save(mobile,more,1)).status).toBe(200)
    expect((await save(web,ids,1)).status).toBe(409)
    expect((await read(web)).itemIds).toEqual(more)
    const user = (await (await fetch(baseUrl+'/api/auth/me',{headers:web})).json()).user
    expect((await (await fetch(baseUrl+'/api/auth/me',{headers:mobile})).json()).user.id).toBe(user.id)
    const repo = new SqliteUserDataRepository(directory+'/test.sqlite')
    const id='imported-1732894200000'
    try {
      repo.saveOutfit(user.id,{id,frontImageUrl:'/uploads/test',frontImageKey:'test',backImageKey:null,backImageUrl:null,garmentIds:[],createdAt:new Date().toISOString()})
    } finally {repo.close()}
    const outfits=baseUrl+'/api/generations/outfits'
    const rename=(headers:Record<string,string>,title:string,onlyIfUnset=false)=>fetch(outfits+'/'+id+'/title',{method:'PUT',headers:{...asJson,...headers},body:JSON.stringify({title,onlyIfUnset})})
    expect((await rename(web,'Đi học')).status).toBe(200)
    expect((await (await fetch(outfits,{headers:mobile})).json()).items[0].title).toBe('Đi học')
    expect(await (await rename(mobile,'Tên cũ',true)).json()).toEqual({updated:false})
    expect((await rename(mobile,'Đi làm')).status).toBe(200)
    expect((await (await fetch(outfits,{headers:web})).json()).items[0].title).toBe('Đi làm')
    const second = await fetch(baseUrl+'/api/auth/register',{method:'POST',headers:asJson,body:JSON.stringify({email:'other@example.com',displayName:'Other',password:'password-123'})})
    expect((await read({Cookie:second.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')})).itemIds).toEqual([])
    expect((await rename({Cookie:second.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')},'Tên người khác')).status).toBe(404)
    expect((await fetch(path)).status).toBe(401)
    expect((await fetch(baseUrl + '/api/auth/logout', { method: 'POST', headers: { ...MUTATION, ...mobile } })).status).toBe(204)
    expect((await fetch(path, { headers: mobile })).status).toBe(401)
    expect((await read(web)).itemIds).toEqual(more)
  })

  it('serves an explicitly shared outfit pair to a guest and withdraws media with the link', async () => {
    const user=(await (await fetch(baseUrl+'/api/auth/me',{headers:{Cookie:cookie}})).json()).user
    const repo = new SqliteUserDataRepository(path.join(directory,'test.sqlite'))
    const disk = new LocalImageStorage(path.join(directory,'uploads'))
    const ids=['imported-1732894200001','20000000-0000-4000-8000-000000000002']
    try {
      for(const id of ids){
        const key=await disk.save(await sharp({create:{width:10,height:12,channels:3,background:'white'}}).png().toBuffer(),'image/png')
        repo.saveOutfit(user.id,{id,frontImageKey:key,frontImageUrl:disk.publicUrl(key),backImageKey:null,backImageUrl:null,garmentIds:[],createdAt:new Date().toISOString()})
      }
      repo.saveOutfit(user.id,{id:ids[1]!,frontImageKey:null,frontImageUrl:'/api/mock-images/front.svg?seed=0123456789ab',backImageKey:null,backImageUrl:null,garmentIds:[],createdAt:new Date().toISOString()})
      const headers={...MUTATION,'Content-Type':'application/json',Cookie:cookie}
      const owner=baseUrl+'/api/shared-polls'
      expect((await fetch(owner)).status).toBe(401)
      const create=(shareImages:boolean)=>fetch(owner,{method:'POST',headers,body:JSON.stringify({a:ids[0],b:ids[1],shareImages,blind:true})})
      expect((await create(false)).status).toBe(400)
      const created=await create(true)
      expect(created.status).toBe(201)
      const {slug}=await created.json()
      const guestPath=baseUrl+'/api/public-polls/'+slug
      const opened=await fetch(guestPath)
      const guest=opened.headers.getSetCookie()[0]!.split(';')[0]!
      expect((await opened.json()).totals).toBeNull()
      const photo = await fetch(guestPath+'/image/A')
      expect(photo.status).toBe(200)
      expect(photo.headers.get('content-type')).toMatch(/^image\/(png|webp)$/)
      expect((await sharp(Buffer.from(await photo.arrayBuffer())).metadata()).width).toBe(10)
      const demo = await fetch(guestPath+'/image/B')
      expect(demo.status).toBe(200)
      expect(demo.headers.get('content-type')).toContain('image/svg+xml')
      expect(await demo.text()).toContain('MOCK')
      const vote=(choice:string)=>fetch(guestPath+'/vote',{method:'POST',headers:{...headers,Cookie:guest},body:JSON.stringify({choice})}).then(r=>r.json())
      expect((await vote('A')).totals).toEqual({A:1,B:0})
      expect((await vote('B')).totals).toEqual({A:0,B:1})
      expect((await fetch(owner+'/'+slug,{method:'DELETE',headers})).status).toBe(204)
      expect((await fetch(guestPath+'/image/A')).status).toBe(404)
    } finally {repo.close()}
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

  it('deletes the person photo record even when storage cannot delete the file', async () => {
    await fetch(`${baseUrl}/api/person-image`, { method: 'POST', headers: { ...MUTATION, Cookie: cookie }, body: await photo('#224466') })
    failDeletes = true
    const removed = await fetch(`${baseUrl}/api/person-image`, { method: 'DELETE', headers: { ...MUTATION, Cookie: cookie } })
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ deleted: true })
  })
})
