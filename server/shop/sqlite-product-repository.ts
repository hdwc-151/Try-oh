import Database from 'better-sqlite3'
import type { ShopProductRepository, ShopProductReviewExpectation } from './product-repository.js'
import type { ManagedShopProduct, NewShopProduct, ShopProduct, ShopProductEdit, ShopProductStatus } from './types.js'

type Row = {
  id: string
  owner_id: string
  platform: ShopProduct['platform']
  title: string
  price_vnd: number | null
  image_url: string | null
  affiliate_url: string
  sub_id: string | null
  status: ShopProductStatus
  review_note: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
  click_count?: number
}

const fromRow = (row: Row): ShopProduct => ({
  id: row.id,
  ownerId: row.owner_id,
  platform: row.platform,
  title: row.title,
  priceVnd: row.price_vnd,
  imageUrl: row.image_url,
  affiliateUrl: row.affiliate_url,
  subId: row.sub_id,
  status: row.status,
  reviewNote: row.review_note ?? null,
  reviewedBy: row.reviewed_by ?? null,
  reviewedAt: row.reviewed_at ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

export class SqliteShopProductRepository implements ShopProductRepository {
  private readonly database: Database.Database

  constructor(databasePath: string) {
    this.database = new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    this.database.pragma('foreign_keys = ON')
    this.database.exec(`CREATE TABLE IF NOT EXISTS shop_products (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'shopee',
      title TEXT NOT NULL,
      price_vnd INTEGER,
      image_url TEXT,
      affiliate_url TEXT NOT NULL,
      sub_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS shop_products_owner_url_idx ON shop_products(owner_id, affiliate_url);
    CREATE INDEX IF NOT EXISTS shop_products_status_created_idx ON shop_products(status, created_at);
    CREATE TABLE IF NOT EXISTS shop_product_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id TEXT NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
      user_id TEXT,
      kind TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS shop_product_events_product_created_idx ON shop_product_events(product_id, created_at);`)
    // Cột duyệt sản phẩm (tương đương migration 029 bên Postgres).
    const existing = new Set((this.database.pragma('table_info(shop_products)') as Array<{ name: string }>).map(column => column.name))
    for (const [name, definition] of [['review_note', 'TEXT'], ['reviewed_by', 'TEXT'], ['reviewed_at', 'TEXT']] as const) {
      if (!existing.has(name)) this.database.exec(`ALTER TABLE shop_products ADD COLUMN ${name} ${definition}`)
    }
  }

  /** Bảng users (AuthStore + cột role của SqliteAdminRepository) nằm chung file; có thể chưa có khi chạy riêng. */
  private hasUserRoles(): boolean {
    const columns = this.database.pragma('table_info(users)') as Array<{ name: string }>
    return columns.some(column => column.name === 'role')
  }

  listActive(limit: number): ShopProduct[] {
    const rows = this.database.prepare("SELECT * FROM shop_products WHERE status='active' ORDER BY created_at DESC, rowid DESC LIMIT ?").all(limit) as Row[]
    return rows.map(fromRow)
  }

  listManaged(ownerId: string | null, limit: number): ManagedShopProduct[] {
    const rows = this.database.prepare(`SELECT p.*, (SELECT count(*) FROM shop_product_events e WHERE e.product_id=p.id AND e.kind='click') AS click_count
      FROM shop_products p WHERE (? IS NULL OR p.owner_id=?) ORDER BY p.created_at DESC, p.rowid DESC LIMIT ?`)
      .all(ownerId, ownerId, limit) as Row[]
    return rows.map(row => ({ ...fromRow(row), clickCount: Number(row.click_count ?? 0) }))
  }

  findById(id: string): ShopProduct | null {
    const row = this.database.prepare('SELECT * FROM shop_products WHERE id=?').get(id) as Row | undefined
    return row ? fromRow(row) : null
  }

  create(product: NewShopProduct): ShopProduct | null {
    const now = new Date().toISOString()
    const result = this.database.prepare(`INSERT INTO shop_products(id,owner_id,platform,title,price_vnd,image_url,affiliate_url,sub_id,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id, affiliate_url) DO NOTHING`)
      .run(product.id, product.ownerId, product.platform, product.title, product.priceVnd, product.imageUrl, product.affiliateUrl, product.subId, product.status ?? 'active', now, now)
    return result.changes === 1 ? this.findById(product.id) : null
  }

  setStatus(id: string, status: 'active' | 'hidden'): ShopProduct | null {
    const result = this.database.prepare("UPDATE shop_products SET status=?, updated_at=? WHERE id=? AND status IN ('active','hidden')")
      .run(status, new Date().toISOString(), id)
    return result.changes === 1 ? this.findById(id) : null
  }

  update(id: string, edit: ShopProductEdit, options: { requireReviewOnImageChange?: boolean } = {}): ShopProduct | null {
    // Biểu thức trong SET đọc giá trị cũ của dòng, nên "ảnh có đổi không" được so ngay lúc ghi.
    const reset = "@review = 1 AND image_url IS NOT @imageUrl"
    this.database.prepare(`UPDATE shop_products SET title=@title, price_vnd=@priceVnd, image_url=@imageUrl, updated_at=@now,
        status=CASE WHEN ${reset} THEN 'pending' ELSE status END,
        review_note=CASE WHEN ${reset} THEN NULL ELSE review_note END,
        reviewed_by=CASE WHEN ${reset} THEN NULL ELSE reviewed_by END,
        reviewed_at=CASE WHEN ${reset} THEN NULL ELSE reviewed_at END
      WHERE id=@id`)
      .run({ id, title: edit.title, priceVnd: edit.priceVnd, imageUrl: edit.imageUrl, now: new Date().toISOString(), review: options.requireReviewOnImageChange ? 1 : 0 })
    return this.findById(id)
  }

  delete(id: string): boolean {
    return this.database.prepare('DELETE FROM shop_products WHERE id=?').run(id).changes === 1
  }

  recordClick(productId: string, userId: string | null): void {
    this.database.prepare("INSERT INTO shop_product_events(product_id,user_id,kind,created_at) SELECT id,?,'click',? FROM shop_products WHERE id=?")
      .run(userId, new Date().toISOString(), productId)
  }

  review(id: string, decision: 'active' | 'rejected', reviewerId: string, note: string | null, expected?: ShopProductReviewExpectation): ShopProduct | null {
    const now = new Date().toISOString()
    const result = this.database.prepare(`UPDATE shop_products SET status=@decision, review_note=@note, reviewed_by=@reviewerId, reviewed_at=@now, updated_at=@now
      WHERE id=@id AND status='pending' AND (@check = 0 OR (title=@title AND image_url IS @imageUrl))`)
      .run({ id, decision, note, reviewerId, now, check: expected ? 1 : 0, title: expected?.title ?? null, imageUrl: expected?.imageUrl ?? null })
    return result.changes === 1 ? this.findById(id) : null
  }

  listTaggable(ownerId: string, limit: number): ShopProduct[] {
    const rows = (this.hasUserRoles()
      ? this.database.prepare(`SELECT p.* FROM shop_products p
          WHERE (p.owner_id=? AND p.status IN ('active','pending'))
             OR (p.status='active' AND EXISTS (SELECT 1 FROM users u WHERE u.id=p.owner_id AND u.role='admin'))
          ORDER BY p.created_at DESC, p.rowid DESC LIMIT ?`).all(ownerId, limit)
      : this.database.prepare(`SELECT * FROM shop_products WHERE owner_id=? AND status IN ('active','pending')
          ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(ownerId, limit)) as Row[]
    return rows.map(fromRow)
  }

  listByStatus(status: ShopProductStatus, limit: number): ShopProduct[] {
    const rows = this.database.prepare('SELECT * FROM shop_products WHERE status=? ORDER BY created_at ASC, rowid ASC LIMIT ?').all(status, limit) as Row[]
    return rows.map(fromRow)
  }

  findManyByIds(ids: string[]): ShopProduct[] {
    const unique = [...new Set(ids)]
    if (!unique.length) return []
    const rows = this.database.prepare('SELECT * FROM shop_products WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(unique)) as Row[]
    return rows.map(fromRow)
  }

  ownerRoles(ownerIds: string[]): Record<string, string> {
    const unique = [...new Set(ownerIds)]
    if (!unique.length || !this.hasUserRoles()) return {}
    const rows = this.database.prepare('SELECT id, role FROM users WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(unique)) as Array<{ id: string; role: string }>
    return Object.fromEntries(rows.map(row => [row.id, row.role]))
  }

  close(): void {
    this.database.close()
  }
}
