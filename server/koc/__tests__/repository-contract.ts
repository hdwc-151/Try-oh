// Shared behaviour checks for every KocRepository implementation (PostgreSQL and SQLite).
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { KocFeedFilter, KocPostRecord, KocRepository } from '../koc-repository.js'

export const KOC_ID = '00000000-0000-4000-8000-0000000000a1'
export const OTHER_ID = '00000000-0000-4000-8000-0000000000a2'
export const REVIEWER_ID = '00000000-0000-4000-8000-0000000000a3'
export const PRODUCT_A = '00000000-0000-4000-8000-0000000000b1'
export const PRODUCT_B = '00000000-0000-4000-8000-0000000000b2'

export type ContractFixture = {
  repository: KocRepository
  /** Marks the account as a trusted KOC in the backing users/profiles table. */
  trust(userId: string): Promise<void>
  /** Inserts a published post and (PostgreSQL) its social_posts row, which the feed JOINs. */
  publish(post: KocPostRecord): Promise<KocPostRecord>
  /** Records a follow / block in the backing social tables (no-op where relations come from the caller). */
  follow(followerId: string, creatorId: string): Promise<void>
  block(blockerId: string, blockedId: string): Promise<void>
  /** Hides the post on social (social_posts.hidden_at); null when the backend cannot see that (SQLite). */
  hideOnSocial: ((postId: string) => Promise<void>) | null
  /** Deletes the account the way production does (PostgreSQL: auth.users cascade; others: deleteUserData). */
  deleteAccount(userId: string): Promise<void>
  close(): Promise<void>
}

