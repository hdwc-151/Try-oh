import path from 'node:path'
import { expect, it } from 'vitest'
import { createTestDatabase } from '../__tests__/pglite-pool.js'
import { applyMigrations, loadMigrations } from './migrations.js'
import { verifyReleaseSchema } from './release-schema.js'

it('upgrades a Try-oh database without replaying its established migration history', async () => {
  const db = await createTestDatabase(false)
  try {
    const migrations = await loadMigrations(path.resolve('supabase/migrations'))
    const appended = migrations.filter(m => m.name >= '026')
    expect(appended.map(m => m.name)).toEqual([
      '026_poll_audience.sql',
      '027_outfit_feedback.sql',
      '028_shop_products.sql',
      '029_saved_looks_worn_log.sql',
      '030_garment_attributes.sql',
      '031_person_image_history.sql',
      '032_free_plan_credits_default.sql',
      '033_style_profiles.sql',
      '034_koc_review.sql',
      '035_koc_inspiration.sql',
      '036_feature_flags.sql',
      '037_koc_post_events.sql',
      '038_hidden_posts.sql',
      '039_garment_names.sql',
      '040_wardrobe_analysis_consent.sql',
      '041_auth_profile_trigger_insert_only.sql',
      '042_onboarding_states.sql',
      '043_db_hardening.sql',
      '044_social_feed_indexes.sql',
      '045_hidden_polls.sql',
      '046_review_indexes.sql',
      '047_recommendation_impressions.sql',
      '048_function_execute_defaults.sql',
      '049_extraction_reservations.sql',
      '050_social_privacy.sql',
      '051_deleted_account_credits.sql',
      '052_drop_social_state.sql',
    ])

    // Try-oh already deployed 001–016 and 022–025. Preserve these checksums and apply only the new tail.
    for (const migration of migrations.filter(m => m.name < '026')) await db.pool.query(migration.sql)
    const id = '22442244-2244-4244-8244-224422442244'
    await db.createUser(id, 'upgrade@example.test', 'Existing Try-oh user')
    await expect(verifyReleaseSchema(db.pool)).rejects.toThrow('Missing Try-oh schema')
    await expect(applyMigrations(db.pool, migrations)).rejects.toThrow('Existing Try-oh database')

    for (const migration of appended) await db.pool.query(migration.sql)
    await verifyReleaseSchema(db.pool)
    expect((await db.pool.query('SELECT display_name FROM public.profiles WHERE id=$1', [id])).rows[0]?.display_name).toBe('Existing Try-oh user')

    const hasLegacySocial = async () => (await db.pool.query("SELECT to_regclass('public.social_state') IS NOT NULL AS kept")).rows[0]?.kept
    expect(await hasLegacySocial()).toBe(false)
    const dropLegacySocial = migrations.find(m => m.name === '052_drop_social_state.sql')!
    await db.pool.query('create table public.social_state (id smallint primary key, data jsonb not null)')
    await db.pool.query(`insert into public.social_state(id, data) values (1, '{"profiles":[{"id":"x"}],"friends":[]}')`)
    await db.pool.query(dropLegacySocial.sql)
    expect(await hasLegacySocial()).toBe(true)
    await db.pool.query("insert into public.social_profiles(user_id, username, invite_code) values ($1, 'upgraded', 'upgrade-code')", [id])
    await db.pool.query(dropLegacySocial.sql)
    expect(await hasLegacySocial()).toBe(false)

    await db.pool.query('grant select on public.generation_requests to authenticated')
    await expect(verifyReleaseSchema(db.pool)).rejects.toThrow('privileges')
  } finally { await db.close() }
})
