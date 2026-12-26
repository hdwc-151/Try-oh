import { createHash, randomUUID } from 'node:crypto'
import type { AdminAuditEntry } from '../admin/types.js'
import type { PublicUser } from '../auth/auth-store.js'
import { AuthError } from '../auth/auth-service.js'
import { normalizeImageUrl } from '../shop/product-input.js'
import type { ShopProductRepository } from '../shop/product-repository.js'
import type { ShopProduct } from '../shop/types.js'
import type { SocialService } from '../social/social-service.js'
import type { ReviewNotificationKind } from '../social/types.js'
import { discardImages, type StorageCleanup } from '../storage/storage-cleanup.js'
import {
  encodeFeedCursor, isUuid, parseFeedQuery, parseItemPosition, parseKocPostInput, parsePostReview, parseProductReview, parseReason,
  parseReportInput, parseWishlistInput,
} from './koc-input.js'
import type { KocEventCount, KocItemRecord, KocItemReportRecord, KocPostPatch, KocPostRecord, KocRepository, KocViewerRelations } from './koc-repository.js'
import {
  KOC_LIMITS, KOC_PUBLISHED_TEXT_LIMIT, KOC_REPORT_HIDE_THRESHOLD_DEFAULT, kocPublishedText, textLength,
  type KocFeedCard, type KocFeedOwner, type KocFeedPage, type KocFeedPost, type KocItemProduct, type KocPost, type KocPostStatus,
  type KocPublicPost, type KocQueuePost, type KocQueueProduct, type KocQueueReport, type KocRemixItem, type KocRemixRef, type KocReportResult,
  type KocEventKind, type KocItemStats, type KocPostStats, type KocStats, type KocStatsDay, type KocStatsRange, type KocStatsTotals,
  type KocTopPost, type WishlistItem,
} from './types.js'

/** Phần kho sản phẩm KOC Studio cần (gắn món, duyệt sản phẩm). */
export type KocProductSource = Pick<ShopProductRepository, 'findById' | 'findManyByIds' | 'listTaggable' | 'listByStatus' | 'review' | 'ownerRoles'>
/**
 * Phần mạng xã hội dùng để đăng/gỡ bài, gửi thông báo duyệt, và (bước 3) đọc quan hệ người xem
 * (`relations`: theo dõi + chặn hai chiều) và hồ sơ công khai của KOC (`publicPeople`) cho bảng tin "Cảm hứng".
 */
export type KocSocialSink = Pick<SocialService, 'publishCreatorPost' | 'removeCreatorPost' | 'notify' | 'relations' | 'publicPeople' | 'visibleCreatorPostIds'>
/** Phần AdminService dùng: ghi nhật ký và đọc cờ "KOC tin cậy". */
export type KocAdminHooks = {
  recordAudit(actor: PublicUser, action: AdminAuditEntry['action'], targetId: string, details: Record<string, string>): Promise<void>
  isKocTrusted(userId: string): Promise<boolean>
}
export type KocServiceOptions = {
  /** Tỉ lệ (0–1) bài tự đăng của KOC tin cậy được đưa vào hàng "Duyệt mẫu". */
  sampleRate?: number
  /**
   * Số người khác nhau báo sai sản phẩm (còn mở) để bài tự tạm ẩn. Không truyền thì đọc
   * env KOC_REPORT_HIDE_THRESHOLD, mặc định 3.
   */
  reportHideThreshold?: number
  random?: () => number
  now?: () => Date
}

/** Đọc ngưỡng tạm ẩn từ chuỗi env; sai hoặc trống thì dùng mặc định 3. */
export const parseReportHideThreshold = (value: string | number | undefined | null): number => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 1000 ? parsed : KOC_REPORT_HIDE_THRESHOLD_DEFAULT
}
export type KocReader = Pick<PublicUser, 'id' | 'role'>

const LIST_LIMIT = 200
const QUEUE_LIMIT = 100
const DUE_BATCH = 50
/** Bảng tin Cảm hứng: số lô tối đa đọc thêm để lấp trang khi nhiều bài bị chặn hoặc bị ẩn. */
const FEED_FILL_ROUNDS = 5
const DAY_MS = 24 * 60 * 60 * 1000

const NOT_FOUND = 'Không tìm thấy bài đăng.'
const LOCKED = 'Bài đang chờ duyệt hoặc đã đăng nên không sửa được.'
const NOT_TAGGABLE = 'Có sản phẩm không gắn được vào bài. Hãy chọn sản phẩm của bạn hoặc của Fitsy.'
const NOT_VISIBLE = 'Bài không còn hiển thị.'
const ITEM_NOT_FOUND = 'Không tìm thấy món này trong bài.'
const PRODUCT_GONE = 'Sản phẩm không còn bán.'
const REMIX_GONE = 'Món trong bài KOC không còn bán. Hãy tải lại bài.'
const WISHLIST_LIMIT = 200
const REPORT_NOTES_LIMIT = 20

export const isReviewer = (user: Pick<PublicUser, 'role'>) => user.role === 'admin' || user.role === 'moderator'

const imageKeyFromUrl = (value: string) => {
  if (!value.startsWith('/uploads/')) return null
  try { return decodeURIComponent(value.slice('/uploads/'.length)) } catch { return null }
}

/**
 * Nội dung dòng social_posts: social chỉ có caption nên ghép tiêu đề lên đầu. Lúc gửi duyệt đã chặn tổng quá
 * giới hạn; cắt theo code point chỉ là lưới an toàn (không tách đôi emoji).
 */
const socialCaption = (post: KocPostRecord) => Array.from(kocPublishedText(post.title, post.caption)).slice(0, KOC_PUBLISHED_TEXT_LIMIT).join('')
const PUBLIC_IDS_LIMIT = 60
const VN_OFFSET_MS = 7 * 60 * 60 * 1000
const TOP_POSTS = 5
const ALL_TIME_DAYS_CAP = 365

/** Ngày theo giờ Việt Nam (YYYY-MM-DD). */
const vnDay = (date: Date) => new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10)
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)
/** Khoá chống đếm trùng: băm để DB không giữ id người xem ở dạng đọc được. */
const dedupeKey = (...parts: Array<string | number>) => createHash('sha256').update(parts.join('|')).digest('hex')
const emptyTotals = (): KocStatsTotals => ({ views: 0, itemSaves: 0, remixes: 0, clicks: 0 })
/** Cộng một dòng số liệu vào tổng. Phối lại chỉ tính dòng cấp bài (position null); dòng từng món dùng cho bảng món. */
const addCount = (totals: KocStatsTotals, row: Pick<KocEventCount, 'kind' | 'position' | 'count'>) => {
  if (row.kind === 'view') totals.views += row.count
  else if (row.kind === 'item_save') totals.itemSaves += row.count
  else if (row.kind === 'click') totals.clicks += row.count
  else if (row.kind === 'remix' && row.position === null) totals.remixes += row.count
}
export const parseStatsRange = (value: unknown, allowAll: boolean): KocStatsRange | 'all' => {
  if (value === undefined || value === '' || value === null) return 7
  if (allowAll && value === 'all') return 'all'
  const days = Number(value)
  if (days === 7 || days === 30) return days
  throw new AuthError(400, allowAll ? 'Khoảng thời gian chỉ nhận 7, 30 ngày hoặc từ đầu.' : 'Khoảng thời gian chỉ nhận 7 hoặc 30 ngày.')
}
const buyUrlFor = (productId: string, postId: string, position: number) => `/go/${productId}?p=${postId}&i=${position}`