let sequence = 0
const postId = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`

export const record = (overrides: Partial<KocPostRecord> = {}): KocPostRecord => ({
  id: postId(),
  ownerId: KOC_ID,
  title: 'Outfit',
  caption: 'Mô tả',
  imageUrls: ['/uploads/one.webp', '/uploads/two%20x.webp'],
  styleTags: ['toi-gian'],
  occasionTags: ['di-lam', 'di-choi'],
  status: 'draft',
  reviewMode: null,
  sampled: false,
  sampleCheckedAt: null,
  rightsConfirmed: false,
  affiliateDisclosed: false,
  scheduledAt: null,
  submittedAt: null,
  publishedAt: null,
  reviewedBy: null,
  reviewedAt: null,
  rejectionReason: null,
  reportHiddenAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  items: [
    { position: 0, imageIndex: 0, label: 'Áo', productId: PRODUCT_A, matchLevel: 'exact', category: 'tops' },
    { position: 1, imageIndex: 1, label: 'Quần', productId: null, matchLevel: 'similar', category: null },
  ],
  ...overrides,
})

/** A published post (feed-ready) with the given publish time. */
export const publishedRecord = (publishedAt: string, overrides: Partial<KocPostRecord> = {}): KocPostRecord => record({
  status: 'published', reviewMode: 'full', rightsConfirmed: true, affiliateDisclosed: true,
  submittedAt: publishedAt, publishedAt, ...overrides,
})

const feedFilter = (overrides: Partial<KocFeedFilter> = {}): KocFeedFilter => ({
  viewerId: REVIEWER_ID, before: null, styleTags: [], occasionTags: [], followingOnly: false, savedOnly: false, limit: 10, relations: null,
  ...overrides,
})

export function describeKocRepositoryContract(create: () => Promise<ContractFixture>) {
  let fixture: ContractFixture
  let repository: KocRepository

  beforeEach(async () => {
    fixture = await create()
    repository = fixture.repository
  })
  afterEach(async () => {
    await repository.close()
    await fixture.close()
  })

  it('round-trips a post with its items', async () => {
    const draft = record()
    expect(await repository.insert(draft)).toEqual(draft)
    expect(await repository.get(draft.id)).toEqual(draft)
    expect(await repository.get('00000000-0000-4000-8000-ffffffffffff')).toBeNull()
  })

  it('lists own posts newest update first', async () => {
    const older = await repository.insert(record({ updatedAt: '2026-12-01T00:00:00.000Z' }))
    const newer = await repository.insert(record({ updatedAt: '2026-12-02T00:00:00.000Z' }))
    await repository.insert(record({ ownerId: OTHER_ID }))
    expect((await repository.listByOwner(KOC_ID, 10)).map(post => post.id)).toEqual([newer.id, older.id])
  })

  it('updates only from an expected status and replaces items when given', async () => {
    const draft = await repository.insert(record())
    expect(await repository.update(draft.id, ['pending'], { title: 'Không đổi' })).toBeNull()
    const updated = await repository.update(draft.id, ['draft', 'rejected'], {
      status: 'pending',
      title: 'Mới',
      styleTags: [],
      sampled: true,
      rightsConfirmed: true,
      submittedAt: '2026-12-03T00:00:00.000Z',
      reviewedBy: REVIEWER_ID,
      updatedAt: '2026-12-03T00:00:00.000Z',
      reportHiddenAt: '2026-12-03T00:00:00.000Z',
      items: [{ position: 0, imageIndex: 1, label: 'Giày', productId: PRODUCT_B, matchLevel: 'similar', category: 'shoes' }],
    })
    expect(updated).toMatchObject({
      status: 'pending', title: 'Mới', styleTags: [], sampled: true, rightsConfirmed: true, caption: 'Mô tả',
      submittedAt: '2026-12-03T00:00:00.000Z', reviewedBy: REVIEWER_ID, reportHiddenAt: '2026-12-03T00:00:00.000Z',
      items: [{ position: 0, imageIndex: 1, label: 'Giày', productId: PRODUCT_B, matchLevel: 'similar', category: 'shoes' }],
    })
    // Without `items` the existing items stay; null clears a column.
    const kept = await repository.update(draft.id, ['pending'], { reviewedBy: null, submittedAt: null, reportHiddenAt: null })
    expect(kept).toMatchObject({ reviewedBy: null, submittedAt: null, reportHiddenAt: null, items: [{ label: 'Giày', category: 'shoes' }] })
    expect(await repository.update('00000000-0000-4000-8000-ffffffffffff', ['draft'], { title: 'x' })).toBeNull()
  })

  it('builds the pending, sampled and due queues', async () => {
    const pendingLate = await repository.insert(record({ status: 'pending', submittedAt: '2026-12-03T00:00:00.000Z' }))
    const pendingEarly = await repository.insert(record({ status: 'pending', submittedAt: '2026-12-02T00:00:00.000Z' }))
    const sampled = await repository.insert(record({ status: 'published', reviewMode: 'sampled', sampled: true, submittedAt: '2026-12-02T00:00:00.000Z' }))
    const sampledScheduled = await repository.insert(record({
      status: 'scheduled', reviewMode: 'sampled', sampled: true, submittedAt: '2026-12-03T00:00:00.000Z', scheduledAt: '2026-12-10T00:00:00.000Z',
    }))
    await repository.insert(record({ status: 'published', reviewMode: 'sampled', sampled: true, sampleCheckedAt: '2026-12-04T00:00:00.000Z' }))
    await repository.insert(record({ status: 'published', reviewMode: 'sampled', sampled: false }))
    const due = await repository.insert(record({ status: 'scheduled', scheduledAt: '2026-12-05T00:00:00.000Z' }))

    expect((await repository.listPending(10)).map(post => post.id)).toEqual([pendingEarly.id, pendingLate.id])
    expect((await repository.listSampleQueue(10)).map(post => post.id)).toEqual([sampled.id, sampledScheduled.id])
    expect((await repository.listDue('2026-12-06T00:00:00.000Z', 10)).map(post => post.id)).toEqual([due.id])
    expect((await repository.listDue('2026-12-11T00:00:00.000Z', 10)).map(post => post.id)).toEqual([due.id, sampledScheduled.id])
  })

  it('lists only published posts by id, with their items', async () => {
    const published = await repository.insert(record({ status: 'published', publishedAt: '2026-12-02T00:00:00.000Z', affiliateDisclosed: true }))
    const scheduled = await repository.insert(record({ status: 'scheduled', scheduledAt: '2026-12-10T00:00:00.000Z' }))
    const draft = await repository.insert(record())

    const found = await repository.listPublishedByIds([published.id, scheduled.id, draft.id, '00000000-0000-4000-8000-ffffffffffff'])
    expect(found.map(post => post.id)).toEqual([published.id])
    expect(found[0]).toMatchObject({ affiliateDisclosed: true, items: published.items })
    expect(await repository.listPublishedByIds([])).toEqual([])
  })

  it('finds image owners, lists image URLs and deletes posts', async () => {
    const mine = await repository.insert(record())
    await repository.insert(record({ ownerId: OTHER_ID, imageUrls: ['/uploads/other.webp'] }))
    expect(await repository.imageOwners(['/uploads/two%20x.webp'])).toEqual([KOC_ID])
    expect(await repository.imageOwners(['/uploads/missing.webp'])).toEqual([])
    expect((await repository.listUserImageUrls(KOC_ID)).sort()).toEqual(['/uploads/one.webp', '/uploads/two%20x.webp'])
    expect(await repository.delete(mine.id)).toBe(true)
    expect(await repository.delete(mine.id)).toBe(false)
    await repository.deleteUserData(OTHER_ID)
    expect(await repository.imageOwners(['/uploads/other.webp'])).toEqual([])
  })

  it('reads owner names, emails and the trusted flag', async () => {
    await fixture.trust(KOC_ID)
    const info = await repository.ownerInfo([KOC_ID, OTHER_ID, KOC_ID])
    expect(info[KOC_ID]).toMatchObject({ email: 'koc@example.com', trusted: true })
    expect(info[OTHER_ID]).toMatchObject({ email: 'other@example.com', trusted: false })
    expect(await repository.ownerInfo([])).toEqual({})
  })
  it('lists the inspiration feed newest first with cursor, tag, following and saved filters', async () => {
    const a = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z', { styleTags: ['toi-gian'], occasionTags: ['di-lam'] }))
    const b = await fixture.publish(publishedRecord('2026-12-04T00:00:00.000Z', { ownerId: OTHER_ID, styleTags: ['vintage'], occasionTags: ['hen-ho'] }))
    // Same publish time as b: the higher id comes first.
    const c = await fixture.publish(publishedRecord('2026-12-04T00:00:00.000Z', { styleTags: ['vintage'], occasionTags: [] }))
    await repository.insert(record({ status: 'pending', submittedAt: '2026-12-05T00:00:00.000Z' }))
    await repository.insert(record({ status: 'scheduled', scheduledAt: '2026-12-09T00:00:00.000Z' }))
    const ids = async (overrides: Partial<KocFeedFilter> = {}) => (await repository.listPublished(feedFilter(overrides))).map(post => post.id)

    expect(await ids()).toEqual([c.id, b.id, a.id])
    const [first] = await repository.listPublished(feedFilter({ limit: 1 }))
    expect(first).toMatchObject({ id: c.id, status: 'published', items: c.items })
    expect(await ids({ before: { publishedAt: c.publishedAt!, id: c.id } })).toEqual([b.id, a.id])
    expect(await ids({ before: { publishedAt: b.publishedAt!, id: b.id }, limit: 5 })).toEqual([a.id])
    expect(await ids({ styleTags: ['vintage'] })).toEqual([c.id, b.id])
    expect(await ids({ styleTags: ['vintage', 'toi-gian'] })).toEqual([c.id, b.id, a.id])
    expect(await ids({ occasionTags: ['di-lam'] })).toEqual([a.id])
    expect(await ids({ styleTags: ['vintage'], occasionTags: ['di-lam'] })).toEqual([])

    await fixture.follow(REVIEWER_ID, OTHER_ID)
    expect(await ids({ followingOnly: true, relations: { followingIds: [OTHER_ID], blockedIds: [] } })).toEqual([b.id])
    await repository.savePost(REVIEWER_ID, a.id, '2026-12-05T00:00:00.000Z')
    expect(await ids({ savedOnly: true })).toEqual([a.id])
  })

  it('hides posts across blocks in both directions and posts hidden on social', async () => {
    const mine = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    const other = await fixture.publish(publishedRecord('2026-12-04T00:00:00.000Z', { ownerId: OTHER_ID }))
    // KOC blocked the viewer (reverse direction) and the viewer blocked OTHER (forward direction).
    await fixture.block(KOC_ID, REVIEWER_ID)
    await fixture.block(REVIEWER_ID, OTHER_ID)
    const viewer = { followingIds: [], blockedIds: [KOC_ID, OTHER_ID] }
    expect(await repository.listPublished(feedFilter({ relations: viewer }))).toEqual([])
    expect(await repository.getPublishedForViewer(mine.id, REVIEWER_ID, viewer)).toBeNull()
    expect(await repository.getPublishedForViewer(other.id, REVIEWER_ID, viewer)).toBeNull()
    // The KOC still sees their own post, and OTHER's post (no block between them).
    const koc = { followingIds: [], blockedIds: [REVIEWER_ID] }
    expect((await repository.listPublished(feedFilter({ viewerId: KOC_ID, relations: koc }))).map(post => post.id)).toEqual([other.id, mine.id])
    expect(await repository.getPublishedForViewer(mine.id, KOC_ID, koc)).toMatchObject({ id: mine.id })

    const draft = await repository.insert(record())
    expect(await repository.getPublishedForViewer(draft.id, KOC_ID, koc)).toBeNull()
    if (fixture.hideOnSocial) {
      await fixture.hideOnSocial(other.id)
      expect((await repository.listPublished(feedFilter({ viewerId: KOC_ID, relations: koc }))).map(post => post.id)).toEqual([mine.id])
      expect(await repository.getPublishedForViewer(other.id, KOC_ID, koc)).toBeNull()
    }
  })

  it('saves and unsaves posts idempotently', async () => {
    const post = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    const other = await fixture.publish(publishedRecord('2026-12-04T00:00:00.000Z'))
    await repository.savePost(REVIEWER_ID, post.id, '2026-12-05T00:00:00.000Z')
    await repository.savePost(REVIEWER_ID, post.id, '2026-12-06T00:00:00.000Z')
    expect(await repository.savedPostIds(REVIEWER_ID, [post.id, other.id, post.id])).toEqual([post.id])
    expect(await repository.savedPostIds(OTHER_ID, [post.id])).toEqual([])
    expect(await repository.savedPostIds(REVIEWER_ID, [])).toEqual([])
    expect(await repository.unsavePost(REVIEWER_ID, post.id)).toBe(true)
    expect(await repository.unsavePost(REVIEWER_ID, post.id)).toBe(false)
    // Deleting the post removes its saves.
    await repository.savePost(REVIEWER_ID, other.id, '2026-12-05T00:00:00.000Z')
    await repository.delete(other.id)
    expect(await repository.savedPostIds(REVIEWER_ID, [other.id])).toEqual([])
  })

  it('keeps a wishlist newest first, keeping the first add time and the source post', async () => {
    const source = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    await repository.addWishlist({ userId: REVIEWER_ID, productId: PRODUCT_A, sourcePostId: source.id, createdAt: '2026-12-04T00:00:00.000Z' })
    await repository.addWishlist({ userId: REVIEWER_ID, productId: PRODUCT_B, sourcePostId: null, createdAt: '2026-12-05T00:00:00.000Z' })
    // Re-adding without a source keeps the original time and source.
    await repository.addWishlist({ userId: REVIEWER_ID, productId: PRODUCT_A, sourcePostId: null, createdAt: '2026-12-06T00:00:00.000Z' })
    expect(await repository.listWishlist(REVIEWER_ID, 10)).toEqual([
      { userId: REVIEWER_ID, productId: PRODUCT_B, sourcePostId: null, createdAt: '2026-12-05T00:00:00.000Z' },
      { userId: REVIEWER_ID, productId: PRODUCT_A, sourcePostId: source.id, createdAt: '2026-12-04T00:00:00.000Z' },
    ])
    expect(await repository.listWishlist(REVIEWER_ID, 1)).toHaveLength(1)
    expect(await repository.wishlistedProductIds(REVIEWER_ID, [PRODUCT_A])).toEqual([PRODUCT_A])
    expect(await repository.wishlistedProductIds(OTHER_ID, [PRODUCT_A, PRODUCT_B])).toEqual([])
    expect(await repository.wishlistedProductIds(REVIEWER_ID, [])).toEqual([])

    // Deleting the source post keeps the wishlist row without a source.
    await repository.delete(source.id)
    expect((await repository.listWishlist(REVIEWER_ID, 10)).find(row => row.productId === PRODUCT_A)?.sourcePostId).toBeNull()
    expect(await repository.removeWishlist(REVIEWER_ID, PRODUCT_A)).toBe(true)
    expect(await repository.removeWishlist(REVIEWER_ID, PRODUCT_A)).toBe(false)
    expect((await repository.listWishlist(REVIEWER_ID, 10)).map(row => row.productId)).toEqual([PRODUCT_B])
  })

  it('records item reports once per person and item, counts distinct reporters and resolves them', async () => {
    const post = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    const other = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    let n = 0
    const report = (reporterId: string, position: number, postId = post.id) => ({
      id: `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`, postId, position, productId: position === 0 ? PRODUCT_A : null,
      reporterId, reason: 'wrong-color' as const, note: position === 0 ? 'Màu đậm hơn ảnh' : null, status: 'open' as const,
      createdAt: `2026-12-04T00:00:0${n}.000Z`,
    })
    expect(await repository.insertReport(report(OTHER_ID, 0))).toBe(true)
    expect(await repository.insertReport(report(OTHER_ID, 0))).toBe(false)
    expect(await repository.insertReport(report(OTHER_ID, 1))).toBe(true)
    expect(await repository.countOpenReporters(post.id)).toBe(1)
    expect(await repository.insertReport(report(REVIEWER_ID, 0))).toBe(true)
    expect(await repository.insertReport(report(REVIEWER_ID, 0, other.id))).toBe(true)
    expect(await repository.countOpenReporters(post.id)).toBe(2)

    const open = await repository.listOpenReports([post.id])
    expect(open.map(row => [row.reporterId, row.position, row.reason, row.note, row.productId])).toEqual([
      [OTHER_ID, 0, 'wrong-color', 'Màu đậm hơn ảnh', PRODUCT_A],
      [OTHER_ID, 1, 'wrong-color', null, null],
      [REVIEWER_ID, 0, 'wrong-color', 'Màu đậm hơn ảnh', PRODUCT_A],
    ])
    expect(await repository.listOpenReports([])).toEqual([])
    expect(await repository.reportedPositions(OTHER_ID, post.id)).toEqual([0, 1])
    expect(await repository.reportedPositions(KOC_ID, post.id)).toEqual([])

    // A cutoff only closes reports filed up to that moment (re-approval must not swallow newer ones).
    expect(await repository.resolveReports(post.id, '2026-12-04T00:00:03.000Z')).toBe(2)
    expect(await repository.countOpenReporters(post.id)).toBe(1)
    expect(await repository.resolveReports(post.id)).toBe(1)
    expect(await repository.resolveReports(post.id)).toBe(0)
    expect(await repository.countOpenReporters(post.id)).toBe(0)
    expect(await repository.listOpenReports([post.id, other.id])).toHaveLength(1)
    // Resolved reports still count as "already reported" and block a repeat.
    expect(await repository.reportedPositions(OTHER_ID, post.id)).toEqual([0, 1])
    expect(await repository.insertReport(report(OTHER_ID, 0))).toBe(false)
    // Reports go with their post.
    await repository.delete(other.id)
    expect(await repository.reportedPositions(REVIEWER_ID, other.id)).toEqual([])
  })

  it('removes saves, wishlist rows and reports of a deleted account', async () => {
    const post = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    await repository.savePost(REVIEWER_ID, post.id, '2026-12-04T00:00:00.000Z')
    await repository.savePost(OTHER_ID, post.id, '2026-12-04T00:00:00.000Z')
    await repository.addWishlist({ userId: REVIEWER_ID, productId: PRODUCT_A, sourcePostId: post.id, createdAt: '2026-12-04T00:00:00.000Z' })
    await repository.insertReport({
      id: '00000000-0000-4000-9000-0000000000f1', postId: post.id, position: 0, productId: PRODUCT_A, reporterId: REVIEWER_ID,
      reason: 'other', note: null, status: 'open', createdAt: '2026-12-04T00:00:00.000Z',
    })
    await fixture.deleteAccount(REVIEWER_ID)
    expect(await repository.savedPostIds(REVIEWER_ID, [post.id])).toEqual([])
    expect(await repository.savedPostIds(OTHER_ID, [post.id])).toEqual([post.id])
    expect(await repository.listWishlist(REVIEWER_ID, 10)).toEqual([])
    expect(await repository.countOpenReporters(post.id)).toBe(0)
    expect(await repository.reportedPositions(REVIEWER_ID, post.id)).toEqual([])
    expect(await repository.get(post.id)).toMatchObject({ id: post.id })
  })

  it('records events once per dedupe key, counts them by post, item, kind and day, and drops them with the post', async () => {
    const post = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    const other = await fixture.publish(publishedRecord('2026-12-03T00:00:00.000Z'))
    const event = (overrides: Partial<Parameters<KocRepository['recordEvent']>[0]> = {}) => ({
      postId: post.id, ownerId: KOC_ID, position: null, userId: REVIEWER_ID, kind: 'view' as const, day: '2026-12-04',
      dedupeKey: null, createdAt: '2026-12-04T01:00:00.000Z', ...overrides,
    })
    expect(await repository.recordEvent(event({ dedupeKey: 'k1' }))).toBe(true)
    expect(await repository.recordEvent(event({ dedupeKey: 'k1' }))).toBe(false)
    expect(await repository.recordEvent(event({ dedupeKey: 'k2', day: '2026-12-05' }))).toBe(true)
    expect(await repository.recordEvent(event({ kind: 'click', position: 0, userId: null }))).toBe(true)
    expect(await repository.recordEvent(event({ kind: 'click', position: 0, userId: null }))).toBe(true)
    expect(await repository.recordEvent(event({ postId: other.id, kind: 'item_save', position: 1, dedupeKey: 'k3' }))).toBe(true)
    expect(await repository.recordEvent(event({ postId: '00000000-0000-4000-8000-00000000ffff', dedupeKey: 'k4' }))).toBe(false)

    const sort = (rows: Awaited<ReturnType<KocRepository['eventCounts']>>) =>
      [...rows].sort((a, b) => `${a.postId}${a.kind}${a.day}`.localeCompare(`${b.postId}${b.kind}${b.day}`))
    expect(sort(await repository.eventCounts({ ownerId: KOC_ID, sinceDay: null }))).toEqual(sort([
      { postId: post.id, position: null, kind: 'view', day: '2026-12-04', count: 1 },
      { postId: post.id, position: null, kind: 'view', day: '2026-12-05', count: 1 },
      { postId: post.id, position: 0, kind: 'click', day: '2026-12-04', count: 2 },
      { postId: other.id, position: 1, kind: 'item_save', day: '2026-12-04', count: 1 },
    ]))
    expect(await repository.eventCounts({ ownerId: KOC_ID, postId: post.id, sinceDay: '2026-12-05' }))
      .toEqual([{ postId: post.id, position: null, kind: 'view', day: '2026-12-05', count: 1 }])
    expect(await repository.eventCounts({ ownerId: OTHER_ID, sinceDay: null })).toEqual([])

    await repository.delete(post.id)
    expect(await repository.eventCounts({ ownerId: KOC_ID, sinceDay: null }))
      .toEqual([{ postId: other.id, position: 1, kind: 'item_save', day: '2026-12-04', count: 1 }])
  })
}
