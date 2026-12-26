import type { PostgresPool } from '../storage/postgres.js'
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
  reviewed_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
  click_count?: number | string
}

const columns = 'id,owner_id,platform,title,price_vnd,image_url,affiliate_url,sub_id,status,review_note,reviewed_by,reviewed_at,created_at,updated_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuids = (ids: string[]) => [...new Set(ids.filter(id => UUID.test(id)))]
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
  reviewNote: row.review_note,
  reviewedBy: row.reviewed_by,
  reviewedAt: row.reviewed_at === null ? null : toIso(row.reviewed_at),
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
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
      `INSERT INTO shop_products(id,owner_id,platform,title,price_vnd,image_url,affiliate_url,sub_id,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (owner_id, affiliate_url) DO NOTHING RETURNING ${columns}`,
      [product.id, product.ownerId, product.platform, product.title, product.priceVnd, product.imageUrl, product.affiliateUrl, product.subId, product.status ?? 'active'],
    )
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async setStatus(id: string, status: 'active' | 'hidden'): Promise<ShopProduct | null> {
    const result = await this.pool.query<Row>(
      `UPDATE shop_products SET status=$2, updated_at=now() WHERE id=$1 AND status IN ('active','hidden') RETURNING ${columns}`,
      [id, status],
    )
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async update(id: string, edit: ShopProductEdit, options: { requireReviewOnImageChange?: boolean } = {}): Promise<ShopProduct | null> {
    // Biểu thức trong SET đọc giá trị cũ của dòng, nên "ảnh có đổi không" được so ngay lúc ghi.
    const result = await this.pool.query<Row>(
      `UPDATE shop_products SET title=$2, price_vnd=$3, image_url=$4, updated_at=now(),
         status=CASE WHEN $5::boolean AND image_url IS DISTINCT FROM $4 THEN 'pending' ELSE status END,
         review_note=CASE WHEN $5::boolean AND image_url IS DISTINCT FROM $4 THEN NULL ELSE review_note END,
         reviewed_by=CASE WHEN $5::boolean AND image_url IS DISTINCT FROM $4 THEN NULL ELSE reviewed_by END,
         reviewed_at=CASE WHEN $5::boolean AND image_url IS DISTINCT FROM $4 THEN NULL ELSE reviewed_at END
       WHERE id=$1 RETURNING ${columns}`,
      [id, edit.title, edit.priceVnd, edit.imageUrl, options.requireReviewOnImageChange === true],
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

  async review(id: string, decision: 'active' | 'rejected', reviewerId: string, note: string | null, expected?: ShopProductReviewExpectation): Promise<ShopProduct | null> {
    const result = await this.pool.query<Row>(
      `UPDATE shop_products SET status=$2, review_note=$3, reviewed_by=$4, reviewed_at=now(), updated_at=now()
       WHERE id=$1 AND status='pending' AND (NOT $5::boolean OR (title=$6::text AND image_url IS NOT DISTINCT FROM $7::text))
       RETURNING ${columns}`,
      [id, decision, note, UUID.test(reviewerId) ? reviewerId : null, Boolean(expected), expected?.title ?? null, expected?.imageUrl ?? null],
    )
    return result.rows[0] ? fromRow(result.rows[0]) : null
  }

  async listTaggable(ownerId: string, limit: number): Promise<ShopProduct[]> {
    if (!UUID.test(ownerId)) return []
    const result = await this.pool.query<Row>(
      `SELECT ${columns.split(',').map(column => `p.${column}`).join(',')} FROM shop_products p
       WHERE (p.owner_id=$1 AND p.status IN ('active','pending'))
          OR (p.status='active' AND EXISTS (SELECT 1 FROM profiles r WHERE r.id=p.owner_id AND r.role='admin'))
       ORDER BY p.created_at DESC, p.id DESC LIMIT $2`,
      [ownerId, limit],
    )
    return result.rows.map(fromRow)
  }

  async listByStatus(status: ShopProductStatus, limit: number): Promise<ShopProduct[]> {
    const result = await this.pool.query<Row>(
      `SELECT ${columns} FROM shop_products WHERE status=$1 ORDER BY created_at ASC, id ASC LIMIT $2`,
      [status, limit],
    )
    return result.rows.map(fromRow)
  }

  async findManyByIds(ids: string[]): Promise<ShopProduct[]> {
    const valid = uuids(ids)
    if (!valid.length) return []
    const result = await this.pool.query<Row>(`SELECT ${columns} FROM shop_products WHERE id = ANY($1::uuid[])`, [valid])
    return result.rows.map(fromRow)
  }

  async ownerRoles(ownerIds: string[]): Promise<Record<string, string>> {
    const valid = uuids(ownerIds)
    if (!valid.length) return {}
    const result = await this.pool.query<{ id: string; role: string }>('SELECT id, role FROM profiles WHERE id = ANY($1::uuid[])', [valid])
    return Object.fromEntries(result.rows.map(row => [row.id, row.role]))
  }

  async close(): Promise<void> {}
}
