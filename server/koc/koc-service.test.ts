// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import { MemoryKocRepository } from './koc-repository.js'
import { KocService } from './koc-service.js'
import type { KocPostInput } from './types.js'
import { FakeAdmin, FakeCleanup, FakeProducts, FakeSocial, makeUser } from './__tests__/doubles.js'

const KOC = makeUser('11111111-1111-4111-8111-111111111111', 'koc')
const OTHER_KOC = makeUser('22222222-2222-4222-8222-222222222222', 'koc')
const ADMIN = makeUser('33333333-3333-4333-8333-333333333333', 'admin')
const MODERATOR = makeUser('44444444-4444-4444-8444-444444444444', 'moderator')
const STRANGER = makeUser('55555555-5555-4555-8555-555555555555', 'user')
const CHECKLIST = { color: true, style: true, material: true, brand: true }
const IMAGES = ['/uploads/a.webp', '/uploads/b.webp']

const expectStatus = async (promise: Promise<unknown>, status: number, message?: string) => {
  const error = await promise.then(() => null, (caught: unknown) => caught)
  expect(error).toBeInstanceOf(AuthError)
  expect((error as AuthError).statusCode).toBe(status)
  if (message) expect((error as AuthError).publicMessage).toBe(message)
}

describe('KocService', () => {
  let now: Date
  let randomValue: number
  let repository: MemoryKocRepository
  let products: FakeProducts
  let social: FakeSocial
  let admin: FakeAdmin
  let cleanup: FakeCleanup
  let service: KocService

  beforeEach(() => {
    now = new Date('2026-12-06T10:00:00.000Z')
    randomValue = 0.9
    repository = new MemoryKocRepository()
    products = new FakeProducts()
    products.roles[ADMIN.id] = 'admin'
    social = new FakeSocial()
    admin = new FakeAdmin()
    cleanup = new FakeCleanup()
    service = new KocService(repository, products, social, admin, cleanup, { sampleRate: 0.25, random: () => randomValue, now: () => now })
  })

  const input = (overrides: Partial<KocPostInput> = {}, productIds: Array<string | null> = []): KocPostInput => ({
    title: 'Outfit đi làm',
    caption: 'Áo sơ mi trắng với quần âu.',
    styleTags: ['cong-so'],
    occasionTags: ['di-lam'],
    scheduledAt: null,
    rightsConfirmed: true,
    affiliateDisclosed: true,
    items: productIds.map((productId, index) => ({ imageIndex: index % 2, label: `Món ${index + 1}`, productId, matchLevel: 'exact' as const })),
    ...overrides,
  })

  const readyDraft = async (status: 'active' | 'pending' = 'active', overrides: Partial<KocPostInput> = {}) => {
    const product = products.add(KOC.id, status)
    const fitsy = products.add(ADMIN.id, 'active', 'Quần âu')
    return service.createDraft(KOC, IMAGES, input(overrides, [product.id, fitsy.id]))
  }

  it('creates drafts with loose rules and enriches items with product details', async () => {
    const product = products.add(KOC.id, 'pending')
    const draft = await service.createDraft(KOC, IMAGES, { title: '', items: [{ label: 'Áo', imageIndex: 1, productId: product.id, matchLevel: 'similar' }, { label: 'Giày' }] })
    expect(draft).toMatchObject({ status: 'draft', title: '', ownerId: KOC.id, imageUrls: IMAGES })
    expect(draft.items).toEqual([
      { position: 0, imageIndex: 1, label: 'Áo', productId: product.id, matchLevel: 'similar', category: null, product: expect.objectContaining({ id: product.id, status: 'pending', ownedByAdmin: false, buyUrl: `/go/${product.id}` }) },
      { position: 1, imageIndex: 0, label: 'Giày', productId: null, matchLevel: 'exact', category: null, product: null },
    ])
    expect(draft).not.toHaveProperty('reviewedBy')
    await expectStatus(service.createDraft(KOC, IMAGES, { items: [{ label: 'Áo', imageIndex: 2 }] }), 400)
    await expectStatus(service.createDraft(KOC, IMAGES, { styleTags: ['khong-co'] }), 400)
    await expectStatus(service.createDraft(KOC, IMAGES, { styleTags: ['toi-gian', 'vintage', 'nu-tinh', 'ca-tinh'] }), 400)
    await expectStatus(service.createDraft(KOC, [], {}), 400)
    // Loại món (tuỳ chọn) được lưu cùng món; giá trị lạ bị từ chối.
    const typed = await service.createDraft(KOC, IMAGES, { items: [{ label: 'Áo khoác', category: 'outerwear' }, { label: 'Túi', category: '' }] })
    expect(typed.items.map(item => item.category)).toEqual(['outerwear', null])
    await expectStatus(service.createDraft(KOC, IMAGES, { items: [{ label: 'Áo', category: 'hat' }] }), 400, 'Loại món không hợp lệ.')
  })

  it('only lets a KOC tag its own active/pending products or active admin products', async () => {
    const own = products.add(KOC.id, 'pending')
    const ownRejected = products.add(KOC.id, 'rejected')
    const fitsyActive = products.add(ADMIN.id, 'active')
    const fitsyPending = products.add(ADMIN.id, 'pending')
    const otherKoc = products.add(OTHER_KOC.id, 'active')
    const taggable = await service.taggableProducts(KOC)
    expect(taggable.map(item => item.id).sort()).toEqual([own.id, fitsyActive.id].sort())
    expect(taggable.find(item => item.id === fitsyActive.id)?.ownedByAdmin).toBe(true)

    await expect(service.createDraft(KOC, IMAGES, input({}, [own.id, fitsyActive.id]))).resolves.toBeTruthy()
    for (const product of [ownRejected, fitsyPending, otherKoc]) {
      await expectStatus(service.createDraft(KOC, IMAGES, input({}, [product.id])), 400)
    }
    await expectStatus(service.createDraft(KOC, IMAGES, input({}, ['not-a-uuid'])), 400)

    // Tagged while taggable, then the product became unusable: submit re-checks.
    const draft = await service.createDraft(KOC, IMAGES, input({}, [own.id]))
    products.products.get(own.id)!.status = 'rejected'
    await expectStatus(service.submit(KOC, draft.id), 400)
  })

  it('validates a submission', async () => {
    const product = products.add(KOC.id, 'active')
    const cases: Array<[Partial<KocPostInput>, Array<string | null>]> = [
      [{ title: '' }, [product.id]],
      [{}, []],
      [{}, [null]],
      [{ rightsConfirmed: false }, [product.id]],
      [{ affiliateDisclosed: false }, [product.id]],
      [{ scheduledAt: '2026-12-06T09:00:00.000Z' }, [product.id]],
      [{ scheduledAt: '2027-01-10T10:00:00.000Z' }, [product.id]],
    ]
    for (const [overrides, ids] of cases) {
      const draft = await service.createDraft(KOC, IMAGES, input(overrides, ids))
      await expectStatus(service.submit(KOC, draft.id), 400)
    }
    const other = await service.createDraft(KOC, IMAGES, input({}, [product.id]))
    await expectStatus(service.submit(OTHER_KOC, other.id), 404)
  })

  it('sends normal KOC posts to the pending queue and allows withdraw/edit', async () => {
    const draft = await readyDraft()
    const pending = await service.submit(KOC, draft.id)
    expect(pending).toMatchObject({ status: 'pending', reviewMode: 'full', sampled: false, submittedAt: now.toISOString(), publishedAt: null })
    expect(social.published.size).toBe(0)
    await expectStatus(service.updateDraft(KOC, draft.id, input()), 409, 'Bài đang chờ duyệt hoặc đã đăng nên không sửa được.')
    await expectStatus(service.submit(KOC, draft.id), 409)

    const withdrawn = await service.withdraw(KOC, draft.id)
    expect(withdrawn.status).toBe('draft')
    await expectStatus(service.withdraw(KOC, draft.id), 409)
    const edited = await service.updateDraft(KOC, draft.id, { ...input({}, []), title: 'Mới' })
    expect(edited).toMatchObject({ title: 'Mới', items: [] })
  })

  it('auto-publishes trusted KOC posts and samples them with the injected random', async () => {
    admin.trusted.add(KOC.id)
    randomValue = 0.1
    const first = await service.submit(KOC, (await readyDraft()).id)
    expect(first).toMatchObject({ status: 'published', reviewMode: 'sampled', sampled: true, publishedAt: now.toISOString() })
    expect(social.published.get(first.id)).toMatchObject({ ownerId: KOC.id, imageUrls: IMAGES, caption: 'Outfit đi làm\n\nÁo sơ mi trắng với quần âu.' })

    randomValue = 0.5
    const second = await service.submit(KOC, (await readyDraft()).id)
    expect(second).toMatchObject({ status: 'published', sampled: false })

    const queue = await service.queue(ADMIN, 'sampled')
    expect(queue.map(post => post.id)).toEqual([first.id])
    expect(await service.queue(ADMIN, 'pending')).toEqual([])
  })

  it('falls back to pending review when a trusted KOC tags a pending product', async () => {
    admin.trusted.add(KOC.id)
    const post = await service.submit(KOC, (await readyDraft('pending')).id)
    expect(post).toMatchObject({ status: 'pending', reviewMode: 'full', sampled: false })
    expect(social.published.size).toBe(0)
  })

  it('schedules trusted posts and publishes them when due', async () => {
    admin.trusted.add(KOC.id)
    const draft = await readyDraft('active', { scheduledAt: '2026-12-07T08:00:00.000Z' })
    const scheduled = await service.submit(KOC, draft.id)
    expect(scheduled).toMatchObject({ status: 'scheduled', publishedAt: null })
    expect(await service.publishDue()).toBe(0)
    now = new Date('2026-12-07T08:00:01.000Z')
    expect(await service.publishDue()).toBe(1)
    expect((await service.listOwn(KOC))[0]).toMatchObject({ status: 'published', publishedAt: now.toISOString() })
    expect(social.published.has(draft.id)).toBe(true)
  })

  it('reverts the status when the social store fails to publish', async () => {
    admin.trusted.add(KOC.id)
    social.failPublish = true
    const draft = await readyDraft()
    await expect(service.submit(KOC, draft.id)).rejects.toThrow('publish failed')
    expect(repository.get(draft.id)?.status).toBe('draft')
  })

  it('approves a pending post only with the full checklist and active products', async () => {
    const product = products.add(KOC.id, 'pending')
    const draft = await service.createDraft(KOC, IMAGES, input({}, [product.id]))
    await service.submit(KOC, draft.id)

    const queue = await service.queue(MODERATOR, 'pending')
    expect(queue).toHaveLength(1)
    expect(queue[0]!.owner).toMatchObject({ id: KOC.id, trusted: false })
    expect(queue[0]!.items[0]!.product).toMatchObject({ id: product.id, status: 'pending', imageUrl: product.imageUrl })

    await expectStatus(service.reviewPost(ADMIN, draft.id, { decision: 'approve' }), 400, 'Hãy đối chiếu đủ màu, kiểu, chất liệu và thương hiệu.')
    await expectStatus(service.reviewPost(ADMIN, draft.id, { decision: 'approve', checklist: { ...CHECKLIST, brand: false } }), 400)
    await expectStatus(service.reviewPost(ADMIN, draft.id, { decision: 'approve', checklist: CHECKLIST }), 409, 'Còn sản phẩm chưa được duyệt.')

    await service.reviewProduct(MODERATOR, product.id, { decision: 'approve' })
    expect(products.findById(product.id)).toMatchObject({ status: 'active', reviewedBy: MODERATOR.id })
    const approved = await service.reviewPost(MODERATOR, draft.id, { decision: 'approve', checklist: CHECKLIST })
    expect(approved).toMatchObject({ status: 'published', publishedAt: now.toISOString(), reviewedAt: now.toISOString() })
    expect(social.published.has(draft.id)).toBe(true)
    expect(social.notifications).toEqual([
      { userId: KOC.id, actorId: MODERATOR.id, kind: 'product-approved', targetId: product.id },
      { userId: KOC.id, actorId: MODERATOR.id, kind: 'koc-post-approved', targetId: draft.id },
    ])
    expect(admin.audit.map(entry => entry.action)).toEqual(['shop_product.approved', 'koc_post.approved'])
    await expectStatus(service.reviewPost(ADMIN, draft.id, { decision: 'approve', checklist: CHECKLIST }), 409)
    await expectStatus(service.reviewPost(STRANGER, draft.id, { decision: 'approve', checklist: CHECKLIST }), 403)
    await expectStatus(service.queue(KOC, 'pending'), 403)
  })

  it('approves into the schedule when the post has a future time', async () => {
    const draft = await readyDraft('active', { scheduledAt: '2026-12-08T10:00:00.000Z' })
    await service.submit(KOC, draft.id)
    const approved = await service.reviewPost(ADMIN, draft.id, { decision: 'approve', checklist: CHECKLIST })
    expect(approved.status).toBe('scheduled')
    expect(social.published.size).toBe(0)
  })

  it('rejects with a reason, keeps it while editing and clears it on resubmit', async () => {
    const draft = await readyDraft()
    await service.submit(KOC, draft.id)
    await expectStatus(service.reviewPost(ADMIN, draft.id, { decision: 'reject', reason: 'xấu' }), 400)
    const rejected = await service.reviewPost(ADMIN, draft.id, { decision: 'reject', reason: 'Ảnh sản phẩm không khớp màu.' })
    expect(rejected).toMatchObject({ status: 'rejected', rejectionReason: 'Ảnh sản phẩm không khớp màu.' })
    expect(social.notifications.at(-1)).toMatchObject({ kind: 'koc-post-rejected', userId: KOC.id })
    expect(admin.audit.at(-1)).toMatchObject({ action: 'koc_post.rejected', details: { reason: 'Ảnh sản phẩm không khớp màu.' } })

    const edited = await service.updateDraft(KOC, draft.id, input({ title: 'Đã sửa' }, rejected.items.map(item => item.productId)))
    expect(edited).toMatchObject({ status: 'draft', rejectionReason: 'Ảnh sản phẩm không khớp màu.' })
    const resubmitted = await service.submit(KOC, draft.id)
    expect(resubmitted).toMatchObject({ status: 'pending', rejectionReason: null })
  })

  it('passes or unpublishes sampled posts', async () => {
    admin.trusted.add(KOC.id)
    randomValue = 0
    const passed = await service.submit(KOC, (await readyDraft()).id)
    const pulled = await service.submit(KOC, (await readyDraft()).id)

    const ok = await service.reviewPost(ADMIN, passed.id, { decision: 'approve' })
    expect(ok).toMatchObject({ status: 'published', sampleCheckedAt: now.toISOString() })
    expect(admin.audit.at(-1)?.action).toBe('koc_post.sample_passed')
    await expectStatus(service.reviewPost(ADMIN, passed.id, { decision: 'approve' }), 409)

    await expectStatus(service.reviewPost(ADMIN, pulled.id, { decision: 'reject' }), 400)
    const removed = await service.reviewPost(ADMIN, pulled.id, { decision: 'reject', reason: 'Gắn sai sản phẩm.' })
    expect(removed).toMatchObject({ status: 'rejected', publishedAt: null, rejectionReason: 'Gắn sai sản phẩm.' })
    expect(social.published.has(pulled.id)).toBe(false)
    expect(social.published.has(passed.id)).toBe(true)
    expect(admin.audit.at(-1)?.action).toBe('koc_post.unpublished')
    expect(social.notifications.at(-1)).toMatchObject({ kind: 'koc-post-rejected', targetId: pulled.id })
    expect(await service.queue(ADMIN, 'sampled')).toEqual([])
  })

  it('rejects products with a note and only reviews pending products', async () => {
    const product = products.add(KOC.id, 'pending')
    const queue = await service.productQueue(ADMIN)
    expect(queue.map(item => item.id)).toEqual([product.id])
    await expectStatus(service.reviewProduct(ADMIN, product.id, { decision: 'reject' }), 400)
    const rejected = await service.reviewProduct(ADMIN, product.id, { decision: 'reject', note: 'Link không đúng sản phẩm.' })
    expect(rejected).toMatchObject({ status: 'rejected', reviewNote: 'Link không đúng sản phẩm.' })
    expect(social.notifications.at(-1)).toMatchObject({ kind: 'product-rejected', userId: KOC.id })
    expect(admin.audit.at(-1)).toMatchObject({ action: 'shop_product.rejected', details: { from: 'pending', to: 'rejected' } })
    await expectStatus(service.reviewProduct(ADMIN, product.id, { decision: 'approve' }), 409)
    await expectStatus(service.reviewProduct(ADMIN, '00000000-0000-4000-8000-000000000000', { decision: 'approve' }), 404)

    // No self-notification when the admin reviews their own product.
    const own = products.add(ADMIN.id, 'pending')
    const before = social.notifications.length
    await service.reviewProduct(ADMIN, own.id, { decision: 'approve' })
    expect(social.notifications).toHaveLength(before)
  })

  it('does not approve a product twice or one that changed after the reviewer looked at it', async () => {
    const product = products.add(KOC.id, 'pending')
    const seen = { title: product.title, imageUrl: product.imageUrl }
    // KOC đổi ảnh khi người duyệt đang xem bản cũ.
    products.products.get(product.id)!.imageUrl = 'https://down-vn.img.susercontent.com/file/new'
    const notifications = social.notifications.length
    const audits = admin.audit.length
    await expectStatus(service.reviewProduct(ADMIN, product.id, { decision: 'approve', expected: seen }), 409,
      'Sản phẩm vừa được KOC sửa. Hãy tải lại để xem bản mới rồi duyệt.')
    expect(products.findById(product.id)).toMatchObject({ status: 'pending' })
    expect(social.notifications).toHaveLength(notifications)
    expect(admin.audit).toHaveLength(audits)

    await service.reviewProduct(ADMIN, product.id, { decision: 'approve', expected: { title: product.title, imageUrl: 'https://down-vn.img.susercontent.com/file/new' } })
    expect(products.findById(product.id)).toMatchObject({ status: 'active' })

    // Hai người duyệt cùng lúc: cả hai đọc 'pending', chỉ người ghi trước thắng; người sau nhận 409, không thông báo/nhật ký thêm.
    const raced = products.add(KOC.id, 'pending')
    const stale = products.findById(raced.id)!
    const findById = products.findById.bind(products)
    let first = true
    products.findById = (id: string) => (id === raced.id && first ? (first = false, { ...stale }) : findById(id))
    products.review(raced.id, 'active', MODERATOR.id, null)
    const beforeNotify = social.notifications.length
    const beforeAudit = admin.audit.length
    await expectStatus(service.reviewProduct(ADMIN, raced.id, { decision: 'reject', note: 'Ảnh không khớp.' }), 409, 'Sản phẩm này đã được xử lý.')
    expect(products.findById(raced.id)).toMatchObject({ status: 'active' })
    expect(social.notifications).toHaveLength(beforeNotify)
    expect(admin.audit).toHaveLength(beforeAudit)
  })

  it('refuses to submit when title and caption together do not fit in a feed post', async () => {
    const draft = await readyDraft('active', { title: 'T'.repeat(120), caption: 'a'.repeat(379) })
    await expectStatus(service.submit(KOC, draft.id), 400, 'Tiêu đề và mô tả cộng lại tối đa 498 ký tự. Hãy rút gọn một chút.')
    // Emoji đếm là một ký tự: 120 + 2 + 370 + 8 = 500 vừa đủ, và không bị cắt (hay tách đôi emoji) khi đăng.
    admin.trusted.add(KOC.id)
    const caption = 'a'.repeat(370) + '😀'.repeat(8)
    await service.updateDraft(KOC, draft.id, input({ title: 'T'.repeat(120), caption }, draft.items.map(item => item.productId)))
    const published = await service.submit(KOC, draft.id)
    expect(published.status).toBe('published')
    expect(social.published.get(draft.id)?.caption).toBe(`${'T'.repeat(120)}\n\n${caption}`)
  })

  it('exposes published posts to the feed with items, similar-item labels and buy links only for products on sale', async () => {
    admin.trusted.add(KOC.id)
    const own = products.add(KOC.id, 'active')
    const fitsy = products.add(ADMIN.id, 'active', 'Quần âu')
    const draft = await service.createDraft(KOC, IMAGES, {
      ...input({}, [own.id, fitsy.id]),
      items: [
        { imageIndex: 0, label: 'Áo', productId: own.id, matchLevel: 'exact' },
        { imageIndex: 1, label: 'Quần', productId: fitsy.id, matchLevel: 'similar' },
      ],
    })
    const published = await service.submit(KOC, draft.id)
    const pending = await service.createDraft(KOC, IMAGES, input({}, [own.id]))
    // Sản phẩm của Fitsy bị ẩn sau khi đăng: vẫn hiện nhãn món nhưng bỏ link mua.
    products.products.get(fitsy.id)!.status = 'hidden'

    const items = await service.publicPosts([published.id, pending.id, 'not-a-uuid'])
    expect(items).toEqual([{
      id: published.id,
      styleTags: ['cong-so'],
      occasionTags: ['di-lam'],
      affiliateDisclosed: true,
      items: [
        { position: 0, label: 'Áo', imageIndex: 0, matchLevel: 'exact', category: null, product: { id: own.id, title: own.title, priceVnd: own.priceVnd, imageUrl: own.imageUrl, buyUrl: `/go/${own.id}?p=${published.id}&i=0` } },
        { position: 1, label: 'Quần', imageIndex: 1, matchLevel: 'similar', category: null, product: null },
      ],
    }])
    expect(await service.publicPosts([])).toEqual([])
  })

  it('deletes a published post: removes the social row and discards the images', async () => {
    admin.trusted.add(KOC.id)
    const post = await service.submit(KOC, (await readyDraft()).id)
    expect(social.published.has(post.id)).toBe(true)
    await expectStatus(service.deletePost(OTHER_KOC, post.id), 404)
    await service.deletePost(KOC, post.id)
    expect(social.published.has(post.id)).toBe(false)
    expect(repository.get(post.id)).toBeNull()
    expect(cleanup.discarded).toEqual([{ keys: ['a.webp', 'b.webp'], reason: 'koc_post_deleted' }])
  })

  it('handles post-delete from the social feed only for the owner of a KOC post', async () => {
    const draft = await readyDraft()
    expect(await service.deleteFromSocial(OTHER_KOC.id, draft.id)).toBe(false)
    expect(await service.deleteFromSocial(KOC.id, 'legacy-post')).toBe(false)
    expect(await service.deleteFromSocial(KOC.id, draft.id)).toBe(true)
    expect(repository.get(draft.id)).toBeNull()
  })

  it('lets the owner and reviewers read unpublished images, not strangers', async () => {
    const draft = await readyDraft()
    expect(await service.canReadImage(KOC, 'a.webp')).toBe(true)
    expect(await service.canReadImage(ADMIN, 'a.webp')).toBe(true)
    expect(await service.canReadImage(MODERATOR, 'b.webp')).toBe(true)
    expect(await service.canReadImage(STRANGER, 'a.webp')).toBe(false)
    expect(await service.canReadImage(OTHER_KOC, 'a.webp')).toBe(false)
    expect(await service.canReadImage(ADMIN, 'unknown.webp')).toBe(false)
    expect(await service.listUserImageKeys(KOC.id)).toEqual(['a.webp', 'b.webp'])
    await service.deleteUserData(KOC.id)
    expect(repository.get(draft.id)).toBeNull()
  })
})
