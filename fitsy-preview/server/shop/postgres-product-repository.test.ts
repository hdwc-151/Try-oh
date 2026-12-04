// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresShopProductRepository } from './postgres-product-repository.js'

const KOC = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const product = (ownerId: string, affiliateUrl: string) => ({
  id: randomUUID(), ownerId, platform: 'shopee' as const, title: 'Áo', priceVnd: 1000, imageUrl: null, affiliateUrl, subId: 'fitsy',
})

describe('PostgresShopProductRepository', () => {
  let test: TestDatabase
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(KOC, 'koc@example.com')
    await test.createUser(OTHER, 'other@example.com')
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

  it('retains partner details when an older client edits other fields and allows an explicit clear', async () => {
    const repository = new PostgresShopProductRepository(test.pool)
    const original = product(KOC, 'https://s.shopee.vn/LOCAL')
    const details = { collection: 'local-workshop' as const, maker: 'Xưởng Mẫu', origin: 'Huế' }
    expect(await repository.create({ ...original, details })).toMatchObject({ details })
    expect(await repository.listActive(10)).toEqual([expect.objectContaining({ details })])

    const edit = { title: 'Áo đã sửa', priceVnd: null, imageUrl: null }
    expect(await repository.update(original.id, edit)).toMatchObject({ title: edit.title, details })
    expect(await repository.update(original.id, { ...edit, details: null })).not.toHaveProperty('details')
  })
})
