// @vitest-environment node
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SqliteUserDataRepository } from '../user-data/sqlite-user-data-repository.js'
import { SqliteKocRepository } from './sqlite-koc-repository.js'
import { describeKocRepositoryContract, KOC_ID, OTHER_ID, record } from './__tests__/repository-contract.js'

const setup = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'koc-sqlite-'))
  const databasePath = path.join(directory, 'fitting-room.sqlite')
  // Stand-in for the users table that AuthStore / SqliteAdminRepository create in the shared file.
  const users = new Database(databasePath)
  users.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT NOT NULL, koc_trusted INTEGER NOT NULL DEFAULT 0);
    INSERT INTO users(id, email, display_name) VALUES ('${KOC_ID}', 'koc@example.com', 'KOC'), ('${OTHER_ID}', 'other@example.com', 'Other');`)
  return { directory, databasePath, users }
}

describe('SqliteKocRepository', () => {
  describeKocRepositoryContract(async () => {
    const { directory, databasePath, users } = setup()
    const repository = new SqliteKocRepository(databasePath)
    return {
      repository,
      trust: async (userId: string) => { users.prepare('UPDATE users SET koc_trusted = 1 WHERE id = ?').run(userId) },
      // Relations come from the social store (passed in the filter); admin-hidden social posts are not visible here.
      publish: async post => repository.insert(post),
      follow: async () => undefined,
      block: async () => undefined,
      hideOnSocial: null,
      deleteAccount: async userId => repository.deleteUserData(userId),
      close: async () => {
        users.close()
        rmSync(directory, { recursive: true, force: true })
      },
    }
  })

  it('creates its tables idempotently and works without a koc_trusted column', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'koc-sqlite-'))
    const databasePath = path.join(directory, 'fitting-room.sqlite')
    try {
      const first = new SqliteKocRepository(databasePath)
      const post = first.insert(record())
      first.close()
      const second = new SqliteKocRepository(databasePath)
      expect(second.get(post.id)).toEqual(post)
      // No users table yet (fresh file): owner info is simply empty.
      expect(second.ownerInfo([KOC_ID])).toEqual({})
      const users = new Database(databasePath)
      users.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT NOT NULL);
        INSERT INTO users VALUES ('${KOC_ID}', 'koc@example.com', 'KOC');`)
      users.close()
      expect(second.ownerInfo([KOC_ID])).toEqual({ [KOC_ID]: { name: 'KOC', email: 'koc@example.com', trusted: false } })
      // Items go with their post.
      second.delete(post.id)
      const leftovers = new Database(databasePath)
      expect(leftovers.prepare('SELECT count(*) AS n FROM koc_post_items').get()).toEqual({ n: 0 })
      leftovers.close()
      second.close()
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it('clears saved outfit inspiration when the KOC post or account is deleted, like ON DELETE SET NULL', () => {
    const { directory, databasePath, users } = setup()
    const repository = new SqliteKocRepository(databasePath)
    const outfits = new SqliteUserDataRepository(databasePath)
    try {
      const first = repository.insert(record({ status: 'published', publishedAt: '2026-12-03T00:00:00.000Z' }))
      const second = repository.insert(record({ status: 'published', publishedAt: '2026-12-03T00:00:00.000Z' }))
      const outfit = (id: string, inspirationPostId: string) => ({
        id, frontImageUrl: `/uploads/${id}.webp`, frontImageKey: `${id}.webp`, backImageUrl: null, backImageKey: null, garmentIds: [],
        createdAt: '2026-12-04T00:00:00.000Z', kocItems: [], inspirationPostId, inspirationCredit: true,
      })
      outfits.saveOutfit(OTHER_ID, outfit('one', first.id))
      outfits.saveOutfit(OTHER_ID, outfit('two', second.id))
      // An unknown post is stored as no source, like the PostgreSQL sub-select.
      outfits.saveOutfit(OTHER_ID, outfit('ghost', '00000000-0000-4000-8000-0000000000ff'))
      const sourceOf = (id: string) => outfits.listSavedOutfits(OTHER_ID).find(item => item.id === id)?.inspirationPostId
      expect([sourceOf('one'), sourceOf('two'), sourceOf('ghost')]).toEqual([first.id, second.id, null])

      repository.delete(first.id)
      expect(sourceOf('one')).toBeNull()
      expect(outfits.setInspirationCredit(OTHER_ID, 'one', false)).toBe(false)
      repository.deleteUserData(KOC_ID)
      expect(sourceOf('two')).toBeNull()
    } finally {
      outfits.close()
      repository.close()
      users.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('upgrades a file created before step 3 (category, report_hidden_at and the new tables)', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'koc-sqlite-'))
    const databasePath = path.join(directory, 'fitting-room.sqlite')
    try {
      const old = new Database(databasePath)
      old.exec(`CREATE TABLE koc_posts (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '',
        image_urls TEXT NOT NULL, style_tags TEXT NOT NULL DEFAULT '[]', occasion_tags TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft',
        review_mode TEXT, sampled INTEGER NOT NULL DEFAULT 0, sample_checked_at TEXT, rights_confirmed INTEGER NOT NULL DEFAULT 0,
        affiliate_disclosed INTEGER NOT NULL DEFAULT 0, scheduled_at TEXT, submitted_at TEXT, published_at TEXT, reviewed_by TEXT, reviewed_at TEXT,
        rejection_reason TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE koc_post_items (post_id TEXT NOT NULL REFERENCES koc_posts(id) ON DELETE CASCADE, position INTEGER NOT NULL,
        image_index INTEGER NOT NULL DEFAULT 0, label TEXT NOT NULL, product_id TEXT, match_level TEXT NOT NULL DEFAULT 'exact', PRIMARY KEY (post_id, position));
        INSERT INTO koc_posts(id, owner_id, image_urls, created_at, updated_at) VALUES ('old-post', '${KOC_ID}', '["/uploads/old.webp"]', '2026-01-01', '2026-01-01');
        INSERT INTO koc_post_items(post_id, position, label) VALUES ('old-post', 0, 'Áo');`)
      old.close()
      const repository = new SqliteKocRepository(databasePath)
      expect(repository.get('old-post')).toMatchObject({ reportHiddenAt: null, items: [{ label: 'Áo', category: null }] })
      const post = repository.insert(record({ status: 'published', publishedAt: '2026-12-03T00:00:00.000Z' }))
      repository.savePost(OTHER_ID, post.id, '2026-12-04T00:00:00.000Z')
      expect(repository.savedPostIds(OTHER_ID, [post.id])).toEqual([post.id])
      repository.close()
      // Opening again is a no-op.
      const again = new SqliteKocRepository(databasePath)
      expect(again.get(post.id)?.items[0]?.category).toBe('tops')
      again.close()
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
