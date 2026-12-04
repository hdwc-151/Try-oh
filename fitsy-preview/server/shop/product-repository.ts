import type { MaybePromise } from '../storage/maybe-promise.js'
import type { ManagedShopProduct, NewShopProduct, ShopProduct, ShopProductEdit, ShopProductStatus } from './types.js'

export interface ShopProductRepository {
  /** Sản phẩm đang hiện, mới nhất trước. */
  listActive(limit: number): MaybePromise<ShopProduct[]>
  /** Mọi sản phẩm của một người (`ownerId` null: của tất cả, cho admin), kèm số click. */
  listManaged(ownerId: string | null, limit: number): MaybePromise<ManagedShopProduct[]>
  findById(id: string): MaybePromise<ShopProduct | null>
  /** Thêm mới; trả null nếu người này đã có sản phẩm cùng link. */
  create(product: NewShopProduct): MaybePromise<ShopProduct | null>
  setStatus(id: string, status: ShopProductStatus): MaybePromise<ShopProduct | null>
  /** Sửa tên, giá, ảnh; trả null nếu sản phẩm không còn. */
  update(id: string, edit: ShopProductEdit): MaybePromise<ShopProduct | null>
  delete(id: string): MaybePromise<boolean>
  recordClick(productId: string, userId: string | null): MaybePromise<void>
  close(): MaybePromise<void>
}

export class MemoryShopProductRepository implements ShopProductRepository {
  private readonly products = new Map<string, ShopProduct>()
  private readonly clicks = new Map<string, number>()

  listActive(limit: number): ShopProduct[] {
    return [...this.products.values()]
      .filter(item => item.status === 'active')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
  }

  listManaged(ownerId: string | null, limit: number): ManagedShopProduct[] {
    return [...this.products.values()]
      .filter(item => ownerId === null || item.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(item => ({ ...item, clickCount: this.clicks.get(item.id) ?? 0 }))
  }

  findById(id: string): ShopProduct | null {
    const item = this.products.get(id)
    return item ? { ...item } : null
  }

  create(product: NewShopProduct): ShopProduct | null {
    for (const item of this.products.values()) {
      if (item.ownerId === product.ownerId && item.affiliateUrl === product.affiliateUrl) return null
    }
    // Tăng dần để thứ tự "mới nhất trước" ổn định khi tạo nhiều sản phẩm trong cùng mili giây.
    const last = [...this.products.values()].reduce((max, item) => Math.max(max, Date.parse(item.createdAt)), 0)
    const now = new Date(Math.max(Date.now(), last + 1)).toISOString()
    const record: ShopProduct = { ...product, status: 'active', createdAt: now, updatedAt: now }
    this.products.set(record.id, record)
    return { ...record }
  }

  setStatus(id: string, status: ShopProductStatus): ShopProduct | null {
    const item = this.products.get(id)
    if (!item) return null
    item.status = status
    item.updatedAt = new Date().toISOString()
    return { ...item }
  }

  update(id: string, edit: ShopProductEdit): ShopProduct | null {
    const item = this.products.get(id)
    if (!item) return null
    Object.assign(item, edit, { updatedAt: new Date().toISOString() })
    return { ...item }
  }

  delete(id: string): boolean {
    this.clicks.delete(id)
    return this.products.delete(id)
  }

  recordClick(productId: string): void {
    if (this.products.has(productId)) this.clicks.set(productId, (this.clicks.get(productId) ?? 0) + 1)
  }

  close(): void {
    this.products.clear()
    this.clicks.clear()
  }
}
