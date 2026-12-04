import Database from 'better-sqlite3'
import type { ShopProductRepository } from './product-repository.js'
import { parseShopProductDetails } from './product-input.js'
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
  created_at: string
  updated_at: string
  shopping_details: string | null
  click_count?: number
}

function readDetails(value: string | null) {
  if (!value) return null
  try { return parseShopProductDetails(JSON.parse(value)) } catch { return null }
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
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  ...(row.shopping_details ? { details: readDetails(row.shopping_details) } : {}),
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
      updated_at TEXT NOT NULL,
      shopping_details TEXT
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
    this.database.transaction(() => {
      const columns = this.database.pragma('table_info(shop_products)') as Array<{ name: string }>
      if (!columns.some(column => column.name === 'shopping_details')) {
        this.database.exec('ALTER TABLE shop_products ADD COLUMN shopping_details TEXT')
      }
    }).immediate()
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
    const result = this.database.prepare(`INSERT INTO shop_products(id,owner_id,platform,title,price_vnd,image_url,affiliate_url,sub_id,status,created_at,updated_at,shopping_details)
      VALUES(?,?,?,?,?,?,?,?,'active',?,?,?) ON CONFLICT(owner_id, affiliate_url) DO NOTHING`)
      .run(product.id, product.ownerId, product.platform, product.title, product.priceVnd, product.imageUrl, product.affiliateUrl, product.subId, now, now,
        product.details ? JSON.stringify(product.details) : null)
    return result.changes === 1 ? this.findById(product.id) : null
  }

  setStatus(id: string, status: ShopProductStatus): ShopProduct | null {
    this.database.prepare('UPDATE shop_products SET status=?, updated_at=? WHERE id=?').run(status, new Date().toISOString(), id)
    return this.findById(id)
  }

  update(id: string, edit: ShopProductEdit): ShopProduct | null {
    this.database.prepare(`UPDATE shop_products SET title=?, price_vnd=?, image_url=?,
      shopping_details=CASE WHEN ? THEN ? ELSE shopping_details END, updated_at=? WHERE id=?`)
      .run(edit.title, edit.priceVnd, edit.imageUrl, Number(edit.details !== undefined), edit.details ? JSON.stringify(edit.details) : null,
        new Date().toISOString(), id)
    return this.findById(id)
  }

  delete(id: string): boolean {
    return this.database.prepare('DELETE FROM shop_products WHERE id=?').run(id).changes === 1
  }

  recordClick(productId: string, userId: string | null): void {
    this.database.prepare("INSERT INTO shop_product_events(product_id,user_id,kind,created_at) SELECT id,?,'click',? FROM shop_products WHERE id=?")
      .run(userId, new Date().toISOString(), productId)
  }

  close(): void {
    this.database.close()
  }
}
