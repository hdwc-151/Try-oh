// @vitest-environment node
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AuthStore } from '../auth/auth-store.js'
import { SqliteShopProductRepository } from './sqlite-product-repository.js'

const product = (id: string, ownerId: string, status?: 'active' | 'pending') => ({
  id, ownerId, platform: 'shopee' as const, title: id, priceVnd: 1000, imageUrl: null, affiliateUrl: `https://s.shopee.vn/${id}`, subId: null, ...(status ? { status } : {}),
})

describe('SqliteShopProductRepository', () => {
  let dir: string
  let dbPath: string
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'fitsy-shop-sqlite-'))
    dbPath = path.join(dir, 'fitting-room.sqlite')
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('adds the review columns to an existing database', () => {
    const legacy = new Database(dbPath)
    legacy.exec(`CREATE TABLE shop_products (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'shopee', title TEXT NOT NULL,
      price_vnd INTEGER, image_url TEXT, affiliate_url TEXT NOT NULL, sub_id TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`)
    legacy.prepare("INSERT INTO shop_products(id,owner_id,title,affiliate_url,created_at,updated_at) VALUES('old','koc','Cũ','https://s.shopee.vn/old','2026-01-01','2026-01-01')").run()
    legacy.close()
    const repository = new SqliteShopProductRepository(dbPath)
    try {
      expect(repository.findById('old')).toMatchObject({ status: 'active', reviewNote: null, reviewedBy: null, reviewedAt: null })
      // Không có bảng users: chỉ trả sản phẩm của chính KOC.
      expect(repository.listTaggable('koc', 10).map(item => item.id)).toEqual(['old'])
      expect(repository.ownerRoles(['koc'])).toEqual({})
    } finally {
      repository.close()
    }
    // Mở lại không thêm cột lần nữa.
    new SqliteShopProductRepository(dbPath).close()
  })

  it('stores review state, lists taggable products and review queues', () => {
    const auth = new AuthStore(dbPath)
    for (const [id, role] of [['koc-1', 'koc'], ['koc-2', 'koc'], ['admin-1', 'admin']] as const) {
      auth.createUser({ id, email: `${id}@test.local`, displayName: id, passwordHash: 'x', passwordSalt: 'x', createdAt: new Date().toISOString(), role })
    }
    const repository = new SqliteShopProductRepository(dbPath)
    try {
      expect(repository.create(product('own-pending', 'koc-1', 'pending'))).toMatchObject({ status: 'pending', reviewNote: null })
      repository.create(product('own-active', 'koc-1', 'active'))
      repository.create(product('own-hidden', 'koc-1')); repository.setStatus('own-hidden', 'hidden')
      repository.create(product('admin-active', 'admin-1'))
      repository.create(product('admin-hidden', 'admin-1')); repository.setStatus('admin-hidden', 'hidden')
      repository.create(product('other-active', 'koc-2'))
      repository.create(product('other-pending', 'koc-2', 'pending'))

      expect(repository.listTaggable('koc-1', 10).map(item => item.id)).toEqual(['admin-active', 'own-active', 'own-pending'])
      expect(repository.listByStatus('pending', 10).map(item => item.id)).toEqual(['own-pending', 'other-pending'])
      expect(repository.listActive(10).map(item => item.id)).not.toContain('own-pending')

      expect(repository.review('other-pending', 'rejected', 'admin-1', 'Sai ảnh.')).toMatchObject({ status: 'rejected', reviewNote: 'Sai ảnh.', reviewedBy: 'admin-1' })
      expect(repository.review('own-pending', 'active', 'admin-1', null)).toMatchObject({ status: 'active', reviewedBy: 'admin-1' })
      expect(repository.review('missing', 'active', 'admin-1', null)).toBeNull()

      // Đã xử lý rồi thì lần duyệt sau (người duyệt thứ hai) không ghi đè.
      expect(repository.review('own-pending', 'rejected', 'admin-1', 'Muộn.')).toBeNull()

      expect(repository.update('own-pending', { title: 'Áo', priceVnd: 1, imageUrl: 'https://down-vn.img.susercontent.com/file/y' })).toMatchObject({ status: 'active', reviewedBy: 'admin-1' })
      // Chỉ về chờ duyệt khi ảnh thật sự đổi.
      expect(repository.update('own-pending', { title: 'Áo mới', priceVnd: 2, imageUrl: 'https://down-vn.img.susercontent.com/file/y' }, { requireReviewOnImageChange: true }))
        .toMatchObject({ status: 'active', reviewedBy: 'admin-1', title: 'Áo mới' })
      expect(repository.update('own-pending', { title: 'Áo mới', priceVnd: 2, imageUrl: 'https://down-vn.img.susercontent.com/file/z' }, { requireReviewOnImageChange: true }))
        .toMatchObject({ status: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null })

      // Ẩn/hiện không đưa được sản phẩm đang chờ duyệt/bị từ chối ra bán.
      expect(repository.setStatus('own-pending', 'active')).toBeNull()
      expect(repository.setStatus('other-pending', 'hidden')).toBeNull()
      expect(repository.findById('own-pending')).toMatchObject({ status: 'pending' })
      expect(repository.setStatus('own-hidden', 'active')).toMatchObject({ status: 'active' })

      // Duyệt kèm bản người duyệt đã xem: khác ảnh thì không duyệt.
      expect(repository.review('own-pending', 'active', 'admin-1', null, { title: 'Áo mới', imageUrl: 'https://down-vn.img.susercontent.com/file/y' })).toBeNull()
      expect(repository.review('own-pending', 'active', 'admin-1', null, { title: 'Áo mới', imageUrl: 'https://down-vn.img.susercontent.com/file/z' })).toMatchObject({ status: 'active' })
      repository.create(product('no-image', 'koc-1', 'pending'))
      expect(repository.review('no-image', 'active', 'admin-1', null, { title: repository.findById('no-image')!.title, imageUrl: null })).toMatchObject({ status: 'active' })

      expect(repository.findManyByIds(['own-active', 'other-active', 'missing', 'own-active']).map(item => item.id).sort()).toEqual(['other-active', 'own-active'])
      expect(repository.findManyByIds([])).toEqual([])
      expect(repository.ownerRoles(['koc-1', 'admin-1', 'ghost'])).toEqual({ 'koc-1': 'koc', 'admin-1': 'admin' })
    } finally {
      repository.close()
      auth.close()
    }
  })
})