const toPost = (record: KocPostRecord, products: Map<string, KocItemProduct>): KocPost => {
  const { reviewedBy: _reviewedBy, items, ...rest } = record
  return {
    ...rest,
    items: items.map(item => ({ ...item, product: item.productId ? products.get(item.productId) ?? null : null })),
  }
}

/**
 * Luồng bài KOC: nháp -> chờ duyệt -> (lên lịch) -> đã đăng / bị từ chối. Không phụ thuộc Express;
 * đồng hồ và hàm ngẫu nhiên tiêm vào để test.
 */
export class KocService {
  private readonly sampleRate: number
  private readonly reportHideThreshold: number
  private readonly random: () => number
  private readonly now: () => Date
  private timer: NodeJS.Timeout | null = null
  private dueRun: Promise<number> | null = null

  constructor(
    private readonly repository: KocRepository,
    private readonly products: KocProductSource,
    private readonly social: KocSocialSink,
    private readonly admin: KocAdminHooks,
    private readonly cleanup: StorageCleanup,
    options: KocServiceOptions = {},
  ) {
    const rate = options.sampleRate ?? 0.25
    this.sampleRate = Number.isFinite(rate) ? Math.min(1, Math.max(0, rate)) : 0.25
    this.reportHideThreshold = parseReportHideThreshold(options.reportHideThreshold ?? process.env.KOC_REPORT_HIDE_THRESHOLD)
    this.random = options.random ?? Math.random
    this.now = options.now ?? (() => new Date())
  }

  // ---- KOC Studio ----

  async listOwn(user: KocReader): Promise<KocPost[]> {
    await this.publishDueSafely()
    const records = await this.repository.listByOwner(user.id, LIST_LIMIT)
    return this.present(records)
  }

  async taggableProducts(user: KocReader): Promise<KocItemProduct[]> {
    const products = await this.products.listTaggable(user.id, LIST_LIMIT)
    const roles = await this.products.ownerRoles([...new Set(products.map(product => product.ownerId))])
    return products.map(product => this.itemProduct(product, roles))
  }

  async createDraft(user: KocReader, imageUrls: string[], rawInput: unknown): Promise<KocPost> {
    if (!imageUrls.length || imageUrls.length > KOC_LIMITS.images) throw new AuthError(400, `Chọn 1–${KOC_LIMITS.images} ảnh cho bài.`)
    const input = parseKocPostInput(rawInput, imageUrls.length)
    const items = this.toItems(input.items)
    await this.assertTaggable(user.id, items)
    const now = this.now().toISOString()
    const record = await this.repository.insert({
      id: randomUUID(),
      ownerId: user.id,
      title: input.title,
      caption: input.caption,
      imageUrls,
      styleTags: input.styleTags,
      occasionTags: input.occasionTags,
      status: 'draft',
      reviewMode: null,
      sampled: false,
      sampleCheckedAt: null,
      rightsConfirmed: input.rightsConfirmed,
      affiliateDisclosed: input.affiliateDisclosed,
      scheduledAt: input.scheduledAt,
      submittedAt: null,
      publishedAt: null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      reportHiddenAt: null,
      createdAt: now,
      updatedAt: now,
      items,
    })
    return this.presentOne(record)
  }

  /** Sửa bài nháp hoặc bị từ chối (bài bị từ chối thành nháp, giữ lý do tới khi gửi lại). */
  async updateDraft(user: KocReader, id: string, rawInput: unknown): Promise<KocPost> {
    const current = await this.ownPost(user, id)
    if (current.status !== 'draft' && current.status !== 'rejected') throw new AuthError(409, LOCKED)
    const input = parseKocPostInput(rawInput, current.imageUrls.length)
    const items = this.toItems(input.items)
    await this.assertTaggable(user.id, items)
    const updated = await this.repository.update(id, ['draft', 'rejected'], {
      title: input.title,
      caption: input.caption,
      styleTags: input.styleTags,
      occasionTags: input.occasionTags,
      scheduledAt: input.scheduledAt,
      rightsConfirmed: input.rightsConfirmed,
      affiliateDisclosed: input.affiliateDisclosed,
      status: 'draft',
      updatedAt: this.now().toISOString(),
      items,
    })
    if (!updated) throw new AuthError(409, LOCKED)
    // Báo cáo lưu theo vị trí món: đổi / xoá / sắp lại món thì báo cáo cũ sẽ chỉ nhầm sang món khác,
    // nên đóng đợt báo cáo đó. reportHiddenAt vẫn giữ để bài gửi lại vẫn được duyệt đầy đủ.
    if (itemsMoved(current.items, items)) await this.repository.resolveReports(current.id)
    return this.presentOne(updated)
  }

  async submit(user: KocReader, id: string): Promise<KocPost> {
    const current = await this.ownPost(user, id)
    if (current.status !== 'draft' && current.status !== 'rejected') throw new AuthError(409, 'Bài đã gửi duyệt hoặc đã đăng.')
    if (!current.title.trim()) throw new AuthError(400, 'Hãy đặt tiêu đề cho bài.')
    if (!current.items.length) throw new AuthError(400, 'Hãy thêm ít nhất một món đồ trong ảnh.')
    if (current.items.some(item => !item.productId)) throw new AuthError(400, 'Mỗi món cần gắn một sản phẩm.')
    if (textLength(kocPublishedText(current.title, current.caption)) > KOC_PUBLISHED_TEXT_LIMIT) {
      throw new AuthError(400, `Tiêu đề và mô tả cộng lại tối đa ${KOC_PUBLISHED_TEXT_LIMIT - 2} ký tự. Hãy rút gọn một chút.`)
    }
    const products = await this.assertTaggable(user.id, current.items)
    if (!current.rightsConfirmed || !current.affiliateDisclosed) {
      throw new AuthError(400, 'Hãy xác nhận quyền dùng ảnh và công bố link tiếp thị liên kết.')
    }
    const now = this.now()
    const nowIso = now.toISOString()
    const scheduledTime = current.scheduledAt ? Date.parse(current.scheduledAt) : null
    if (scheduledTime !== null && (scheduledTime <= now.getTime() || scheduledTime > now.getTime() + KOC_LIMITS.scheduleDays * DAY_MS)) {
      throw new AuthError(400, `Thời gian lên lịch phải trong ${KOC_LIMITS.scheduleDays} ngày tới.`)
    }
    const allActive = current.items.every(item => products.get(item.productId!)?.status === 'active')
    // KOC tin cậy tự đăng khi mọi sản phẩm đã được duyệt; còn lại đi qua hàng chờ duyệt.
    // Bài từng bị tạm ẩn do báo cáo luôn phải được admin duyệt lại.
    const autoPublish = allActive && !current.reportHiddenAt && await this.admin.isKocTrusted(user.id)
    const status: KocPostStatus = !autoPublish ? 'pending' : scheduledTime !== null ? 'scheduled' : 'published'
    const patch: KocPostPatch = {
      status,
      reviewMode: autoPublish ? 'sampled' : 'full',
      sampled: autoPublish ? this.random() < this.sampleRate : false,
      sampleCheckedAt: null,
      submittedAt: nowIso,
      publishedAt: status === 'published' ? nowIso : null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      updatedAt: nowIso,
    }
    const updated = await this.repository.update(id, ['draft', 'rejected'], patch)
    if (!updated) throw new AuthError(409, 'Bài đã gửi duyệt hoặc đã đăng.')
    if (status === 'published') {
      await this.publishOrRevert(updated, {
        status: current.status, reviewMode: current.reviewMode, sampled: current.sampled, submittedAt: current.submittedAt,
        publishedAt: null, rejectionReason: current.rejectionReason, updatedAt: current.updatedAt,
      })
    }
    return this.presentOne(updated)
  }

