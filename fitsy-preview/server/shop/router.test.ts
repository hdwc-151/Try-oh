// @vitest-environment node
import ExcelJS from 'exceljs'
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

  beforeEach(async () => {
    repository = new MemoryShopProductRepository()
    currentUser = makeUser('koc-1', 'koc')
    const app = express()
    app.use(express.json())
    app.get('/go/:id', ...createShopRedirectHandler(repository))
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
    const product = await created.json() as { id: string }

    expect((await post('/api/shop/products', { affiliateUrl: 'https://s.shopee.vn/4fy8QRnVdg', title: 'Lặp' })).status).toBe(409)
    expect((await post('/api/shop/products', { affiliateUrl: 'https://example.com', title: 'X' })).status).toBe(400)

    currentUser = makeUser('user-1', 'user')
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

  it('only lets the owner or an admin hide or delete a product, and hidden products stop redirecting', async () => {
    const product = await (await post('/api/shop/products', { affiliateUrl: 's.shopee.vn/AAA', title: 'Váy' })).json() as { id: string }
    const patch = (body: unknown) => fetch(`${baseUrl}/api/shop/products/${product.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })

    currentUser = makeUser('koc-2', 'koc')
    expect((await patch({ status: 'hidden' })).status).toBe(404)

    currentUser = makeUser('admin-1', 'admin')
    expect((await patch({ status: 'hidden' })).status).toBe(200)
    expect((await fetch(`${baseUrl}/go/${product.id}`, { redirect: 'manual' })).status).toBe(404)

    currentUser = makeUser('koc-1', 'koc')
    expect((await fetch(`${baseUrl}/api/shop/products/${product.id}`, { method: 'DELETE' })).status).toBe(204)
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

  it('shows partner shopping details, preserves them on legacy edits, and restricts changes to managers', async () => {
    const input = { affiliateUrl: 's.shopee.vn/LOCAL', title: 'Áo dệt' }
    expect((await post('/api/shop/products', {
      ...input, details: { collection: 'local-workshop', maker: 'Xưởng Mẫu' },
    })).status).toBe(400)
    expect((await post('/api/shop/products', {
      ...input, details: { garmentCategory: 'invalid' },
    })).status).toBe(400)

    const details = {
      collection: 'local-workshop', garmentCategory: 'tops', maker: 'Xưởng Mẫu',
      origin: 'Huế', sizing: 'Đối chiếu vòng ngực với bảng của xưởng.',
    }
    const created = await post('/api/shop/products', { ...input, details: { ...details, maker: '  Xưởng   Mẫu  ', privateNote: 'Internal' } })
    expect(created.status).toBe(201)
    const { id } = await created.json() as { id: string }
    const list = async () => (await (await fetch(`${baseUrl}/api/shop/products`)).json() as { items: Array<Record<string, unknown>> }).items[0]
    const patch = (changes: Record<string, unknown>) => fetch(`${baseUrl}/api/shop/products/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Áo đã sửa', ...changes }),
    })
    expect((await patch({})).status).toBe(200)
    currentUser = makeUser('koc-2', 'koc')
    expect((await patch({ details: null })).status).toBe(404)
    currentUser = makeUser('user-1', 'user')
    expect((await patch({ details: null })).status).toBe(403)
    expect(await list()).toEqual({
      id, platform: 'shopee', title: 'Áo đã sửa', priceVnd: null, imageUrl: null, buyUrl: `/go/${id}`, details,
    })
    currentUser = makeUser('koc-1', 'koc')
    expect((await patch({ details: null })).status).toBe(200)
    expect(await list()).not.toHaveProperty('details')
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
  })
})
