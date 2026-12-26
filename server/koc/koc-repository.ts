import type { MaybePromise } from '../storage/maybe-promise.js'
import type { KocEventKind, KocFeedQuery, KocPost, KocPostItem, KocPostStatus, KocReportReason } from './types.js'

/** Một món trong bài như lưu trong DB (chưa kèm thông tin sản phẩm). */
export type KocItemRecord = Omit<KocPostItem, 'product'>

/**
 * Bài KOC như lưu trong DB; `reviewedBy` không trả cho KOC.
 * `reportHiddenAt`: lúc bài bị tạm ẩn vì nhiều người báo sai sản phẩm (cột koc_posts.report_hidden_at);
 * duyệt lại thì đặt về null. Còn giá trị nghĩa là bài phải được admin duyệt lại (KOC tin cậy cũng không tự đăng).
 */
export type KocPostRecord = Omit<KocPost, 'items'> & { reviewedBy: string | null; reportHiddenAt: string | null; items: KocItemRecord[] }

/** Các trường được đổi sau khi tạo; `items` có thì thay toàn bộ danh sách món. Ảnh và chủ bài cố định. */
export type KocPostPatch = Partial<Omit<KocPostRecord, 'id' | 'ownerId' | 'imageUrls' | 'createdAt' | 'items'>> & {
  items?: KocItemRecord[]
}

export type KocOwnerInfo = { name: string; email: string; trusted: boolean }

/**
 * Quan hệ của người xem lấy từ mạng xã hội (KocSocialSink.relations). `blockedIds`: người tôi chặn
 * VÀ người chặn tôi. SQLite/Memory cần để lọc bảng tin; PostgreSQL tự JOIN creator_follows / user_blocks
 * nên được phép bỏ qua.
 */
export type KocViewerRelations = { followingIds: string[]; blockedIds: string[] }

/** Bộ lọc bảng tin đưa xuống repository: KocFeedQuery kèm quan hệ (null khi social không cung cấp). */
export type KocFeedFilter = KocFeedQuery & { relations: KocViewerRelations | null }

/** Một dòng "Muốn mua" như lưu trong DB (wishlist_products). */
export type KocWishlistRecord = { userId: string; productId: string; sourcePostId: string | null; createdAt: string }

/**
 * Một báo cáo "sản phẩm không đúng" (koc_item_reports). `reporterId` chỉ dùng trong server
 * (đếm người báo, "tôi đã báo"); không bao giờ trả cho KOC hay trong DTO của người duyệt.
 * `productId`: sản phẩm gắn với món lúc báo (null nếu đã bị xoá).
 */
export type KocItemReportRecord = {
  id: string
  postId: string
  position: number
  productId: string | null
  reporterId: string
  reason: KocReportReason
  note: string | null
  status: 'open' | 'resolved'
  createdAt: string
}

/**
 * Một lượt tương tác với bài KOC (koc_post_events). `userId` chỉ dùng chống đếm trùng trong server,
 * không bao giờ trả ra ngoài. `dedupeKey` trùng thì không ghi (trả false); null = luôn ghi (click qua /go).
 * `day`: ngày theo giờ Việt Nam (YYYY-MM-DD).
 */
export type KocEventRecord = {
  postId: string
  ownerId: string
  position: number | null
  userId: string | null
  kind: KocEventKind
  day: string
  dedupeKey: string | null
  createdAt: string
}

/** Số lượt gộp theo bài, món, loại và ngày. */
export type KocEventCount = { postId: string; position: number | null; kind: KocEventKind; day: string; count: number }