  /** Rút bài đang chờ duyệt về nháp. */
  async withdraw(user: KocReader, id: string): Promise<KocPost> {
    const current = await this.ownPost(user, id)
    if (current.status !== 'pending') throw new AuthError(409, 'Chỉ rút được bài đang chờ duyệt.')
    const updated = await this.repository.update(id, ['pending'], { status: 'draft', reviewMode: null, updatedAt: this.now().toISOString() })
    if (!updated) throw new AuthError(409, 'Chỉ rút được bài đang chờ duyệt.')
    return this.presentOne(updated)
  }

  /** Xoá bài ở mọi trạng thái: gỡ khỏi bảng tin nếu đã đăng, xoá bài và ảnh. */
  async deletePost(user: KocReader, id: string): Promise<void> {
    const current = await this.ownPost(user, id)
    if (current.status === 'published') await this.unpublish(current.id)
    await this.repository.delete(current.id)
    await discardImages(this.cleanup, current.imageUrls.map(imageKeyFromUrl), 'koc_post_deleted')
  }

  /** Cho /api/social/post-delete: true khi đó là bài KOC của người này và đã được xoá ở đây. */
  async deleteFromSocial(userId: string, postId: string): Promise<boolean> {
    if (!isUuid(postId)) return false
    const current = await this.repository.get(postId)
    if (!current || current.ownerId !== userId) return false
    await this.deletePost({ id: userId, role: 'koc' }, postId)
    return true
  }

  // ---- Duyệt (admin / moderator) ----

  async queue(actor: PublicUser, queue: 'pending' | 'sampled'): Promise<KocQueuePost[]> {
    this.requireReviewer(actor)
    await this.publishDueSafely()
    const records = queue === 'sampled'
      ? await this.repository.listSampleQueue(QUEUE_LIMIT)
      : await this.repository.listPending(QUEUE_LIMIT)
    const [posts, owners, reports] = await Promise.all([
      this.present(records),
      this.repository.ownerInfo([...new Set(records.map(record => record.ownerId))]),
      records.length ? this.repository.listOpenReports(records.map(record => record.id)) : Promise.resolve([] as KocItemReportRecord[]),
    ])
    const byId = new Map(records.map(record => [record.id, record]))
    return posts.map(post => {
      const owner = owners[post.ownerId]
      return {
        ...post,
        owner: { id: post.ownerId, name: owner?.name ?? '', email: owner?.email ?? '', trusted: owner?.trusted ?? false },
        reportHidden: Boolean(byId.get(post.id)?.reportHiddenAt),
        reports: groupReports(post, reports.filter(report => report.postId === post.id)),
      }
    })
  }

  async reviewPost(actor: PublicUser, id: string, rawReview: unknown): Promise<KocPost> {
    this.requireReviewer(actor)
    const review = parsePostReview(rawReview)
    const current = isUuid(id) ? await this.repository.get(id) : null
    if (!current) throw new AuthError(404, NOT_FOUND)
    if (current.status === 'pending') return review.decision === 'approve'
      ? this.approvePending(actor, current, review.checklist)
      : this.rejectPending(actor, current, parseReason(review.reason))
    const sampledUnchecked = (current.status === 'published' || current.status === 'scheduled')
      && current.reviewMode === 'sampled' && !current.sampleCheckedAt
    if (!sampledUnchecked) throw new AuthError(409, 'Bài này không nằm trong hàng duyệt.')
    return review.decision === 'approve'
      ? this.passSample(actor, current)
      : this.unpublishSample(actor, current, parseReason(review.reason))
  }

  async productQueue(actor: PublicUser): Promise<KocQueueProduct[]> {
    this.requireReviewer(actor)
    const products = await this.products.listByStatus('pending', QUEUE_LIMIT)
    const owners = await this.repository.ownerInfo([...new Set(products.map(product => product.ownerId))])
    return products.map(product => ({ ...product, ownerName: owners[product.ownerId]?.name ?? '', ownerEmail: owners[product.ownerId]?.email ?? '' }))
  }

  async reviewProduct(actor: PublicUser, id: string, rawReview: unknown): Promise<ShopProduct> {
    this.requireReviewer(actor)
    const review = parseProductReview(rawReview)
    const product = isUuid(id) ? await this.products.findById(id) : null
    if (!product) throw new AuthError(404, 'Không tìm thấy sản phẩm.')
    if (product.status !== 'pending') throw new AuthError(409, 'Sản phẩm này đã được xử lý.')
    const note = review.decision === 'reject' ? parseReason(review.note) : null
    const decision = review.decision === 'approve' ? 'active' : 'rejected'
    // Câu UPDATE chỉ ghi khi sản phẩm còn 'pending' (và còn đúng tên/ảnh người duyệt đã xem), nên hai người
    // duyệt cùng lúc hay KOC vừa đổi ảnh thì lần sau bị từ chối, không gửi thông báo hay ghi nhật ký trùng.
    const updated = await this.products.review(id, decision, actor.id, note, review.expected)
    if (!updated) {
      const latest = await this.products.findById(id)
      if (!latest) throw new AuthError(404, 'Không tìm thấy sản phẩm.')
      if (latest.status !== 'pending') throw new AuthError(409, 'Sản phẩm này đã được xử lý.')
      throw new AuthError(409, 'Sản phẩm vừa được KOC sửa. Hãy tải lại để xem bản mới rồi duyệt.')
    }
    if (product.ownerId !== actor.id) {
      await this.notify(product.ownerId, actor.id, decision === 'active' ? 'product-approved' : 'product-rejected', id)
    }
    await this.admin.recordAudit(actor, decision === 'active' ? 'shop_product.approved' : 'shop_product.rejected', id, {
      title: product.title, from: 'pending', to: decision, ...(note ? { note } : {}),
    })
    return updated
  }

