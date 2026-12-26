// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { createUserDataRouter } from './router.js'
import { utcDate } from './saved-look.js'
import { SqliteUserDataRepository } from './sqlite-user-data-repository.js'

const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'User', createdAt: new Date().toISOString(), role: 'user', status: 'active' }

describe('saved looks & worn log HTTP routes', () => {
  let server: Server
  let baseUrl: string
  let repository: SqliteUserDataRepository

  beforeEach(async () => {
    repository = new SqliteUserDataRepository(':memory:')
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api', createUserDataRouter(repository, {} as ImageStorage))
    server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  })
  afterEach(async () => {
    await new Promise(resolve => server.close(resolve))
    repository.close()
  })

  const send = (method: string, path: string, body?: unknown) => fetch(baseUrl + path, {
    method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  })

  it('validates saved looks', async () => {
    expect((await send('POST', '/saved-looks', {})).status).toBe(400)
    expect((await send('POST', '/saved-looks', { garmentIds: ['only-one'] })).status).toBe(400)
    expect((await send('POST', '/saved-looks', { garmentIds: ['a', 'a'] })).status).toBe(400)
    expect((await send('POST', '/saved-looks', { garmentIds: ['a', ''] })).status).toBe(400)
    expect((await send('POST', '/saved-looks', { garmentIds: ['a', 7] })).status).toBe(400)
    expect((await send('POST', '/saved-looks', { garmentIds: ['a', 'x'.repeat(101)] })).status).toBe(400)
    expect((await send('POST', '/saved-looks', { garmentIds: Array.from({ length: 9 }, (_, i) => `g${i}`) })).status).toBe(400)
    for (const savedAt of ['not-a-date', 7, null, '1969-12-31T23:59:59.000Z', 'x'.repeat(41)]) {
      expect((await send('POST', '/saved-looks', { garmentIds: ['a', 'b'], savedAt })).status).toBe(400)
    }
    expect((await send('DELETE', '/saved-looks/not-a-uuid')).status).toBe(404)
    expect((await send('DELETE', '/saved-looks/00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })

  it('saves, dedupes, caps at 8 and removes looks', async () => {
    for (let i = 0; i < 9; i += 1) {
      expect((await send('POST', '/saved-looks', { garmentIds: [`a${i}`, `b${i}`] })).status).toBe(201)
    }
    const again = await send('POST', '/saved-looks', { garmentIds: ['b3', 'a3'] })
    const { items } = await again.json() as { items: Array<{ id: string; garmentIds: string[]; createdAt: string }> }
    expect(items).toHaveLength(8)
    expect(items[0]?.garmentIds).toEqual(['b3', 'a3'])
    expect(items.some(look => look.garmentIds.includes('a0'))).toBe(false)

    const removed = await send('DELETE', `/saved-looks/${items[0]!.id}`)
    expect(removed.status).toBe(200)
    expect(((await removed.json()) as { items: unknown[] }).items).toHaveLength(7)
    expect(((await (await send('GET', '/saved-looks')).json()) as { items: unknown[] }).items).toHaveLength(7)
  })

  it('places a migrated look at its real age instead of evicting newer looks', async () => {
    for (let i = 0; i < 8; i += 1) {
      expect((await send('POST', '/saved-looks', { garmentIds: [`a${i}`, `b${i}`] })).status).toBe(201)
    }
    const response = await send('POST', '/saved-looks', { garmentIds: ['old1', 'old2'], savedAt: '2020-01-01T00:00:00Z' })
    expect(response.status).toBe(201)
    const { items } = await response.json() as { items: Array<{ garmentIds: string[] }> }
    expect(items).toHaveLength(8)
    expect(items.some(look => look.garmentIds.includes('old1'))).toBe(false)
    expect(items.some(look => look.garmentIds.includes('a0'))).toBe(true)
  })

  it('validates worn-log dates and bodies', async () => {
    const today = utcDate()
    for (const date of ['2026-13-01', '2026-02-30', '26-11-24', 'today', utcDate(-8), utcDate(2)]) {
      expect((await send('PUT', `/worn-log/${date}`, { garmentIds: ['a'] })).status).toBe(400)
      expect((await send('DELETE', `/worn-log/${date}`)).status).toBe(400)
    }
    expect((await send('PUT', `/worn-log/${today}`, {})).status).toBe(400)
    expect((await send('PUT', `/worn-log/${today}`, { garmentIds: [] })).status).toBe(400)
    expect((await send('PUT', `/worn-log/${today}`, { garmentIds: ['a', 'a'] })).status).toBe(400)
  })

  it('records, overwrites and clears a worn day', async () => {
    const tomorrow = utcDate(1)
    const weekAgo = utcDate(-7)
    expect((await send('PUT', `/worn-log/${weekAgo}`, { garmentIds: ['old'] })).status).toBe(200)
    await send('PUT', `/worn-log/${tomorrow}`, { garmentIds: ['a', 'b'] })
    const overwritten = await send('PUT', `/worn-log/${tomorrow}`, { garmentIds: ['c'] })
    expect(((await overwritten.json()) as { items: unknown[] }).items).toEqual([
      expect.objectContaining({ date: tomorrow, garmentIds: ['c'] }),
      expect.objectContaining({ date: weekAgo, garmentIds: ['old'] }),
    ])

    const cleared = await send('DELETE', `/worn-log/${tomorrow}`)
    expect(cleared.status).toBe(200)
    expect(((await cleared.json()) as { items: Array<{ date: string }> }).items.map(day => day.date)).toEqual([weekAgo])
    // Xoá ngày chưa ghi vẫn thành công: thao tác này lặp lại được.
    expect((await send('DELETE', `/worn-log/${tomorrow}`)).status).toBe(200)
    const listed = await (await send('GET', '/worn-log')).json() as { items: Array<{ date: string }> }
    expect(listed.items.map(day => day.date)).toEqual([weekAgo])
  })

  it('hồ sơ gu: trả mặc định, lưu bản đã làm sạch và đọc lại đúng', async () => {
    const initial = await (await send('GET', '/style-profile')).json()
    expect(initial).toEqual({ favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 })

    const saved = await send('PUT', '/style-profile', { favoriteStyles: ['street', 'bogus'], favoriteColors: ['navy'], bannedColors: ['red', 'neon'], bannedStyles: ['cosplay'], comfortPriority: 5 })
    expect(saved.status).toBe(200)
    const expected = { favoriteStyles: ['street'], favoriteColors: ['navy'], bannedStyles: ['cosplay'], bannedColors: ['red'], comfortPriority: 5 }
    expect(await saved.json()).toEqual(expected)
    expect(await (await send('GET', '/style-profile')).json()).toEqual(expected)
  })

  it('hồ sơ gu: từ chối mức ưu tiên thoải mái ngoài 1–5', async () => {
    for (const comfortPriority of [0, 9, 2.5, '3', null]) {
      expect((await send('PUT', '/style-profile', { comfortPriority })).status).toBe(400)
    }
  })
})
