// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createTestDatabase } from '../__tests__/pglite-pool.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { PostgresStorageCleanup } from '../storage/storage-cleanup.js'
import { PostgresKocRepository } from './postgres-koc-repository.js'
import { describeKocRepositoryContract, KOC_ID, OTHER_ID, PRODUCT_A, PRODUCT_B, record, REVIEWER_ID } from './__tests__/repository-contract.js'

const setup = async () => {
  const test = await createTestDatabase()
  await test.createUser(KOC_ID, 'koc@example.com', 'KOC')
  await test.createUser(OTHER_ID, 'other@example.com', 'Other')
  await test.createUser(REVIEWER_ID, 'mod@example.com', 'Mod')
  await test.pool.query(
    `insert into shop_products(id, owner_id, title, affiliate_url, status) values
     ($1, $3, 'Áo', 'https://s.shopee.vn/a', 'active'), ($2, $3, 'Quần', 'https://s.shopee.vn/b', 'pending')`,
    [PRODUCT_A, PRODUCT_B, KOC_ID])
  return test
}

describe('PostgresKocRepository', () => {
  describeKocRepositoryContract(async () => {
    const test = await setup()
    const repository = new PostgresKocRepository(test.pool)
    return {
      repository,
      trust: async (userId: string) => { await test.pool.query('update profiles set koc_trusted = true where id = $1', [userId]) },
      publish: async post => {
        const saved = await repository.insert(post)
        await test.pool.query(
          `insert into social_posts(id, owner_id, caption, image_urls, visibility) values ($1, $2, $3, $4::text[], 'public')`,
          [post.id, post.ownerId, post.title, post.imageUrls])
        return saved
      },
      follow: async (followerId, creatorId) => {
        await test.pool.query('insert into creator_follows(follower_id, creator_id) values ($1, $2)', [followerId, creatorId])
      },
      block: async (blockerId, blockedId) => {
        await test.pool.query('insert into user_blocks(blocker_id, blocked_id) values ($1, $2)', [blockerId, blockedId])
      },
      hideOnSocial: async postId => { await test.pool.query('update social_posts set hidden_at = now() where id = $1', [postId]) },
      deleteAccount: async userId => {
        await repository.deleteUserData(userId)
        await test.pool.query('delete from auth.users where id = $1', [userId])
      },
      close: () => test.close(),
    }
  })

  it('keeps items when a tagged product is deleted and cascades on account deletion', async () => {
    const test = await setup()
    try {
      const repository = new PostgresKocRepository(test.pool)
      const post = await repository.insert(record())
      await test.pool.query('delete from shop_products where id = $1', [PRODUCT_A])
      expect((await repository.get(post.id))?.items[0]).toMatchObject({ label: 'Áo', productId: null })
      await test.pool.query('delete from auth.users where id = $1', [KOC_ID])
      expect(await repository.get(post.id)).toBeNull()
    } finally {
      await test.close()
    }
  })

  it('counts new followers per Vietnam day and keeps event counts when a viewer account is deleted', async () => {
    const test = await setup()
    try {
      const repository = new PostgresKocRepository(test.pool)
      // 23:30 UTC ngày 3 là ngày 4 theo giờ Việt Nam.
      await test.pool.query("insert into creator_follows(follower_id, creator_id, created_at) values ($1, $2, '2026-12-03T23:30:00Z'), ($3, $2, '2026-12-01T10:00:00Z')",
        [OTHER_ID, KOC_ID, REVIEWER_ID])
      expect(await repository.newFollowersByDay(KOC_ID, '2026-12-02')).toEqual([{ day: '2026-12-04', count: 1 }])
      const post = await repository.insert(record({ status: 'published', publishedAt: '2026-12-03T00:00:00.000Z' }))
      await repository.recordEvent({ postId: post.id, ownerId: KOC_ID, position: null, userId: REVIEWER_ID, kind: 'view', day: '2026-12-04', dedupeKey: 'x', createdAt: '2026-12-04T00:00:00.000Z' })
      await test.pool.query('delete from auth.users where id = $1', [REVIEWER_ID])
      expect(await repository.eventCounts({ ownerId: KOC_ID, sinceDay: null })).toEqual([{ postId: post.id, position: null, kind: 'view', day: '2026-12-04', count: 1 }])
    } finally {
      await test.close()
    }
  })

  it('enforces the migration constraints', async () => {
    const test = await setup()
    try {
      const repository = new PostgresKocRepository(test.pool)
      await expect(repository.insert(record({ imageUrls: [] }))).rejects.toThrow()
      await expect(repository.insert(record({ status: 'live' as never }))).rejects.toThrow()
      // A failed insert leaves no half-written post behind.
      const bad = record({ items: [{ position: 0, imageIndex: 9, label: 'x', productId: null, matchLevel: 'exact', category: null }] })
      await expect(repository.insert(bad)).rejects.toThrow()
      expect(await repository.get(bad.id)).toBeNull()
    } finally {
      await test.close()
    }
  })

  it('keeps images of unpublished KOC posts out of the storage cleanup queue', async () => {
    const test = await setup()
    try {
      const repository = new PostgresKocRepository(test.pool)
      await repository.insert(record({ imageUrls: ['/uploads/kept.webp'] }))
      const deleted: string[] = []
      const images = { delete: async (key: string) => { deleted.push(key) } } as unknown as ImageStorage
      const cleanup = new PostgresStorageCleanup(test.pool, images)
      await cleanup.enqueue(['kept.webp', 'gone.webp'], 'test')
      await cleanup.runOnce()
      expect(deleted).toEqual(['gone.webp'])
    } finally {
      await test.close()
    }
  })
})