  /**
   * Phần KOC của các bài trên bảng tin: món trong ảnh (kèm nhãn "Món tương tự"), link mua và công bố tiếp thị
   * liên kết. Chỉ trả bài đã đăng; sản phẩm không còn bán thì giữ nhãn món nhưng bỏ link mua.
   */
  async publicPosts(ids: string[]): Promise<KocPublicPost[]> {
    const wanted = [...new Set(ids.filter(isUuid))].slice(0, PUBLIC_IDS_LIMIT)
    if (!wanted.length) return []
    const records = await this.repository.listPublishedByIds(wanted)
    const products = await this.loadProducts(records.flatMap(record => record.items))
    return records.map(record => ({
      id: record.id,
      styleTags: record.styleTags,
      occasionTags: record.occasionTags,
      affiliateDisclosed: record.affiliateDisclosed,
      items: record.items.map(item => {
        const product = item.productId ? products.get(item.productId) : undefined
        return {
          position: item.position,
          label: item.label,
          imageIndex: item.imageIndex,
          matchLevel: item.matchLevel,
          category: item.category ?? null,
          product: product && product.status === 'active'
            ? { id: product.id, title: product.title, priceVnd: product.priceVnd, imageUrl: product.imageUrl, buyUrl: buyUrlFor(product.id, record.id, item.position) }
            : null,
        }
      }),
    }))
  }

  // ---- Bảng tin "Cảm hứng" ----

  /** GET /api/koc-feed/inspiration: bài đã đăng của mọi KOC, mới nhất trước, có lọc và phân trang bằng cursor. */
  async inspiration(viewer: KocReader, rawQuery: Record<string, unknown>): Promise<KocFeedPage> {
    const query = parseFeedQuery(rawQuery, viewer.id)
    const relations = await this.relationsFor(viewer.id)
    // Bài bị chặn hoặc admin ẩn trên social (SQLite) bị bỏ khỏi trang hiển thị. Lấy thêm lô sau tới khi đủ
    // `limit` bài hoặc hết bài, để không trả trang rỗng kèm cursor (app dừng tải thêm khi trang không có bài).
    // Cursor là bài gốc cuối cùng đã xét, nên bài bị bỏ không làm lặp hay sót bài ở trang sau.
    const page: KocPostRecord[] = []
    let before = query.before
    let lastSeen: KocPostRecord | undefined
    let more = true
    for (let round = 0; round < FEED_FILL_ROUNDS && more && page.length < query.limit; round += 1) {
      const batch = await this.repository.listPublished({ ...query, before, limit: query.limit + 1, relations })
      const raw = batch.slice(0, query.limit)
      more = batch.length > query.limit
      const visibleIds = new Set((await this.socialVisible(raw.filter(record => this.notBlocked(record, viewer.id, relations)))).map(record => record.id))
      for (const [index, record] of raw.entries()) {
        lastSeen = record
        if (visibleIds.has(record.id)) page.push(record)
        if (page.length === query.limit) {
          // Dừng giữa lô: phần còn lại của lô (và các lô sau) để trang sau.
          if (index < raw.length - 1) more = true
          break
        }
      }
      if (lastSeen) before = { publishedAt: this.publishedAt(lastSeen), id: lastSeen.id }
    }
    const [products, saved, owners] = await Promise.all([
      this.loadProducts(page.flatMap(record => record.items)),
      this.repository.savedPostIds(viewer.id, page.map(record => record.id)),
      this.feedOwners(page.map(record => record.ownerId)),
    ])
    const savedIds = new Set(saved)
    return {
      items: page.map(record => this.feedCard(record, owners, products, savedIds.has(record.id))),
      nextCursor: more && lastSeen ? encodeFeedCursor(this.publishedAt(lastSeen), lastSeen.id) : null,
    }
  }

  /** GET /api/koc-feed/posts/:id: chi tiết bài đang hiện với người xem. */
  async feedPost(viewer: KocReader, id: string): Promise<KocFeedPost> {
    const record = await this.visiblePost(viewer.id, id)
    if (record.ownerId !== viewer.id) await this.recordEvent(record, 'view', viewer.id, null)
    const productIds = record.items.map(item => item.productId).filter((productId): productId is string => Boolean(productId))
    const [products, saved, owners, wishlisted, reported] = await Promise.all([
      this.loadProducts(record.items),
      this.repository.savedPostIds(viewer.id, [record.id]),
      this.feedOwners([record.ownerId]),
      productIds.length ? this.repository.wishlistedProductIds(viewer.id, productIds) : Promise.resolve([] as string[]),
      this.repository.reportedPositions(viewer.id, record.id),
    ])
    const wishlistedIds = new Set(wishlisted)
    const reportedPositions = new Set(reported)
    return {
      ...this.feedCard(record, owners, products, saved.includes(record.id)),
      caption: record.caption,
      imageUrls: record.imageUrls,
      affiliateDisclosed: record.affiliateDisclosed,
      isOwner: record.ownerId === viewer.id,
      items: record.items.map(item => {
        const product = item.productId ? products.get(item.productId) : undefined
        return {
          position: item.position,
          imageIndex: item.imageIndex,
          label: item.label,
          category: item.category ?? null,
          matchLevel: item.matchLevel,
          product: product?.status === 'active'
            ? { id: product.id, title: product.title, priceVnd: product.priceVnd, imageUrl: product.imageUrl, buyUrl: buyUrlFor(product.id, record.id, item.position), wishlisted: wishlistedIds.has(product.id) }
            : null,
          reportedByMe: reportedPositions.has(item.position),
        }
      }),
    }
  }

  /** Lưu bài; chỉ bài đang hiện với người xem. */
  async savePost(viewer: KocReader, id: string): Promise<{ saved: true }> {
    const record = await this.visiblePost(viewer.id, id)
    await this.repository.savePost(viewer.id, record.id, this.now().toISOString())
    return { saved: true }
  }

  /** Bỏ lưu (kể cả khi bài đã bị ẩn hay gỡ). */
  async unsavePost(viewer: KocReader, id: string): Promise<{ saved: false }> {
    if (isUuid(id)) await this.repository.unsavePost(viewer.id, id.toLowerCase())
    return { saved: false }
  }

  // ---- Muốn mua ----

  async wishlist(viewer: KocReader): Promise<WishlistItem[]> {
    const rows = await this.repository.listWishlist(viewer.id, WISHLIST_LIMIT)
    if (!rows.length) return []
    const products = new Map((await this.products.findManyByIds(rows.map(row => row.productId))).map(product => [product.id, product]))
    return rows.flatMap(row => {
      const product = products.get(row.productId)
      // Sản phẩm đã xoá (SQLite không cascade): bỏ qua.
      if (!product) return []
      return [{
        productId: product.id,
        title: product.title,
        priceVnd: product.priceVnd,
        imageUrl: product.imageUrl,
        buyUrl: `/go/${product.id}`,
        available: product.status === 'active',
        sourcePostId: row.sourcePostId,
        addedAt: row.createdAt,
      }]
    })
  }

  /** Thêm vào "Muốn mua": chỉ sản phẩm đang bán; bài nguồn chỉ giữ khi đang hiện và có món đó. */
  async addToWishlist(viewer: KocReader, raw: unknown): Promise<{ wishlisted: true }> {
    const input = parseWishlistInput(raw)
    const product = await this.products.findById(input.productId)
    if (!product || product.status !== 'active') throw new AuthError(404, PRODUCT_GONE)
    let sourcePostId: string | null = null
    if (input.sourcePostId) {
      const relations = await this.relationsFor(viewer.id)
      const source = await this.repository.getPublishedForViewer(input.sourcePostId, viewer.id, relations)
      if (source && this.notBlocked(source, viewer.id, relations) && (await this.socialVisible([source])).length
        && source.items.some(item => item.productId === product.id)) sourcePostId = source.id
      if (sourcePostId && source && source.ownerId !== viewer.id) {
        const item = source.items.find(candidate => candidate.productId === product.id)!
        await this.recordEvent(source, 'item_save', viewer.id, item.position)
      }
    }
    await this.repository.addWishlist({ userId: viewer.id, productId: product.id, sourcePostId, createdAt: this.now().toISOString() })
    return { wishlisted: true }
  }

