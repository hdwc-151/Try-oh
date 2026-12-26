// @vitest-environment node
// Step 4: anonymous KOC post events (view, item save, remix, click) and the KOC stats API.
import { beforeEach, describe, expect, it } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import { MemoryKocRepository } from './koc-repository.js'
import { KocService } from './koc-service.js'
import type { KocPost, KocPostInput } from './types.js'
import { FakeAdmin, FakeCleanup, FakeProducts, FakeSocial, makeUser } from './__tests__/doubles.js'

const KOC = makeUser('11111111-1111-4111-8111-111111111111', 'koc')
const OTHER_KOC = makeUser('22222222-2222-4222-8222-222222222222', 'koc')
const ADMIN = makeUser('33333333-3333-4333-8333-333333333333', 'admin')
const VIEWER = makeUser('55555555-5555-4555-8555-555555555555', 'user')
const VIEWER_2 = makeUser('66666666-6666-4666-8666-666666666666', 'user')
const IMAGES = ['/uploads/a.webp', '/uploads/b.webp']

const expectStatus = async (promise: Promise<unknown>, status: number) => {
  const error = await promise.then(() => null, (caught: unknown) => caught)
  expect(error).toBeInstanceOf(AuthError)
  expect((error as AuthError).statusCode).toBe(status)
}

