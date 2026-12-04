import type { PostgresPool } from './postgres.js'

/**
 * Cột mà code hiện tại đọc/ghi. Thiếu một cột nghĩa là chưa chạy migration tương ứng
 * và các API liên quan sẽ trả 500. Thêm dòng mới mỗi khi một migration thêm cột bắt buộc.
 */
export const REQUIRED_COLUMNS: ReadonlyArray<{ table: string; column: string; migration: string }> = [
  { table: 'social_profiles', column: 'profile_visibility', migration: '014_profile_visibility.sql' },
  { table: 'social_polls', column: 'audience', migration: '015_poll_audience.sql' },
  { table: 'generation_requests', column: 'request_key', migration: '016_generation_requests.sql' },
  { table: 'saved_looks', column: 'garment_ids', migration: '020_saved_looks_worn_log.sql' },
  { table: 'outfit_worn_log', column: 'garment_ids', migration: '020_saved_looks_worn_log.sql' },
  { table: 'garments', column: 'attributes', migration: '021_garment_attributes.sql' },
  { table: 'outfit_feedback', column: 'removed_id', migration: '018_outfit_feedback.sql' },
  { table: 'shop_products', column: 'affiliate_url', migration: '019_shop_products.sql' },
  { table: 'shop_product_events', column: 'kind', migration: '019_shop_products.sql' },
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
