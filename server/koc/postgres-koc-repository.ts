import type pg from 'pg'
import { withTransaction, type PostgresPool } from '../storage/postgres.js'
import type { GarmentCategory } from '../garments/garment.js'
import type {
  KocEventCount, KocEventRecord, KocFeedFilter, KocItemRecord, KocItemReportRecord, KocOwnerInfo, KocPostPatch, KocPostRecord, KocRepository, KocViewerRelations, KocWishlistRecord,
} from './koc-repository.js'
import type { KocEventKind, KocMatchLevel, KocPostStatus, KocReportReason, KocReviewMode } from './types.js'

type Queryable = Pick<pg.PoolClient, 'query'>
type Stamp = Date | string | null

type PostRow = {
  id: string
  owner_id: string
  title: string
  caption: string
  image_urls: string[]
  style_tags: string[]
  occasion_tags: string[]
  status: KocPostStatus
  review_mode: KocReviewMode | null
  sampled: boolean
  sample_checked_at: Stamp
  rights_confirmed: boolean
  affiliate_disclosed: boolean
  scheduled_at: Stamp
  submitted_at: Stamp
  published_at: Stamp
  reviewed_by: string | null
  reviewed_at: Stamp
  rejection_reason: string | null
  report_hidden_at: Stamp
  created_at: Date | string
  updated_at: Date | string
}

type ItemRow = {
  post_id: string; position: number; image_index: number; label: string; product_id: string | null; match_level: KocMatchLevel
  category: GarmentCategory | null
}

type ReportRow = {
  id: string; post_id: string; position: number; product_id: string | null; reporter_id: string; reason: KocReportReason
  note: string | null; status: 'open' | 'resolved'; created_at: Date | string
}

const POST_COLUMNS = `id, owner_id, title, caption, image_urls, style_tags, occasion_tags, status, review_mode, sampled,
  sample_checked_at, rights_confirmed, affiliate_disclosed, scheduled_at, submitted_at, published_at, reviewed_by,
  reviewed_at, rejection_reason, report_hidden_at, created_at, updated_at`
/** Cột của koc_posts có tiền tố bảng (dùng khi JOIN social_posts). */
const KOC_COLUMNS = POST_COLUMNS.split(',').map(column => `k.${column.trim()}`).join(', ')
/** Điều kiện một bài hiện với người xem $1: đã đăng, không bị ẩn trên social, không có chặn hai chiều. */
const VISIBLE_TO_VIEWER = `k.status = 'published' AND k.published_at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM user_blocks b
    WHERE (b.blocker_id = $1::uuid AND b.blocked_id = k.owner_id) OR (b.blocker_id = k.owner_id AND b.blocked_id = $1::uuid))`
/** Khi không có người xem cụ thể (phối lại không kèm id), dùng id rỗng: không ai chặn id này. */
const NO_VIEWER = '00000000-0000-0000-0000-000000000000'

const iso = (value: Stamp): string | null => value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString()

const fromRow = (row: PostRow, items: KocItemRecord[]): KocPostRecord => ({
  id: row.id,
  ownerId: row.owner_id,
  title: row.title,
  caption: row.caption,
  imageUrls: row.image_urls,
  styleTags: row.style_tags,
  occasionTags: row.occasion_tags,
  status: row.status,
  reviewMode: row.review_mode,
  sampled: row.sampled,
  sampleCheckedAt: iso(row.sample_checked_at),
  rightsConfirmed: row.rights_confirmed,
  affiliateDisclosed: row.affiliate_disclosed,
  scheduledAt: iso(row.scheduled_at),
  submittedAt: iso(row.submitted_at),
  publishedAt: iso(row.published_at),
  reviewedBy: row.reviewed_by,
  reviewedAt: iso(row.reviewed_at),
  rejectionReason: row.rejection_reason,
  reportHiddenAt: iso(row.report_hidden_at),
  createdAt: iso(row.created_at)!,
  updatedAt: iso(row.updated_at)!,
  items,
})

