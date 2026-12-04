import path from 'node:path'
import { expect, it } from 'vitest'
import { createTestDatabase } from '../__tests__/pglite-pool.js'
import { applyMigrations, loadMigrations } from './migrations.js'
import { verifyReleaseSchema } from './release-schema.js'

it('upgrades a product database in place, preserves an existing account and refuses to replay its external history', async () => {
  const db = await createTestDatabase(false)
  try {
    const migrations = await loadMigrations(path.resolve('supabase/migrations'))
    const appended = migrations.filter(m => m.name >= '016')
    expect(appended.map(m => m.name)).toEqual([
      '016_generation_requests.sql',
      '017_private_backend_permissions.sql',
      '018_outfit_feedback.sql',
      '019_shop_products.sql',
      '020_saved_looks_worn_log.sql',
      '021_garment_attributes.sql',
      '022_starter_closets.sql',
      '023_friend_history_window.sql',
      '024_public_outfit_polls.sql',
      '025_outfit_titles.sql',
      '026_person_image_history.sql',
      '027_direct_bank_transfer.sql',
      '028_shop_product_details.sql',
    ])
    for (const migration of migrations.filter(m => m.name < '016')) await db.pool.query(migration.sql)
    const id = '22442244-2244-4244-8244-224422442244'
    await db.createUser(id, 'upgrade@example.test', 'Existing Fitsy user')
    await expect(verifyReleaseSchema(db.pool)).rejects.toThrow('Missing Fitsy schema')
    await expect(applyMigrations(db.pool, migrations)).rejects.toThrow('Existing Fitsy database')
    for (const migration of appended.slice(0, -1)) await db.pool.query(migration.sql)
    await db.pool.query(`INSERT INTO public.shop_products(id, owner_id, title, affiliate_url)
      VALUES ($1, $1, 'Áo từ phiên bản cũ', 'https://s.shopee.vn/old')`, [id])
    await db.pool.query(appended.at(-1)!.sql)
    await verifyReleaseSchema(db.pool)
    expect((await db.pool.query('SELECT display_name FROM public.profiles WHERE id=$1', [id])).rows[0]?.display_name).toBe('Existing Fitsy user')
    expect((await db.pool.query('SELECT title, shopping_details FROM public.shop_products WHERE id=$1', [id])).rows[0]).toEqual({
      title: 'Áo từ phiên bản cũ', shopping_details: null,
    })
    await db.pool.query('grant select on public.generation_requests to authenticated')
    await expect(verifyReleaseSchema(db.pool)).rejects.toThrow('privileges')
  } finally { await db.close() }
})