export interface KocRepository {
  insert(post: KocPostRecord): MaybePromise<KocPostRecord>
  get(id: string): MaybePromise<KocPostRecord | null>
  /** Mọi bài của một KOC, sửa gần nhất trước. */
  listByOwner(ownerId: string, limit: number): MaybePromise<KocPostRecord[]>
  /**
   * Cập nhật khi trạng thái hiện tại nằm trong `from` (chống hai người duyệt cùng lúc).
   * Trả null nếu bài không còn hoặc trạng thái đã đổi.
   */
  update(id: string, from: KocPostStatus[], patch: KocPostPatch): MaybePromise<KocPostRecord | null>
  delete(id: string): MaybePromise<boolean>
  /** Hàng "Chờ duyệt": gửi sớm nhất trước. */
  listPending(limit: number): MaybePromise<KocPostRecord[]>
  /** Hàng "Duyệt mẫu": bài tự đăng (published/scheduled) được lấy mẫu, chưa kiểm tra; cũ nhất trước. */
  listSampleQueue(limit: number): MaybePromise<KocPostRecord[]>
  /** Các bài đã đăng ('published') trong danh sách id; id không có hoặc chưa đăng thì bỏ qua. */
  listPublishedByIds(ids: string[]): MaybePromise<KocPostRecord[]>
  /** Bài 'scheduled' đã tới giờ đăng. */
  listDue(nowIso: string, limit: number): MaybePromise<KocPostRecord[]>
  /** Chủ của các bài có dùng một trong các URL ảnh. */
  imageOwners(imageUrls: string[]): MaybePromise<string[]>
  /** Mọi URL ảnh trong bài của người dùng (để xoá tài khoản). */
  listUserImageUrls(userId: string): MaybePromise<string[]>
  /**
   * Xoá mọi bài của người dùng, cùng bài đã lưu, "Muốn mua" và báo cáo người đó gửi
   * (SQLite/Memory cần; PostgreSQL cascade từ auth.users).
   */
  deleteUserData(userId: string): MaybePromise<void>
  /** Tên, email, cờ "KOC tin cậy" của các tài khoản. */
  ownerInfo(userIds: string[]): MaybePromise<Record<string, KocOwnerInfo>>

  /* ----- Bảng tin "Cảm hứng" ----- */

  /**
   * Bài 'published' cho bảng tin, `publishedAt` mới nhất trước rồi `id` giảm dần, sau mốc `before`.
   * Bỏ bài của người có chặn (hai chiều) với người xem, bài bị ẩn trên social (PostgreSQL:
   * `JOIN social_posts s ON s.id = k.id AND s.hidden_at IS NULL`). Lọc thẻ theo giao (trùng một thẻ là đủ),
   * `followingOnly` theo creator_follows / relations.followingIds, `savedOnly` theo koc_post_saves.
   * Trả tối đa `limit` bài (service gọi với limit + 1 để biết còn trang sau). Kèm items.
   */
  listPublished(filter: KocFeedFilter): MaybePromise<KocPostRecord[]>
  /**
   * Một bài 'published' mà người xem được thấy (cùng điều kiện chặn / ẩn như listPublished);
   * không thì null. Chủ bài cũng nhận bài của mình khi đã đăng.
   */
  getPublishedForViewer(id: string, viewerId: string, relations: KocViewerRelations | null): MaybePromise<KocPostRecord | null>

  /* ----- Lưu bài ----- */

  /** Lưu bài (bỏ qua nếu đã lưu). Service kiểm tra bài đang hiện trước khi gọi. */
  savePost(userId: string, postId: string, createdAt: string): MaybePromise<void>
  /** Bỏ lưu; trả true nếu có dòng bị xoá. */
  unsavePost(userId: string, postId: string): MaybePromise<boolean>
  /** Trong các id đưa vào, id nào người dùng đã lưu. */
  savedPostIds(userId: string, postIds: string[]): MaybePromise<string[]>

  /* ----- Muốn mua ----- */

  /** Thêm hoặc làm mới (giữ createdAt cũ, cập nhật sourcePostId nếu có) một sản phẩm muốn mua. */
  addWishlist(record: KocWishlistRecord): MaybePromise<void>
  /** Bỏ khỏi "Muốn mua"; trả true nếu có dòng bị xoá. */
  removeWishlist(userId: string, productId: string): MaybePromise<boolean>
  /** "Muốn mua" của người dùng, mới thêm nhất trước. Service tự nạp sản phẩm để biết còn bán. */
  listWishlist(userId: string, limit: number): MaybePromise<KocWishlistRecord[]>
  /** Trong các id sản phẩm đưa vào, id nào đang trong "Muốn mua" của người dùng. */
  wishlistedProductIds(userId: string, productIds: string[]): MaybePromise<string[]>