/** Trường của patch -> cột và kiểu ép trong câu UPDATE. */
const PATCH_COLUMNS: Record<keyof Omit<KocPostPatch, 'items'>, [string, string]> = {
  title: ['title', ''],
  caption: ['caption', ''],
  styleTags: ['style_tags', '::text[]'],
  occasionTags: ['occasion_tags', '::text[]'],
  status: ['status', ''],
  reviewMode: ['review_mode', ''],
  sampled: ['sampled', '::boolean'],
  sampleCheckedAt: ['sample_checked_at', '::timestamptz'],
  rightsConfirmed: ['rights_confirmed', '::boolean'],
  affiliateDisclosed: ['affiliate_disclosed', '::boolean'],
  scheduledAt: ['scheduled_at', '::timestamptz'],
  submittedAt: ['submitted_at', '::timestamptz'],
  publishedAt: ['published_at', '::timestamptz'],
  reviewedBy: ['reviewed_by', '::uuid'],
  reviewedAt: ['reviewed_at', '::timestamptz'],
  rejectionReason: ['rejection_reason', ''],
  reportHiddenAt: ['report_hidden_at', '::timestamptz'],
  updatedAt: ['updated_at', '::timestamptz'],
}

export class PostgresKocRepository implements KocRepository {
  constructor(private readonly pool: PostgresPool) {}

