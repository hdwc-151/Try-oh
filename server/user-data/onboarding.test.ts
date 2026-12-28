// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'
import { createUserDataRouter } from './router.js'
import { SqliteUserDataRepository } from './sqlite-user-data-repository.js'

describe('SqliteUserDataRepository: trạng thái thiết lập ban đầu', () => {
  it('mặc định null, đặt completed rồi skipped ghi đè, tách theo người dùng', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    expect(repository.getOnboardingStatus('u1')).toBeNull()
    expect(repository.setOnboardingStatus('u1', 'completed')).toBe('completed')
    expect(repository.getOnboardingStatus('u1')).toBe('completed')
    expect(repository.setOnboardingStatus('u1', 'skipped')).toBe('skipped')
    expect(repository.getOnboardingStatus('u1')).toBe('skipped')
    expect(repository.getOnboardingStatus('u2')).toBeNull()
    repository.close()
  })
})

describe('PostgresUserDataRepository: trạng thái thiết lập ban đầu', () => {
  const USER = '00000000-0000-4000-8000-0000000000d1'
  const OTHER = '00000000-0000-4000-8000-0000000000d2'
  let test: TestDatabase
  let repository: PostgresUserDataRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'onboarding@example.com')
    await test.createUser(OTHER, 'onboarding2@example.com')
    repository = new PostgresUserDataRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('mặc định null, đặt completed rồi skipped ghi đè, tách theo người dùng', async () => {
    expect(await repository.getOnboardingStatus(USER)).toBeNull()
    expect(await repository.setOnboardingStatus(USER, 'completed')).toBe('completed')
    expect(await repository.getOnboardingStatus(USER)).toBe('completed')
    expect(await repository.setOnboardingStatus(USER, 'skipped')).toBe('skipped')
    expect(await repository.getOnboardingStatus(USER)).toBe('skipped')
    expect(await repository.getOnboardingStatus(OTHER)).toBeNull()
  })

  it('bảng onboarding_states chặn trạng thái ngoài completed/skipped', async () => {
    await expect(test.db.query("insert into onboarding_states(user_id, status) values($1, 'bogus')", [USER])).rejects.toThrow()
  })

  it('xoá tài khoản auth.users thì dòng onboarding bị xoá theo (cascade)', async () => {
    await repository.setOnboardingStatus(USER, 'completed')
    await test.db.query('delete from auth.users where id = $1', [USER])
    const rows = await test.db.query('select 1 from onboarding_states where user_id = $1', [USER])
    expect(rows.rows).toHaveLength(0)
  })
})

describe('onboarding HTTP routes', () => {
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

  it('GET trả status null khi chưa quyết định, không cache', async () => {
    const response = await send('GET', '/onboarding')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({ status: null })
  })

  it('PUT completed rồi GET trả completed', async () => {
    const put = await send('PUT', '/onboarding', { status: 'completed' })
    expect(put.status).toBe(200)
    expect(await put.json()).toEqual({ status: 'completed' })
    expect(await (await send('GET', '/onboarding')).json()).toEqual({ status: 'completed' })
  })

  it('PUT skipped ghi đè completed', async () => {
    await send('PUT', '/onboarding', { status: 'completed' })
    const put = await send('PUT', '/onboarding', { status: 'skipped' })
    expect(await put.json()).toEqual({ status: 'skipped' })
    expect(await (await send('GET', '/onboarding')).json()).toEqual({ status: 'skipped' })
  })

  it('PUT trạng thái không hợp lệ bị 400 và không lưu', async () => {
    for (const body of [{ status: 'done' }, { status: 1 }, { status: null }, {}]) {
      const bad = await send('PUT', '/onboarding', body)
      expect(bad.status).toBe(400)
      expect(await bad.json()).toEqual({ message: 'Trạng thái thiết lập không hợp lệ.' })
    }
    expect(await (await send('GET', '/onboarding')).json()).toEqual({ status: null })
  })
})