  /* ----- Báo sản phẩm không đúng ----- */

  /** Ghi một báo cáo; trả false nếu người này đã báo món này của bài (unique post_id, position, reporter_id). */
  insertReport(report: KocItemReportRecord): MaybePromise<boolean>
  /** Số người báo KHÁC NHAU còn báo cáo 'open' trên bài (so với KOC_REPORT_HIDE_THRESHOLD). */
  countOpenReporters(postId: string): MaybePromise<number>
  /** Các báo cáo 'open' của nhiều bài (cho hàng duyệt). Service gộp theo món và bỏ reporterId. */
  listOpenReports(postIds: string[]): MaybePromise<KocItemReportRecord[]>
  /** Vị trí các món trong bài mà người dùng có báo cáo (mọi trạng thái), để hiện "đã báo". */
  reportedPositions(userId: string, postId: string): MaybePromise<number[]>
  /**
   * Đóng mọi báo cáo 'open' của bài (admin duyệt / từ chối bài tạm ẩn, KOC sửa lại món); trả số báo cáo đã đóng.
   * `createdUpTo` (ISO): chỉ đóng báo cáo gửi tới mốc này, để báo cáo mới gửi sau khi bài hiện lại vẫn mở.
   */
  resolveReports(postId: string, createdUpTo?: string): MaybePromise<number>

  /** Ghi một lượt tương tác; trả false nếu trùng dedupeKey hoặc bài không còn. */
  recordEvent(event: KocEventRecord): MaybePromise<boolean>
  /** Số lượt gộp của mọi bài của KOC (hoặc một bài) từ ngày `sinceDay` (null = từ đầu). */
  eventCounts(filter: { ownerId: string; postId?: string; sinceDay: string | null }): MaybePromise<KocEventCount[]>
  /** Người theo dõi mới theo ngày (giờ Việt Nam) từ `sinceDay`; null khi không có lịch sử theo dõi (SQLite/Memory). */
  newFollowersByDay(creatorId: string, sinceDay: string): MaybePromise<Array<{ day: string; count: number }> | null>

  close(): MaybePromise<void>
}

const clone = (post: KocPostRecord): KocPostRecord => structuredClone(post)
const byUpdatedDesc = (a: KocPostRecord, b: KocPostRecord) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)
const bySubmittedAsc = (a: KocPostRecord, b: KocPostRecord) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '') || a.id.localeCompare(b.id)
const byPublishedDesc = (a: KocPostRecord, b: KocPostRecord) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || b.id.localeCompare(a.id)
const overlaps = (values: string[], wanted: string[]) => !wanted.length || values.some(value => wanted.includes(value))

/** Dùng cho test và khi chạy không có DB. */
export class MemoryKocRepository implements KocRepository {
  private readonly posts = new Map<string, KocPostRecord>()
  private readonly saves = new Map<string, string>() // `${userId}|${postId}` -> createdAt
  private readonly wishlist = new Map<string, KocWishlistRecord>() // `${userId}|${productId}`
  private readonly reports: KocItemReportRecord[] = []
  private readonly events: KocEventRecord[] = []
  readonly owners = new Map<string, KocOwnerInfo>()
  /** Bài bị ẩn trên social (giả lập social_posts.hidden_at) cho test. */
  readonly socialHidden = new Set<string>()

  insert(post: KocPostRecord): KocPostRecord {
    this.posts.set(post.id, clone(post))
    return clone(post)
  }

  get(id: string): KocPostRecord | null {
    const post = this.posts.get(id)
    return post ? clone(post) : null
  }

  listByOwner(ownerId: string, limit: number): KocPostRecord[] {
    return [...this.posts.values()].filter(post => post.ownerId === ownerId).sort(byUpdatedDesc).slice(0, limit).map(clone)
  }

  update(id: string, from: KocPostStatus[], patch: KocPostPatch): KocPostRecord | null {
    const post = this.posts.get(id)
    if (!post || !from.includes(post.status)) return null
    const next = { ...post, ...structuredClone(patch) } as KocPostRecord
    this.posts.set(id, next)
    return clone(next)
  }

