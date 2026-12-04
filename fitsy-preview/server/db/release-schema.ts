import type { PostgresPool } from '../storage/postgres.js'

/** Read-only gate for Fitsy installations managed by Supabase SQL or another migration tool. */
export async function verifyReleaseSchema(pool: PostgresPool): Promise<void> {
  const { rows } = await pool.query(`
    SELECT
      EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='social_polls' AND column_name='audience') AS poll_audience,
      EXISTS (SELECT FROM pg_class WHERE oid=to_regclass('public.generation_requests') AND relrowsecurity) AS private_receipts,
      to_regclass('public.generation_requests_expiry') IS NOT NULL AS receipt_index,
      to_regclass('public.social_poll_votes_user_idx') IS NOT NULL AS vote_index,
      to_regclass('public.user_reports_reporter_idx') IS NOT NULL AS reporter_index,
      to_regclass('public.user_reports_resolved_by_idx') IS NOT NULL AS resolver_index,
      EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='payment_orders' AND column_name='bank_transfer_details') AS transfer_details,
      to_regclass('public.payment_orders_pending_bank_transfer') IS NOT NULL AS pending_transfer_index,
      EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='shop_products' AND column_name='shopping_details') AS shop_details
  `)
  const missing = Object.entries(rows[0] ?? {}).filter(([, present]) => present !== true).map(([name]) => name)
  if (!rows.length || missing.length) throw new Error('Missing Fitsy schema capabilities: ' + missing.join(', ') + '. Check migrations 015, 016, 017, 027 and 028.')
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
    throw new Error('Unexpected client privileges on private Fitsy database objects. Check migrations 016 and 017.')
  }
}
