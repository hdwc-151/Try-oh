import type { PostgresPool } from '../storage/postgres.js'

/** Read-only gate for Try-oh installations managed by Supabase SQL or another migration tool. */
export async function verifyReleaseSchema(pool: PostgresPool): Promise<void> {
  const { rows } = await pool.query(`
    SELECT
      EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='social_polls' AND column_name='audience') AS poll_audience,
      EXISTS (SELECT FROM pg_class WHERE oid=to_regclass('public.generation_requests') AND relrowsecurity) AS private_receipts,
      to_regclass('public.generation_requests_expiry') IS NOT NULL AS receipt_index,
      to_regclass('public.social_poll_votes_user_idx') IS NOT NULL AS vote_index,
      to_regclass('public.user_reports_reporter_idx') IS NOT NULL AS reporter_index,
      to_regclass('public.user_reports_resolved_by_idx') IS NOT NULL AS resolver_index
  `)
  const missing = Object.entries(rows[0] ?? {}).filter(([, present]) => present !== true).map(([name]) => name)
  if (!rows.length || missing.length) throw new Error('Missing Try-oh schema capabilities: ' + missing.join(', ') + '. Check the database migration history.')
  const access = await pool.query(`
    SELECT
      NOT EXISTS (SELECT FROM information_schema.table_privileges WHERE table_schema='public' AND table_name='generation_requests'
        AND grantee IN ('PUBLIC','anon','authenticated')) AS receipts_private,
      NOT has_function_privilege('anon','public.handle_new_auth_user()','EXECUTE')
        AND NOT has_function_privilege('authenticated','public.handle_new_auth_user()','EXECUTE') AS signup_private,
      NOT has_function_privilege('anon','public.anonymize_payment_orders_before_profile_delete()','EXECUTE')
        AND NOT has_function_privilege('authenticated','public.anonymize_payment_orders_before_profile_delete()','EXECUTE') AS orders_private
  `)
  if (Object.values(access.rows[0] ?? {}).some(value => value !== true) || !access.rows.length) {
    throw new Error('Unexpected client privileges on private Try-oh database objects. Check the database migration history and grants.')
  }
}