  delete(id: string): boolean {
    return this.deletePostRows(id)
  }

  listPublishedByIds(ids: string[]): KocPostRecord[] {
    return ids.map(id => this.posts.get(id)).filter((post): post is KocPostRecord => post?.status === 'published').map(clone)
  }

  listPending(limit: number): KocPostRecord[] {
    return [...this.posts.values()].filter(post => post.status === 'pending').sort(bySubmittedAsc).slice(0, limit).map(clone)
  }

  listSampleQueue(limit: number): KocPostRecord[] {
    return [...this.posts.values()]
      .filter(post => (post.status === 'published' || post.status === 'scheduled') && post.sampled && !post.sampleCheckedAt)
      .sort(bySubmittedAsc).slice(0, limit).map(clone)
  }

  listDue(nowIso: string, limit: number): KocPostRecord[] {
    const now = Date.parse(nowIso)
    return [...this.posts.values()]
      .filter(post => post.status === 'scheduled' && post.scheduledAt !== null && Date.parse(post.scheduledAt) <= now)
      .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''))
      .slice(0, limit).map(clone)
  }

  imageOwners(imageUrls: string[]): string[] {
    const wanted = new Set(imageUrls)
    return [...new Set([...this.posts.values()].filter(post => post.imageUrls.some(url => wanted.has(url))).map(post => post.ownerId))]
  }

  listUserImageUrls(userId: string): string[] {
    return [...new Set([...this.posts.values()].filter(post => post.ownerId === userId).flatMap(post => post.imageUrls))]
  }

  deleteUserData(userId: string): void {
    for (const [id, post] of this.posts) if (post.ownerId === userId) this.deletePostRows(id)
    for (const key of [...this.saves.keys()]) if (key.startsWith(`${userId}|`)) this.saves.delete(key)
    for (const key of [...this.wishlist.keys()]) if (key.startsWith(`${userId}|`)) this.wishlist.delete(key)
    this.removeReports(report => report.reporterId === userId)
    for (const row of this.events) if (row.userId === userId) row.userId = null
  }

  ownerInfo(userIds: string[]): Record<string, KocOwnerInfo> {
    return Object.fromEntries(userIds.flatMap(id => {
      const info = this.owners.get(id)
      return info ? [[id, { ...info }]] : []
    }))
  }

  listPublished(filter: KocFeedFilter): KocPostRecord[] {
    const following = filter.followingOnly ? new Set(filter.relations?.followingIds ?? []) : null
    return [...this.posts.values()]
      .filter(post => this.visibleTo(post, filter.viewerId, filter.relations))
      .filter(post => !filter.before || (post.publishedAt ?? '') < filter.before.publishedAt
        || (post.publishedAt === filter.before.publishedAt && post.id < filter.before.id))
      .filter(post => overlaps(post.styleTags, filter.styleTags) && overlaps(post.occasionTags, filter.occasionTags))
      .filter(post => !following || following.has(post.ownerId))
      .filter(post => !filter.savedOnly || this.saves.has(`${filter.viewerId}|${post.id}`))
      .sort(byPublishedDesc).slice(0, filter.limit).map(clone)
  }

  getPublishedForViewer(id: string, viewerId: string, relations: KocViewerRelations | null): KocPostRecord | null {
    const post = this.posts.get(id)
    return post && this.visibleTo(post, viewerId, relations) ? clone(post) : null
  }

  savePost(userId: string, postId: string, createdAt: string): void {
    if (!this.posts.has(postId)) return
    const key = `${userId}|${postId}`
    if (!this.saves.has(key)) this.saves.set(key, createdAt)
  }

  unsavePost(userId: string, postId: string): boolean {
    return this.saves.delete(`${userId}|${postId}`)
  }

  savedPostIds(userId: string, postIds: string[]): string[] {
    return [...new Set(postIds)].filter(id => this.saves.has(`${userId}|${id}`))
  }

  addWishlist(record: KocWishlistRecord): void {
    const key = `${record.userId}|${record.productId}`
    const current = this.wishlist.get(key)
    this.wishlist.set(key, current
      ? { ...current, sourcePostId: record.sourcePostId ?? current.sourcePostId }
      : { ...record })
  }

  removeWishlist(userId: string, productId: string): boolean {
    return this.wishlist.delete(`${userId}|${productId}`)
  }

  listWishlist(userId: string, limit: number): KocWishlistRecord[] {
    return [...this.wishlist.values()].filter(row => row.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.productId.localeCompare(a.productId))
      .slice(0, limit).map(row => ({ ...row }))
  }

  wishlistedProductIds(userId: string, productIds: string[]): string[] {
    return [...new Set(productIds)].filter(id => this.wishlist.has(`${userId}|${id}`))
  }

  insertReport(report: KocItemReportRecord): boolean {
    if (!this.posts.has(report.postId)) return false
    if (this.reports.some(row => row.postId === report.postId && row.position === report.position && row.reporterId === report.reporterId)) return false
    this.reports.push({ ...report })
    return true
  }

  countOpenReporters(postId: string): number {
    return new Set(this.reports.filter(row => row.postId === postId && row.status === 'open').map(row => row.reporterId)).size
  }

  listOpenReports(postIds: string[]): KocItemReportRecord[] {
    const wanted = new Set(postIds)
    return this.reports.filter(row => wanted.has(row.postId) && row.status === 'open')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map(row => ({ ...row }))
  }

  reportedPositions(userId: string, postId: string): number[] {
    return [...new Set(this.reports.filter(row => row.postId === postId && row.reporterId === userId).map(row => row.position))].sort((a, b) => a - b)
  }

  resolveReports(postId: string, createdUpTo?: string): number {
    let count = 0
    for (const row of this.reports) {
      if (row.postId !== postId || row.status !== 'open') continue
      if (createdUpTo && Date.parse(row.createdAt) > Date.parse(createdUpTo)) continue
      row.status = 'resolved'
      count += 1
    }
    return count
  }

  recordEvent(event: KocEventRecord): boolean {
    if (!this.posts.has(event.postId)) return false
    if (event.dedupeKey && this.events.some(row => row.dedupeKey === event.dedupeKey)) return false
    this.events.push({ ...event })
    return true
  }

  eventCounts(filter: { ownerId: string; postId?: string; sinceDay: string | null }): KocEventCount[] {
    const counts = new Map<string, KocEventCount>()
    for (const row of this.events) {
      if (row.ownerId !== filter.ownerId || (filter.postId && row.postId !== filter.postId)) continue
      if (filter.sinceDay && row.day < filter.sinceDay) continue
      const key = `${row.postId}|${row.position ?? ''}|${row.kind}|${row.day}`
      const current = counts.get(key)
      if (current) current.count += 1
      else counts.set(key, { postId: row.postId, position: row.position, kind: row.kind, day: row.day, count: 1 })
    }
    return [...counts.values()]
  }

  newFollowersByDay(): null {
    return null
  }

  close(): void {
    this.posts.clear()
    this.saves.clear()
    this.wishlist.clear()
    this.reports.length = 0
    this.events.length = 0
  }

  private visibleTo(post: KocPostRecord, viewerId: string, relations: KocViewerRelations | null): boolean {
    if (post.status !== 'published' || !post.publishedAt || this.socialHidden.has(post.id)) return false
    return post.ownerId === viewerId || !relations?.blockedIds.includes(post.ownerId)
  }

  private deletePostRows(id: string): boolean {
    if (!this.posts.delete(id)) return false
    for (const key of [...this.saves.keys()]) if (key.endsWith(`|${id}`)) this.saves.delete(key)
    for (const row of this.wishlist.values()) if (row.sourcePostId === id) row.sourcePostId = null
    this.removeReports(report => report.postId === id)
    for (let index = this.events.length - 1; index >= 0; index -= 1) if (this.events[index]!.postId === id) this.events.splice(index, 1)
    return true
  }

  private removeReports(match: (report: KocItemReportRecord) => boolean): void {
    for (let index = this.reports.length - 1; index >= 0; index -= 1) if (match(this.reports[index]!)) this.reports.splice(index, 1)
  }
}
