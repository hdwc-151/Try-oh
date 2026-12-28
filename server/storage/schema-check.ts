import type { PostgresPool } from './postgres.js'

/**
 * Cột mà code hiện tại đọc/ghi. Thiếu một cột nghĩa là chưa chạy migration tương ứng
 * và các API liên quan sẽ trả 500. Thêm dòng mới mỗi khi một migration thêm cột bắt buộc.
 */
export const REQUIRED_COLUMNS: ReadonlyArray<{ table: string; column: string; migration: string }> = [
  { table: 'social_profiles', column: 'profile_visibility', migration: '016_profile_visibility.sql' },
  { table: 'social_polls', column: 'audience', migration: '026_poll_audience.sql' },
  { table: 'generation_requests', column: 'request_key', migration: '011_generation_requests.sql' },
  { table: 'saved_looks', column: 'garment_ids', migration: '029_saved_looks_worn_log.sql' },
  { table: 'outfit_worn_log', column: 'garment_ids', migration: '029_saved_looks_worn_log.sql' },
  { table: 'garments', column: 'attributes', migration: '030_garment_attributes.sql' },
  { table: 'outfit_feedback', column: 'removed_id', migration: '027_outfit_feedback.sql' },
  { table: 'shop_products', column: 'affiliate_url', migration: '028_shop_products.sql' },
  { table: 'shop_product_events', column: 'kind', migration: '028_shop_products.sql' },
  { table: 'style_profiles', column: 'profile', migration: '033_style_profiles.sql' },
  { table: 'koc_posts', column: 'status', migration: '034_koc_review.sql' },
  { table: 'koc_post_items', column: 'match_level', migration: '034_koc_review.sql' },
  { table: 'shop_products', column: 'reviewed_by', migration: '034_koc_review.sql' },
  { table: 'profiles', column: 'koc_trusted', migration: '034_koc_review.sql' },
  { table: 'koc_post_items', column: 'category', migration: '035_koc_inspiration.sql' },
  { table: 'koc_post_saves', column: 'post_id', migration: '035_koc_inspiration.sql' },
  { table: 'wishlist_products', column: 'product_id', migration: '035_koc_inspiration.sql' },
  { table: 'koc_item_reports', column: 'reason', migration: '035_koc_inspiration.sql' },
  { table: 'saved_outfits', column: 'inspiration_post_id', migration: '035_koc_inspiration.sql' },
  { table: 'feature_flags', column: 'enabled', migration: '036_feature_flags.sql' },
  { table: 'koc_post_events', column: 'dedupe_key', migration: '037_koc_post_events.sql' },
  { table: 'social_hidden_posts', column: 'post_id', migration: '038_hidden_posts.sql' },
  { table: 'garments', column: 'name_i18n', migration: '039_garment_names.sql' },
  { table: 'wardrobe_analysis_consents', column: 'allowed', migration: '040_wardrobe_analysis_consent.sql' },
  { table: 'onboarding_states', column: 'status', migration: '042_onboarding_states.sql' },
  { table: 'credit_ledger', column: 'generation_key', migration: '043_db_hardening.sql' },
  { table: 'social_hidden_polls', column: 'poll_id', migration: '045_hidden_polls.sql' },
  { table: 'recommendation_impressions', column: 'outfit_ids', migration: '047_recommendation_impressions.sql' },
  { table: 'extraction_reservations', column: 'touched_at', migration: '049_extraction_reservations.sql' },
  { table: 'friend_group_members', column: 'joined_at', migration: '050_social_privacy.sql' },
  { table: 'deleted_account_credits', column: 'credits_left', migration: '051_deleted_account_credits.sql' },
]

/** Trả danh sách migration còn thiếu (rỗng nghĩa là schema đủ). */
export const findMissingMigrations = async (pool: PostgresPool): Promise<string[]> => {
  const result = await pool.query<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns
      where table_schema = 'public' and table_name = any($1::text[])`,
    [[...new Set(REQUIRED_COLUMNS.map(item => item.table))]],
  )
  const present = new Set(result.rows.map(row => `${row.table_name}.${row.column_name}`))
  return [...new Set(REQUIRED_COLUMNS.filter(item => !present.has(`${item.table}.${item.column}`)).map(item => item.migration))]
}
