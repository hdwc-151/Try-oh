// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { computeAffinity, feedbackKeepSince, pairKey, type FeedbackEventRecord } from './outfit-feedback.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'
import { createUserDataRouter } from './router.js'
import { utcDate } from './saved-look.js'
import { SqliteUserDataRepository } from './sqlite-user-data-repository.js'

const NOW = Date.parse('2026-06-01T00:00:00.000Z')
const event = (partial: Partial<FeedbackEventRecord>): FeedbackEventRecord => ({
  kind: 'applied', garmentIds: [], removedId: null, createdAt: new Date(NOW).toISOString(), ...partial,
})

describe('computeAffinity', () => {
  it('cộng điểm cặp món mặc chung, trừ cặp có món bị đổi đi', () => {
    const profile = computeAffinity([
      event({ kind: 'worn', garmentIds: ['shirt', 'jeans', 'sneaker'] }),
      event({ kind: 'saved', garmentIds: ['shirt', 'jeans'] }),
      event({ kind: 'swapped', garmentIds: ['shirt', 'shorts', 'sneaker'], removedId: 'shorts' }),
      event({ kind: 'skipped', garmentIds: ['tee', 'chinos'] }),
    ], NOW)
    // Điểm ròng (dương − âm) / (dương + âm + 2), trong khoảng −1…1.
    expect(profile.pairs[pairKey('shirt', 'jeans')]).toBe(0.71)
    expect(profile.pairs[pairKey('jeans', 'sneaker')]).toBe(0.6)
    expect(profile.pairs[pairKey('shirt', 'shorts')]).toBe(-0.5)
    expect(profile.pairs[pairKey('shorts', 'sneaker')]).toBe(-0.5)
    expect(profile.pairs[pairKey('tee', 'chinos')]).toBe(-0.33)
    expect(profile.items.shirt).toBe(0.46)
    expect(profile.items.shorts).toBe(-0.2)
    expect(profile.eventCount).toBe(4)
  })

  it('điểm phai dần: sự kiện 30 ngày trước chỉ còn một nửa', () => {
    const old = new Date(NOW - 30 * 86_400_000).toISOString()
    const profile = computeAffinity([event({ kind: 'worn', garmentIds: ['a', 'b'], createdAt: old })], NOW)
    const fresh = computeAffinity([event({ kind: 'worn', garmentIds: ['a', 'b'] })], NOW)
    expect(fresh.pairs[pairKey('a', 'b')]).toBe(0.6)
    // Còn nửa trọng số (1,5) nên kém tin cậy hơn: 1,5 / 3,5.
    expect(profile.pairs[pairKey('a', 'b')]).toBe(0.43)
  })

  it('bỏ qua nhiều lần làm điểm cặp tiến dần về −1, một lần áp dụng không xoá được', () => {
    const skips = Array.from({ length: 4 }, () => event({ kind: 'skipped', garmentIds: ['a', 'b'] }))
    const profile = computeAffinity([...skips, event({ kind: 'applied', garmentIds: ['a', 'b'] })], NOW)
    expect(profile.pairs[pairKey('a', 'b')]).toBeLessThan(-0.3)
    expect(computeAffinity(skips, NOW).pairs[pairKey('a', 'b')]).toBeCloseTo(-0.67, 2)
  })

  it('bỏ sự kiện swapped thiếu món bị đổi', () => {
    expect(computeAffinity([event({ kind: 'swapped', garmentIds: ['a', 'b'] })], NOW).pairs).toEqual({})
  })
})

describe('SqliteUserDataRepository: tín hiệu hành vi', () => {
  it('ghi, đọc, bỏ sự kiện quá cũ, giới hạn số sự kiện và xoá khi xoá dữ liệu', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    const keepSince = feedbackKeepSince()
    for (let i = 0; i < 5; i++) repository.addFeedbackEvent('u1', { kind: 'applied', garmentIds: [`a${i}`, `b${i}`], removedId: null }, keepSince, 3)
    repository.addFeedbackEvent('u2', { kind: 'skipped', garmentIds: ['x'], removedId: null }, keepSince, 3)
    const events = repository.listFeedbackSince('u1', keepSince, 100)
    expect(events.map((item) => item.garmentIds)).toEqual([['a4', 'b4'], ['a3', 'b3'], ['a2', 'b2']])
    // Giới hạn 1 sự kiện: ghi sự kiện mới thì chỉ còn đúng sự kiện đó.
    repository.addFeedbackEvent('u1', { kind: 'swapped', garmentIds: ['p', 'q'], removedId: 'q' }, keepSince, 1)
    expect(repository.listFeedbackSince('u1', '1970-01-01T00:00:00.000Z', 100)).toEqual([
      expect.objectContaining({ kind: 'swapped', garmentIds: ['p', 'q'], removedId: 'q' }),
    ])
    repository.clearAllUserData('u1')
    expect(repository.listFeedbackSince('u1', '1970-01-01T00:00:00.000Z', 100)).toEqual([])
    expect(repository.listFeedbackSince('u2', '1970-01-01T00:00:00.000Z', 100)).toHaveLength(1)
    repository.close()
  })
})

