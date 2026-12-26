// @vitest-environment node
// Step 3: "Cảm hứng" feed, saves, wishlist, item reports with auto-hide, and remix item resolution.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import { decodeFeedCursor, encodeFeedCursor } from './koc-input.js'
import { MemoryKocRepository } from './koc-repository.js'
import { KocService, parseReportHideThreshold, type KocServiceOptions } from './koc-service.js'
import type { KocPost, KocPostInput } from './types.js'
import { FakeAdmin, FakeCleanup, FakeProducts, FakeSocial, makeUser } from './__tests__/doubles.js'

const KOC = makeUser('11111111-1111-4111-8111-111111111111', 'koc')
const OTHER_KOC = makeUser('22222222-2222-4222-8222-222222222222', 'koc')
const ADMIN = makeUser('33333333-3333-4333-8333-333333333333', 'admin')
const VIEWER = makeUser('55555555-5555-4555-8555-555555555555', 'user')
const VIEWER_2 = makeUser('66666666-6666-4666-8666-666666666666', 'user')
const VIEWER_3 = makeUser('77777777-7777-4777-8777-777777777777', 'user')
const CHECKLIST = { color: true, style: true, material: true, brand: true }
const IMAGES = ['/uploads/a.webp', '/uploads/b.webp']
const MISSING = '00000000-0000-4000-8000-00000000ffff'

const expectStatus = async (promise: Promise<unknown>, status: number, message?: string) => {
  const error = await promise.then(() => null, (caught: unknown) => caught)
  expect(error).toBeInstanceOf(AuthError)
  expect((error as AuthError).statusCode).toBe(status)
  if (message) expect((error as AuthError).publicMessage).toBe(message)
}

