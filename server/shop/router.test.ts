// @vitest-environment node
import ExcelJS from 'exceljs'
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import { AuthError } from '../auth/auth-service.js'
import { parseProductImport } from './product-import.js'
import { normalizeAffiliateUrl, normalizeImageUrl, normalizePrice, ShopInputError } from './product-input.js'
import { MemoryShopProductRepository } from './product-repository.js'
import { createShopRedirectHandler, createShopRouter } from './router.js'

const makeUser = (id: string, role: PublicUser['role']): PublicUser => ({
  id, email: `${id}@example.com`, displayName: id, createdAt: new Date().toISOString(), role, status: 'active',
})

describe('shop input', () => {
  it('accepts Shopee links only and adds https when missing', () => {
    expect(normalizeAffiliateUrl('s.shopee.vn/4fy8QRnVdg')).toBe('https://s.shopee.vn/4fy8QRnVdg')
    expect(normalizeAffiliateUrl('http://shopee.vn/product/1/2#x')).toBe('https://shopee.vn/product/1/2')
    expect(() => normalizeAffiliateUrl('https://evil.example/s.shopee.vn')).toThrow(ShopInputError)
    expect(() => normalizeAffiliateUrl('https://s.shopee.vn.evil.example/a')).toThrow(ShopInputError)
    expect(() => normalizeAffiliateUrl('javascript:alert(1)')).toThrow(ShopInputError)
  })

  it('parses Vietnamese prices and limits images to the Shopee CDN', () => {
    expect(normalizePrice('₫225.000')).toBe(225000)
    expect(normalizePrice('')).toBeNull()
    // Giá rút gọn trong file xuất của Shopee.
    expect(normalizePrice('194,0k')).toBe(194000)
    expect(normalizePrice('55,5k')).toBe(55500)
    expect(normalizePrice('1,0tr')).toBe(1000000)
    expect(normalizePrice('7,3tr')).toBe(7300000)
    expect(normalizeImageUrl('https://down-vn.img.susercontent.com/file/abc')).toBe('https://down-vn.img.susercontent.com/file/abc')
    expect(() => normalizeImageUrl('https://example.com/a.jpg')).toThrow(ShopInputError)
  })
})

describe('shop import', () => {
  it('maps columns by header and prefers the affiliate short-link column', async () => {
    const csv = [
      'Tên sản phẩm,Giá,Link sản phẩm,Link ưu đãi,Link ảnh,Tỉ lệ hoa hồng',
      'Áo phao,"₫194.000",https://shopee.vn/product/1/2,https://s.shopee.vn/AAA,https://down-vn.img.susercontent.com/file/x,20%',
      'Thiếu link,1000,,,,',
      ',,,,,',
    ].join('\n')
    const parsed = await parseProductImport(Buffer.from(`﻿${csv}`))
    expect(parsed.items).toEqual([{
      row: 2, title: 'Áo phao', priceVnd: 194000, affiliateUrl: 'https://s.shopee.vn/AAA',
      imageUrl: 'https://down-vn.img.susercontent.com/file/x', subId: null,
    }])
    expect(parsed.errors).toEqual([{ row: 3, message: 'Thiếu link sản phẩm.' }])
  })

  it('reads xlsx files with hyperlink cells', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Sheet1')
    sheet.addRow(['Product Name', 'Price', 'Offer Link'])
    sheet.addRow(['Quần jean', 205000, { text: 'link', hyperlink: 'https://s.shopee.vn/BBB' }])
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
    const parsed = await parseProductImport(buffer)
    expect(parsed.items[0]).toMatchObject({ title: 'Quần jean', priceVnd: 205000, affiliateUrl: 'https://s.shopee.vn/BBB' })
  })

  it('rejects a file without the required columns', async () => {
    await expect(parseProductImport(Buffer.from('a,b\n1,2'))).rejects.toThrow(ShopInputError)
  })
})

