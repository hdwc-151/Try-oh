import type { PostgresPool } from '../storage/postgres.js'
import type { ShopProductRepository } from './product-repository.js'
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
  created_at: Date | string
  updated_at: Date | string
  shopping_details: ShopProduct['details']
  click_count?: number | string
}

const columns = 'id,owner_id,platform,title,price_vnd,image_url,affiliate_url,sub_id,status,created_at,updated_at,shopping_details'
const toIso = (value: Date | string) => (value instanceof Date ? value : new Date(value)).toISOString()
const fromRow = (row: Row): ShopProduct => ({
  id: row.id,
  ownerId: row.owner_id,
  platform: row.platform,
  title: row.title,
  priceVnd: row.price_vnd === null ? null : Number(row.price_vnd),
  imageUrl: row.image_url,
  affiliateUrl: row.affiliate_url,
  subId: row.sub_id,
  status: row.status,
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
  ...(row.shopping_details ? { details: row.shopping_details } : {}),
})

export class PostgresShopProductRepository implements ShopProductRepository {
  constructor(private readonly pool: PostgresPool) {}

  async listActive(limit: number): Promise<ShopProduct[]> {
    const result = await this.pool.query<Row>(
      `SELECT ${columns} FROM shop_products WHERE status='active' ORDER BY created_at DESC, id DESC LIMIT $1`,
      [limit],
    )
    return result.rows.map(fromRow)
  }

  async listManaged(ownerId: string | null, limit: number): Promise<ManagedShopProduct[]> {
    const result = await this.pool.query<Row>(
      `SELECT ${columns.split(',').map(column => `p.${column}`).join(',')},
        (SELECT count(*) FROM shop_product_events e WHERE e.product_id=p.id AND e.kind='click') AS click_count
       FROM shop_products p WHERE ($1::uuid IS NULL OR p.owner_id=$1) ORDER BY p.created_at DESC, p.id DESC LIMIT $2`,
      [ownerId, limit],
    )
    return result.rows.map(row => ({ ...fromRow(row), clickCount: Number(row.click_count ?? 0) }))
  }

  async findById(id: string): Promise<ShopProduct | null> {
    const result = await this.pool.query<Row>(`SELECT ${columns} FROM shop_products WHERE id=$1`, [id])
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async create(product: NewShopProduct): Promise<ShopProduct | null> {
    const result = await this.pool.query<Row>(
      `INSERT INTO shop_products(id,owner_id,platform,title,price_vnd,image_url,affiliate_url,sub_id,shopping_details)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) ON CONFLICT (owner_id, affiliate_url) DO NOTHING RETURNING ${columns}`,
      [product.id, product.ownerId, product.platform, product.title, product.priceVnd, product.imageUrl, product.affiliateUrl, product.subId, product.details ?? null],
    )
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async setStatus(id: string, status: ShopProductStatus): Promise<ShopProduct | null> {
    const result = await this.pool.query<Row>(
      `UPDATE shop_products SET status=$2, updated_at=now() WHERE id=$1 RETURNING ${columns}`,
      [id, status],
    )
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async update(id: string, edit: ShopProductEdit): Promise<ShopProduct | null> {
    const result = await this.pool.query<Row>(
      `UPDATE shop_products SET title=$2, price_vnd=$3, image_url=$4,
         shopping_details=CASE WHEN $5::boolean THEN $6::jsonb ELSE shopping_details END,
         updated_at=now() WHERE id=$1 RETURNING ${columns}`,
      [id, edit.title, edit.priceVnd, edit.imageUrl, edit.details !== undefined, edit.details ?? null],
    )
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM shop_products WHERE id=$1', [id])
    return (result.rowCount ?? 0) > 0
  }

  async recordClick(productId: string, userId: string | null): Promise<void> {
    await this.pool.query(
      "INSERT INTO shop_product_events(product_id,user_id,kind) SELECT id,$2,'click' FROM shop_products WHERE id=$1",
      [productId, userId],
    )
  }

  async close(): Promise<void> {}
}