describe('KocService feed (step 3)', () => {
  let now: Date
  let repository: MemoryKocRepository
  let products: FakeProducts
  let social: FakeSocial
  let admin: FakeAdmin
  let service: KocService
  const envThreshold = process.env.KOC_REPORT_HIDE_THRESHOLD

  const build = (options: KocServiceOptions = {}) =>
    new KocService(repository, products, social, admin, new FakeCleanup(), { random: () => 0.9, now: () => now, ...options })

  beforeEach(() => {
    delete process.env.KOC_REPORT_HIDE_THRESHOLD
    now = new Date('2026-12-06T10:00:00.000Z')
    repository = new MemoryKocRepository()
    repository.owners.set(KOC.id, { name: 'Koc Một', email: KOC.email, trusted: true })
    repository.owners.set(OTHER_KOC.id, { name: 'Koc Hai', email: OTHER_KOC.email, trusted: true })
    products = new FakeProducts()
    products.roles[ADMIN.id] = 'admin'
    social = new FakeSocial()
    social.people[KOC.id] = { id: KOC.id, name: 'Koc Một', username: 'kocmot', avatar: '/uploads/koc.webp', koc: true }
    admin = new FakeAdmin()
    admin.trusted.add(KOC.id)
    admin.trusted.add(OTHER_KOC.id)
    service = build()
  })

  afterEach(() => {
    if (envThreshold === undefined) delete process.env.KOC_REPORT_HIDE_THRESHOLD
    else process.env.KOC_REPORT_HIDE_THRESHOLD = envThreshold
  })

  const input = (productIds: Array<string | null>, overrides: Partial<KocPostInput> = {}): KocPostInput => ({
    title: 'Outfit đi làm',
    caption: 'Áo sơ mi trắng với quần âu.',
    styleTags: ['cong-so'],
    occasionTags: ['di-lam'],
    scheduledAt: null,
    rightsConfirmed: true,
    affiliateDisclosed: true,
    items: productIds.map((productId, index) => ({
      imageIndex: index % 2, label: `Món ${index + 1}`, productId, matchLevel: index ? 'similar' as const : 'exact' as const,
      category: index ? 'bottoms' as const : 'tops' as const,
    })),
    ...overrides,
  })

  /** A trusted KOC publishes a post right away (sampling off with random 0.9). */
  const publish = async (owner = KOC, overrides: Partial<KocPostInput> = {}): Promise<KocPost> => {
    const own = products.add(owner.id, 'active')
    const fitsy = products.add(ADMIN.id, 'active', 'Quần âu')
    const draft = await service.createDraft(owner, IMAGES, input([own.id, fitsy.id], overrides))
    const post = await service.submit(owner, draft.id)
    expect(post.status).toBe('published')
    return post
  }

  describe('inspiration feed', () => {
    it('lists published posts of every KOC newest first with cards and a cursor', async () => {
      const first = await publish(KOC, { styleTags: ['toi-gian'], occasionTags: ['di-choi'] })
      now = new Date('2026-12-06T11:00:00.000Z')
      const second = await publish(OTHER_KOC)
      now = new Date('2026-12-06T12:00:00.000Z')
      const third = await publish(KOC)
      await service.createDraft(KOC, IMAGES, input([]))

      const page = await service.inspiration(VIEWER, { limit: '2' })
      expect(page.items.map(card => card.id)).toEqual([third.id, second.id])
      expect(page.items[0]).toEqual({
        id: third.id,
        owner: { id: KOC.id, name: 'Koc Một', username: 'kocmot', avatar: '/uploads/koc.webp' },
        title: 'Outfit đi làm',
        coverUrl: IMAGES[0],
        imageCount: 2,
        itemCount: 2,
        hasCommission: true,
        styleTags: ['cong-so'],
        occasionTags: ['di-lam'],
        publishedAt: '2026-12-06T12:00:00.000Z',
        saved: false,
      })
      // No social profile: falls back to the account name, without email.
      expect(page.items[1]!.owner).toEqual({ id: OTHER_KOC.id, name: 'Koc Hai', username: '', avatar: '' })
      expect(JSON.stringify(page)).not.toContain('@example.com')
      expect(decodeFeedCursor(page.nextCursor!)).toEqual({ publishedAt: '2026-12-06T11:00:00.000Z', id: second.id })

      const next = await service.inspiration(VIEWER, { limit: '2', cursor: page.nextCursor })
      expect(next).toMatchObject({ items: [{ id: first.id }], nextCursor: null })
      expect((await service.inspiration(VIEWER, { style: 'toi-gian,unknown' })).items.map(card => card.id)).toEqual([first.id])
      expect((await service.inspiration(VIEWER, { occasion: 'di-lam' })).items.map(card => card.id)).toEqual([third.id, second.id])
    })

    it('filters following and saved posts and marks saved cards', async () => {
      const mine = await publish(KOC)
      const other = await publish(OTHER_KOC)
      social.follows.push([VIEWER.id, OTHER_KOC.id])
      expect((await service.inspiration(VIEWER, { following: '1' })).items.map(card => card.id)).toEqual([other.id])
      expect((await service.inspiration(VIEWER_2, { following: '1' })).items).toEqual([])

      expect(await service.savePost(VIEWER, mine.id)).toEqual({ saved: true })
      const saved = await service.inspiration(VIEWER, { saved: 'true' })
      expect(saved.items.map(card => [card.id, card.saved])).toEqual([[mine.id, true]])
      expect((await service.inspiration(VIEWER, {})).items.find(card => card.id === other.id)?.saved).toBe(false)
      expect(await service.unsavePost(VIEWER, mine.id)).toEqual({ saved: false })
      expect((await service.inspiration(VIEWER, { saved: '1' })).items).toEqual([])
    })

    it('never shows posts across a block in either direction', async () => {
      const mine = await publish(KOC)
      const other = await publish(OTHER_KOC)
      social.blocks.push([VIEWER.id, KOC.id], [OTHER_KOC.id, VIEWER_2.id])
      expect((await service.inspiration(VIEWER, {})).items.map(card => card.id)).toEqual([other.id])
      expect((await service.inspiration(VIEWER_2, {})).items.map(card => card.id)).toEqual([mine.id])
      await expectStatus(service.feedPost(VIEWER, mine.id), 404, 'Bài không còn hiển thị.')
      await expectStatus(service.feedPost(VIEWER_2, other.id), 404)
      await expectStatus(service.savePost(VIEWER, mine.id), 404)
      // Repository safety net is not the only guard: a repository ignoring relations still cannot leak the post.
      repository.listPublished = filter => MemoryKocRepository.prototype.listPublished.call(repository, { ...filter, relations: null })
      expect((await service.inspiration(VIEWER, {})).items.map(card => card.id)).toEqual([other.id])
    })

    it('drops the commission label when no tagged product is on sale', async () => {
      const post = await publish(KOC, { affiliateDisclosed: true })
      for (const item of post.items) products.products.get(item.productId!)!.status = 'hidden'
      expect((await service.inspiration(VIEWER, {})).items[0]!.hasCommission).toBe(false)
    })

    it('rejects a bad limit or cursor', async () => {
      await expectStatus(service.inspiration(VIEWER, { limit: '0' }), 400)
      await expectStatus(service.inspiration(VIEWER, { limit: '31' }), 400)
      await expectStatus(service.inspiration(VIEWER, { limit: 'abc' }), 400)
      await expectStatus(service.inspiration(VIEWER, { cursor: 'not a cursor!' }), 400)
      await expectStatus(service.inspiration(VIEWER, { cursor: Buffer.from('2026|x').toString('base64url') }), 400)
      expect((await service.inspiration(VIEWER, { limit: '30' })).items).toEqual([])
    })
  })

  describe('post detail', () => {
    it('returns items with products on sale, wishlist and report state', async () => {
      const post = await publish(KOC)
      const [exact, similar] = post.items
      products.products.get(similar!.productId!)!.status = 'hidden'
      await service.addToWishlist(VIEWER, { productId: exact!.productId })
      await service.reportItem(VIEWER, post.id, '1', { reason: 'wrong-style' })

      const detail = await service.feedPost(VIEWER, post.id.toUpperCase())
      expect(detail).toMatchObject({
        id: post.id, caption: 'Áo sơ mi trắng với quần âu.', imageUrls: IMAGES, affiliateDisclosed: true, isOwner: false, saved: false,
        owner: { id: KOC.id, username: 'kocmot' },
      })
      expect(detail.items).toEqual([
        {
          position: 0, imageIndex: 0, label: 'Món 1', category: 'tops', matchLevel: 'exact', reportedByMe: false,
          product: { id: exact!.productId, title: 'Áo sơ mi', priceVnd: 199000, imageUrl: exact!.product!.imageUrl, buyUrl: `/go/${exact!.productId}?p=${post.id}&i=${exact!.position}`, wishlisted: true },
        },
        { position: 1, imageIndex: 1, label: 'Món 2', category: 'bottoms', matchLevel: 'similar', reportedByMe: true, product: null },
      ])
      expect(JSON.stringify(detail)).not.toContain('ownerId')
      expect((await service.feedPost(KOC, post.id)).isOwner).toBe(true)
    })

    it('is 404 for drafts, pending posts, posts hidden on social and unknown ids', async () => {
      const draft = await service.createDraft(KOC, IMAGES, input([]))
      await expectStatus(service.feedPost(VIEWER, draft.id), 404, 'Bài không còn hiển thị.')
      await expectStatus(service.feedPost(VIEWER, 'nope'), 404)
      await expectStatus(service.feedPost(VIEWER, MISSING), 404)
      const post = await publish(KOC)
      repository.socialHidden.add(post.id)
      await expectStatus(service.feedPost(VIEWER, post.id), 404)
      await expectStatus(service.savePost(VIEWER, post.id), 404)
      expect(await service.unsavePost(VIEWER, post.id)).toEqual({ saved: false })
      expect(await service.unsavePost(VIEWER, 'nope')).toEqual({ saved: false })
    })
  })

  describe('wishlist', () => {
    it('adds products on sale, keeps a valid source post and lists newest first', async () => {
      const post = await publish(KOC)
      const [exact, similar] = post.items
      const unrelated = products.add(ADMIN.id, 'active', 'Giày')
      await service.addToWishlist(VIEWER, { productId: exact!.productId, sourcePostId: post.id })
      now = new Date('2026-12-06T10:05:00.000Z')
      // Source post that does not contain the product is ignored.
      expect(await service.addToWishlist(VIEWER, { productId: unrelated.id, sourcePostId: post.id })).toEqual({ wishlisted: true })
      now = new Date('2026-12-06T10:06:00.000Z')
      await service.addToWishlist(VIEWER, { productId: similar!.productId, sourcePostId: 'not-a-uuid' })
      products.products.get(similar!.productId!)!.status = 'hidden'

      expect(await service.wishlist(VIEWER)).toEqual([
        { productId: similar!.productId, title: 'Quần âu', priceVnd: 199000, imageUrl: similar!.product!.imageUrl, buyUrl: `/go/${similar!.productId}`, available: false, sourcePostId: null, addedAt: '2026-12-06T10:06:00.000Z' },
        { productId: unrelated.id, title: 'Giày', priceVnd: 199000, imageUrl: unrelated.imageUrl, buyUrl: `/go/${unrelated.id}`, available: true, sourcePostId: null, addedAt: '2026-12-06T10:05:00.000Z' },
        { productId: exact!.productId, title: 'Áo sơ mi', priceVnd: 199000, imageUrl: exact!.product!.imageUrl, buyUrl: `/go/${exact!.productId}`, available: true, sourcePostId: post.id, addedAt: '2026-12-06T10:00:00.000Z' },
      ])
      expect(await service.wishlist(VIEWER_2)).toEqual([])

      expect(await service.removeFromWishlist(VIEWER, unrelated.id)).toEqual({ wishlisted: false })
      expect(await service.removeFromWishlist(VIEWER, 'nope')).toEqual({ wishlisted: false })
      expect((await service.wishlist(VIEWER)).map(item => item.productId)).toEqual([similar!.productId, exact!.productId])
    })

    it('refuses products that are not on sale and ignores hidden source posts', async () => {
      const pending = products.add(KOC.id, 'pending')
      await expectStatus(service.addToWishlist(VIEWER, { productId: pending.id }), 404, 'Sản phẩm không còn bán.')
      await expectStatus(service.addToWishlist(VIEWER, { productId: MISSING }), 404)
      await expectStatus(service.addToWishlist(VIEWER, {}), 404)
      const post = await publish(KOC)
      social.blocks.push([KOC.id, VIEWER.id])
      await service.addToWishlist(VIEWER, { productId: post.items[0]!.productId, sourcePostId: post.id })
      expect((await service.wishlist(VIEWER))[0]!.sourcePostId).toBeNull()
    })
  })

  describe('item reports', () => {
    it('validates the report and refuses the owner, missing items and repeats', async () => {
      const post = await publish(KOC)
      await expectStatus(service.reportItem(VIEWER, post.id, '0', { reason: 'ugly' }), 400, 'Hãy chọn lý do báo.')
      await expectStatus(service.reportItem(VIEWER, post.id, '0', null), 400)
      await expectStatus(service.reportItem(VIEWER, post.id, '0', { reason: 'other', note: 'x'.repeat(301) }), 400, 'Ghi chú tối đa 300 ký tự.')
      await expectStatus(service.reportItem(VIEWER, post.id, '0', { reason: 'other', note: 5 }), 400)
      await expectStatus(service.reportItem(KOC, post.id, '0', { reason: 'other' }), 403, 'Bạn không thể báo bài của chính mình.')
      await expectStatus(service.reportItem(VIEWER, post.id, '7', { reason: 'other' }), 404)
      await expectStatus(service.reportItem(VIEWER, post.id, '-1', { reason: 'other' }), 404)
      await expectStatus(service.reportItem(VIEWER, MISSING, '0', { reason: 'other' }), 404)

      expect(await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color', note: '  😀'.repeat(100) })).toEqual({ reported: true, hidden: false })
      await expectStatus(service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-brand' }), 409, 'Bạn đã báo món này rồi.')
      expect(await service.reportItem(VIEWER, post.id, '1', { reason: 'wrong-brand', note: '   ' })).toEqual({ reported: true, hidden: false })
    })

    it('hides a post once enough distinct people report it and sends it back to full review', async () => {
      const post = await publish(KOC)
      const other = await publish(OTHER_KOC)
      // One person reporting two items counts once.
      await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color', note: 'Màu đậm hơn' })
      await service.reportItem(VIEWER, post.id, '1', { reason: 'wrong-style' })
      expect(await service.reportItem(VIEWER_2, post.id, '0', { reason: 'wrong-color' })).toEqual({ reported: true, hidden: false })
      // Reports on another post do not add up.
      await service.reportItem(VIEWER_3, other.id, '0', { reason: 'other' })
      expect(social.published.has(post.id)).toBe(true)

      now = new Date('2026-12-06T10:01:00.000Z')
      expect(await service.reportItem(VIEWER_3, post.id, '0', { reason: 'other', note: 'Không giống ảnh' })).toEqual({ reported: true, hidden: true })
      expect(repository.get(post.id)).toMatchObject({
        status: 'pending', reviewMode: 'full', sampled: false, publishedAt: null, submittedAt: now.toISOString(), reportHiddenAt: now.toISOString(),
      })
      expect(social.published.has(post.id)).toBe(false)
      expect(social.published.has(other.id)).toBe(true)
      // The owner is notified, with the owner as actor so no reporter is revealed.
      expect(social.notifications.at(-1)).toEqual({ userId: KOC.id, actorId: KOC.id, kind: 'koc-post-report-hidden', targetId: post.id })
      expect((await service.inspiration(VIEWER, {})).items.map(card => card.id)).toEqual([other.id])
      await expectStatus(service.reportItem(VIEWER_2, post.id, '1', { reason: 'other' }), 404)

      // Admin queue: banner flag and grouped reports without reporter identity.
      const [queued] = await service.queue(ADMIN, 'pending')
      expect(queued).toMatchObject({ id: post.id, reportHidden: true })
      expect(queued!.reports).toEqual([
        { position: 0, label: 'Món 1', count: 3, reasons: { 'wrong-color': 2, other: 1 }, notes: ['Màu đậm hơn', 'Không giống ảnh'] },
        { position: 1, label: 'Món 2', count: 1, reasons: { 'wrong-style': 1 }, notes: [] },
      ])
      const serialized = JSON.stringify(queued)
      for (const reporter of [VIEWER, VIEWER_2, VIEWER_3]) expect(serialized).not.toContain(reporter.id)
      // The KOC's own view does not carry report data either.
      expect(JSON.stringify(await service.listOwn(KOC))).not.toContain(VIEWER.id)
    })

    it('approving a report-hidden post republishes it, clears the flag and resolves the reports', async () => {
      service = build({ reportHideThreshold: 1 })
      const post = await publish(KOC)
      expect(await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color' })).toEqual({ reported: true, hidden: true })

      // A trusted KOC who withdraws and resubmits still goes through full review.
      await service.withdraw(KOC, post.id)
      expect(await service.submit(KOC, post.id)).toMatchObject({ status: 'pending', reviewMode: 'full' })

      await expectStatus(service.reviewPost(ADMIN, post.id, { decision: 'approve' }), 400)
      const approved = await service.reviewPost(ADMIN, post.id, { decision: 'approve', checklist: CHECKLIST })
      expect(approved).toMatchObject({ status: 'published', publishedAt: now.toISOString() })
      expect(repository.get(post.id)?.reportHiddenAt).toBeNull()
      expect(social.published.has(post.id)).toBe(true)
      expect(repository.listOpenReports([post.id])).toEqual([])
      expect((await service.inspiration(VIEWER_2, {})).items.map(card => card.id)).toEqual([post.id])
      // The earlier reporter stays "already reported"; a new person starts a fresh count.
      expect((await service.feedPost(VIEWER, post.id)).items[0]!.reportedByMe).toBe(true)
      expect(await service.reportItem(VIEWER_2, post.id, '1', { reason: 'other' })).toEqual({ reported: true, hidden: true })
    })

    it('approving still needs active products', async () => {
      service = build({ reportHideThreshold: 1 })
      const post = await publish(KOC)
      await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color' })
      products.products.get(post.items[0]!.productId!)!.status = 'pending'
      await expectStatus(service.reviewPost(ADMIN, post.id, { decision: 'approve', checklist: CHECKLIST }), 409, 'Còn sản phẩm chưa được duyệt.')
      expect(repository.listOpenReports([post.id])).toHaveLength(1)
    })

    it('closes open reports when the KOC edits the items of a withdrawn report-hidden post', async () => {
      service = build({ reportHideThreshold: 2 })
      const post = await publish(KOC)
      await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color' })
      await service.reportItem(VIEWER_2, post.id, '0', { reason: 'wrong-color' })
      await service.withdraw(KOC, post.id)
      const draftInput = (items: KocPostInput['items']) => input([], { items })
      const current = repository.get(post.id)!.items.map(({ imageIndex, label, productId, matchLevel, category }) => ({ imageIndex, label, productId, matchLevel, category }))

      // Saving the same items keeps the reports attached to the right positions.
      await service.updateDraft(KOC, post.id, draftInput(current))
      expect(repository.listOpenReports([post.id])).toHaveLength(2)

      // Dropping item 0 shifts item 1 into position 0: the old reports would point at the wrong item.
      await service.updateDraft(KOC, post.id, draftInput(current.slice(1)))
      expect(repository.listOpenReports([post.id])).toEqual([])
      expect(repository.get(post.id)?.reportHiddenAt).not.toBeNull()
      expect(await service.submit(KOC, post.id)).toMatchObject({ status: 'pending', reviewMode: 'full' })
      const [queued] = await service.queue(ADMIN, 'pending')
      expect(queued).toMatchObject({ id: post.id, reportHidden: true, reports: [] })
    })

    it('approving only resolves reports filed before the review, not ones sent once the post is back', async () => {
      service = build({ reportHideThreshold: 3 })
      const post = await publish(KOC)
      await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color' })
      await service.reportItem(VIEWER_2, post.id, '0', { reason: 'wrong-color' })
      await service.reportItem(VIEWER_3, post.id, '1', { reason: 'other' })
      expect(repository.get(post.id)?.status).toBe('pending')
      // A report that lands right after the post is re-published (before the reports are closed) stays open.
      const publishCreatorPost = social.publishCreatorPost.bind(social)
      social.publishCreatorPost = publication => {
        publishCreatorPost(publication)
        repository.insertReport({
          id: '00000000-0000-4000-9000-0000000000aa', postId: post.id, position: 1, productId: null, reporterId: OTHER_KOC.id,
          reason: 'wrong-brand', note: null, status: 'open', createdAt: new Date(now.getTime() + 1000).toISOString(),
        })
      }
      await service.reviewPost(ADMIN, post.id, { decision: 'approve', checklist: CHECKLIST })
      expect(repository.listOpenReports([post.id]).map(report => report.reporterId)).toEqual([OTHER_KOC.id])
    })

    it('rejecting a report-hidden post resolves the reports and keeps it under full review', async () => {
      service = build({ reportHideThreshold: 1 })
      const post = await publish(KOC)
      await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color' })
      const rejected = await service.reviewPost(ADMIN, post.id, { decision: 'reject', reason: 'Sản phẩm gắn sai màu.' })
      expect(rejected).toMatchObject({ status: 'rejected', rejectionReason: 'Sản phẩm gắn sai màu.' })
      expect(repository.listOpenReports([post.id])).toEqual([])
      expect(social.published.has(post.id)).toBe(false)
      const resubmitted = await service.submit(KOC, post.id)
      expect(resubmitted).toMatchObject({ status: 'pending', reviewMode: 'full' })
    })

    it('keeps the post published when removing it from social fails', async () => {
      service = build({ reportHideThreshold: 1 })
      const post = await publish(KOC)
      social.failRemove = true
      expect(await service.reportItem(VIEWER, post.id, '0', { reason: 'wrong-color' })).toEqual({ reported: true, hidden: false })
      expect(repository.get(post.id)).toMatchObject({ status: 'published', reportHiddenAt: null, reviewMode: 'sampled' })
      expect(social.notifications.some(notification => notification.kind === 'koc-post-report-hidden')).toBe(false)
      // The next report retries.
      social.failRemove = false
      expect(await service.reportItem(VIEWER_2, post.id, '0', { reason: 'other' })).toEqual({ reported: true, hidden: true })
    })

    it('reads the threshold from options, then KOC_REPORT_HIDE_THRESHOLD, defaulting to 3', async () => {
      expect(parseReportHideThreshold(undefined)).toBe(3)
      expect(parseReportHideThreshold('')).toBe(3)
      expect(parseReportHideThreshold('abc')).toBe(3)
      expect(parseReportHideThreshold('0')).toBe(3)
      expect(parseReportHideThreshold('2.5')).toBe(3)
      expect(parseReportHideThreshold(' 5 ')).toBe(5)
      expect(parseReportHideThreshold(2)).toBe(2)

      process.env.KOC_REPORT_HIDE_THRESHOLD = '2'
      service = build()
      const post = await publish(KOC)
      expect((await service.reportItem(VIEWER, post.id, '0', { reason: 'other' })).hidden).toBe(false)
      expect((await service.reportItem(VIEWER_2, post.id, '0', { reason: 'other' })).hidden).toBe(true)

      service = build({ reportHideThreshold: 1 })
      const next = await publish(KOC)
      expect((await service.reportItem(VIEWER, next.id, '0', { reason: 'other' })).hidden).toBe(true)
    })
  })

  describe('resolveRemixItems', () => {
    it('resolves items of one visible post with products on sale', async () => {
      const post = await publish(KOC)
      const items = await service.resolveRemixItems([{ postId: post.id, position: 1 }, { postId: post.id, position: 0 }, { postId: post.id, position: 1 }], VIEWER.id)
      expect(items).toEqual([
        {
          postId: post.id, position: 1, productId: post.items[1]!.productId, kocOwnerId: KOC.id, label: 'Món 2', title: 'Quần âu',
          imageUrl: 'https://down-vn.img.susercontent.com/file/a', matchLevel: 'similar', category: 'bottoms',
        },
        expect.objectContaining({ position: 0, productId: post.items[0]!.productId, matchLevel: 'exact', category: 'tops' }),
      ])
      expect(await service.resolveRemixItems([])).toEqual([])
      // Without a viewer id it still checks the post is published.
      expect(await service.resolveRemixItems([{ postId: post.id, position: 0 }])).toHaveLength(1)
    })

    it('fills a page past hidden posts instead of returning an empty page with a cursor', async () => {
      const first = await publish(KOC)
      now = new Date('2026-12-06T11:00:00.000Z')
      const second = await publish(OTHER_KOC)
      now = new Date('2026-12-06T12:00:00.000Z')
      const third = await publish(KOC)
      now = new Date('2026-12-06T13:00:00.000Z')
      const fourth = await publish(OTHER_KOC)
      // Hai bài mới nhất bị ẩn trên social: trang 1 (limit 1) vẫn có bài, không rỗng.
      social.onFeed = new Set([first.id, second.id])
      const page = await service.inspiration(VIEWER, { limit: '1' })
      expect(page.items.map(card => card.id)).toEqual([second.id])
      expect(decodeFeedCursor(page.nextCursor!)).toEqual({ publishedAt: '2026-12-06T11:00:00.000Z', id: second.id })
      const next = await service.inspiration(VIEWER, { limit: '1', cursor: page.nextCursor })
      expect(next).toMatchObject({ items: [{ id: first.id }], nextCursor: null })
      // Mọi bài còn lại đều bị ẩn: trả trang rỗng và hết cursor, không bắt app tải tiếp.
      social.onFeed = new Set([third.id, fourth.id])
      const rest = await service.inspiration(VIEWER, { limit: '2', cursor: encodeFeedCursor('2026-12-06T12:00:00.000Z', third.id) })
      expect(rest).toEqual({ items: [], nextCursor: null })
    })

    it('treats a post an admin hid on social (SQLite social store) as gone everywhere', async () => {
      const post = await publish(KOC)
      const other = await publish(OTHER_KOC)
      social.onFeed = new Set([other.id])
      expect((await service.inspiration(VIEWER, {})).items.map(card => card.id)).toEqual([other.id])
      await expectStatus(service.feedPost(VIEWER, post.id), 404, 'Bài không còn hiển thị.')
      await expectStatus(service.savePost(VIEWER, post.id), 404)
      await expectStatus(service.reportItem(VIEWER, post.id, '0', { reason: 'other' }), 404)
      await expectStatus(service.resolveRemixItems([{ postId: post.id, position: 0 }], VIEWER.id), 400)
      await service.addToWishlist(VIEWER, { productId: post.items[0]!.productId, sourcePostId: post.id })
      expect((await service.wishlist(VIEWER))[0]).toMatchObject({ sourcePostId: null })
      expect((await service.feedPost(VIEWER, other.id)).id).toBe(other.id)
    })

    it('refuses mixed posts, hidden posts and items no longer on sale before any credit is spent', async () => {
      const post = await publish(KOC)
      const other = await publish(OTHER_KOC)
      const gone = 'Món trong bài KOC không còn bán. Hãy tải lại bài.'
      await expectStatus(service.resolveRemixItems([{ postId: post.id, position: 0 }, { postId: other.id, position: 0 }]), 400)
      await expectStatus(service.resolveRemixItems([{ postId: 'nope', position: 0 }]), 400)
      await expectStatus(service.resolveRemixItems([{ postId: post.id, position: 9 }]), 400, gone)
      await expectStatus(service.resolveRemixItems([{ postId: MISSING, position: 0 }]), 400, gone)

      social.blocks.push([VIEWER.id, KOC.id])
      await expectStatus(service.resolveRemixItems([{ postId: post.id, position: 0 }], VIEWER.id), 400, gone)

      products.products.get(other.items[0]!.productId!)!.status = 'hidden'
      await expectStatus(service.resolveRemixItems([{ postId: other.id, position: 0 }], VIEWER.id), 400, gone)
      // An image URL that no longer passes the shop host check is refused too.
      products.products.get(other.items[1]!.productId!)!.imageUrl = 'https://evil.example.com/x.jpg'
      await expectStatus(service.resolveRemixItems([{ postId: other.id, position: 1 }], VIEWER.id), 400, gone)
      products.products.get(other.items[1]!.productId!)!.imageUrl = null
      await expectStatus(service.resolveRemixItems([{ postId: other.id, position: 1 }], VIEWER.id), 400, gone)

      const draft = await service.createDraft(KOC, IMAGES, input([products.add(KOC.id, 'active').id]))
      await expectStatus(service.resolveRemixItems([{ postId: draft.id, position: 0 }], VIEWER.id), 400, gone)
    })
  })

  it('deletes the saves, wishlist and reports of a deleted account', async () => {
    const post = await publish(KOC)
    await service.savePost(VIEWER, post.id)
    await service.addToWishlist(VIEWER, { productId: post.items[0]!.productId, sourcePostId: post.id })
    await service.reportItem(VIEWER, post.id, '0', { reason: 'other' })
    await service.deleteUserData(VIEWER.id)
    expect(await service.wishlist(VIEWER)).toEqual([])
    expect((await service.inspiration(VIEWER, { saved: '1' })).items).toEqual([])
    expect((await service.feedPost(VIEWER, post.id)).items[0]!.reportedByMe).toBe(false)
    expect(repository.countOpenReporters(post.id)).toBe(0)
  })
})
