import type { MaybePromise } from '../storage/maybe-promise.js'
import type { ManagedShopProduct, NewShopProduct, ShopProduct, ShopProductEdit, ShopProductStatus } from './types.js'

/** Tên và ảnh người duyệt đã thấy; khác bản đang lưu thì không duyệt. */
export type ShopProductReviewExpectation = { title: string; imageUrl: string | null }

export interface ShopProductRepository {
  /** Sản phẩm đang hiện, mới nhất trước. */
  listActive(limit: number): MaybePromise<ShopProduct[]>
  /** Mọi sản phẩm của một người (`ownerId` null: của tất cả, cho admin), kèm số click. */
  listManaged(ownerId: string | null, limit: number): MaybePromise<ManagedShopProduct[]>
  findById(id: string): MaybePromise<ShopProduct | null>
  /** Thêm mới; trả null nếu người này đã có sản phẩm cùng link. */
  create(product: NewShopProduct): MaybePromise<ShopProduct | null>
  /**
   * Ẩn/hiện sản phẩm đã duyệt. Chỉ đổi khi trạng thái hiện tại là 'active' hoặc 'hidden' (kiểm tra ngay trong
   * câu UPDATE, nên không ghi đè được 'pending' vừa đặt bởi một lần sửa ảnh chạy song song).
   * Trả null nếu sản phẩm không còn hoặc đang chờ duyệt/bị từ chối.
   */
  setStatus(id: string, status: 'active' | 'hidden'): MaybePromise<ShopProduct | null>
  /**
   * Sửa tên, giá, ảnh; trả null nếu sản phẩm không còn.
   * `requireReviewOnImageChange`: nếu ảnh mới khác ảnh đang lưu (so trong cùng câu UPDATE) thì đưa sản phẩm về
   * 'pending' và xoá reviewNote/reviewedBy/reviewedAt. Router bật cho KOC; admin sửa thì giữ trạng thái.
   */
  update(id: string, edit: ShopProductEdit, options?: { requireReviewOnImageChange?: boolean }): MaybePromise<ShopProduct | null>
  delete(id: string): MaybePromise<boolean>
  recordClick(productId: string, userId: string | null): MaybePromise<void>
  /**
   * Kết quả duyệt: đặt status, reviewNote, reviewedBy, reviewedAt=now. Chỉ áp dụng khi sản phẩm còn 'pending'
   * và (nếu có `expected`) tên + ảnh vẫn đúng như người duyệt đã xem. Trả null nếu không còn, đã được xử lý
   * hoặc vừa bị sửa.
   */
  review(id: string, decision: 'active' | 'rejected', reviewerId: string, note: string | null, expected?: ShopProductReviewExpectation): MaybePromise<ShopProduct | null>
  /** Sản phẩm KOC được gắn vào bài: của chính KOC (active|pending) + của tài khoản admin (active), mới nhất trước. */
  listTaggable(ownerId: string, limit: number): MaybePromise<ShopProduct[]>
  /** Sản phẩm theo trạng thái, cũ nhất trước (hàng duyệt). */
  listByStatus(status: ShopProductStatus, limit: number): MaybePromise<ShopProduct[]>
  /** Tra nhiều sản phẩm theo id; id không tồn tại thì bỏ qua (không giữ thứ tự). */
  findManyByIds(ids: string[]): MaybePromise<ShopProduct[]>
  /** Role của chủ sản phẩm (profiles.role / users.role), để biết sản phẩm có thuộc admin không. */
  ownerRoles(ownerIds: string[]): MaybePromise<Record<string, string>>
  close(): MaybePromise<void>
}

export class MemoryShopProductRepository implements ShopProductRepository {
  private readonly products = new Map<string, ShopProduct>()
  private readonly clicks = new Map<string, number>()
  /** Role của chủ sản phẩm (bộ nhớ không có bảng người dùng); dùng cho listTaggable/ownerRoles. */
  private readonly roles = new Map<string, string>()

  constructor(roles: Record<string, string> = {}) {
    for (const [id, role] of Object.entries(roles)) this.roles.set(id, role)
  }

  setOwnerRole(ownerId: string, role: string): void {
    this.roles.set(ownerId, role)
  }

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
    const { status = 'active', ...fields } = product
    const record: ShopProduct = { ...fields, status, reviewNote: null, reviewedBy: null, reviewedAt: null, createdAt: now, updatedAt: now }
    this.products.set(record.id, record)
    return { ...record }
  }

  setStatus(id: string, status: 'active' | 'hidden'): ShopProduct | null {
    const item = this.products.get(id)
    if (!item || (item.status !== 'active' && item.status !== 'hidden')) return null
    item.status = status
    item.updatedAt = new Date().toISOString()
    return { ...item }
  }

  update(id: string, edit: ShopProductEdit, options: { requireReviewOnImageChange?: boolean } = {}): ShopProduct | null {
    const item = this.products.get(id)
    if (!item) return null
    const imageChanged = edit.imageUrl !== item.imageUrl
    Object.assign(item, edit, { updatedAt: new Date().toISOString() })
    if (options.requireReviewOnImageChange && imageChanged) Object.assign(item, { status: 'pending', reviewNote: null, reviewedBy: null, reviewedAt: null })
    return { ...item }
  }

  delete(id: string): boolean {
    this.clicks.delete(id)
    return this.products.delete(id)
  }

  recordClick(productId: string): void {
    if (this.products.has(productId)) this.clicks.set(productId, (this.clicks.get(productId) ?? 0) + 1)
  }

  review(id: string, decision: 'active' | 'rejected', reviewerId: string, note: string | null, expected?: ShopProductReviewExpectation): ShopProduct | null {
    const item = this.products.get(id)
    if (!item || item.status !== 'pending') return null
    if (expected && (item.title !== expected.title || item.imageUrl !== expected.imageUrl)) return null
    const now = new Date().toISOString()
    Object.assign(item, { status: decision, reviewNote: note, reviewedBy: reviewerId, reviewedAt: now, updatedAt: now })
    return { ...item }
  }

  listTaggable(ownerId: string, limit: number): ShopProduct[] {
    return [...this.products.values()]
      .filter(item => item.ownerId === ownerId
        ? item.status === 'active' || item.status === 'pending'
        : item.status === 'active' && this.roles.get(item.ownerId) === 'admin')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(item => ({ ...item }))
  }

  listByStatus(status: ShopProductStatus, limit: number): ShopProduct[] {
    return [...this.products.values()]
      .filter(item => item.status === status)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, limit)
      .map(item => ({ ...item }))
  }

  findManyByIds(ids: string[]): ShopProduct[] {
    return [...new Set(ids)].flatMap(id => {
      const item = this.products.get(id)
      return item ? [{ ...item }] : []
    })
  }

  ownerRoles(ownerIds: string[]): Record<string, string> {
    return Object.fromEntries([...new Set(ownerIds)].flatMap(id => {
      const role = this.roles.get(id)
      return role ? [[id, role]] : []
    }))
  }

  close(): void {
    this.products.clear()
    this.clicks.clear()
  }
}