  async removeFromWishlist(viewer: KocReader, productId: string): Promise<{ wishlisted: false }> {
    if (isUuid(productId)) await this.repository.removeWishlist(viewer.id, productId.toLowerCase())
    return { wishlisted: false }
  }

  // ---- Báo sản phẩm không đúng ----

  /**
   * Báo một món trong bài. Đủ `reportHideThreshold` người khác nhau (báo cáo còn mở) thì bài tự tạm ẩn:
   * published -> pending (duyệt đầy đủ), gỡ khỏi bảng tin và báo cho KOC. Danh tính người báo không lộ ra ngoài.
   */
  async reportItem(viewer: KocReader, postId: string, rawPosition: unknown, rawInput: unknown): Promise<KocReportResult> {
    const input = parseReportInput(rawInput)
    const position = parseItemPosition(rawPosition)
    const record = await this.visiblePost(viewer.id, postId)
    if (record.ownerId === viewer.id) throw new AuthError(403, 'Bạn không thể báo bài của chính mình.')
    const item = position === null ? undefined : record.items.find(candidate => candidate.position === position)
    if (!item) throw new AuthError(404, ITEM_NOT_FOUND)
    const inserted = await this.repository.insertReport({
      id: randomUUID(),
      postId: record.id,
      position: item.position,
      productId: item.productId,
      reporterId: viewer.id,
      reason: input.reason,
      note: input.note,
      status: 'open',
      createdAt: this.now().toISOString(),
    })
    if (!inserted) throw new AuthError(409, 'Bạn đã báo món này rồi.')
    const reporters = await this.repository.countOpenReporters(record.id)
    const hidden = reporters >= this.reportHideThreshold ? await this.hideForReports(record) : false
    return { reported: true, hidden }
  }

  // ---- Phối lại ----

  /**
   * Kiểm tra các món KOC gửi kèm yêu cầu tạo ảnh: cùng một bài, bài đang hiện (với `viewerId` nếu có),
   * mỗi vị trí có sản phẩm đang bán với ảnh hợp lệ. Sai thì 400 (gọi TRƯỚC khi giữ credit).
   */
  async resolveRemixItems(refs: KocRemixRef[], viewerId?: string): Promise<KocRemixItem[]> {
    if (!refs.length) return []
    const postId = refs[0]!.postId
    if (!isUuid(postId) || refs.some(ref => ref.postId !== postId || !Number.isInteger(ref.position))) {
      throw new AuthError(400, 'Chỉ phối lại món từ một bài KOC mỗi lần.')
    }
    const relations = viewerId ? await this.relationsFor(viewerId) : null
    const record = await this.repository.getPublishedForViewer(postId.toLowerCase(), viewerId ?? '', relations)
    if (!record || (viewerId && !this.notBlocked(record, viewerId, relations)) || !(await this.socialVisible([record])).length) {
      throw new AuthError(400, REMIX_GONE)
    }
    const products = await this.loadProducts(record.items)
    const seen = new Set<number>()
    const resolved: KocRemixItem[] = []
    for (const ref of refs) {
      if (seen.has(ref.position)) continue
      seen.add(ref.position)
      const item = record.items.find(candidate => candidate.position === ref.position)
      const product = item?.productId ? products.get(item.productId) : undefined
      const imageUrl = product?.status === 'active' ? safeImageUrl(product.imageUrl) : null
      if (!item || !product || !imageUrl) throw new AuthError(400, REMIX_GONE)
      resolved.push({
        postId: record.id,
        position: item.position,
        productId: product.id,
        kocOwnerId: record.ownerId,
        label: item.label,
        title: product.title,
        imageUrl,
        matchLevel: item.matchLevel,
        category: item.category ?? null,
      })
    }
    return resolved
  }

  // ---- Số liệu ----

  /** Ghi "Phối lại" sau khi tạo ảnh thành công: một dòng cấp bài và một dòng cho mỗi món đã dùng. */
  async recordRemix(userId: string, refs: KocRemixRef[]): Promise<void> {
    const postId = refs[0]?.postId
    if (!postId || !isUuid(postId)) return
    const [record] = await this.repository.listPublishedByIds([postId.toLowerCase()])
    if (!record || record.ownerId === userId) return
    await this.recordEvent(record, 'remix', userId, null)
    const positions = new Set(record.items.map(item => item.position))
    for (const position of new Set(refs.map(ref => ref.position))) {
      if (positions.has(position)) await this.recordEvent(record, 'remix', userId, position)
    }
  }

  /** Lượt bấm "Mua" từ link trong bài (/go/<sản phẩm>?p=<bài>&i=<món>): chỉ tính khi món đó đúng là sản phẩm này. */
  async recordClick(productId: string, rawPostId: unknown, rawPosition: unknown): Promise<void> {
    if (typeof rawPostId !== 'string' || !isUuid(rawPostId)) return
    const position = Number(rawPosition)
    if (!Number.isInteger(position) || position < 0 || position >= KOC_LIMITS.items) return
    const [record] = await this.repository.listPublishedByIds([rawPostId.toLowerCase()])
    if (!record?.items.some(item => item.position === position && item.productId === productId)) return
    await this.recordEvent(record, 'click', null, position)
  }

  /** GET /api/koc/stats: số liệu tổng của KOC trong 7 hoặc 30 ngày (ẩn danh). */
  async stats(user: KocReader, rawDays: unknown): Promise<KocStats> {
    const days = parseStatsRange(rawDays, false) as KocStatsRange
    const today = vnDay(this.now())
    const since = addDays(today, -(days - 1))
    const [counts, followers, posts] = await Promise.all([
      this.repository.eventCounts({ ownerId: user.id, sinceDay: since }),
      this.repository.newFollowersByDay(user.id, since),
      this.repository.listByOwner(user.id, LIST_LIMIT),
    ])
    const totals = emptyTotals()
    const byPost = new Map<string, KocStatsTotals>()
    for (const row of counts) {
      addCount(totals, row)
      const postTotals = byPost.get(row.postId) ?? emptyTotals()
      addCount(postTotals, row)
      byPost.set(row.postId, postTotals)
    }
    const postsById = new Map(posts.map(post => [post.id, post]))
    const topPosts: KocTopPost[] = [...byPost.entries()]
      .filter(([postId]) => postsById.has(postId))
      .sort(([, a], [, b]) => b.views - a.views || b.clicks - a.clicks || b.itemSaves - a.itemSaves || b.remixes - a.remixes)
      .slice(0, TOP_POSTS)
      .map(([postId, postTotals]) => {
        const post = postsById.get(postId)!
        return { postId, title: post.title, coverUrl: post.imageUrls[0] ?? '', status: post.status, ...postTotals }
      })
    return {
      days,
      since,
      totals,
      newFollowers: followers ? followers.reduce((sum, row) => sum + row.count, 0) : null,
      daily: this.dailySeries(since, today, counts, followers),
      topPosts,
    }
  }

