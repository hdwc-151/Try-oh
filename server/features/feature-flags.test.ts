// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { AdminService } from '../admin/admin-service.js'
import { defaultFeatureFlags, FeatureFlagService, requireFeature } from './feature-flag-service.js'
import { MemoryFeatureFlagStore, type FeatureFlagStore } from './feature-flag-store.js'
import { createFeatureConfigRouter, createFeatureFlagAdminRouter } from './router.js'

const person = (role: PublicUser['role']): PublicUser => ({ id: `${role}-1`, email: `${role}@example.com`, displayName: role, createdAt: new Date().toISOString(), role, status: 'active' })

describe('FeatureFlagService', () => {
  it('dùng mặc định khi chưa ai đổi, KOC theo FEATURE_KOC', async () => {
    const flags = new FeatureFlagService(new MemoryFeatureFlagStore(), defaultFeatureFlags(false))
    expect(await flags.isEnabled('koc')).toBe(false)
    expect(await flags.isEnabled('try_on')).toBe(true)
    expect(await flags.isEnabled('lookbook')).toBe(false)
    expect(await flags.isEnabled('follow')).toBe(false)
    expect(await flags.isEnabled('landing')).toBe(false)
  })

  it('admin đổi thì đọc ngay giá trị mới và trả giá trị trước đó', async () => {
    const flags = new FeatureFlagService(new MemoryFeatureFlagStore(), defaultFeatureFlags(false))
    expect(await flags.set('try_on', false, 'admin-1')).toEqual({ before: true, after: false })
    expect(await flags.isEnabled('try_on')).toBe(false)
    const view = (await flags.list()).find(item => item.key === 'try_on')!
    expect(view).toMatchObject({ enabled: false, defaultEnabled: true, updatedBy: 'admin-1' })
  })

  it('đệm trong ttl, hết hạn thì đọc lại (instance khác đổi cờ)', async () => {
    let now = 0
    const store = new MemoryFeatureFlagStore()
    const flags = new FeatureFlagService(store, defaultFeatureFlags(true), 10_000, () => now)
    expect(await flags.isEnabled('shop')).toBe(true)
    store.set('shop', false, 'admin-2')
    expect(await flags.isEnabled('shop')).toBe(true)
    now = 10_001
    expect(await flags.isEnabled('shop')).toBe(false)
  })

  it('CSDL lỗi thì giữ giá trị gần nhất, chưa có thì mặc định', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const broken: FeatureFlagStore = { list: () => { throw new Error('relation "feature_flags" does not exist') }, set: () => { throw new Error('x') } }
    const flags = new FeatureFlagService(broken, defaultFeatureFlags(false))
    expect(await flags.snapshot()).toEqual(defaultFeatureFlags(false))
    vi.restoreAllMocks()
  })
})

describe('feature routes', () => {
  const servers: Array<{ close(cb: () => void): void }> = []
  afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve())))) })

  const start = async (user: PublicUser, admin?: Pick<AdminService, 'recordAudit'>) => {
    const flags = new FeatureFlagService(new MemoryFeatureFlagStore(), defaultFeatureFlags(false))
    const app = express()
    app.use(express.json())
    app.use('/api/config', createFeatureConfigRouter(flags))
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api/admin/feature-flags', createFeatureFlagAdminRouter(flags, admin as AdminService | undefined))
    app.post('/api/try', requireFeature(flags, 'try_on'), (_request, response) => { response.json({ ok: true }) })
    app.use((error: { statusCode?: number; message: string }, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
      response.status(error.statusCode ?? 500).json({ message: error.message })
    })
    const server = app.listen(0)
    servers.push(server)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const put = (key: string, body: unknown) => fetch(`${base}/api/admin/feature-flags/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { base, put }
  }

  it('/api/config trả cờ hiện tại', async () => {
    const { base } = await start(person('user'))
    const body = await (await fetch(`${base}/api/config`)).json() as { features: Record<string, boolean> }
    expect(body.features).toMatchObject({ koc: false, try_on: true })
  })

  it('chỉ admin đổi được cờ; đổi thì ghi nhật ký và route bị chặn 503', async () => {
    const recordAudit = vi.fn(async () => undefined)
    const moderator = await start(person('moderator'), { recordAudit })
    expect((await moderator.put('try_on', { enabled: false })).status).toBe(403)

    const admin = await start(person('admin'), { recordAudit })
    expect((await admin.put('unknown', { enabled: false })).status).toBe(404)
    expect((await admin.put('try_on', { enabled: 'no' })).status).toBe(400)
    expect((await fetch(`${admin.base}/api/try`, { method: 'POST' })).status).toBe(200)
    expect((await admin.put('try_on', { enabled: false })).status).toBe(200)
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin' }), 'feature_flag.changed', 'admin-1', { flag: 'try_on', from: 'try_on: true', to: 'try_on: false' })
    const blocked = await fetch(`${admin.base}/api/try`, { method: 'POST' })
    expect(blocked.status).toBe(503)
    expect(await blocked.json()).toMatchObject({ code: 'feature_disabled', feature: 'try_on' })
  })
})
