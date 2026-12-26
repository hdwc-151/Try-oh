// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { feedbackKeepSince } from './outfit-feedback.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'
import { createUserDataRouter } from './router.js'
import { SqliteUserDataRepository } from './sqlite-user-data-repository.js'

const SINCE = '1970-01-01T00:00:00.000Z'

describe('SqliteUserDataRepository: đồng ý phân tích tủ đồ', () => {
  it('mặc định null, đặt true/false, từ chối xoá tín hiệu hành vi, xoá dữ liệu thì về null', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    expect(repository.getWardrobeAnalysisConsent('u1')).toBeNull()
    repository.setWardrobeAnalysisConsent('u1', true)
    expect(repository.getWardrobeAnalysisConsent('u1')).toBe(true)
    repository.addFeedbackEvent('u1', { kind: 'applied', garmentIds: ['a', 'b'], removedId: null }, feedbackKeepSince(), 10)
    repository.addFeedbackEvent('u2', { kind: 'applied', garmentIds: ['a', 'b'], removedId: null }, feedbackKeepSince(), 10)
    expect(repository.listFeedbackSince('u1', SINCE, 100)).toHaveLength(1)
    repository.setWardrobeAnalysisConsent('u1', false)
    expect(repository.getWardrobeAnalysisConsent('u1')).toBe(false)
    expect(repository.listFeedbackSince('u1', SINCE, 100)).toEqual([])
    expect(repository.listFeedbackSince('u2', SINCE, 100)).toHaveLength(1)
    repository.setWardrobeAnalysisConsent('u1', true)
    repository.clearAllUserData('u1')
    expect(repository.getWardrobeAnalysisConsent('u1')).toBeNull()
    repository.close()
  })
})

describe('PostgresUserDataRepository: đồng ý phân tích tủ đồ', () => {
  const USER = '00000000-0000-4000-8000-0000000000c1'
  let test: TestDatabase
  let repository: PostgresUserDataRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'consent@example.com')
    repository = new PostgresUserDataRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('mặc định null, đặt true/false, từ chối xoá tín hiệu hành vi, xoá dữ liệu thì về null', async () => {
    expect(await repository.getWardrobeAnalysisConsent(USER)).toBeNull()
    await repository.setWardrobeAnalysisConsent(USER, true)
    expect(await repository.getWardrobeAnalysisConsent(USER)).toBe(true)
    await repository.addFeedbackEvent(USER, { kind: 'applied', garmentIds: ['a', 'b'], removedId: null }, feedbackKeepSince(), 10)
    expect(await repository.listFeedbackSince(USER, SINCE, 100)).toHaveLength(1)
    await repository.setWardrobeAnalysisConsent(USER, false)
    expect(await repository.getWardrobeAnalysisConsent(USER)).toBe(false)
    expect(await repository.listFeedbackSince(USER, SINCE, 100)).toEqual([])
    await repository.setWardrobeAnalysisConsent(USER, true)
    await repository.clearAllUserData(USER)
    expect(await repository.getWardrobeAnalysisConsent(USER)).toBeNull()
  })
})

describe('wardrobe analysis consent HTTP routes', () => {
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

  it('GET trả null khi chưa hỏi; PUT sai kiểu bị 400; PUT true lưu lại', async () => {
    expect(await (await send('GET', '/wardrobe-analysis-consent')).json()).toEqual({ consent: null })
    const bad = await send('PUT', '/wardrobe-analysis-consent', { consent: 'yes' })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ message: 'Lựa chọn phân tích tủ đồ không hợp lệ.' })
    const ok = await send('PUT', '/wardrobe-analysis-consent', { consent: true })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ consent: true })
    expect(await (await send('GET', '/wardrobe-analysis-consent')).json()).toEqual({ consent: true })
  })

  it('chưa cho phép thì ghi tín hiệu trả 204 nhưng không lưu, điểm gu rỗng', async () => {
    expect((await send('POST', '/outfit-feedback', { kind: 'applied', garmentIds: ['a', 'b'] })).status).toBe(204)
    const affinity = await (await send('GET', '/outfit-feedback/affinity')).json() as { eventCount: number }
    expect(affinity.eventCount).toBe(0)
    expect(repository.listFeedbackSince('user-1', SINCE, 100)).toEqual([])
  })
})