  /** GET /api/koc/posts/:id/stats: số liệu một bài của chính KOC, kèm bảng theo từng món. */
  async postStats(user: KocReader, id: string, rawDays: unknown): Promise<KocPostStats> {
    const days = parseStatsRange(rawDays, true)
    const record = await this.ownPost(user, id)
    const today = vnDay(this.now())
    let since: string | null = days === 'all' ? null : addDays(today, -(days - 1))
    const counts = await this.repository.eventCounts({ ownerId: user.id, postId: record.id, sinceDay: since })
    if (since === null) {
      // "Từ đầu": biểu đồ bắt đầu từ ngày đăng (hoặc lượt sớm nhất), tối đa một năm.
      const first = [record.publishedAt ? vnDay(new Date(record.publishedAt)) : today, ...counts.map(row => row.day)].sort()[0]!
      since = daysBetween(first, today) >= ALL_TIME_DAYS_CAP ? addDays(today, -(ALL_TIME_DAYS_CAP - 1)) : first
    }
    const totals = emptyTotals()
    for (const row of counts) addCount(totals, row)
    const products = await this.loadProducts(record.items)
    const items: KocItemStats[] = record.items.map(item => {
      const rows = counts.filter(row => row.position === item.position)
      const sum = (kind: KocEventKind) => rows.filter(row => row.kind === kind).reduce((total, row) => total + row.count, 0)
      return {
        position: item.position,
        label: item.label,
        productTitle: item.productId ? products.get(item.productId)?.title ?? null : null,
        itemSaves: sum('item_save'),
        remixes: sum('remix'),
        clicks: sum('click'),
      }
    })
    return {
      postId: record.id,
      days,
      since: days === 'all' ? null : since,
      totals,
      daily: this.dailySeries(since, today, counts, null),
      items,
    }
  }

  // ---- Lên lịch ----

  /** Đăng các bài đã tới giờ hẹn. Trả số bài vừa đăng. Các lần gọi chồng nhau dùng chung một lượt. */
  publishDue(now: Date = this.now()): Promise<number> {
    this.dueRun ??= this.runDue(now).finally(() => { this.dueRun = null })
    return this.dueRun
  }