describe('shop HTTP routes', () => {
  let server: Server
  let baseUrl: string
  let currentUser: PublicUser
  let repository: MemoryShopProductRepository
  let kocClicks: Array<[string, unknown, unknown]>

  beforeEach(async () => {
    repository = new MemoryShopProductRepository()
    currentUser = makeUser('koc-1', 'koc')
    const app = express()
    app.use(express.json())
    kocClicks = []
    app.get('/go/:id', ...createShopRedirectHandler(repository, async (productId, postId, position) => { kocClicks.push([productId, postId, position]) }))
    app.use((request, _response, next) => { request.authUser = currentUser; next() })
    app.use('/api/shop', createShopRouter(repository))
    app.use(((error, _request, response, _next) => {
      response.status(error instanceof AuthError ? error.statusCode : 500).json({ message: error.message })
    }) as express.ErrorRequestHandler)
    server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()))
  })

  const post = (path: string, body: unknown) => fetch(`${baseUrl}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })

  it('lets a KOC add a product, hides the affiliate link from shoppers and counts clicks via /go', async () => {
    const created = await post('/api/shop/products', { affiliateUrl: 'https://s.shopee.vn/4fy8QRnVdg', title: 'Áo khoác', priceVnd: '₫194.000' })
    expect(created.status).toBe(201)
    const product = await created.json() as { id: string; status: string }
    expect(product).toMatchObject({ status: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null })

    expect((await post('/api/shop/products', { affiliateUrl: 'https://s.shopee.vn/4fy8QRnVdg', title: 'Lặp' })).status).toBe(409)
    expect((await post('/api/shop/products', { affiliateUrl: 'https://example.com', title: 'X' })).status).toBe(400)

    // Chưa duyệt: chưa hiện trong cửa hàng và chưa mua được.
    currentUser = makeUser('user-1', 'user')
    expect((await (await fetch(`${baseUrl}/api/shop/products`)).json() as { items: unknown[] }).items).toEqual([])
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(404)
    await repository.review(product.id, 'active', 'admin-1', null)

    const list = await (await fetch(`${baseUrl}/api/shop/products`)).json() as { items: Array<Record<string, unknown>> }
    expect(list.items).toEqual([{ id: product.id, platform: 'shopee', title: 'Áo khoác', priceVnd: 194000, imageUrl: null, buyUrl: `/go/${product.id}` }])
    expect((await post('/api/shop/products', { affiliateUrl: 'https://s.shopee.vn/x', title: 'X' })).status).toBe(403)

    const go = await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })
    expect(go.status).toBe(302)
    expect(go.headers.get('location')).toBe('https://s.shopee.vn/4fy8QRnVdg')
    expect((await fetch(`${baseUrl}/go/not-a-uuid`, { redirect: 'manual' })).status).toBe(404)

    currentUser = makeUser('koc-1', 'koc')
    const managed = await (await fetch(`${baseUrl}/api/shop/products/manage`)).json() as { items: Array<{ clickCount: number }> }
    expect(managed.items[0]?.clickCount).toBe(1)
  })

  it('passes the KOC post and item of a buy link on for attribution, without blocking the redirect', async () => {
    currentUser = makeUser('admin-1', 'admin')
    const product = await (await post('/api/shop/products', { affiliateUrl: 'https://s.shopee.vn/attr', title: 'Áo' })).json() as { id: string }
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(302)
    expect(kocClicks).toEqual([])
    expect((await fetch(`${baseUrl}/go/${product.id}?p=post-1&i=2`, { redirect: 'manual' })).status).toBe(302)
    expect(kocClicks).toEqual([[product.id, 'post-1', '2']])
  })

  it('only lets the owner or an admin hide or delete a product, and hidden products stop redirecting', async () => {
    const product = await (await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/AAA', title: 'Váy' })).json() as { id: string }
    await repository.review(product.id, 'active', 'admin-1', null)
    const patch = (body: unknown) => fetch(`${baseUrl}/api/shop/products/${product.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })

    currentUser = makeUser('koc-2', 'koc')
    expect((await patch({ status: 'hidden' })).status).toBe(404)

    currentUser = makeUser('admin-1', 'admin')
    expect((await patch({ status: 'hidden' })).status).toBe(200)
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(404)

    currentUser = makeUser('koc-1', 'koc')
    expect((await patch({ status: 'active' })).status).toBe(200)
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(302)
    expect((await fetch(`${baseUrl}/api/shop/products/${product.id}`, { method: 'DELETE' })).status).toBe(204)
  })

  it('keeps KOC products out of the shop until reviewed and stops owners from approving themselves', async () => {
    const product = await (await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/PEND', title: 'Áo chờ duyệt' })).json() as { id: string }
    const patch = (body: unknown) => fetch(`${baseUrl}/api/shop/products/${product.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    for (const status of ['active', 'hidden']) {
      const response = await patch({ status })
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ message: 'Sản phẩm đang chờ duyệt hoặc bị từ chối.' })
    }
    expect((await patch({ status: 'pending' })).status).toBe(400)
    // Admin cũng không duyệt qua PATCH: việc duyệt có ghi nhật ký riêng.
    currentUser = makeUser('admin-1', 'admin')
    expect((await patch({ status: 'active' })).status).toBe(409)

    await repository.review(product.id, 'rejected', 'admin-1', 'Ảnh không khớp sản phẩm.')
    currentUser = makeUser('koc-1', 'koc')
    expect((await patch({ status: 'active' })).status).toBe(409)
    const managed = await (await fetch(`${baseUrl}/api/shop/products/manage`)).json() as { items: Array<Record<string, unknown>> }
    expect(managed.items[0]).toMatchObject({ id: product.id, status: 'rejected', reviewNote: 'Ảnh không khớp sản phẩm.', reviewedBy: 'admin-1' })
    expect(typeof managed.items[0]?.reviewedAt).toBe('string')
  })

  it('creates admin products as active, ready to sell', async () => {
    currentUser = makeUser('admin-1', 'admin')
    const created = await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/ADMIN', title: 'Áo của Fitsy' })
    expect(created.status).toBe(201)
    const product = await created.json() as { id: string; status: string }
    expect(product.status).toBe('active')
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(302)
  })

  it('sends a KOC product back to review when its image changes, but not for title or price edits', async () => {
    const product = await (await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/IMG', title: 'Áo', priceVnd: '100000' })).json() as { id: string }
    const patch = (body: unknown) => fetch(`${baseUrl}/api/shop/products/${product.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const image = 'https://down-vn.img.susercontent.com/file/one'
    await repository.review(product.id, 'active', 'admin-1', null)

    expect(await (await patch({ title: 'Áo đẹp', priceVnd: '120000' })).json()).toMatchObject({ status: 'active', reviewedBy: 'admin-1' })
    expect(await (await patch({ title: 'Áo đẹp', priceVnd: '120000', imageUrl: image })).json())
      .toMatchObject({ status: 'pending', imageUrl: image, reviewNote: null, reviewedBy: null, reviewedAt: null })

    // Bị từ chối rồi đổi ảnh: gửi duyệt lại.
    await repository.review(product.id, 'rejected', 'admin-1', 'Sai ảnh.')
    expect(await (await patch({ title: 'Áo đẹp', priceVnd: '120000', imageUrl: `${image}2` })).json()).toMatchObject({ status: 'pending', reviewNote: null })

    // Admin sửa ảnh thì giữ trạng thái.
    await repository.review(product.id, 'active', 'admin-1', null)
    currentUser = makeUser('admin-1', 'admin')
    expect(await (await patch({ title: 'Áo đẹp', imageUrl: image })).json()).toMatchObject({ status: 'active', reviewedBy: 'admin-1' })
  })

  it('does not let a stale hide/show toggle re-activate a product that went back to review', async () => {
    const product = await (await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/RACE', title: 'Áo' })).json() as { id: string }
    await repository.review(product.id, 'active', 'admin-1', null)
    const stale = repository.findById(product.id)!
    // Lần sửa ảnh chạy song song đã đưa sản phẩm về chờ duyệt, nhưng lần ẩn/hiện vẫn đọc bản cũ (đang bán).
    repository.update(product.id, { title: 'Áo', priceVnd: null, imageUrl: 'https://down-vn.img.susercontent.com/file/new' }, { requireReviewOnImageChange: true })
    vi.spyOn(repository, 'findById').mockReturnValueOnce(stale)
    const response = await fetch(`${baseUrl}/api/shop/products/${product.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'active' }),
    })
    expect(response.status).toBe(409)
    expect(repository.findById(product.id)).toMatchObject({ status: 'pending' })
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(404)
  })

  it('lets the owner edit title, price and image, validates them, and keeps the affiliate link', async () => {
    const product = await (await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/EDIT', title: 'Áo cũ', priceVnd: '₫100.000', subId: 'fitsy' })).json() as { id: string }
    const patch = (body: unknown) => fetch(`${baseUrl}/api/shop/products/${product.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })

    const image = 'https://down-vn.img.susercontent.com/file/abc'
    const ok = await patch({ title: '  Áo   mới ', priceVnd: '194,0k', imageUrl: image, affiliateUrl: 'https://evil.example', subId: 'hack' })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toMatchObject({ title: 'Áo mới', priceVnd: 194000, imageUrl: image, affiliateUrl: 'https://s.shopee.vn/EDIT', subId: 'fitsy' })

    // Ô giá/ảnh để trống thì xoá giá/ảnh; ảnh ngoài CDN Shopee và tên trống bị từ chối.
    expect(await (await patch({ title: 'Áo mới', priceVnd: '', imageUrl: '' })).json()).toMatchObject({ priceVnd: null, imageUrl: null })
    expect((await patch({ title: 'Áo mới', imageUrl: 'https://example.com/a.jpg' })).status).toBe(400)
    expect((await patch({ title: '   ' })).status).toBe(400)

    currentUser = makeUser('koc-2', 'koc')
    expect((await patch({ title: 'Cướp' })).status).toBe(404)
    currentUser = makeUser('koc-1', 'koc')
  })

  it('imports a CSV upload and reports duplicates and bad rows', async () => {
    const csv = 'Tên sản phẩm,Link\nÁo,https://s.shopee.vn/A\nÁo lặp,https://s.shopee.vn/A\nSai,https://example.com\n'
    const form = new FormData()
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'links.csv')
    const response = await fetch(`${baseUrl}/api/shop/products/import`, { method: 'POST', body: form })
    expect(await response.json()).toEqual({
      created: 1,
      duplicates: 1,
      errors: [{ row: 4, message: 'Link phải là link Shopee (s.shopee.vn hoặc shopee.vn).' }],
    })
    // KOC nhập file thì sản phẩm cũng chờ duyệt; admin nhập thì bán ngay.
    expect(repository.listManaged('koc-1', 10).map(item => item.status)).toEqual(['pending'])
    currentUser = makeUser('admin-1', 'admin')
    const adminForm = new FormData()
    adminForm.append('file', new Blob(['Tên sản phẩm,Link\nVáy,https://s.shopee.vn/B\n'], { type: 'text/csv' }), 'links.csv')
    expect(await (await fetch(`${baseUrl}/api/shop/products/import`, { method: 'POST', body: adminForm })).json()).toMatchObject({ created: 1 })
    expect(repository.listManaged('admin-1', 10).map(item => item.status)).toEqual(['active'])
  })
})

describe('MemoryShopProductRepository review helpers', () => {
  it('lists taggable products, review queues, lookups and owner roles', () => {
    const repository = new MemoryShopProductRepository({ 'admin-1': 'admin', 'koc-1': 'koc', 'koc-2': 'koc' })
    const add = (id: string, ownerId: string, status: 'active' | 'pending') => repository.create({
      id, ownerId, platform: 'shopee', title: id, priceVnd: null, imageUrl: null, affiliateUrl: `https://s.shopee.vn/${id}`, subId: null, status,
    })
    add('own-active', 'koc-1', 'active')
    add('own-pending', 'koc-1', 'pending')
    add('own-hidden', 'koc-1', 'active'); repository.setStatus('own-hidden', 'hidden')
    add('own-rejected', 'koc-1', 'pending'); repository.review('own-rejected', 'rejected', 'admin-1', 'Không hợp lệ')
    add('admin-active', 'admin-1', 'active')
    add('admin-hidden', 'admin-1', 'active'); repository.setStatus('admin-hidden', 'hidden')
    add('other-active', 'koc-2', 'active')
    add('other-pending', 'koc-2', 'pending')

    expect(repository.listTaggable('koc-1', 10).map(item => item.id)).toEqual(['admin-active', 'own-pending', 'own-active'])
    expect(repository.listTaggable('koc-1', 1).map(item => item.id)).toEqual(['admin-active'])
    expect(repository.listByStatus('pending', 10).map(item => item.id)).toEqual(['own-pending', 'other-pending'])
    expect(repository.findManyByIds(['own-active', 'missing', 'own-active']).map(item => item.id)).toEqual(['own-active'])
    expect(repository.ownerRoles(['admin-1', 'koc-2', 'ghost'])).toEqual({ 'admin-1': 'admin', 'koc-2': 'koc' })
    expect(repository.findById('own-rejected')).toMatchObject({ status: 'rejected', reviewNote: 'Không hợp lệ', reviewedBy: 'admin-1' })
  })
})
