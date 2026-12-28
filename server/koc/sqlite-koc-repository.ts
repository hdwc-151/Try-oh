import Database from 'better-sqlite3'
import type { GarmentCategory } from '../garments/garment.js'
import type {
  KocEventCount, KocEventRecord, KocFeedFilter, KocItemRecord, KocItemReportRecord, KocOwnerInfo, KocPostPatch, KocPostRecord, KocRepository, KocViewerRelations, KocWishlistRecord,
} from './koc-repository.js'
import type { KocEventKind, KocMatchLevel, KocPostStatus, KocReportReason, KocReviewMode } from './types.js'

type PostRow = {
  id: string
  owner_id: string
  title: string
  caption: string
  image_urls: string
  style_tags: string
  occasion_tags: string
  status: KocPostStatus
  review_mode: KocReviewMode | null
  sampled: number
  sample_checked_at: string | null
  rights_confirmed: number
  affiliate_disclosed: number
  scheduled_at: string | null
  submitted_at: string | null
  published_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  rejection_reason: string | null
  report_hidden_at: string | null
  created_at: string
  updated_at: string
}

type ItemRow = {
  post_id: string; position: number; image_index: number; label: string; product_id: string | null; match_level: KocMatchLevel
  category: GarmentCategory | null
}

type ReportRow = {
  id: string; post_id: string; position: number; product_id: string | null; reporter_id: string; reason: KocReportReason
  note: string | null; status: 'open' | 'resolved'; created_at: string
}

const placeholders = (values: unknown[]) => values.map(() => '?').join(',')