describe('KocService stats (step 4)', () => {
  let now: Date
  let repository: MemoryKocRepository
  let products: FakeProducts
  let service: KocService

  beforeEach(() => {
    // 10:00 UTC = 17:00 giờ Việt Nam ngày 6.
    now = new Date('2026-12-06T10:00:00.000Z')
    repository = new MemoryKocRepository()
    repository.owners.set(KOC.id, { name: 'Koc Một', email: KOC.email, trusted: true })
    repository.owners.set(OTHER_KOC.id, { name: 'Koc Hai', email: OTHER_KOC.email, trusted: true })
    products = new FakeProducts()
    products.roles[ADMIN.id] = 'admin'
    const social = new FakeSocial()
    const admin = new FakeAdmin()
    admin.trusted.add(KOC.id)
    admin.trusted.add(OTHER_KOC.id)
    service = new KocService(repository, products, social, admin, new FakeCleanup(), { random: () => 0.9, now: () => now })
  })

  const input = (productIds: string[], title = 'Outfit đi làm'): KocPostInput => ({
    title, caption: 'Mô tả', styleTags: ['cong-so'], occasionTags: ['di-lam'], scheduledAt: null, rightsConfirmed: true, affiliateDisclosed: true,
    items: productIds.map((productId, index) => ({ imageIndex: 0, label: `Món ${index + 1}`, productId, matchLevel: 'exact' as const, category: null })),
  })

  const publish = async (owner = KOC, title?: string): Promise<KocPost & { productIds: string[] }> => {
    const productIds = [products.add(owner.id, 'active').id, products.add(ADMIN.id, 'active', 'Quần âu').id]
    const draft = await service.createDraft(owner, IMAGES, input(productIds, title))
    const post = await service.submit(owner, draft.id)
    expect(post.status).toBe('published')
    return { ...post, productIds }
  }

  it('counts a detail view once per viewer per Vietnam day and never the owner', async () => {
    const post = await publish()
    await service.feedPost(VIEWER, post.id)
    await service.feedPost(VIEWER, post.id)
    await service.feedPost(VIEWER_2, post.id)
    await service.feedPost(KOC, post.id)
    // 18:00 UTC ngày 6 là ngày 7 theo giờ Việt Nam: lượt mới.
    now = new Date('2026-12-06T18:00:00.000Z')
    await service.feedPost(VIEWER, post.id)

    const stats = await service.stats(KOC, '7')
    expect(stats.totals).toEqual({ views: 3, itemSaves: 0, remixes: 0, clicks: 0 })
    expect(stats.since).toBe('2026-12-01')
    expect(stats.daily).toHaveLength(7)
    expect(stats.daily.at(-1)).toMatchObject({ day: '2026-12-07', views: 1 })
    expect(stats.daily.at(-2)).toMatchObject({ day: '2026-12-06', views: 2 })
    expect(stats.newFollowers).toBeNull()
    expect(stats.daily[0]!.newFollowers).toBeNull()
  })

  it('counts item saves from the post, remixes per post and per item, and attributed clicks', async () => {
    const post = await publish()
    const [own, fitsy] = post.productIds as [string, string]
    await service.addToWishlist(VIEWER, { productId: fitsy, sourcePostId: post.id })
    await service.addToWishlist(VIEWER_2, { productId: fitsy }) // không có bài nguồn: không tính
    await service.recordRemix(VIEWER, [{ postId: post.id, position: 0 }, { postId: post.id, position: 1 }])
    await service.recordRemix(VIEWER, [{ postId: post.id, position: 0 }]) // cùng ngày: không tính lại
    await service.recordRemix(KOC, [{ postId: post.id, position: 0 }]) // chủ bài: không tính
    await service.recordClick(own, post.id, '0')
    await service.recordClick(own, post.id, '0')
    await service.recordClick(own, post.id, '1') // món 1 không phải sản phẩm này
    await service.recordClick(own, 'not-a-uuid', '0')
    await service.recordClick(own, post.id, '99')

    const stats = await service.postStats(KOC, post.id, '30')
    expect(stats.totals).toEqual({ views: 0, itemSaves: 1, remixes: 1, clicks: 2 })
    expect(stats.items).toEqual([
      { position: 0, label: 'Món 1', productTitle: expect.any(String), itemSaves: 0, remixes: 1, clicks: 2 },
      { position: 1, label: 'Món 2', productTitle: 'Quần âu', itemSaves: 1, remixes: 1, clicks: 0 },
    ])
    expect(stats.daily).toHaveLength(30)
  })

  it('puts the post and item in buy links so clicks can be attributed', async () => {
    const post = await publish()
    const detail = await service.feedPost(VIEWER, post.id)
    expect(detail.items[1]!.product!.buyUrl).toBe(`/go/${post.productIds[1]}?p=${post.id}&i=1`)
    const [publicPost] = await service.publicPosts([post.id])
    expect(publicPost!.items[0]!.product!.buyUrl).toBe(`/go/${post.productIds[0]}?p=${post.id}&i=0`)
  })

  it('ranks the top posts and only shows the KOC their own numbers', async () => {
    const first = await publish(KOC, 'Bài một')
    const second = await publish(KOC, 'Bài hai')
    const foreign = await publish(OTHER_KOC, 'Bài KOC khác')
    await service.feedPost(VIEWER, second.id)
    await service.feedPost(VIEWER_2, second.id)
    await service.feedPost(VIEWER, first.id)
    await service.feedPost(VIEWER, foreign.id)

    const stats = await service.stats(KOC, 30)
    expect(stats.days).toBe(30)
    expect(stats.daily).toHaveLength(30)
    expect(stats.totals.views).toBe(3)
    expect(stats.topPosts.map(post => [post.title, post.views])).toEqual([['Bài hai', 2], ['Bài một', 1]])
    expect(JSON.stringify(stats)).not.toContain(VIEWER.id)
    await expectStatus(service.postStats(KOC, foreign.id, '7'), 404)
  })

  it('validates the range and starts "all" at the publish day', async () => {
    const post = await publish()
    await expectStatus(service.stats(KOC, '14'), 400)
    await expectStatus(service.stats(KOC, 'all'), 400)
    await expectStatus(service.postStats(KOC, post.id, '90'), 400)
    now = new Date('2026-12-09T10:00:00.000Z')
    const all = await service.postStats(KOC, post.id, 'all')
    expect(all.since).toBeNull()
    expect(all.daily.map(day => day.day)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'])
  })
})
