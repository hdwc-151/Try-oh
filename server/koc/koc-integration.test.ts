// @vitest-environment node
// End-to-end on PGlite with the real social store, product repository and admin service.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { AdminService } from '../admin/admin-service.js'
import { PostgresAdminRepository } from '../admin/postgres-admin-repository.js'
import { PostgresShopProductRepository } from '../shop/postgres-product-repository.js'
import { PostgresSocialStore } from '../social/postgres-social-store.js'
import { KocService } from './koc-service.js'
import { PostgresKocRepository } from './postgres-koc-repository.js'
import { FakeCleanup, makeUser } from './__tests__/doubles.js'

const KOC = makeUser('00000000-0000-4000-8000-0000000000c1', 'koc')
const ADMIN = makeUser('00000000-0000-4000-8000-0000000000c2', 'admin')
const VIEWER = makeUser('00000000-0000-4000-8000-0000000000c3', 'user')
const VIEWER_2 = makeUser('00000000-0000-4000-8000-0000000000c4', 'user')
const PRODUCT = '00000000-0000-4000-8000-0000000000d1'
const PRODUCT_IMAGE = '00000000-0000-4000-8000-0000000000d2'
const CHECKLIST = { color: true, style: true, material: true, brand: true }

describe('KOC review on PostgreSQL', () => {
  let test: TestDatabase
  let social: PostgresSocialStore
  let service: KocService
  let admin: AdminService

  beforeAll(async () => {
    test = await createTestDatabase()
    await test.createUser(KOC.id, KOC.email, 'Koc')
    await test.createUser(ADMIN.id, ADMIN.email, 'Admin')
    await test.createUser(VIEWER.id, VIEWER.email, 'Viewer')
    await test.createUser(VIEWER_2.id, VIEWER_2.email, 'Viewer Hai')
    await test.pool.query(`update profiles set role = 'koc' where id = $1`, [KOC.id])
    await test.pool.query(`update profiles set role = 'admin' where id = $1`, [ADMIN.id])
    await test.pool.query(`insert into shop_products(id, owner_id, title, affiliate_url, status) values ($1, $2, 'Áo Fitsy', 'https://s.shopee.vn/f', 'active')`, [PRODUCT, ADMIN.id])
    social = new PostgresSocialStore(test.pool)
    admin = new AdminService(new PostgresAdminRepository(test.pool), [], 0)
    service = new KocService(new PostgresKocRepository(test.pool), new PostgresShopProductRepository(test.pool), social, admin, new FakeCleanup())
  })
  afterAll(async () => { await test.close() })

  it('publishes an approved post to social, notifies the KOC and audits, then deletes it', async () => {
    const draft = await service.createDraft(KOC, ['/uploads/koc-a.webp'], {
      title: 'Đi làm', caption: 'Thanh lịch', rightsConfirmed: true, affiliateDisclosed: true,
      items: [{ label: 'Áo', productId: PRODUCT, matchLevel: 'similar' }],
    })
    expect(draft.items[0]?.product).toMatchObject({ id: PRODUCT, ownedByAdmin: true, status: 'active' })
    expect(await service.canReadImage(VIEWER, 'koc-a.webp')).toBe(false)
    expect(await social.canReadImage(VIEWER.id, 'koc-a.webp')).toBe(false)

    await service.submit(KOC, draft.id)
    const queue = await service.queue(ADMIN, 'pending')
    expect(queue[0]).toMatchObject({ id: draft.id, owner: { id: KOC.id, email: KOC.email, trusted: false } })

    const approved = await service.reviewPost(ADMIN, draft.id, { decision: 'approve', checklist: CHECKLIST })
    expect(approved.status).toBe('published')
    const row = await test.pool.query<{ visibility: string; caption: string }>('select visibility, caption from social_posts where id = $1', [draft.id])
    expect(row.rows).toEqual([{ visibility: 'public', caption: 'Đi làm\n\nThanh lịch' }])
    expect(await social.canReadImage(VIEWER.id, 'koc-a.webp')).toBe(true)
    const notices = await test.pool.query('select kind, target_id from social_notifications where user_id = $1', [KOC.id])
    expect(notices.rows).toEqual([{ kind: 'koc-post-approved', target_id: draft.id }])
    const audit = await test.pool.query('select action from admin_audit_logs')
    expect(audit.rows).toEqual([{ action: 'koc_post.approved' }])

    expect(await service.deleteFromSocial(KOC.id, draft.id)).toBe(true)
    expect((await test.pool.query('select 1 from social_posts where id = $1', [draft.id])).rows).toEqual([])
    expect((await test.pool.query('select 1 from koc_posts where id = $1', [draft.id])).rows).toEqual([])
  })

  it('auto-publishes for a trusted KOC', async () => {
    await test.pool.query('update profiles set koc_trusted = true where id = $1', [KOC.id])
    const draft = await service.createDraft(KOC, ['/uploads/koc-b.webp'], {
      title: 'Cuối tuần', rightsConfirmed: true, affiliateDisclosed: true, items: [{ label: 'Áo', productId: PRODUCT }],
    })
    const post = await service.submit(KOC, draft.id)
    expect(post).toMatchObject({ status: 'published', reviewMode: 'sampled' })
    expect((await test.pool.query('select 1 from social_posts where id = $1', [draft.id])).rows).toHaveLength(1)
  })
  it('runs the inspiration feed, saves, wishlist, reports with auto-hide and remix on PostgreSQL', async () => {
    await test.pool.query('update profiles set koc_trusted = true where id = $1', [KOC.id])
    await test.pool.query(
      `insert into shop_products(id, owner_id, title, affiliate_url, image_url, price_vnd, status)
       values ($1, $2, 'Quần Fitsy', 'https://s.shopee.vn/g', 'https://down-vn.img.susercontent.com/file/q', 259000, 'active')`,
      [PRODUCT_IMAGE, ADMIN.id])
    const feed = new KocService(new PostgresKocRepository(test.pool), new PostgresShopProductRepository(test.pool), social, admin, new FakeCleanup(),
      { reportHideThreshold: 2, random: () => 0.9 })
    const draft = await feed.createDraft(KOC, ['/uploads/koc-c.webp'], {
      title: 'Hẹn hò', rightsConfirmed: true, affiliateDisclosed: true, styleTags: ['nu-tinh'], occasionTags: ['hen-ho'],
      items: [{ label: 'Áo', productId: PRODUCT, category: 'tops' }, { label: 'Quần', productId: PRODUCT_IMAGE, matchLevel: 'similar', category: 'bottoms' }],
    })
    expect(await feed.submit(KOC, draft.id)).toMatchObject({ status: 'published' })

    const page = await feed.inspiration(VIEWER, { style: 'nu-tinh' })
    expect(page.items).toEqual([expect.objectContaining({ id: draft.id, itemCount: 2, hasCommission: true, owner: expect.objectContaining({ id: KOC.id }) })])
    expect((await feed.inspiration(VIEWER, { following: '1', style: 'nu-tinh' })).items).toEqual([])
    await test.pool.query('insert into creator_follows(follower_id, creator_id) values ($1, $2)', [VIEWER.id, KOC.id])
    expect((await feed.inspiration(VIEWER, { following: '1', style: 'nu-tinh' })).items.map(card => card.id)).toEqual([draft.id])

    await feed.savePost(VIEWER, draft.id)
    await feed.addToWishlist(VIEWER, { productId: PRODUCT_IMAGE, sourcePostId: draft.id })
    expect((await feed.inspiration(VIEWER, { saved: '1' })).items.map(card => [card.id, card.saved])).toEqual([[draft.id, true]])
    expect(await feed.wishlist(VIEWER)).toEqual([expect.objectContaining({ productId: PRODUCT_IMAGE, available: true, sourcePostId: draft.id, priceVnd: 259000 })])
    const detail = await feed.feedPost(VIEWER, draft.id)
    expect(detail.items.map(item => [item.category, item.product?.wishlisted])).toEqual([['tops', false], ['bottoms', true]])

    // Remix: the item with a shop image resolves; the one without an image does not.
    expect(await feed.resolveRemixItems([{ postId: draft.id, position: 1 }], VIEWER.id)).toEqual([expect.objectContaining({
      productId: PRODUCT_IMAGE, kocOwnerId: KOC.id, imageUrl: 'https://down-vn.img.susercontent.com/file/q', category: 'bottoms',
    })])
    await expect(feed.resolveRemixItems([{ postId: draft.id, position: 0 }], VIEWER.id)).rejects.toThrow()

    // A block (either direction) hides the post; posts hidden by admins on social are hidden too.
    await test.pool.query('insert into user_blocks(blocker_id, blocked_id) values ($1, $2)', [KOC.id, VIEWER.id])
    expect((await feed.inspiration(VIEWER, {})).items).toEqual([])
    await expect(feed.feedPost(VIEWER, draft.id)).rejects.toThrow('Bài không còn hiển thị.')
    await test.pool.query('delete from user_blocks')
    await test.pool.query('update social_posts set hidden_at = now() where id = $1', [draft.id])
    expect((await feed.inspiration(VIEWER_2, { style: 'nu-tinh' })).items).toEqual([])
    await test.pool.query('update social_posts set hidden_at = null where id = $1', [draft.id])

    // Two distinct reporters hide the post and send it back to review.
    expect(await feed.reportItem(VIEWER, draft.id, '0', { reason: 'wrong-color', note: 'Màu khác' })).toEqual({ reported: true, hidden: false })
    await expect(feed.reportItem(VIEWER, draft.id, '0', { reason: 'other' })).rejects.toThrow('Bạn đã báo món này rồi.')
    expect(await feed.reportItem(VIEWER_2, draft.id, '1', { reason: 'wrong-brand' })).toEqual({ reported: true, hidden: true })
    const hidden = await test.pool.query<{ status: string; review_mode: string; report_hidden_at: Date | null }>(
      'select status, review_mode, report_hidden_at from koc_posts where id = $1', [draft.id])
    expect(hidden.rows[0]).toMatchObject({ status: 'pending', review_mode: 'full' })
    expect(hidden.rows[0]!.report_hidden_at).not.toBeNull()
    expect((await test.pool.query('select 1 from social_posts where id = $1', [draft.id])).rows).toEqual([])
    const notice = await test.pool.query('select actor_id, kind from social_notifications where user_id = $1 and target_id = $2', [KOC.id, draft.id])
    expect(notice.rows).toEqual([{ actor_id: KOC.id, kind: 'koc-post-report-hidden' }])

    const [queued] = await feed.queue(ADMIN, 'pending')
    expect(queued).toMatchObject({ id: draft.id, reportHidden: true })
    expect(queued!.reports.map(report => [report.position, report.count, report.reasons])).toEqual([[0, 1, { 'wrong-color': 1 }], [1, 1, { 'wrong-brand': 1 }]])
    expect(JSON.stringify(queued)).not.toContain(VIEWER.id)

    expect(await feed.reviewPost(ADMIN, draft.id, { decision: 'approve', checklist: CHECKLIST })).toMatchObject({ status: 'published' })
    expect((await test.pool.query('select report_hidden_at from koc_posts where id = $1', [draft.id])).rows).toEqual([{ report_hidden_at: null }])
    expect((await test.pool.query(`select count(*)::int as n from koc_item_reports where post_id = $1 and status = 'open'`, [draft.id])).rows).toEqual([{ n: 0 }])
    expect((await test.pool.query('select 1 from social_posts where id = $1', [draft.id])).rows).toHaveLength(1)

    // Deleting the account cascades its saves, wishlist rows and reports.
    await test.pool.query('delete from auth.users where id = $1', [VIEWER.id])
    for (const table of ['koc_post_saves', 'wishlist_products']) {
      expect((await test.pool.query(`select count(*)::int as n from ${table} where user_id = $1`, [VIEWER.id])).rows).toEqual([{ n: 0 }])
    }
    expect((await test.pool.query('select count(*)::int as n from koc_item_reports where reporter_id = $1', [VIEWER.id])).rows).toEqual([{ n: 0 }])
  })
})