  async insert(post: KocPostRecord): Promise<KocPostRecord> {
    return withTransaction(this.pool, async client => {
      await client.query(
        `INSERT INTO koc_posts(id, owner_id, title, caption, image_urls, style_tags, occasion_tags, status, review_mode, sampled,
           sample_checked_at, rights_confirmed, affiliate_disclosed, scheduled_at, submitted_at, published_at, reviewed_by,
           reviewed_at, rejection_reason, report_hidden_at, created_at, updated_at)
         VALUES($1,$2,$3,$4,$5::text[],$6::text[],$7::text[],$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [post.id, post.ownerId, post.title, post.caption, post.imageUrls, post.styleTags, post.occasionTags, post.status,
          post.reviewMode, post.sampled, post.sampleCheckedAt, post.rightsConfirmed, post.affiliateDisclosed, post.scheduledAt,
          post.submittedAt, post.publishedAt, post.reviewedBy, post.reviewedAt, post.rejectionReason, post.reportHiddenAt ?? null,
          post.createdAt, post.updatedAt],
      )
      await this.writeItems(client, post.id, post.items)
      return (await this.load(client, post.id))!
    })
  }

  async get(id: string): Promise<KocPostRecord | null> {
    return this.load(this.pool, id)
  }

  async listByOwner(ownerId: string, limit: number): Promise<KocPostRecord[]> {
    return this.select('WHERE owner_id = $1 ORDER BY updated_at DESC, id DESC LIMIT $2', [ownerId, limit])
  }

  async update(id: string, from: KocPostStatus[], patch: KocPostPatch): Promise<KocPostRecord | null> {
    return withTransaction(this.pool, async client => {
      const sets: string[] = []
      const values: unknown[] = [id, from]
      for (const [field, [column, cast]] of Object.entries(PATCH_COLUMNS)) {
        const value = patch[field as keyof typeof PATCH_COLUMNS]
        if (value === undefined) continue
        values.push(value)
        sets.push(`${column} = $${values.length}${cast}`)
      }
      const result = sets.length
        ? await client.query(`UPDATE koc_posts SET ${sets.join(', ')} WHERE id = $1 AND status = ANY($2::text[]) RETURNING id`, values)
        : await client.query('SELECT id FROM koc_posts WHERE id = $1 AND status = ANY($2::text[]) FOR UPDATE', values)
      if (!result.rows.length) return null
      if (patch.items) {
        await client.query('DELETE FROM koc_post_items WHERE post_id = $1', [id])
        await this.writeItems(client, id, patch.items)
      }
      return this.load(client, id)
    })
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM koc_posts WHERE id = $1', [id])
    return (result.rowCount ?? 0) > 0
  }

  async listPublishedByIds(ids: string[]): Promise<KocPostRecord[]> {
    if (!ids.length) return []
    return this.select(`WHERE id = ANY($1::uuid[]) AND status = 'published'`, [ids])
  }

  async listPending(limit: number): Promise<KocPostRecord[]> {
    return this.select(`WHERE status = 'pending' ORDER BY submitted_at ASC NULLS LAST, id LIMIT $1`, [limit])
  }

  async listSampleQueue(limit: number): Promise<KocPostRecord[]> {
    return this.select(
      `WHERE status IN ('published','scheduled') AND sampled AND sample_checked_at IS NULL
       ORDER BY submitted_at ASC NULLS LAST, id LIMIT $1`, [limit])
  }

  async listDue(nowIso: string, limit: number): Promise<KocPostRecord[]> {
    return this.select(`WHERE status = 'scheduled' AND scheduled_at <= $1::timestamptz ORDER BY scheduled_at, id LIMIT $2`, [nowIso, limit])
  }

  async imageOwners(imageUrls: string[]): Promise<string[]> {
    if (!imageUrls.length) return []
    const result = await this.pool.query<{ owner_id: string }>(
      'SELECT DISTINCT owner_id FROM koc_posts WHERE image_urls && $1::text[] LIMIT 20', [imageUrls])
    return result.rows.map(row => row.owner_id)
  }

  async listUserImageUrls(userId: string): Promise<string[]> {
    const result = await this.pool.query<{ url: string }>(
      'SELECT DISTINCT unnest(image_urls) AS url FROM koc_posts WHERE owner_id = $1', [userId])
    return result.rows.map(row => row.url)
  }

  async deleteUserData(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM koc_posts WHERE owner_id = $1', [userId])
  }

  async ownerInfo(userIds: string[]): Promise<Record<string, KocOwnerInfo>> {
    const ids = [...new Set(userIds)]
    if (!ids.length) return {}
    const result = await this.pool.query<{ id: string; display_name: string | null; email: string | null; koc_trusted: boolean }>(
      'SELECT id, display_name, email, koc_trusted FROM profiles WHERE id = ANY($1::uuid[])', [ids])
    return Object.fromEntries(result.rows.map(row => [row.id, { name: row.display_name ?? '', email: row.email ?? '', trusted: Boolean(row.koc_trusted) }]))
  }

  async listPublished(filter: KocFeedFilter): Promise<KocPostRecord[]> {
    // Quan hệ đọc thẳng từ user_blocks / creator_follows nên bỏ qua filter.relations.
    const result = await this.pool.query<PostRow>(
      `SELECT ${KOC_COLUMNS} FROM koc_posts k
       JOIN social_posts s ON s.id = k.id AND s.hidden_at IS NULL
       WHERE ${VISIBLE_TO_VIEWER}
         AND ($2::timestamptz IS NULL OR (k.published_at, k.id) < ($2::timestamptz, $3::uuid))
         AND (cardinality($4::text[]) = 0 OR k.style_tags && $4::text[])
         AND (cardinality($5::text[]) = 0 OR k.occasion_tags && $5::text[])
         AND (NOT $6::boolean OR EXISTS (SELECT 1 FROM creator_follows f WHERE f.follower_id = $1::uuid AND f.creator_id = k.owner_id))
         AND (NOT $7::boolean OR EXISTS (SELECT 1 FROM koc_post_saves sv WHERE sv.user_id = $1::uuid AND sv.post_id = k.id))
       ORDER BY k.published_at DESC, k.id DESC
       LIMIT $8`,
      [filter.viewerId, filter.before?.publishedAt ?? null, filter.before?.id ?? null, filter.styleTags, filter.occasionTags,
        filter.followingOnly, filter.savedOnly, filter.limit])
    return this.attachItems(this.pool, result.rows)
  }

  async getPublishedForViewer(id: string, viewerId: string, _relations: KocViewerRelations | null): Promise<KocPostRecord | null> {
    const result = await this.pool.query<PostRow>(
      `SELECT ${KOC_COLUMNS} FROM koc_posts k
       JOIN social_posts s ON s.id = k.id AND s.hidden_at IS NULL
       WHERE ${VISIBLE_TO_VIEWER} AND k.id = $2::uuid`, [viewerId || NO_VIEWER, id])
    return (await this.attachItems(this.pool, result.rows))[0] ?? null
  }

  async savePost(userId: string, postId: string, createdAt: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO koc_post_saves(user_id, post_id, created_at) VALUES($1, $2, $3::timestamptz) ON CONFLICT (user_id, post_id) DO NOTHING`,
      [userId, postId, createdAt])
  }

  async unsavePost(userId: string, postId: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM koc_post_saves WHERE user_id = $1 AND post_id = $2', [userId, postId])
    return (result.rowCount ?? 0) > 0
  }

  async savedPostIds(userId: string, postIds: string[]): Promise<string[]> {
    if (!postIds.length) return []
    const result = await this.pool.query<{ post_id: string }>(
      'SELECT post_id FROM koc_post_saves WHERE user_id = $1 AND post_id = ANY($2::uuid[])', [userId, [...new Set(postIds)]])
    return result.rows.map(row => row.post_id)
  }

  async addWishlist(record: KocWishlistRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO wishlist_products(user_id, product_id, source_post_id, created_at) VALUES($1, $2, $3::uuid, $4::timestamptz)
       ON CONFLICT (user_id, product_id) DO UPDATE SET source_post_id = COALESCE(EXCLUDED.source_post_id, wishlist_products.source_post_id)`,
      [record.userId, record.productId, record.sourcePostId, record.createdAt])
  }

  async removeWishlist(userId: string, productId: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM wishlist_products WHERE user_id = $1 AND product_id = $2', [userId, productId])
    return (result.rowCount ?? 0) > 0
  }

  async listWishlist(userId: string, limit: number): Promise<KocWishlistRecord[]> {
    const result = await this.pool.query<{ product_id: string; source_post_id: string | null; created_at: Date | string }>(
      `SELECT product_id, source_post_id, created_at FROM wishlist_products WHERE user_id = $1
       ORDER BY created_at DESC, product_id DESC LIMIT $2`, [userId, limit])
    return result.rows.map(row => ({ userId, productId: row.product_id, sourcePostId: row.source_post_id, createdAt: iso(row.created_at)! }))
  }

  async wishlistedProductIds(userId: string, productIds: string[]): Promise<string[]> {
    if (!productIds.length) return []
    const result = await this.pool.query<{ product_id: string }>(
      'SELECT product_id FROM wishlist_products WHERE user_id = $1 AND product_id = ANY($2::uuid[])', [userId, [...new Set(productIds)]])
    return result.rows.map(row => row.product_id)
  }

  async insertReport(report: KocItemReportRecord): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO koc_item_reports(id, post_id, position, product_id, reporter_id, reason, note, status, created_at)
       VALUES($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9::timestamptz)
       ON CONFLICT (post_id, position, reporter_id) DO NOTHING RETURNING id`,
      [report.id, report.postId, report.position, report.productId, report.reporterId, report.reason, report.note, report.status, report.createdAt])
    return result.rows.length > 0
  }

  async countOpenReporters(postId: string): Promise<number> {
    const result = await this.pool.query<{ n: number | string }>(
      `SELECT count(DISTINCT reporter_id)::int AS n FROM koc_item_reports WHERE post_id = $1 AND status = 'open'`, [postId])
    return Number(result.rows[0]?.n ?? 0)
  }

  async listOpenReports(postIds: string[]): Promise<KocItemReportRecord[]> {
    if (!postIds.length) return []
    const result = await this.pool.query<ReportRow>(
      `SELECT id, post_id, position, product_id, reporter_id, reason, note, status, created_at FROM koc_item_reports
       WHERE post_id = ANY($1::uuid[]) AND status = 'open' ORDER BY created_at, id`, [[...new Set(postIds)]])
    return result.rows.map(row => ({
      id: row.id, postId: row.post_id, position: Number(row.position), productId: row.product_id, reporterId: row.reporter_id,
      reason: row.reason, note: row.note, status: row.status, createdAt: iso(row.created_at)!,
    }))
  }

  async reportedPositions(userId: string, postId: string): Promise<number[]> {
    const result = await this.pool.query<{ position: number }>(
      'SELECT DISTINCT position FROM koc_item_reports WHERE reporter_id = $1 AND post_id = $2 ORDER BY position', [userId, postId])
    return result.rows.map(row => Number(row.position))
  }

  async resolveReports(postId: string, createdUpTo?: string): Promise<number> {
    const result = await this.pool.query(`UPDATE koc_item_reports SET status = 'resolved'
      WHERE post_id = $1 AND status = 'open' AND ($2::timestamptz IS NULL OR created_at <= $2::timestamptz)`, [postId, createdUpTo ?? null])
    return result.rowCount ?? 0
  }

  async recordEvent(event: KocEventRecord): Promise<boolean> {
    const result = await this.pool.query(`INSERT INTO koc_post_events(post_id, owner_id, position, user_id, kind, day, dedupe_key, created_at)
      SELECT id, $2, $3, $4, $5, $6::date, $7, $8 FROM koc_posts WHERE id = $1
      ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [event.postId, event.ownerId, event.position, event.userId, event.kind, event.day, event.dedupeKey, event.createdAt])
    return (result.rowCount ?? 0) > 0
  }

  async eventCounts(filter: { ownerId: string; postId?: string; sinceDay: string | null }): Promise<KocEventCount[]> {
    const result = await this.pool.query<{ post_id: string; position: number | null; kind: KocEventKind; day: string; count: string }>(
      `SELECT post_id, position, kind, to_char(day, 'YYYY-MM-DD') AS day, count(*)::text AS count FROM koc_post_events
       WHERE owner_id = $1 AND ($2::uuid IS NULL OR post_id = $2::uuid) AND ($3::date IS NULL OR day >= $3::date)
       GROUP BY post_id, position, kind, day`, [filter.ownerId, filter.postId ?? null, filter.sinceDay])
    return result.rows.map(row => ({ postId: row.post_id, position: row.position, kind: row.kind, day: row.day, count: Number(row.count) }))
  }

  /** Người theo dõi mới theo ngày giờ Việt Nam; người đã bỏ theo dõi không còn dòng nên không tính. */
  async newFollowersByDay(creatorId: string, sinceDay: string): Promise<Array<{ day: string; count: number }>> {
    const result = await this.pool.query<{ day: string; count: string }>(
      `SELECT to_char((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day, count(*)::text AS count
       FROM creator_follows WHERE creator_id = $1 AND (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= $2::date
       GROUP BY 1`, [creatorId, sinceDay])
    return result.rows.map(row => ({ day: row.day, count: Number(row.count) }))
  }

  close(): void {}

  private async writeItems(client: Queryable, postId: string, items: KocItemRecord[]): Promise<void> {
    if (!items.length) return
    const values: unknown[] = [postId]
    const rows = items.map(item => {
      values.push(item.position, item.imageIndex, item.label, item.productId, item.matchLevel, item.category ?? null)
      const n = values.length
      return `($1, $${n - 5}, $${n - 4}, $${n - 3}, $${n - 2}::uuid, $${n - 1}, $${n})`
    })
    await client.query(
      `INSERT INTO koc_post_items(post_id, position, image_index, label, product_id, match_level, category) VALUES ${rows.join(', ')}`, values)
  }

  private async load(db: Queryable, id: string): Promise<KocPostRecord | null> {
    const result = await db.query<PostRow>(`SELECT ${POST_COLUMNS} FROM koc_posts WHERE id = $1`, [id])
    if (!result.rows[0]) return null
    return (await this.attachItems(db, result.rows))[0] ?? null
  }

  private async select(where: string, values: unknown[]): Promise<KocPostRecord[]> {
    const result = await this.pool.query<PostRow>(`SELECT ${POST_COLUMNS} FROM koc_posts ${where}`, values)
    return this.attachItems(this.pool, result.rows)
  }

  private async attachItems(db: Queryable, rows: PostRow[]): Promise<KocPostRecord[]> {
    if (!rows.length) return []
    const items = await db.query<ItemRow>(
      `SELECT post_id, position, image_index, label, product_id, match_level, category FROM koc_post_items
       WHERE post_id = ANY($1::uuid[]) ORDER BY post_id, position`, [rows.map(row => row.id)])
    const byPost = new Map<string, KocItemRecord[]>()
    for (const item of items.rows) {
      const list = byPost.get(item.post_id) ?? []
      list.push({
        position: Number(item.position), imageIndex: Number(item.image_index), label: item.label, productId: item.product_id,
        matchLevel: item.match_level, category: item.category ?? null,
      })
      byPost.set(item.post_id, list)
    }
    return rows.map(row => fromRow(row, byPost.get(row.id) ?? []))
  }
}
