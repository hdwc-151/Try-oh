// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresShopProductRepository } from './postgres-product-repository.js'

const KOC = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const ADMIN = '00000000-0000-4000-8000-000000000003'
const product = (ownerId: string, affiliateUrl: string, status?: 'active' | 'pending') => ({
  id: randomUUID(), ownerId, platform: 'shopee' as const, title: 'Áo', priceVnd: 1000, imageUrl: null, affiliateUrl, subId: 'fitsy', ...(status ? { status } : {}),
})

describe('PostgresShopProductRepository', () => {
  let test: TestDatabase
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(KOC, 'koc@example.com')
    await test.createUser(OTHER, 'other@example.com')
    await test.createUser(ADMIN, 'admin@example.com')
    await test.db.query("update profiles set role='koc' where id = any($1::uuid[])", [[KOC, OTHER]])
    await test.db.query("update profiles set role='admin' where id=$1", [ADMIN])
  })
  afterEach(async () => { await test.close() })

  it('creates, dedupes per owner, counts clicks and hides products', async () => {
    const repository = new PostgresShopProductRepository(test.pool)
    const created = await repository.create(product(KOC, 'https://s.shopee.vn/A'))
    expect(created).toMatchObject({ ownerId: KOC, status: 'active', subId: 'fitsy' })
    expect(await repository.create(product(KOC, 'https://s.shopee.vn/A'))).toBeNull()
    expect(await repository.create(product(OTHER, 'https://s.shopee.vn/A'))).not.toBeNull()

    await repository.recordClick(created!.id, null)
    await repository.recordClick(created!.id, KOC)
    expect((await repository.listManaged(KOC, 10)).map(item => item.clickCount)).toEqual([2])
    expect(await repository.listManaged(null, 10)).toHaveLength(2)

    const edited = await repository.update(created!.id, { title: 'Tên mới', priceVnd: 194000, imageUrl: 'https://down-vn.img.susercontent.com/file/x' })
    expect(edited).toMatchObject({ title: 'Tên mới', priceVnd: 194000, imageUrl: 'https://down-vn.img.susercontent.com/file/x', affiliateUrl: 'https://s.shopee.vn/A', subId: 'fitsy' })
    expect(await repository.update('00000000-0000-4000-8000-000000000000', { title: 'x', priceVnd: null, imageUrl: null })).toBeNull()

    await repository.setStatus(created!.id, 'hidden')
    expect((await repository.listActive(10)).map(item => item.ownerId)).toEqual([OTHER])
    expect(await repository.delete(created!.id)).toBe(true)
    expect(await repository.findById(created!.id)).toBeNull()
  })
  it('stores review state, lists taggable products and review queues', async () => {
    const repository = new PostgresShopProductRepository(test.pool)
    const pending = (await repository.create(product(KOC, 'https://s.shopee.vn/P', 'pending')))!
    expect(pending).toMatchObject({ status: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null })
    const ownActive = (await repository.create(product(KOC, 'https://s.shopee.vn/A', 'active')))!
    const ownHidden = (await repository.create(product(KOC, 'https://s.shopee.vn/H')))!
    await repository.setStatus(ownHidden.id, 'hidden')
    const adminActive = (await repository.create(product(ADMIN, 'https://s.shopee.vn/AD')))!
    const adminHidden = (await repository.create(product(ADMIN, 'https://s.shopee.vn/ADH')))!
    await repository.setStatus(adminHidden.id, 'hidden')
    const otherActive = (await repository.create(product(OTHER, 'https://s.shopee.vn/O')))!
    const otherPending = (await repository.create(product(OTHER, 'https://s.shopee.vn/OP', 'pending')))!
    // created_at mặc định là now(), có thể trùng mili giây giữa hai lần chèn liền nhau: đặt mốc tăng dần để thứ tự cố định.
    for (const [index, item] of [pending, ownActive, ownHidden, adminActive, adminHidden, otherActive, otherPending].entries()) {
      await test.db.query("update shop_products set created_at = timestamptz '2026-01-01T00:00:00Z' + make_interval(mins => $2::int) where id = $1", [item.id, index])
    }

    expect((await repository.listTaggable(KOC, 10)).map(item => item.id)).toEqual([adminActive.id, ownActive.id, pending.id])
    expect(await repository.listTaggable('not-a-uuid', 10)).toEqual([])
    expect((await repository.listByStatus('pending', 10)).map(item => item.id)).toEqual([pending.id, otherPending.id])
    expect(await repository.listActive(10)).not.toContainEqual(expect.objectContaining({ id: pending.id }))

    const rejected = await repository.review(otherPending.id, 'rejected', ADMIN, 'Ảnh không khớp.')
    expect(rejected).toMatchObject({ status: 'rejected', reviewNote: 'Ảnh không khớp.', reviewedBy: ADMIN })
    expect(typeof rejected?.reviewedAt).toBe('string')
    const approved = await repository.review(pending.id, 'active', ADMIN, null)
    expect(approved).toMatchObject({ status: 'active', reviewNote: null, reviewedBy: ADMIN })
    expect(await repository.review('00000000-0000-4000-8000-000000000000', 'active', ADMIN, null)).toBeNull()

    // Đã xử lý rồi thì không duyệt lại được (hai người duyệt cùng lúc: người sau nhận null).
    expect(await repository.review(pending.id, 'rejected', ADMIN, 'Muộn.')).toBeNull()
    expect(await repository.findById(pending.id)).toMatchObject({ status: 'active', reviewNote: null })

    // requireReviewOnImageChange: chỉ về chờ duyệt khi ảnh thật sự đổi; không bật thì giữ nguyên.
    const kept = await repository.update(pending.id, { title: 'Áo', priceVnd: 1000, imageUrl: 'https://down-vn.img.susercontent.com/file/y' })
    expect(kept).toMatchObject({ status: 'active', reviewedBy: ADMIN })
    const sameImage = await repository.update(pending.id, { title: 'Áo mới', priceVnd: 2000, imageUrl: 'https://down-vn.img.susercontent.com/file/y' }, { requireReviewOnImageChange: true })
    expect(sameImage).toMatchObject({ status: 'active', reviewedBy: ADMIN, title: 'Áo mới' })
    const reset = await repository.update(pending.id, { title: 'Áo mới', priceVnd: 2000, imageUrl: 'https://down-vn.img.susercontent.com/file/z' }, { requireReviewOnImageChange: true })
    expect(reset).toMatchObject({ status: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null })

    // Ẩn/hiện không đưa được sản phẩm đang chờ duyệt/bị từ chối ra bán.
    expect(await repository.setStatus(pending.id, 'active')).toBeNull()
    expect(await repository.setStatus(rejected!.id, 'hidden')).toBeNull()
    expect(await repository.findById(pending.id)).toMatchObject({ status: 'pending' })
    expect(await repository.setStatus(ownHidden.id, 'active')).toMatchObject({ status: 'active' })

    // Duyệt kèm bản người duyệt đã xem: KOC vừa đổi ảnh thì không duyệt; đúng bản thì duyệt.
    const seen = { title: 'Áo mới', imageUrl: 'https://down-vn.img.susercontent.com/file/old' }
    expect(await repository.review(pending.id, 'active', ADMIN, null, seen)).toBeNull()
    expect(await repository.findById(pending.id)).toMatchObject({ status: 'pending' })
    expect(await repository.review(pending.id, 'active', ADMIN, null, { title: 'Áo mới', imageUrl: 'https://down-vn.img.susercontent.com/file/z' }))
      .toMatchObject({ status: 'active' })
    const noImage = (await repository.create(product(KOC, 'https://s.shopee.vn/N', 'pending')))!
    expect(await repository.review(noImage.id, 'active', ADMIN, null, { title: 'Áo', imageUrl: null })).toMatchObject({ status: 'active' })

    expect((await repository.findManyByIds([ownActive.id, otherActive.id, 'bad', '00000000-0000-4000-8000-000000000000'])).map(item => item.id).sort())
      .toEqual([ownActive.id, otherActive.id].sort())
    expect(await repository.findManyByIds([])).toEqual([])
    expect(await repository.ownerRoles([KOC, ADMIN, ADMIN, 'bad'])).toEqual({ [KOC]: 'koc', [ADMIN]: 'admin' })

    // Người duyệt bị xoá: dấu người duyệt về null, sản phẩm vẫn còn.
    await test.db.query('delete from auth.users where id = $1', [ADMIN])
    expect(await repository.findById(rejected!.id)).toMatchObject({ status: 'rejected', reviewedBy: null })
  })
})