  /** `shouldRun`: cờ KOC; trả false thì bỏ qua lượt đăng bài hẹn giờ đó. */
  start(intervalMs = 60_000, shouldRun?: () => Promise<boolean>): void {
    if (this.timer) return
    const run = () => {
      void (async () => {
        if (shouldRun && !(await shouldRun().catch(() => false))) return
        await this.publishDueSafely()
      })()
    }
    run()
    this.timer = setInterval(run, intervalMs)
    this.timer.unref()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  // ---- Ảnh và xoá tài khoản ----

  /** Ảnh của bài KOC (mọi trạng thái): chủ bài và admin/moderator xem được. Bài đã đăng thì social lo phần còn lại. */
  async canReadImage(user: KocReader, key: string): Promise<boolean> {
    if (!key) return false
    const urls = [...new Set([`/uploads/${key}`, `/uploads/${encodeURIComponent(key)}`])]
    const owners = await this.repository.imageOwners(urls)
    if (!owners.length) return false
    return isReviewer(user) || owners.includes(user.id)
  }

  async listUserImageKeys(userId: string): Promise<string[]> {
    const urls = await this.repository.listUserImageUrls(userId)
    return urls.map(imageKeyFromUrl).filter((key): key is string => Boolean(key))
  }

  async deleteUserData(userId: string): Promise<void> {
    await this.repository.deleteUserData(userId)
  }

  // ---- Nội bộ ----

  /** Lỗi khi đăng bài hẹn giờ chỉ ghi log, không làm hỏng request đang đọc danh sách. */
  private async publishDueSafely(): Promise<void> {
    try {
      await this.publishDue()
    } catch (error) {
      console.error('[koc.schedule]', error instanceof Error ? error.message : error)
    }
  }

  private async runDue(now: Date): Promise<number> {
    const nowIso = now.toISOString()
    const due = await this.repository.listDue(nowIso, DUE_BATCH)
    let published = 0
    for (const post of due) {
      try {
        const updated = await this.repository.update(post.id, ['scheduled'], { status: 'published', publishedAt: nowIso, updatedAt: nowIso })
        if (!updated) continue
        await this.publishOrRevert(updated, { status: 'scheduled', publishedAt: null, updatedAt: post.updatedAt })
        published += 1
      } catch (error) {
        console.error(`[koc.schedule] Could not publish ${post.id}:`, error instanceof Error ? error.message : error)
      }
    }
    return published
  }

  private async approvePending(actor: PublicUser, current: KocPostRecord, checklist?: { color: boolean; style: boolean; material: boolean; brand: boolean }): Promise<KocPost> {
    if (!checklist?.color || !checklist.style || !checklist.material || !checklist.brand) {
      throw new AuthError(400, 'Hãy đối chiếu đủ màu, kiểu, chất liệu và thương hiệu.')
    }
    const products = await this.loadProducts(current.items)
    if (current.items.some(item => !item.productId || !products.has(item.productId))) {
      throw new AuthError(409, 'Có món chưa gắn sản phẩm. Hãy từ chối để KOC sửa lại.')
    }
    if (current.items.some(item => products.get(item.productId!)?.status !== 'active')) {
      throw new AuthError(409, 'Còn sản phẩm chưa được duyệt.')
    }
    const now = this.now()
    const nowIso = now.toISOString()
    // Mốc đóng báo cáo lấy TRƯỚC khi đăng lại: báo cáo mới gửi sau khi bài hiện lại vẫn còn mở.
    const reviewCutoff = nowIso
    const scheduled = current.scheduledAt !== null && Date.parse(current.scheduledAt) > now.getTime()
    const status: KocPostStatus = scheduled ? 'scheduled' : 'published'
    const updated = await this.repository.update(current.id, ['pending'], {
      status,
      publishedAt: status === 'published' ? nowIso : null,
      reviewedBy: actor.id,
      reviewedAt: nowIso,
      reportHiddenAt: null,
      updatedAt: nowIso,
    })
    if (!updated) throw new AuthError(409, 'Bài này vừa được xử lý.')
    if (status === 'published') {
      await this.publishOrRevert(updated, {
        status: 'pending', publishedAt: null, reviewedBy: null, reviewedAt: null, reportHiddenAt: current.reportHiddenAt, updatedAt: current.updatedAt,
      })
    }
    // Duyệt lại bài tạm ẩn: đóng đợt báo cáo cũ (gửi trước lúc duyệt) để lần báo sau đếm lại từ đầu.
    await this.repository.resolveReports(current.id, reviewCutoff)
    await this.notify(current.ownerId, actor.id, 'koc-post-approved', current.id)
    await this.admin.recordAudit(actor, 'koc_post.approved', current.id, { title: current.title, from: 'pending', to: status })
    return toPost(updated, products)
  }

  private async rejectPending(actor: PublicUser, current: KocPostRecord, reason: string): Promise<KocPost> {
    const nowIso = this.now().toISOString()
    const updated = await this.repository.update(current.id, ['pending'], {
      status: 'rejected', rejectionReason: reason, reviewedBy: actor.id, reviewedAt: nowIso, updatedAt: nowIso,
    })
    if (!updated) throw new AuthError(409, 'Bài này vừa được xử lý.')
    // Giữ reportHiddenAt: bài sửa xong gửi lại vẫn phải duyệt đầy đủ.
    await this.repository.resolveReports(current.id)
    await this.notify(current.ownerId, actor.id, 'koc-post-rejected', current.id)
    await this.admin.recordAudit(actor, 'koc_post.rejected', current.id, { title: current.title, from: 'pending', to: 'rejected', reason })
    return this.presentOne(updated)
  }

  private async passSample(actor: PublicUser, current: KocPostRecord): Promise<KocPost> {
    const nowIso = this.now().toISOString()
    const updated = await this.repository.update(current.id, [current.status], {
      sampleCheckedAt: nowIso, reviewedBy: actor.id, reviewedAt: nowIso, updatedAt: nowIso,
    })
    if (!updated) throw new AuthError(409, 'Bài này vừa được xử lý.')
    await this.admin.recordAudit(actor, 'koc_post.sample_passed', current.id, { title: current.title, from: current.status, to: current.status })
    return this.presentOne(updated)
  }

  private async unpublishSample(actor: PublicUser, current: KocPostRecord, reason: string): Promise<KocPost> {
    const nowIso = this.now().toISOString()
    const updated = await this.repository.update(current.id, [current.status], {
      status: 'rejected', publishedAt: null, sampleCheckedAt: nowIso, rejectionReason: reason,
      reviewedBy: actor.id, reviewedAt: nowIso, updatedAt: nowIso,
    })
    if (!updated) throw new AuthError(409, 'Bài này vừa được xử lý.')
    if (current.status === 'published') {
      try {
        await this.unpublish(current.id)
      } catch (error) {
        await this.repository.update(current.id, ['rejected'], {
          status: current.status, publishedAt: current.publishedAt, sampleCheckedAt: null, rejectionReason: current.rejectionReason,
          reviewedBy: current.reviewedBy, reviewedAt: current.reviewedAt, updatedAt: current.updatedAt,
        })
        throw error
      }
    }
    await this.repository.resolveReports(current.id)
    await this.notify(current.ownerId, actor.id, 'koc-post-rejected', current.id)
    await this.admin.recordAudit(actor, 'koc_post.unpublished', current.id, { title: current.title, from: current.status, to: 'rejected', reason })
    return this.presentOne(updated)
  }

  /** Đăng lên social_posts; lỗi thì trả bài về trạng thái cũ rồi ném tiếp. */
  private async publishOrRevert(record: KocPostRecord, revert: KocPostPatch): Promise<void> {
    try {
      if (!this.social.publishCreatorPost) throw new Error('Social store cannot publish KOC posts')
      await this.social.publishCreatorPost({
        id: record.id,
        ownerId: record.ownerId,
        caption: socialCaption(record),
        imageUrls: record.imageUrls,
        createdAt: this.now().getTime(),
      })
    } catch (error) {
      await Promise.resolve(this.repository.update(record.id, ['published'], revert)).catch(() => undefined)
      throw error
    }
  }

  private async unpublish(postId: string): Promise<void> {
    if (!this.social.removeCreatorPost) throw new Error('Social store cannot remove KOC posts')
    await this.social.removeCreatorPost(postId)
  }

  /** Thông báo kết quả duyệt; lỗi gửi thông báo không làm hỏng thao tác duyệt đã xong. */
  private async notify(userId: string, actorId: string, kind: ReviewNotificationKind, targetId: string): Promise<void> {
    try {
      await this.social.notify?.(userId, actorId, kind, targetId)
    } catch (error) {
      console.error(`[koc.notify] ${kind} for ${targetId}:`, error instanceof Error ? error.message : error)
    }
  }

  /**
   * Tạm ẩn bài do báo cáo. Câu UPDATE chỉ ghi khi bài còn 'published' nên nhiều lượt báo cùng lúc chỉ ẩn
   * và thông báo một lần. Gỡ khỏi social lỗi thì trả bài về như cũ (lượt báo sau sẽ thử lại).
   */
  private async hideForReports(record: KocPostRecord): Promise<boolean> {
    const nowIso = this.now().toISOString()
    const hidden = await this.repository.update(record.id, ['published'], {
      status: 'pending', reviewMode: 'full', sampled: false, sampleCheckedAt: null, publishedAt: null,
      submittedAt: nowIso, reportHiddenAt: nowIso, reviewedBy: null, reviewedAt: null, updatedAt: nowIso,
    })
    if (!hidden) return false
    try {
      await this.unpublish(record.id)
    } catch (error) {
      console.error(`[koc.report] Could not hide ${record.id}:`, error instanceof Error ? error.message : error)
      await Promise.resolve(this.repository.update(record.id, ['pending'], {
        status: 'published', reviewMode: record.reviewMode, sampled: record.sampled, sampleCheckedAt: record.sampleCheckedAt,
        publishedAt: record.publishedAt, submittedAt: record.submittedAt, reportHiddenAt: record.reportHiddenAt,
        reviewedBy: record.reviewedBy, reviewedAt: record.reviewedAt, updatedAt: record.updatedAt,
      })).catch(() => undefined)
      return false
    }
    // Không có admin nào thao tác và không được lộ người báo: chủ bài là người gửi thông báo.
    await this.notify(record.ownerId, record.ownerId, 'koc-post-report-hidden', record.id)
    return true
  }

  private async relationsFor(viewerId: string): Promise<KocViewerRelations | null> {
    if (!this.social.relations) return null
    const relations = await this.social.relations(viewerId)
    return { followingIds: relations.followingIds, blockedIds: relations.blockedIds }
  }

  /** Lưới an toàn ngoài repository: không bao giờ trả bài của người có chặn với người xem. */
  private notBlocked(record: KocPostRecord, viewerId: string, relations: KocViewerRelations | null): boolean {
    return record.ownerId === viewerId || !relations?.blockedIds.includes(record.ownerId)
  }

  private async visiblePost(viewerId: string, id: string): Promise<KocPostRecord> {
    if (!isUuid(id)) throw new AuthError(404, NOT_VISIBLE)
    const relations = await this.relationsFor(viewerId)
    const record = await this.repository.getPublishedForViewer(id.toLowerCase(), viewerId, relations)
    if (!record || !this.notBlocked(record, viewerId, relations) || !(await this.socialVisible([record])).length) {
      throw new AuthError(404, NOT_VISIBLE)
    }
    return record
  }

  /**
   * Bỏ bài không còn trên bảng tin social (admin ẩn bài của người dùng). PostgreSQL đã JOIN social_posts
   * trong repository nên social không cần `visibleCreatorPostIds`; SQLite cần vì dữ liệu social lưu riêng.
   */
  private async socialVisible(records: KocPostRecord[]): Promise<KocPostRecord[]> {
    if (!records.length || !this.social.visibleCreatorPostIds) return records
    const visible = new Set(await this.social.visibleCreatorPostIds(records.map(record => record.id)))
    return records.filter(record => visible.has(record.id))
  }

  /** Tên, username, ảnh đại diện công khai của KOC; không có email hay số người theo dõi. */
  private async feedOwners(ownerIds: string[]): Promise<Map<string, KocFeedOwner>> {
    const ids = [...new Set(ownerIds)]
    if (!ids.length) return new Map()
    const people = this.social.publicPeople ? await this.social.publicPeople(ids) : {}
    const missing = ids.filter(id => !people[id])
    const fallback = missing.length ? await this.repository.ownerInfo(missing) : {}
    return new Map(ids.map(id => {
      const person = people[id]
      return [id, person
        ? { id, name: person.name, username: person.username, avatar: person.avatar }
        : { id, name: fallback[id]?.name ?? '', username: '', avatar: '' }]
    }))
  }

  private feedCard(record: KocPostRecord, owners: Map<string, KocFeedOwner>, products: Map<string, KocItemProduct>, saved: boolean): KocFeedCard {
    return {
      id: record.id,
      owner: owners.get(record.ownerId) ?? { id: record.ownerId, name: '', username: '', avatar: '' },
      title: record.title,
      coverUrl: record.imageUrls[0] ?? '',
      imageCount: record.imageUrls.length,
      itemCount: record.items.length,
      hasCommission: record.affiliateDisclosed
        && record.items.some(item => item.productId !== null && products.get(item.productId)?.status === 'active'),
      styleTags: record.styleTags,
      occasionTags: record.occasionTags,
      publishedAt: this.publishedAt(record),
      saved,
    }
  }

  private publishedAt(record: KocPostRecord): string {
    return record.publishedAt ?? record.updatedAt
  }

  /** Ghi một lượt tương tác; lỗi chỉ ghi log để không làm hỏng thao tác của người dùng. */
  private async recordEvent(record: KocPostRecord, kind: KocEventKind, userId: string | null, position: number | null): Promise<void> {
    const now = this.now()
    const day = vnDay(now)
    try {
      await this.repository.recordEvent({
        postId: record.id,
        ownerId: record.ownerId,
        position,
        userId,
        kind,
        day,
        dedupeKey: userId ? dedupeKey(kind, record.id, position ?? '', userId, day) : null,
        createdAt: now.toISOString(),
      })
    } catch (error) {
      console.warn('[koc.stats] Không ghi được số liệu:', error instanceof Error ? error.message : 'unknown')
    }
  }

  /** Mỗi ngày từ `since` tới `today` một dòng, kể cả ngày không có lượt nào. */
  private dailySeries(since: string, today: string, counts: KocEventCount[], followers: Array<{ day: string; count: number }> | null): KocStatsDay[] {
    const followersByDay = new Map((followers ?? []).map(row => [row.day, row.count]))
    const series: KocStatsDay[] = []
    for (let day = since; day <= today; day = addDays(day, 1)) {
      const totals = emptyTotals()
      for (const row of counts) if (row.day === day) addCount(totals, row)
      series.push({ day, ...totals, newFollowers: followers ? followersByDay.get(day) ?? 0 : null })
    }
    return series
  }

  private requireReviewer(actor: Pick<PublicUser, 'role'>): void {
    if (!isReviewer(actor)) throw new AuthError(403, 'Chỉ admin hoặc kiểm duyệt viên được duyệt bài.')
  }

  private async ownPost(user: KocReader, id: string): Promise<KocPostRecord> {
    const record = isUuid(id) ? await this.repository.get(id) : null
    if (!record || record.ownerId !== user.id) throw new AuthError(404, NOT_FOUND)
    return record
  }

  private toItems(items: ReturnType<typeof parseKocPostInput>['items']): KocItemRecord[] {
    return items.map((item, position) => ({ position, ...item, category: item.category ?? null }))
  }

  /** Quyết định 1: chỉ gắn sản phẩm của chính KOC (active/pending) hoặc của tài khoản admin (active). */
  private async assertTaggable(kocId: string, items: KocItemRecord[]): Promise<Map<string, KocItemProduct>> {
    const ids = items.map(item => item.productId).filter((id): id is string => Boolean(id))
    if (ids.some(id => !isUuid(id))) throw new AuthError(400, NOT_TAGGABLE)
    const products = await this.loadProducts(items)
    for (const id of ids) {
      const product = products.get(id)
      const own = product?.ownerId === kocId && (product.status === 'active' || product.status === 'pending')
      const fitsy = product?.ownedByAdmin === true && product.status === 'active'
      if (!own && !fitsy) throw new AuthError(400, NOT_TAGGABLE)
    }
    return products
  }

  private async loadProducts(items: KocItemRecord[]): Promise<Map<string, KocItemProduct>> {
    const ids = [...new Set(items.map(item => item.productId).filter((id): id is string => isUuid(id)))]
    if (!ids.length) return new Map()
    const products = await this.products.findManyByIds(ids)
    const roles = await this.products.ownerRoles([...new Set(products.map(product => product.ownerId))])
    return new Map(products.map(product => [product.id, this.itemProduct(product, roles)]))
  }

  private itemProduct(product: ShopProduct, roles: Record<string, string>): KocItemProduct {
    return {
      id: product.id,
      title: product.title,
      priceVnd: product.priceVnd,
      imageUrl: product.imageUrl,
      status: product.status,
      ownerId: product.ownerId,
      ownedByAdmin: roles[product.ownerId] === 'admin',
      buyUrl: `/go/${product.id}`,
    }
  }

  private async present(records: KocPostRecord[]): Promise<KocPost[]> {
    const products = await this.loadProducts(records.flatMap(record => record.items))
    return records.map(record => toPost(record, products))
  }

  private async presentOne(record: KocPostRecord): Promise<KocPost> {
    return (await this.present([record]))[0]!
  }
}

/** Ảnh sản phẩm dùng làm ảnh mẫu khi phối lại: phải qua lại normalizeImageUrl (chỉ host ảnh Shopee). */
const safeImageUrl = (value: string | null): string | null => {
  try {
    return normalizeImageUrl(value)
  } catch {
    return null
  }
}

/** Gộp báo cáo còn mở theo món cho người duyệt; bỏ danh tính người báo. */
const groupReports = (post: KocPost, reports: KocItemReportRecord[]): KocQueueReport[] => {
  const byPosition = new Map<number, KocQueueReport>()
  for (const report of reports) {
    const group = byPosition.get(report.position) ?? {
      position: report.position,
      label: post.items.find(item => item.position === report.position)?.label ?? `Món ${report.position + 1}`,
      count: 0,
      reasons: {},
      notes: [],
    }
    group.count += 1
    group.reasons[report.reason] = (group.reasons[report.reason] ?? 0) + 1
    if (report.note && group.notes.length < REPORT_NOTES_LIMIT) group.notes.push(report.note)
    byPosition.set(report.position, group)
  }
  return [...byPosition.values()].sort((a, b) => a.position - b.position)
}

/** true khi một vị trí món đổi sản phẩm / ảnh, hoặc số món thay đổi (báo cáo theo vị trí không còn đúng món). */
function itemsMoved(before: KocItemRecord[], after: KocItemRecord[]): boolean {
  if (before.length !== after.length) return true
  const key = (item: KocItemRecord) => `${item.productId ?? ''}|${item.imageIndex}`
  const previous = new Map(before.map(item => [item.position, key(item)]))
  return after.some(item => previous.get(item.position) !== key(item))
}