describe('PostgresUserDataRepository: tín hiệu hành vi', () => {
  const USER = '00000000-0000-4000-8000-0000000000f1'
  let test: TestDatabase
  let repository: PostgresUserDataRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'feedback@example.com')
    repository = new PostgresUserDataRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('ghi, giới hạn số sự kiện và xoá khi xoá dữ liệu', async () => {
    const keepSince = feedbackKeepSince()
    for (let i = 0; i < 5; i++) {
      await repository.addFeedbackEvent(USER, { kind: 'applied', garmentIds: [`a${i}`, `b${i}`], removedId: null }, keepSince, 3)
    }
    await repository.addFeedbackEvent(USER, { kind: 'swapped', garmentIds: ['p', 'q'], removedId: 'q' }, keepSince, 3)
    const events = await repository.listFeedbackSince(USER, keepSince, 100)
    expect(events).toHaveLength(3)
    // PGlite có thể ghi hai sự kiện cùng mốc created_at (id là uuid nên thứ tự lúc trùng là ngẫu nhiên):
    // chỉ kiểm tra sự kiện mới nhất vẫn được giữ.
    expect(events).toContainEqual(expect.objectContaining({ kind: 'swapped', garmentIds: ['p', 'q'], removedId: 'q' }))
    await repository.clearAllUserData(USER)
    expect(await repository.listFeedbackSince(USER, keepSince, 100)).toEqual([])
  })
})

describe('outfit feedback HTTP routes', () => {
  const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'User', createdAt: new Date().toISOString(), role: 'user', status: 'active' }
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

  it('kiểm tra dữ liệu gửi lên', async () => {
    expect((await send('POST', '/outfit-feedback', { kind: 'worn', garmentIds: ['a'] })).status).toBe(400)
    expect((await send('POST', '/outfit-feedback', { kind: 'applied', garmentIds: [] })).status).toBe(400)
    expect((await send('POST', '/outfit-feedback', { kind: 'swapped', garmentIds: ['a', 'b'] })).status).toBe(400)
    expect((await send('POST', '/outfit-feedback', { kind: 'swapped', garmentIds: ['a', 'b'], removedId: 'c' })).status).toBe(400)
    expect((await send('POST', '/outfit-feedback', { kind: 'applied', garmentIds: ['a', 'a'] })).status).toBe(400)
  })

  it('chưa cho phép phân tích tủ đồ thì lưu bộ và ghi đã mặc không ghi tín hiệu', async () => {
    expect((await send('POST', '/saved-looks', { garmentIds: ['shirt', 'jeans'] })).status).toBe(201)
    expect((await send('PUT', `/worn-log/${utcDate()}`, { garmentIds: ['shirt', 'jeans'] })).status).toBe(200)
    expect(repository.listFeedbackSince('user-1', '1970-01-01T00:00:00.000Z', 100)).toEqual([])
    repository.setWardrobeAnalysisConsent('user-1', true)
    const affinity = await (await send('GET', '/outfit-feedback/affinity')).json() as { eventCount: number }
    expect(affinity.eventCount).toBe(0)
  })

  it('tính điểm gu từ tín hiệu, cả lưu bộ và ghi đã mặc', async () => {
    repository.setWardrobeAnalysisConsent('user-1', true)
    expect((await send('POST', '/outfit-feedback', { kind: 'applied', garmentIds: ['shirt', 'jeans'] })).status).toBe(204)
    expect((await send('POST', '/outfit-feedback', { kind: 'swapped', garmentIds: ['shirt', 'shorts'], removedId: 'shorts' })).status).toBe(204)
    expect((await send('POST', '/saved-looks', { garmentIds: ['shirt', 'jeans'] })).status).toBe(201)
    expect((await send('PUT', `/worn-log/${utcDate()}`, { garmentIds: ['shirt', 'jeans'] })).status).toBe(200)
    // Bộ cũ chuyển từ máy lên (có savedAt) không tính là tín hiệu.
    expect((await send('POST', '/saved-looks', { garmentIds: ['old1', 'old2'], savedAt: '2026-01-01T00:00:00.000Z' })).status).toBe(201)

    const affinity = await (await send('GET', '/outfit-feedback/affinity')).json() as { items: Record<string, number>; pairs: Record<string, number>; eventCount: number }
    expect(affinity.eventCount).toBe(4)
    expect(affinity.pairs[pairKey('shirt', 'jeans')]).toBeCloseTo(0.75, 2)
    expect(affinity.pairs[pairKey('shirt', 'shorts')]).toBeCloseTo(-0.5, 2)
    expect(affinity.pairs[pairKey('old1', 'old2')]).toBeUndefined()
  })
})
