// @vitest-environment node
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { defaultFeatureFlags, FeatureFlagService } from '../features/feature-flag-service.js'
import { MemoryFeatureFlagStore } from '../features/feature-flag-store.js'
import { createFeatureFlagAdminRouter } from '../features/router.js'
import { AdminService } from './admin-service.js'
import { PostgresAdminRepository } from './postgres-admin-repository.js'

const USER = '00000000-0000-4000-8000-000000000001'
const claims = (displayName: string, role: 'user' | 'admin' = 'user') => ({
  id: USER, email: 'user@example.com', displayName, createdAt: new Date().toISOString(), role, status: 'active' as const,
})

describe('PostgresAdminRepository.syncUser', () => {
  let test: TestDatabase
  let repository: PostgresAdminRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'user@example.com', 'Tên cũ')
    repository = new PostgresAdminRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('does not write a stale name from an old access token back over a rename', async () => {
    // The user renames themselves: Supabase updates auth.users and the trigger updates the profile.
    await test.db.query("update auth.users set raw_user_meta_data = '{\"display_name\":\"Tên mới\"}' where id = $1", [USER])
    // Requests still arrive with the token issued before the rename.
    const resolved = await repository.syncUser(claims('Tên cũ'), false)
    expect(resolved.displayName).toBe('Tên mới')
    const stored = await test.db.query<{ display_name: string }>('select display_name from profiles where id = $1', [USER])
    expect(stored.rows[0]?.display_name).toBe('Tên mới')
  })

  it('records activity at most once per window and promotes a trusted bootstrap admin', async () => {
    const first = await repository.syncUser(claims('Tên cũ'), false)
    expect(first.lastSeenAt).not.toBeNull()
    const again = await repository.syncUser(claims('Tên cũ'), false)
    expect(again.lastSeenAt).toBe(first.lastSeenAt)
    expect(again.role).toBe('user')
    const promoted = await repository.syncUser(claims('Tên cũ', 'admin'), true)
    expect(promoted.role).toBe('admin')
  })
})

describe('Deleted accounts with PostgreSQL', () => {
  const AGAIN = '00000000-0000-4000-8000-000000000002'
  const THIRD = '00000000-0000-4000-8000-000000000003'
  let test: TestDatabase
  let repository: PostgresAdminRepository
  let service: AdminService
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'khach.hang@gmail.com', 'Khách')
    repository = new PostgresAdminRepository(test.pool)
    service = new AdminService(repository, [], 0, 'test-secret')
  })
  afterEach(async () => { await test.close() })

  const account = (id: string, email: string) => ({ id, email, displayName: 'Khách', createdAt: new Date().toISOString(), role: 'user' as const, status: 'active' as const })
  const balance = async (id: string) => (await repository.getUser(id))?.creditBalance
  const recreate = async (id: string, email: string) => {
    await test.createUser(id, email, 'Khách')
    await Promise.all([1, 2, 3].map(() => service.resolveAuthenticatedUser(account(id, email))))
    return balance(id)
  }

  it('carries the left-over free credits to the next account with the same mailbox, once', async () => {
    await service.resolveAuthenticatedUser(account(USER, 'khach.hang@gmail.com'))
    await test.db.query('update profiles set credit_balance=2 where id=$1', [USER])
    await service.rememberDeletedAccount(account(USER, 'khach.hang@gmail.com'))
    const stored = (await test.db.query<{ email_hash: string; credits_left: number }>('select email_hash, credits_left from deleted_account_credits')).rows
    expect(stored).toEqual([{ email_hash: expect.stringMatching(/^[0-9a-f]{64}$/), credits_left: 2 }])
    await test.db.query('delete from auth.users where id=$1', [USER])

    expect(await recreate(AGAIN, 'KhachHang+moi@gmail.com')).toBe(2)
    expect((await test.db.query('select delta, balance_after, event_type from credit_ledger where user_id=$1', [AGAIN])).rows)
      .toEqual([{ delta: -3, balance_after: 2, event_type: 'account_recreated' }])
    expect(await recreate(THIRD, 'khachhang@gmail.com')).toBe(0)
  })

  it('does not count paid credits as left-over free credits', async () => {
    await test.db.query('update profiles set credit_balance=61 where id=$1', [USER])
    await test.db.query("insert into credit_ledger(user_id,delta,balance_after,event_type) values($1,-4,1,'generation_reserved'),($1,60,61,'subscription_granted')", [USER])
    await service.rememberDeletedAccount(account(USER, 'khach.hang@gmail.com'))
    expect((await test.db.query('select credits_left from deleted_account_credits')).rows).toEqual([{ credits_left: 1 }])
  })

  it('gives no new free credits to an address its account has moved away from', async () => {
    await service.rememberReleasedEmail(account(USER, 'khach.hang@gmail.com'))
    await test.db.query("update auth.users set email='moi@example.com' where id=$1", [USER])
    await service.rememberDeletedAccount(account(USER, 'moi@example.com'))
    await test.db.query('delete from auth.users where id=$1', [USER])
    expect(await recreate(AGAIN, 'khachhang@gmail.com')).toBe(0)
    expect(await recreate(THIRD, 'moi@example.com')).toBe(5)
  })

  it('keeps the credits of an account whose email change was never confirmed', async () => {
    await test.db.query('update profiles set credit_balance=3 where id=$1', [USER])
    await service.rememberReleasedEmail(account(USER, 'khach.hang@gmail.com'))
    await service.rememberDeletedAccount(account(USER, 'khach.hang@gmail.com'))
    await test.db.query('delete from auth.users where id=$1', [USER])
    expect(await recreate(AGAIN, 'khachhang@gmail.com')).toBe(3)
  })

  it('forgets deleted accounts after 12 months and leaves unrelated accounts alone', async () => {
    await test.db.query('update profiles set credit_balance=0 where id=$1', [USER])
    await service.rememberDeletedAccount(account(USER, 'khach.hang@gmail.com'))
    await test.db.query('delete from auth.users where id=$1', [USER])
    await test.db.query("update deleted_account_credits set deleted_at=now()-interval '13 months'")
    expect(await recreate(AGAIN, 'khachhang@gmail.com')).toBe(5)
    expect((await test.db.query('select 1 from deleted_account_credits')).rows).toEqual([])
    expect(await recreate(THIRD, 'nguoi.khac@example.com')).toBe(5)
  })

  it('queues images before the account goes, and those saved while it is being deleted', async () => {
    await repository.queueAccountImages(['known.webp'])
    await test.db.query("insert into person_images(user_id,image_key,width,height) values($1,'late.webp',10,10)", [USER])
    await test.db.query(`insert into person_image_history(user_id,image_key,width,height,results) values($1,'known.webp',10,10,'[{"imageKey":"result.webp"}]')`, [USER])
    await test.db.query('delete from auth.users where id=$1', [USER])
    const queued = (await test.db.query<{ image_key: string; later: boolean }>('select image_key, next_attempt_at > now() as later from storage_cleanup_queue order by image_key')).rows
    expect(queued).toEqual(['known.webp', 'late.webp', 'result.webp'].map(image_key => ({ image_key, later: true })))
  })
})