const parseList = (value: string): string[] => {
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

const fromRow = (row: PostRow, items: KocItemRecord[]): KocPostRecord => ({
  id: row.id,
  ownerId: row.owner_id,
  title: row.title,
  caption: row.caption,
  imageUrls: parseList(row.image_urls),
  styleTags: parseList(row.style_tags),
  occasionTags: parseList(row.occasion_tags),
  status: row.status,
  reviewMode: row.review_mode,
  sampled: Boolean(row.sampled),
  sampleCheckedAt: row.sample_checked_at,
  rightsConfirmed: Boolean(row.rights_confirmed),
  affiliateDisclosed: Boolean(row.affiliate_disclosed),
  scheduledAt: row.scheduled_at,
  submittedAt: row.submitted_at,
  publishedAt: row.published_at,
  reviewedBy: row.reviewed_by,
  reviewedAt: row.reviewed_at,
  rejectionReason: row.rejection_reason,
  reportHiddenAt: row.report_hidden_at ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  items,
})

/** Trường của patch -> cột; giá trị mảng lưu JSON, boolean lưu 0/1. */
const PATCH_COLUMNS: Record<keyof Omit<KocPostPatch, 'items'>, string> = {
  title: 'title',
  caption: 'caption',
  styleTags: 'style_tags',
  occasionTags: 'occasion_tags',
  status: 'status',
  reviewMode: 'review_mode',
  sampled: 'sampled',
  sampleCheckedAt: 'sample_checked_at',
  rightsConfirmed: 'rights_confirmed',
  affiliateDisclosed: 'affiliate_disclosed',
  scheduledAt: 'scheduled_at',
  submittedAt: 'submitted_at',
  publishedAt: 'published_at',
  reviewedBy: 'reviewed_by',
  reviewedAt: 'reviewed_at',
  rejectionReason: 'rejection_reason',
  reportHiddenAt: 'report_hidden_at',
  updatedAt: 'updated_at',
}

const toSql = (value: unknown) => Array.isArray(value) ? JSON.stringify(value) : typeof value === 'boolean' ? Number(value) : value

/** Bảng bài KOC trong file fitting-room.sqlite dùng chung (chạy local/dev). */
export class SqliteKocRepository implements KocRepository {
  private readonly database: Database.Database

  constructor(databasePath: string) {
    this.database = new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    this.database.pragma('foreign_keys = ON')
    this.database.exec(`CREATE TABLE IF NOT EXISTS koc_posts (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      image_urls TEXT NOT NULL,
      style_tags TEXT NOT NULL DEFAULT '[]',
      occasion_tags TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      review_mode TEXT,
      sampled INTEGER NOT NULL DEFAULT 0,
      sample_checked_at TEXT,
      rights_confirmed INTEGER NOT NULL DEFAULT 0,
      affiliate_disclosed INTEGER NOT NULL DEFAULT 0,
      scheduled_at TEXT,
      submitted_at TEXT,
      published_at TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS koc_posts_owner_updated_idx ON koc_posts(owner_id, updated_at);
    CREATE INDEX IF NOT EXISTS koc_posts_status_submitted_idx ON koc_posts(status, submitted_at);
    CREATE INDEX IF NOT EXISTS koc_posts_scheduled_idx ON koc_posts(status, scheduled_at);
    CREATE TABLE IF NOT EXISTS koc_post_items (
      post_id TEXT NOT NULL REFERENCES koc_posts(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      image_index INTEGER NOT NULL DEFAULT 0,
      label TEXT NOT NULL,
      product_id TEXT,
      match_level TEXT NOT NULL DEFAULT 'exact',
      PRIMARY KEY (post_id, position)
    );
    CREATE INDEX IF NOT EXISTS koc_post_items_product_idx ON koc_post_items(product_id);`)
    // Tương đương migration 030: cột mới thêm có kiểm tra để chạy lại được trên file cũ.
    this.addColumn('koc_post_items', 'category', 'TEXT')
    this.addColumn('koc_posts', 'report_hidden_at', 'TEXT')
    this.database.exec(`CREATE INDEX IF NOT EXISTS koc_posts_published_feed_idx ON koc_posts(status, published_at, id);
    CREATE TABLE IF NOT EXISTS koc_post_saves (
      user_id TEXT NOT NULL,
      post_id TEXT NOT NULL REFERENCES koc_posts(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, post_id)
    );
    CREATE INDEX IF NOT EXISTS koc_post_saves_post_idx ON koc_post_saves(post_id);
    CREATE TABLE IF NOT EXISTS wishlist_products (
      user_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      source_post_id TEXT REFERENCES koc_posts(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, product_id)
    );
    CREATE INDEX IF NOT EXISTS wishlist_products_product_idx ON wishlist_products(product_id);
    CREATE TABLE IF NOT EXISTS koc_item_reports (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES koc_posts(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      product_id TEXT,
      reporter_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      UNIQUE (post_id, position, reporter_id)
    );
    CREATE INDEX IF NOT EXISTS koc_item_reports_open_idx ON koc_item_reports(post_id, status);
    CREATE INDEX IF NOT EXISTS koc_item_reports_reporter_idx ON koc_item_reports(reporter_id);`)
    // Tương đương migration 032: số liệu tương tác ẩn danh.
    this.database.exec(`CREATE TABLE IF NOT EXISTS koc_post_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id TEXT NOT NULL REFERENCES koc_posts(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL,
      position INTEGER,
      user_id TEXT,
      kind TEXT NOT NULL,
      day TEXT NOT NULL,
      dedupe_key TEXT,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS koc_post_events_dedupe_idx ON koc_post_events(dedupe_key) WHERE dedupe_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS koc_post_events_owner_day_idx ON koc_post_events(owner_id, day);
    CREATE INDEX IF NOT EXISTS koc_post_events_post_day_idx ON koc_post_events(post_id, day);`)
  }

  insert(post: KocPostRecord): KocPostRecord {
    this.database.transaction(() => {
      this.database.prepare(`INSERT INTO koc_posts(id, owner_id, title, caption, image_urls, style_tags, occasion_tags, status,
        review_mode, sampled, sample_checked_at, rights_confirmed, affiliate_disclosed, scheduled_at, submitted_at, published_at,
        reviewed_by, reviewed_at, rejection_reason, report_hidden_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(post.id, post.ownerId, post.title, post.caption, JSON.stringify(post.imageUrls), JSON.stringify(post.styleTags),
          JSON.stringify(post.occasionTags), post.status, post.reviewMode, Number(post.sampled), post.sampleCheckedAt,
          Number(post.rightsConfirmed), Number(post.affiliateDisclosed), post.scheduledAt, post.submittedAt, post.publishedAt,
          post.reviewedBy, post.reviewedAt, post.rejectionReason, post.reportHiddenAt ?? null, post.createdAt, post.updatedAt)
      this.writeItems(post.id, post.items)
    })()
    return this.get(post.id)!
  }

  get(id: string): KocPostRecord | null {
    const row = this.database.prepare('SELECT * FROM koc_posts WHERE id = ?').get(id) as PostRow | undefined
    return row ? this.attachItems([row])[0] ?? null : null
  }

  listByOwner(ownerId: string, limit: number): KocPostRecord[] {
    return this.select('WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?', [ownerId, limit])
  }

  update(id: string, from: KocPostStatus[], patch: KocPostPatch): KocPostRecord | null {
    const changed = this.database.transaction(() => {
      const current = this.database.prepare('SELECT status FROM koc_posts WHERE id = ?').get(id) as { status: KocPostStatus } | undefined
      if (!current || !from.includes(current.status)) return false
      const sets: string[] = []
      const values: unknown[] = []
      for (const [field, column] of Object.entries(PATCH_COLUMNS)) {
        const value = patch[field as keyof typeof PATCH_COLUMNS]
        if (value === undefined) continue
        sets.push(`${column} = ?`)
        values.push(toSql(value))
      }
      if (sets.length) this.database.prepare(`UPDATE koc_posts SET ${sets.join(', ')} WHERE id = ?`).run(...values, id)
      if (patch.items) {
        this.database.prepare('DELETE FROM koc_post_items WHERE post_id = ?').run(id)
        this.writeItems(id, patch.items)
      }
      return true
    })()
    return changed ? this.get(id) : null
  }

  delete(id: string): boolean {
    return this.database.transaction(() => {
      this.clearOutfitInspiration('= ?', [id])
      return this.database.prepare('DELETE FROM koc_posts WHERE id = ?').run(id).changes > 0
    })()
  }

  listPublishedByIds(ids: string[]): KocPostRecord[] {
    if (!ids.length) return []
    return this.select(`WHERE status = 'published' AND id IN (${ids.map(() => '?').join(',')})`, ids)
  }

  listPending(limit: number): KocPostRecord[] {
    return this.select("WHERE status = 'pending' ORDER BY submitted_at IS NULL, submitted_at, id LIMIT ?", [limit])
  }

  listSampleQueue(limit: number): KocPostRecord[] {
    return this.select(`WHERE status IN ('published','scheduled') AND sampled = 1 AND sample_checked_at IS NULL
      ORDER BY submitted_at IS NULL, submitted_at, id LIMIT ?`, [limit])
  }

  listDue(nowIso: string, limit: number): KocPostRecord[] {
    // Mốc thời gian lưu dạng ISO (UTC) nên so sánh chuỗi đúng thứ tự thời gian.
    return this.select("WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ? ORDER BY scheduled_at, id LIMIT ?", [nowIso, limit])
  }

  imageOwners(imageUrls: string[]): string[] {
    if (!imageUrls.length) return []
    const rows = this.database.prepare(`SELECT DISTINCT p.owner_id FROM koc_posts p, json_each(p.image_urls) image
      WHERE image.value IN (${imageUrls.map(() => '?').join(',')}) LIMIT 20`).all(...imageUrls) as Array<{ owner_id: string }>
    return rows.map(row => row.owner_id)
  }

  listUserImageUrls(userId: string): string[] {
    const rows = this.database.prepare(`SELECT DISTINCT image.value AS url FROM koc_posts p, json_each(p.image_urls) image
      WHERE p.owner_id = ?`).all(userId) as Array<{ url: string }>
    return rows.map(row => row.url)
  }

  /** Xoá tài khoản: bài của người dùng (cascade món, lượt lưu, báo cáo trên bài), bài đã lưu, "Muốn mua" và báo cáo đã gửi. */
  deleteUserData(userId: string): void {
    this.database.transaction(() => {
      this.clearOutfitInspiration('IN (SELECT id FROM koc_posts WHERE owner_id = ?)', [userId])
      this.database.prepare('DELETE FROM koc_posts WHERE owner_id = ?').run(userId)
      this.database.prepare('DELETE FROM koc_post_saves WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM wishlist_products WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM koc_item_reports WHERE reporter_id = ?').run(userId)
      // Giữ số liệu của KOC khác nhưng bỏ dấu vết người xem (giống ON DELETE SET NULL của PostgreSQL).
      this.database.prepare('DELETE FROM koc_post_events WHERE owner_id = ?').run(userId)
      this.database.prepare('UPDATE koc_post_events SET user_id = NULL WHERE user_id = ?').run(userId)
    })()
  }

  ownerInfo(userIds: string[]): Record<string, KocOwnerInfo> {
    const ids = [...new Set(userIds)]
    if (!ids.length) return {}
    // Bảng users do AuthStore tạo; cột koc_trusted do SqliteAdminRepository thêm.
    const columns = this.database.pragma('table_info(users)') as Array<{ name: string }>
    if (!columns.length) return {}
    const trusted = columns.some(column => column.name === 'koc_trusted') ? 'koc_trusted' : '0'
    const rows = this.database.prepare(`SELECT id, display_name, email, ${trusted} AS koc_trusted FROM users
      WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as Array<{ id: string; display_name: string | null; email: string | null; koc_trusted: number }>
    return Object.fromEntries(rows.map(row => [row.id, { name: row.display_name ?? '', email: row.email ?? '', trusted: Boolean(row.koc_trusted) }]))
  }

  /**
   * SQLite không JOIN được dữ liệu social (lưu JSON) nên theo dõi / chặn lấy từ `relations`.
   * Bài admin ẩn trên social không lọc được ở đây: KocService lọc lại bằng social.visibleCreatorPostIds.
   */
  listPublished(filter: KocFeedFilter): KocPostRecord[] {
    const following = filter.relations?.followingIds ?? []
    if (filter.followingOnly && !following.length) return []
    const where = ["status = 'published'", 'published_at IS NOT NULL']
    const values: unknown[] = []
    this.excludeBlocked(where, values, filter.viewerId, filter.relations)
    if (filter.before) {
      where.push('(published_at < ? OR (published_at = ? AND id < ?))')
      values.push(filter.before.publishedAt, filter.before.publishedAt, filter.before.id)
    }
    if (filter.styleTags.length) {
      where.push(`EXISTS (SELECT 1 FROM json_each(koc_posts.style_tags) tag WHERE tag.value IN (${placeholders(filter.styleTags)}))`)
      values.push(...filter.styleTags)
    }
    if (filter.occasionTags.length) {
      where.push(`EXISTS (SELECT 1 FROM json_each(koc_posts.occasion_tags) tag WHERE tag.value IN (${placeholders(filter.occasionTags)}))`)
      values.push(...filter.occasionTags)
    }
    if (filter.followingOnly) {
      where.push(`owner_id IN (${placeholders(following)})`)
      values.push(...following)
    }
    if (filter.savedOnly) {
      where.push('EXISTS (SELECT 1 FROM koc_post_saves sv WHERE sv.post_id = koc_posts.id AND sv.user_id = ?)')
      values.push(filter.viewerId)
    }
    return this.select(`WHERE ${where.join(' AND ')} ORDER BY published_at DESC, id DESC LIMIT ?`, [...values, filter.limit])
  }

  getPublishedForViewer(id: string, viewerId: string, relations: KocViewerRelations | null): KocPostRecord | null {
    const where = ['id = ?', "status = 'published'", 'published_at IS NOT NULL']
    const values: unknown[] = [id]
    this.excludeBlocked(where, values, viewerId, relations)
    return this.select(`WHERE ${where.join(' AND ')}`, values)[0] ?? null
  }

  savePost(userId: string, postId: string, createdAt: string): void {
    this.database.prepare('INSERT OR IGNORE INTO koc_post_saves(user_id, post_id, created_at) VALUES (?,?,?)').run(userId, postId, createdAt)
  }

  unsavePost(userId: string, postId: string): boolean {
    return this.database.prepare('DELETE FROM koc_post_saves WHERE user_id = ? AND post_id = ?').run(userId, postId).changes > 0
  }

  savedPostIds(userId: string, postIds: string[]): string[] {
    const ids = [...new Set(postIds)]
    if (!ids.length) return []
    const rows = this.database.prepare(`SELECT post_id FROM koc_post_saves WHERE user_id = ? AND post_id IN (${placeholders(ids)})`)
      .all(userId, ...ids) as Array<{ post_id: string }>
    return rows.map(row => row.post_id)
  }

  addWishlist(record: KocWishlistRecord): void {
    this.database.prepare(`INSERT INTO wishlist_products(user_id, product_id, source_post_id, created_at) VALUES (?,?,?,?)
      ON CONFLICT (user_id, product_id) DO UPDATE SET source_post_id = COALESCE(excluded.source_post_id, wishlist_products.source_post_id)`)
      .run(record.userId, record.productId, record.sourcePostId, record.createdAt)
  }

  removeWishlist(userId: string, productId: string): boolean {
    return this.database.prepare('DELETE FROM wishlist_products WHERE user_id = ? AND product_id = ?').run(userId, productId).changes > 0
  }

  listWishlist(userId: string, limit: number): KocWishlistRecord[] {
    const rows = this.database.prepare(`SELECT product_id, source_post_id, created_at FROM wishlist_products WHERE user_id = ?
      ORDER BY created_at DESC, product_id DESC LIMIT ?`).all(userId, limit) as Array<{ product_id: string; source_post_id: string | null; created_at: string }>
    return rows.map(row => ({ userId, productId: row.product_id, sourcePostId: row.source_post_id, createdAt: row.created_at }))
  }

  wishlistedProductIds(userId: string, productIds: string[]): string[] {
    const ids = [...new Set(productIds)]
    if (!ids.length) return []
    const rows = this.database.prepare(`SELECT product_id FROM wishlist_products WHERE user_id = ? AND product_id IN (${placeholders(ids)})`)
      .all(userId, ...ids) as Array<{ product_id: string }>
    return rows.map(row => row.product_id)
  }

  insertReport(report: KocItemReportRecord): boolean {
    return this.database.prepare(`INSERT OR IGNORE INTO koc_item_reports(id, post_id, position, product_id, reporter_id, reason, note, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(report.id, report.postId, report.position, report.productId, report.reporterId, report.reason,
      report.note, report.status, report.createdAt).changes > 0
  }

  countOpenReporters(postId: string): number {
    const row = this.database.prepare(`SELECT count(DISTINCT reporter_id) AS n FROM koc_item_reports WHERE post_id = ? AND status = 'open'`)
      .get(postId) as { n: number }
    return row.n
  }

  listOpenReports(postIds: string[]): KocItemReportRecord[] {
    const ids = [...new Set(postIds)]
    if (!ids.length) return []
    const rows = this.database.prepare(`SELECT * FROM koc_item_reports WHERE status = 'open' AND post_id IN (${placeholders(ids)})
      ORDER BY created_at, id`).all(...ids) as ReportRow[]
    return rows.map(row => ({
      id: row.id, postId: row.post_id, position: row.position, productId: row.product_id, reporterId: row.reporter_id,
      reason: row.reason, note: row.note, status: row.status, createdAt: row.created_at,
    }))
  }

  reportedPositions(userId: string, postId: string): number[] {
    const rows = this.database.prepare('SELECT DISTINCT position FROM koc_item_reports WHERE reporter_id = ? AND post_id = ? ORDER BY position')
      .all(userId, postId) as Array<{ position: number }>
    return rows.map(row => row.position)
  }

  resolveReports(postId: string, createdUpTo?: string): number {
    // Mốc thời gian lưu dạng ISO (UTC) nên so sánh chuỗi đúng thứ tự thời gian.
    return this.database.prepare(`UPDATE koc_item_reports SET status = 'resolved'
      WHERE post_id = ? AND status = 'open' AND (? IS NULL OR created_at <= ?)`).run(postId, createdUpTo ?? null, createdUpTo ?? null).changes
  }

  recordEvent(event: KocEventRecord): boolean {
    return this.database.prepare(`INSERT INTO koc_post_events(post_id, owner_id, position, user_id, kind, day, dedupe_key, created_at)
      SELECT id, ?, ?, ?, ?, ?, ?, ? FROM koc_posts WHERE id = ?
      ON CONFLICT DO NOTHING`)
      .run(event.ownerId, event.position, event.userId, event.kind, event.day, event.dedupeKey, event.createdAt, event.postId).changes > 0
  }

  eventCounts(filter: { ownerId: string; postId?: string; sinceDay: string | null }): KocEventCount[] {
    const rows = this.database.prepare(`SELECT post_id, position, kind, day, COUNT(*) AS count FROM koc_post_events
      WHERE owner_id = ? AND (? IS NULL OR post_id = ?) AND (? IS NULL OR day >= ?)
      GROUP BY post_id, position, kind, day`)
      .all(filter.ownerId, filter.postId ?? null, filter.postId ?? null, filter.sinceDay, filter.sinceDay) as Array<{
        post_id: string; position: number | null; kind: KocEventKind; day: string; count: number
      }>
    return rows.map(row => ({ postId: row.post_id, position: row.position, kind: row.kind, day: row.day, count: Number(row.count) }))
  }

  /** Mạng xã hội SQLite không lưu ngày bắt đầu theo dõi, nên không có xu hướng người theo dõi. */
  newFollowersByDay(): null {
    return null
  }

  close(): void {
    this.database.close()
  }

  /**
   * Giống FK saved_outfits.inspiration_post_id ON DELETE SET NULL của PostgreSQL: SQLite thêm cột bằng ALTER
   * nên không có khoá ngoại. Bảng saved_outfits do SqliteUserDataRepository tạo (cùng tệp), có thể chưa có.
   */
  private clearOutfitInspiration(condition: string, values: unknown[]): void {
    const columns = this.database.pragma('table_info(saved_outfits)') as Array<{ name: string }>
    if (!columns.some(column => column.name === 'inspiration_post_id')) return
    this.database.prepare(`UPDATE saved_outfits SET inspiration_post_id = NULL WHERE inspiration_post_id ${condition}`).run(...values)
  }

  private addColumn(table: string, column: string, definition: string): void {
    const columns = this.database.pragma(`table_info(${table})`) as Array<{ name: string }>
    if (!columns.some(existing => existing.name === column)) this.database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  }

  /** Bỏ bài của người có chặn hai chiều với người xem (chủ bài luôn thấy bài mình). */
  private excludeBlocked(where: string[], values: unknown[], viewerId: string, relations: KocViewerRelations | null): void {
    const blocked = (relations?.blockedIds ?? []).filter(id => id !== viewerId)
    if (!blocked.length) return
    where.push(`owner_id NOT IN (${placeholders(blocked)})`)
    values.push(...blocked)
  }

  private writeItems(postId: string, items: KocItemRecord[]): void {
    const insert = this.database.prepare(
      'INSERT INTO koc_post_items(post_id, position, image_index, label, product_id, match_level, category) VALUES (?,?,?,?,?,?,?)')
    for (const item of items) insert.run(postId, item.position, item.imageIndex, item.label, item.productId, item.matchLevel, item.category ?? null)
  }

  private select(where: string, values: unknown[]): KocPostRecord[] {
    const rows = this.database.prepare(`SELECT * FROM koc_posts ${where}`).all(...values) as PostRow[]
    return this.attachItems(rows)
  }

  private attachItems(rows: PostRow[]): KocPostRecord[] {
    if (!rows.length) return []
    const items = this.database.prepare(`SELECT * FROM koc_post_items WHERE post_id IN (${rows.map(() => '?').join(',')})
      ORDER BY post_id, position`).all(...rows.map(row => row.id)) as ItemRow[]
    const byPost = new Map<string, KocItemRecord[]>()
    for (const item of items) {
      const list = byPost.get(item.post_id) ?? []
      list.push({
        position: item.position, imageIndex: item.image_index, label: item.label, productId: item.product_id,
        matchLevel: item.match_level, category: item.category ?? null,
      })
      byPost.set(item.post_id, list)
    }
    return rows.map(row => fromRow(row, byPost.get(row.id) ?? []))
  }
}
