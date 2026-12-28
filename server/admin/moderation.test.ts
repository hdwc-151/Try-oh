// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresSocialStore } from '../social/postgres-social-store.js'
import { AdminService } from './admin-service.js'
import { PostgresAdminRepository } from './postgres-admin-repository.js'

const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const MOD = '00000000-0000-4000-8000-0000000000bb'
const REPORTER = '00000000-0000-4000-8000-000000000001'
const TARGET = '00000000-0000-4000-8000-000000000002'
const actor = (id: string, role: 'admin' | 'moderator') => ({ id, email: `${role}@example.com`, displayName: role, createdAt: new Date().toISOString(), role, status: 'active' as const })

describe('Moderation', () => {
  let test: TestDatabase
  let social: PostgresSocialStore
  let admin: AdminService
  beforeEach(async () => {
    test = await createTestDatabase()
    for (const [id, email] of [[ADMIN, 'admin@example.com'], [MOD, 'mod@example.com'], [REPORTER, 'reporter@example.com'], [TARGET, 'target@example.com']]) await test.createUser(id!, email!)
    await test.db.query("update profiles set role='admin' where id=$1", [ADMIN])
    await test.db.query("update profiles set role='moderator' where id=$1", [MOD])
    social = new PostgresSocialStore(test.pool)
    admin = new AdminService(new PostgresAdminRepository(test.pool), [], 0)
    // Người báo cáo phải là bạn bè thì mới thấy bài (không còn quyền công khai); kết bạn trước khi đăng.
    const inviteCode = (await social.snapshot(TARGET)).me.inviteCode
    await social.act(REPORTER, 'request', { targetId: TARGET, inviteCode })
    const request = (await social.snapshot(TARGET)).incoming.find(row => row.from.id === REPORTER)!
    await social.act(TARGET, 'request-response', { id: request.id, decision: 'accept' })
    await social.act(TARGET, 'post-create', { imageUrls: ['/uploads/bad.webp'], caption: 'Spam', visibility: 'friends', groupIds: [] })
    await social.act(REPORTER, 'report', { targetId: TARGET, reason: 'Nội dung spam' })
  })
  afterEach(async () => { await social.close(); await test.close() })

  it('lets a moderator hide posts and resolve the report, with an audit trail', async () => {
    const [report] = await social.moderationReports()
    expect((await social.snapshot(REPORTER)).posts).toHaveLength(1)
    await admin.moderate(actor(MOD, 'moderator'), social, report!.id, { status: 'resolved', hidePosts: true })
    expect(await social.moderationReports()).toEqual([])
    expect((await social.snapshot(REPORTER)).posts).toHaveLength(0)
    expect(await social.canReadImage(REPORTER, 'bad.webp')).toBe(false)
    const audit = (await test.db.query<{ action: string }>('select action from admin_audit_logs order by created_at')).rows.map(row => row.action)
    expect(audit).toEqual(['user.posts_hidden', 'report.resolved'])
  })

  it('allows only admins to suspend the reported account', async () => {
    const [report] = await social.moderationReports()
    await expect(admin.moderate(actor(MOD, 'moderator'), social, report!.id, { suspend: true })).rejects.toMatchObject({ statusCode: 403 })
    await admin.moderate(actor(ADMIN, 'admin'), social, report!.id, { suspend: true })
    expect((await test.db.query<{ status: string }>('select status from profiles where id=$1', [TARGET])).rows[0]?.status).toBe('suspended')
    // Khoá từ báo cáo gỡ luôn nội dung: mở khoá sau này thì bài vẫn ẩn.
    expect((await test.db.query('select 1 from social_posts where owner_id=$1 and hidden_at is null', [TARGET])).rows).toEqual([])
    const audit = (await test.db.query<{ action: string }>('select action from admin_audit_logs')).rows.map(row => row.action)
    expect(new Set(audit)).toEqual(new Set(['user.status_changed', 'user.posts_hidden', 'report.resolved']))
  })

  it('dismisses a report without side effects', async () => {
    const [report] = await social.moderationReports()
    await admin.moderate(actor(MOD, 'moderator'), social, report!.id, { status: 'dismissed' })
    expect((await social.snapshot(REPORTER)).posts).toHaveLength(1)
    await expect(admin.moderate(actor(MOD, 'moderator'), social, report!.id, { status: 'dismissed' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('shows moderators the reported content, even when hidden or ended, but not to other users', async () => {
    const postId = (await social.snapshot(TARGET)).posts[0]!.id
    const pollId = '00000000-0000-4000-8000-0000000000c1'
    await test.db.query("insert into social_polls(id, owner_id, title, visibility, created_at, expires_at) values ($1, $2, 'Chọn giúp', 'friends', now() - interval '2 days', now() - interval '1 day')", [pollId, TARGET])
    await test.db.query("insert into social_poll_options(id, poll_id, image_url, position) values ('00000000-0000-4000-8000-0000000000d1', $1, '/uploads/a.webp', 0), ('00000000-0000-4000-8000-0000000000d2', $1, '/uploads/b.webp', 1)", [pollId])
    await test.db.query("update user_reports set reason = $1", [`[Bài đăng ${postId}] Spam hoặc quảng cáo`])
    await test.db.query("insert into user_reports(id, reporter_id, target_id, reason, created_at) values ('00000000-0000-4000-8000-0000000000e1', $1, $2, $3, now() + interval '1 second')", [MOD, TARGET, `[Bình chọn ${pollId}] Nội dung không phù hợp`])
    await test.db.query("insert into user_reports(id, reporter_id, target_id, reason, created_at) values ('00000000-0000-4000-8000-0000000000e2', $1, $2, $3, now() + interval '2 second')", [ADMIN, TARGET, '[Bình chọn 00000000-0000-4000-8000-0000000000ff] Spam'])
    await test.db.query('update social_posts set hidden_at = now() where id = $1', [postId])

    const reports = await social.moderationReports()
    expect(reports.map(report => report.content)).toEqual([
      { kind: 'poll', id: '00000000-0000-4000-8000-0000000000ff', state: 'missing' },
      expect.objectContaining({ kind: 'poll', id: pollId, state: 'ok', title: 'Chọn giúp', imageUrls: ['/uploads/a.webp', '/uploads/b.webp'], ended: true }),
      expect.objectContaining({ kind: 'post', id: postId, state: 'ok', caption: 'Spam', imageUrls: ['/uploads/bad.webp'], hidden: true }),
    ])
    expect(await social.isReportedImage('a.webp')).toBe(true)
    expect(await social.isReportedImage('bad.webp')).toBe(true)
    // Người dùng thường vẫn không xem được bài đã ẩn.
    expect(await social.canReadImage(REPORTER, 'bad.webp')).toBe(false)
    for (const report of reports) await admin.moderate(actor(MOD, 'moderator'), social, report.id, { status: 'dismissed' })
    expect(await social.isReportedImage('a.webp')).toBe(false)
  })

  it('flags a report whose post belongs to someone else', async () => {
    await social.act(REPORTER, 'post-create', { imageUrls: ['/uploads/mine.webp'], caption: 'Của tôi', visibility: 'friends', groupIds: [] })
    const own = (await social.snapshot(REPORTER)).posts.find(post => post.caption === 'Của tôi')!
    await test.db.query("update user_reports set reason = $1", [`[Bài đăng ${own.id}] Spam`])
    const [report] = await social.moderationReports()
    expect(report!.content).toEqual({ kind: 'post', id: own.id, state: 'mismatch' })
  })
})