describe('AdminService with PostgreSQL: trusted KOC and audit', () => {
  const ADMIN = '00000000-0000-4000-8000-0000000000aa'
  let test: TestDatabase
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'user@example.com', 'KOC')
    await test.createUser(ADMIN, 'admin@example.com', 'Admin')
    await test.db.query("update profiles set role='koc' where id=$1", [USER])
    await test.db.query("update profiles set role='admin' where id=$1", [ADMIN])
  })
  afterEach(async () => { await test.close() })

  it('stores koc_trusted, audits the change and accepts every new audit action', async () => {
    const repository = new PostgresAdminRepository(test.pool)
    const service = new AdminService(repository, [], 0)
    const admin = await service.resolveAuthenticatedUser({ id: ADMIN, email: 'admin@example.com', displayName: 'Admin', createdAt: new Date().toISOString(), role: 'admin', status: 'active' })
    expect(await repository.getUser(USER)).toMatchObject({ kocTrusted: false })
    expect(await service.isKocTrusted(USER)).toBe(false)
    await expect(service.updateUser(admin, USER, { kocTrusted: true })).resolves.toMatchObject({ kocTrusted: true, role: 'koc' })
    expect(await service.isKocTrusted(USER)).toBe(true)
    expect((await repository.listUsers({ role: 'koc' }))[0]).toMatchObject({ id: USER, kocTrusted: true })
    // Đồng bộ phiên đăng nhập không làm mất cờ.
    expect(await repository.syncUser({ ...claims('KOC'), role: 'user' }, false)).toMatchObject({ kocTrusted: true })
    // Các trường khác đổi thì cờ giữ nguyên.
    expect(await repository.updateUser(USER, { status: 'active' })).toMatchObject({ kocTrusted: true })

    const actions = ['koc_post.approved', 'koc_post.rejected', 'koc_post.unpublished', 'koc_post.sample_passed', 'shop_product.approved', 'shop_product.rejected'] as const
    for (const action of actions) await service.recordAudit(admin, action, USER, { from: 'a', to: 'b' })
    const stored = (await test.db.query<{ action: string }>('select action from admin_audit_logs')).rows.map(row => row.action)
    expect(new Set(stored)).toEqual(new Set([...actions, 'user.koc_trust_changed']))
  })

  it('stores the audit entry of a feature flag change', async () => {
    const repository = new PostgresAdminRepository(test.pool)
    const service = new AdminService(repository, [], 0)
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = { id: ADMIN, email: 'admin@example.com', displayName: 'Admin', createdAt: '', role: 'admin', status: 'active' }; next() })
    app.use(createFeatureFlagAdminRouter(new FeatureFlagService(new MemoryFeatureFlagStore(), defaultFeatureFlags(false)), service))
    const server = app.listen(0)
    try {
      await new Promise<void>(resolve => server.once('listening', () => resolve()))
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/try_on`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: false }) })
      expect(response.status).toBe(200)
      expect((await repository.listAudit(10)).map(entry => [entry.action, entry.targetId, entry.details.flag])).toEqual([['feature_flag.changed', ADMIN, 'try_on']])
    } finally { await new Promise(resolve => server.close(resolve)) }
  })
})
