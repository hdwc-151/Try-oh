// @vitest-environment node
import express from 'express'
import multer from 'multer'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import { AuthError } from '../auth/auth-service.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { createKocAdminRouter } from './koc-admin-router.js'
import { MemoryKocRepository } from './koc-repository.js'
import { createKocFeedRouter, createKocRouter } from './koc-router.js'
import { KocService } from './koc-service.js'
import type { KocFeedPage, KocFeedPost, KocPost, KocPublicPost, KocQueuePost, KocQueueProduct, WishlistItem } from './types.js'
import { FakeAdmin, FakeCleanup, FakeProducts, FakeSocial, makeUser } from './__tests__/doubles.js'

const KOC = makeUser('11111111-1111-4111-8111-111111111111', 'koc')
const ADMIN = makeUser('33333333-3333-4333-8333-333333333333', 'admin')
const MODERATOR = makeUser('44444444-4444-4444-8444-444444444444', 'moderator')
const USER = makeUser('55555555-5555-4555-8555-555555555555', 'user')
const USER_2 = makeUser('66666666-6666-4666-8666-666666666666', 'user')
const CHECKLIST = { color: true, style: true, material: true, brand: true }

describe('KOC HTTP routes', () => {
  let server: Server
  let baseUrl: string
  let currentUser: PublicUser
  let products: FakeProducts
  let social: FakeSocial
  let cleanup: FakeCleanup
  let admin: FakeAdmin
  let saved: string[]
  let png: Buffer

  beforeEach(async () => {
    png = await sharp({ create: { width: 24, height: 16, channels: 3, background: '#c0ffee' } }).png().toBuffer()
    currentUser = KOC
    products = new FakeProducts()
    products.roles[ADMIN.id] = 'admin'
    social = new FakeSocial()
    cleanup = new FakeCleanup()
    saved = []
    const images = {
      save: async () => { const key = `img-${saved.length + 1}.webp`; saved.push(key); return key },
      publicUrl: (key: string) => `/uploads/${encodeURIComponent(key)}`,
    } as unknown as ImageStorage
    admin = new FakeAdmin()
    const service = new KocService(new MemoryKocRepository(), products, social, admin, cleanup, { random: () => 0.9, reportHideThreshold: 2 })
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = currentUser; next() })
    app.use('/api/koc', createKocRouter(service, images, cleanup))
    app.use('/api/admin/koc', createKocAdminRouter(service))
    app.use('/api/koc-feed', createKocFeedRouter(service))
    app.use(((error, _request, response, _next) => {
      const status = error instanceof AuthError ? error.statusCode : error instanceof multer.MulterError ? 400 : 500
      response.status(status).json({ message: error instanceof AuthError ? error.publicMessage : error.message })
    }) as express.ErrorRequestHandler)
    server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()))
  })

  const json = (method: string, path: string, body?: unknown) => fetch(`${baseUrl}${path}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  })
  const upload = (count: number, data: unknown) => {
    const form = new FormData()
    for (let index = 0; index < count; index += 1) form.append('images', new Blob([new Uint8Array(png)], { type: 'image/png' }), `photo-${index}.png`)
    form.append('data', JSON.stringify(data))
    return fetch(`${baseUrl}/api/koc/posts`, { method: 'POST', body: form })
  }

  it('limits KOC Studio to KOC accounts and review routes to admins/moderators', async () => {
    for (const user of [USER, ADMIN, MODERATOR]) {
      currentUser = user
      const response = await fetch(`${baseUrl}/api/koc/posts`)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ message: 'Chỉ tài khoản KOL/KOC dùng được KOC Studio.' })
    }
    for (const user of [USER, KOC]) {
      currentUser = user
      expect((await fetch(`${baseUrl}/api/admin/koc/posts`)).status).toBe(403)
      expect((await json('POST', '/api/admin/koc/products/x/review', { decision: 'approve' })).status).toBe(403)
    }
  })

  it('serves KOC stats to KOC accounts only and validates the range', async () => {
    currentUser = KOC
    const stats = await fetch(`${baseUrl}/api/koc/stats?days=30`)
    expect(stats.status).toBe(200)
    expect(await stats.json()).toMatchObject({ days: 30, totals: { views: 0, itemSaves: 0, remixes: 0, clicks: 0 }, topPosts: [] })
    expect((await fetch(`${baseUrl}/api/koc/stats?days=9`)).status).toBe(400)
    expect((await fetch(`${baseUrl}/api/koc/posts/00000000-0000-4000-8000-00000000ffff/stats`)).status).toBe(404)
    currentUser = USER
    expect((await fetch(`${baseUrl}/api/koc/stats`)).status).toBe(403)
  })

  it('uploads a draft, validates the payload and discards images on failure', async () => {
    expect((await upload(0, {})).status).toBe(400)
    const bad = await upload(1, { items: [{ label: 'Áo', imageIndex: 3 }] })
    expect(bad.status).toBe(400)
    expect(cleanup.discarded).toEqual([{ keys: ['img-1.webp'], reason: 'koc_post_upload_failed' }])

    const product = products.add(KOC.id, 'pending')
    const created = await upload(2, { title: 'Đi làm', items: [{ label: 'Áo', imageIndex: 1, productId: product.id }] })
    expect(created.status).toBe(201)
    const post = await created.json() as KocPost
    expect(post).toMatchObject({ status: 'draft', title: 'Đi làm', imageUrls: ['/uploads/img-2.webp', '/uploads/img-3.webp'] })
    expect(post.items[0]?.product).toMatchObject({ id: product.id, status: 'pending', buyUrl: `/go/${product.id}` })

    const list = await (await fetch(`${baseUrl}/api/koc/posts`)).json() as { items: KocPost[] }
    expect(list.items.map(item => item.id)).toEqual([post.id])
    const taggable = await (await fetch(`${baseUrl}/api/koc/products`)).json() as { items: Array<{ id: string }> }
    expect(taggable.items.map(item => item.id)).toEqual([product.id])
  })

  it('runs the draft -> pending -> approved flow over HTTP', async () => {
    const product = products.add(KOC.id, 'pending')
    const fitsy = products.add(ADMIN.id, 'active', 'Quần âu')
    const post = await (await upload(1, { title: 'Hẹn hò' })).json() as KocPost

    const items = [{ label: 'Áo', imageIndex: 0, productId: product.id, matchLevel: 'exact' }, { label: 'Quần', imageIndex: 0, productId: fitsy.id, matchLevel: 'similar' }]
    const edited = await json('PATCH', `/api/koc/posts/${post.id}`, { title: 'Hẹn hò', caption: 'Tối thứ bảy', styleTags: ['nu-tinh'], occasionTags: ['hen-ho'], scheduledAt: null, rightsConfirmed: true, affiliateDisclosed: true, items })
    expect(edited.status).toBe(200)
    expect((await edited.json() as KocPost).items.map(item => item.matchLevel)).toEqual(['exact', 'similar'])

    const submitted = await json('POST', `/api/koc/posts/${post.id}/submit`)
    expect(submitted.status).toBe(200)
    expect(await submitted.json()).toMatchObject({ status: 'pending', reviewMode: 'full' })
    expect((await json('PATCH', `/api/koc/posts/${post.id}`, { title: 'x' })).status).toBe(409)
    expect(await (await json('POST', `/api/koc/posts/${post.id}/withdraw`)).json()).toMatchObject({ status: 'draft' })
    await json('POST', `/api/koc/posts/${post.id}/submit`)

    currentUser = MODERATOR
    const queue = await (await fetch(`${baseUrl}/api/admin/koc/posts?queue=pending`)).json() as { items: KocQueuePost[] }
    expect(queue.items.map(item => item.id)).toEqual([post.id])
    expect(queue.items[0]?.owner.id).toBe(KOC.id)
    expect(await (await fetch(`${baseUrl}/api/admin/koc/posts?queue=sampled`)).json()).toEqual({ items: [] })

    const blocked = await json('POST', `/api/admin/koc/posts/${post.id}/review`, { decision: 'approve', checklist: CHECKLIST })
    expect(blocked.status).toBe(409)
    expect(await blocked.json()).toEqual({ message: 'Còn sản phẩm chưa được duyệt.' })

    const productQueue = await (await fetch(`${baseUrl}/api/admin/koc/products?status=pending`)).json() as { items: KocQueueProduct[] }
    expect(productQueue.items.map(item => item.id)).toEqual([product.id])
    const reviewed = await json('POST', `/api/admin/koc/products/${product.id}/review`, { decision: 'approve' })
    expect(await reviewed.json()).toMatchObject({ id: product.id, status: 'active' })
    expect((await json('POST', `/api/admin/koc/products/${product.id}/review`, { decision: 'approve' })).status).toBe(409)

    const approved = await json('POST', `/api/admin/koc/posts/${post.id}/review`, { decision: 'approve', checklist: CHECKLIST })
    expect(approved.status).toBe(200)
    expect(await approved.json()).toMatchObject({ status: 'published' })
    expect(social.published.has(post.id)).toBe(true)

    // Người xem bảng tin (mọi role) thấy món, nhãn "Món tương tự", link mua và công bố tiếp thị liên kết.
    currentUser = USER
    const feed = await (await fetch(`${baseUrl}/api/koc-feed/posts?ids=${post.id},not-a-uuid`)).json() as { items: KocPublicPost[] }
    expect(feed.items).toEqual([expect.objectContaining({ id: post.id, affiliateDisclosed: true })])
    expect(feed.items[0]?.items.map(item => [item.label, item.matchLevel, item.product?.buyUrl])).toEqual([
      ['Áo', 'exact', `/go/${product.id}?p=${post.id}&i=0`], ['Quần', 'similar', `/go/${fitsy.id}?p=${post.id}&i=1`],
    ])
    expect(await (await fetch(`${baseUrl}/api/koc-feed/posts`)).json()).toEqual({ items: [] })

    currentUser = KOC
    expect((await fetch(`${baseUrl}/api/koc/posts/${post.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(social.published.has(post.id)).toBe(false)
    expect(cleanup.discarded.at(-1)).toEqual({ keys: ['img-1.webp'], reason: 'koc_post_deleted' })
    expect((await fetch(`${baseUrl}/api/koc/posts/${post.id}`, { method: 'DELETE' })).status).toBe(404)
  })

  it('requires a reason to reject', async () => {
    const product = products.add(KOC.id, 'active')
    const post = await (await upload(1, { title: 'Đi chơi', rightsConfirmed: true, affiliateDisclosed: true, items: [{ label: 'Áo', productId: product.id }] })).json() as KocPost
    await json('POST', `/api/koc/posts/${post.id}/submit`)
    currentUser = ADMIN
    const missing = await json('POST', `/api/admin/koc/posts/${post.id}/review`, { decision: 'reject' })
    expect(missing.status).toBe(400)
    const rejected = await json('POST', `/api/admin/koc/posts/${post.id}/review`, { decision: 'reject', reason: 'Ảnh bị mờ, hãy chụp lại.' })
    expect(await rejected.json()).toMatchObject({ status: 'rejected', rejectionReason: 'Ảnh bị mờ, hãy chụp lại.' })
    expect((await json('POST', '/api/admin/koc/posts/not-a-uuid/review', { decision: 'approve' })).status).toBe(404)
  })
  describe('inspiration feed routes', () => {
    /** A trusted KOC uploads and submits a post, which is published right away. */
    const publishPost = async (title = 'Đi làm') => {
      admin.trusted.add(KOC.id)
      const own = products.add(KOC.id, 'active')
      const fitsy = products.add(ADMIN.id, 'active', 'Quần âu')
      currentUser = KOC
      const post = await (await upload(1, {
        title, rightsConfirmed: true, affiliateDisclosed: true, styleTags: ['cong-so'],
        items: [{ label: 'Áo', productId: own.id, category: 'tops' }, { label: 'Quần', productId: fitsy.id, matchLevel: 'similar' }],
      })).json() as KocPost
      expect(await (await json('POST', `/api/koc/posts/${post.id}/submit`)).json()).toMatchObject({ status: 'published' })
      return { post, own, fitsy }
    }

    it('serves the feed, the detail and saves for any signed-in role', async () => {
      const { post, own } = await publishPost()
      currentUser = USER
      const feed = await fetch(`${baseUrl}/api/koc-feed/inspiration?style=cong-so&limit=5`)
      expect(feed.status).toBe(200)
      expect(feed.headers.get('cache-control')).toBe('private, no-store')
      const page = await feed.json() as KocFeedPage
      expect(page).toMatchObject({ items: [{ id: post.id, itemCount: 2, hasCommission: true, saved: false, owner: { id: KOC.id } }], nextCursor: null })
      expect((await fetch(`${baseUrl}/api/koc-feed/inspiration?limit=99`)).status).toBe(400)
      expect((await fetch(`${baseUrl}/api/koc-feed/inspiration?cursor=%%%`)).status).toBe(400)

      const detail = await (await fetch(`${baseUrl}/api/koc-feed/posts/${post.id}`)).json() as KocFeedPost
      expect(detail.items.map(item => [item.position, item.category, item.product?.id ?? null, item.reportedByMe])).toEqual([
        [0, 'tops', own.id, false], [1, null, expect.any(String), false],
      ])
      const missing = await fetch(`${baseUrl}/api/koc-feed/posts/00000000-0000-4000-8000-00000000ffff`)
      expect(missing.status).toBe(404)
      expect(await missing.json()).toEqual({ message: 'Bài không còn hiển thị.' })

      expect(await (await json('POST', `/api/koc-feed/posts/${post.id}/save`)).json()).toEqual({ saved: true })
      const saved = await (await fetch(`${baseUrl}/api/koc-feed/inspiration?saved=1`)).json() as KocFeedPage
      expect(saved.items.map(card => [card.id, card.saved])).toEqual([[post.id, true]])
      expect(await (await json('DELETE', `/api/koc-feed/posts/${post.id}/save`)).json()).toEqual({ saved: false })
      expect((await json('POST', '/api/koc-feed/posts/nope/save')).status).toBe(404)

      // The old ids endpoint now carries position, category and product id.
      const legacy = await (await fetch(`${baseUrl}/api/koc-feed/posts?ids=${post.id}`)).json() as { items: KocPublicPost[] }
      expect(legacy.items[0]?.items[0]).toMatchObject({ position: 0, category: 'tops', product: { id: own.id } })
    })

    it('manages the wishlist', async () => {
      const { post, own } = await publishPost()
      currentUser = USER
      expect(await (await json('POST', '/api/koc-feed/wishlist', { productId: own.id, sourcePostId: post.id })).json()).toEqual({ wishlisted: true })
      expect((await json('POST', '/api/koc-feed/wishlist', { productId: 'nope' })).status).toBe(404)
      const list = await (await fetch(`${baseUrl}/api/koc-feed/wishlist`)).json() as { items: WishlistItem[] }
      expect(list.items).toEqual([expect.objectContaining({ productId: own.id, available: true, sourcePostId: post.id, buyUrl: `/go/${own.id}` })])
      expect(await (await json('DELETE', `/api/koc-feed/wishlist/${own.id}`)).json()).toEqual({ wishlisted: false })
      expect(await (await fetch(`${baseUrl}/api/koc-feed/wishlist`)).json()).toEqual({ items: [] })
    })

    it('reports items, auto-hides at the threshold and shows reports to reviewers only', async () => {
      const { post } = await publishPost()
      currentUser = KOC
      const own = await json('POST', `/api/koc-feed/posts/${post.id}/items/0/report`, { reason: 'other' })
      expect(own.status).toBe(403)
      expect(await own.json()).toEqual({ message: 'Bạn không thể báo bài của chính mình.' })

      currentUser = USER
      expect((await json('POST', `/api/koc-feed/posts/${post.id}/items/0/report`, { reason: 'bad' })).status).toBe(400)
      expect((await json('POST', `/api/koc-feed/posts/${post.id}/items/0/report`, { reason: 'other', note: 'x'.repeat(301) })).status).toBe(400)
      expect((await json('POST', `/api/koc-feed/posts/${post.id}/items/9/report`, { reason: 'other' })).status).toBe(404)
      expect((await json('POST', `/api/koc-feed/posts/${post.id}/items/abc/report`, { reason: 'other' })).status).toBe(404)
      const first = await json('POST', `/api/koc-feed/posts/${post.id}/items/0/report`, { reason: 'wrong-color', note: 'Màu khác' })
      expect(await first.json()).toEqual({ reported: true, hidden: false })
      const again = await json('POST', `/api/koc-feed/posts/${post.id}/items/0/report`, { reason: 'wrong-color' })
      expect(again.status).toBe(409)
      expect(await again.json()).toEqual({ message: 'Bạn đã báo món này rồi.' })

      currentUser = USER_2
      expect(await (await json('POST', `/api/koc-feed/posts/${post.id}/items/1/report`, { reason: 'wrong-brand' })).json()).toEqual({ reported: true, hidden: true })
      expect(social.published.has(post.id)).toBe(false)
      expect(await (await fetch(`${baseUrl}/api/koc-feed/inspiration`)).json()).toEqual({ items: [], nextCursor: null })
      expect(social.notifications.at(-1)).toMatchObject({ userId: KOC.id, actorId: KOC.id, kind: 'koc-post-report-hidden', targetId: post.id })

      currentUser = MODERATOR
      const queue = await (await fetch(`${baseUrl}/api/admin/koc/posts?queue=pending`)).json() as { items: KocQueuePost[] }
      expect(queue.items).toEqual([expect.objectContaining({
        id: post.id,
        reportHidden: true,
        reports: [
          { position: 0, label: 'Áo', count: 1, reasons: { 'wrong-color': 1 }, notes: ['Màu khác'] },
          { position: 1, label: 'Quần', count: 1, reasons: { 'wrong-brand': 1 }, notes: [] },
        ],
      })])
      expect(JSON.stringify(queue)).not.toContain(USER.id)
      expect(JSON.stringify(queue)).not.toContain(USER_2.id)

      const approved = await json('POST', `/api/admin/koc/posts/${post.id}/review`, { decision: 'approve', checklist: CHECKLIST })
      expect(await approved.json()).toMatchObject({ status: 'published' })
      expect(social.published.has(post.id)).toBe(true)
      expect(await (await fetch(`${baseUrl}/api/admin/koc/posts?queue=pending`)).json()).toEqual({ items: [] })
    })
  })
})
