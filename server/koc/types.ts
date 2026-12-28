import type { GarmentCategory } from '../garments/garment.js'
import type { ShopProduct, ShopProductStatus } from '../shop/types.js'

/** Kiểu dùng chung giữa server và web cho luồng bài KOC (xem docs/koc-review.md). */

export type KocPostStatus = 'draft' | 'pending' | 'scheduled' | 'published' | 'rejected'
/** 'exact' = đúng sản phẩm trong ảnh; 'similar' = món tương tự (hiện rõ cho người xem). */
export type KocMatchLevel = 'exact' | 'similar'
/** 'full' = duyệt trước khi đăng; 'sampled' = KOC tin cậy tự đăng, có thể bị lấy mẫu kiểm tra sau. */
export type KocReviewMode = 'full' | 'sampled'

export const KOC_STYLE_TAGS = [
  { id: 'toi-gian', label: 'Tối giản' },
  { id: 'duong-pho', label: 'Đường phố' },
  { id: 'cong-so', label: 'Công sở' },
  { id: 'thanh-lich', label: 'Thanh lịch' },
  { id: 'the-thao', label: 'Thể thao' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'nu-tinh', label: 'Nữ tính' },
  { id: 'ca-tinh', label: 'Cá tính' },
] as const

export const KOC_OCCASION_TAGS = [
  { id: 'di-lam', label: 'Đi làm' },
  { id: 'di-choi', label: 'Đi chơi' },
  { id: 'hen-ho', label: 'Hẹn hò' },
  { id: 'du-tiec', label: 'Dự tiệc' },
  { id: 'du-lich', label: 'Du lịch' },
  { id: 'o-nha', label: 'Ở nhà' },
  { id: 'the-thao', label: 'Tập luyện' },
] as const

export const KOC_LIMITS = {
  images: 5,
  items: 20,
  title: 120,
  caption: 500,
  label: 60,
  styleTags: 3,
  occasionTags: 3,
  scheduleDays: 30,
  reason: 500,
} as const

/**
 * Bảng tin chỉ có một ô nội dung (tối đa 500 ký tự) nên tiêu đề được ghép lên đầu mô tả.
 * Tổng sau khi ghép không được vượt giới hạn này; đếm theo ký tự thật (emoji tính 1) như PostgreSQL.
 */
export const KOC_PUBLISHED_TEXT_LIMIT = 500

/** Nội dung bài trên bảng tin: tiêu đề, dòng trống, mô tả. */
export const kocPublishedText = (title: string, caption: string) => [title.trim(), caption.trim()].filter(Boolean).join('\n\n')

/** Độ dài theo ký tự thật (code point), khớp char_length của PostgreSQL. */
export const textLength = (value: string) => Array.from(value).length

export type KocItemProduct = {
  id: string
  title: string
  priceVnd: number | null
  imageUrl: string | null
  status: ShopProductStatus
  ownerId: string
  ownedByAdmin: boolean
  /** Luôn là '/go/<id>'. */
  buyUrl: string
}

export type KocPostItem = {
  position: number
  imageIndex: number
  label: string
  productId: string | null
  matchLevel: KocMatchLevel
  /** Loại món (áo, quần...) để phòng thử thay đúng món khi "Phối lại"; null = KOC không chọn. */
  category: GarmentCategory | null
  product: KocItemProduct | null
}

export type KocPost = {
  id: string
  ownerId: string
  title: string
  caption: string
  imageUrls: string[]
  styleTags: string[]
  occasionTags: string[]
  status: KocPostStatus
  reviewMode: KocReviewMode | null
  sampled: boolean
  sampleCheckedAt: string | null
  rightsConfirmed: boolean
  affiliateDisclosed: boolean
  scheduledAt: string | null
  submittedAt: string | null
  publishedAt: string | null
  reviewedAt: string | null
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
  items: KocPostItem[]
}

export type KocPostInput = {
  title: string
  caption: string
  styleTags: string[]
  occasionTags: string[]
  scheduledAt: string | null
  rightsConfirmed: boolean
  affiliateDisclosed: boolean
  items: Array<{ imageIndex: number; label: string; productId: string | null; matchLevel: KocMatchLevel; category?: GarmentCategory | null }>
}

export type KocReviewChecklist = { color: boolean; style: boolean; material: boolean; brand: boolean }

export type KocPostReview = { decision: 'approve' | 'reject'; reason?: string; checklist?: KocReviewChecklist }

/**
 * Báo cáo "sản phẩm không đúng" gộp theo món cho người duyệt. Không có danh tính người báo.
 * `count`: số báo cáo còn mở của món; `reasons`: số báo cáo theo từng lý do; `notes`: ghi chú người báo để lại.
 */
export type KocQueueReport = { position: number; label: string; count: number; reasons: Partial<Record<KocReportReason, number>>; notes: string[] }

/** `reportHidden`: bài đang tạm ẩn vì nhiều người báo sai sản phẩm; `reports`: báo cáo còn mở (rỗng nếu không có). */
export type KocQueuePost = KocPost & {
  owner: { id: string; name: string; email: string; trusted: boolean }
  reportHidden: boolean
  reports: KocQueueReport[]
}

/** `expected`: tên và ảnh người duyệt đã xem; sản phẩm bị sửa sau đó thì máy chủ từ chối duyệt (409). */
export type KocProductReview = { decision: 'approve' | 'reject'; note?: string; expected?: { title: string; imageUrl: string | null } }

/** Một món trong bài đã đăng như người xem thấy. `product` chỉ có khi sản phẩm đang bán (mua được qua /go). */
export type KocPublicItem = {
  position: number
  label: string
  imageIndex: number
  matchLevel: KocMatchLevel
  category: GarmentCategory | null
  product: { id: string; title: string; priceVnd: number | null; imageUrl: string | null; buyUrl: string } | null
}

/** Phần KOC của một bài trên bảng tin (cùng id với bài social). */
export type KocPublicPost = { id: string; styleTags: string[]; occasionTags: string[]; affiliateDisclosed: boolean; items: KocPublicItem[] }

export type KocQueueProduct = ShopProduct & { ownerName: string; ownerEmail: string }

/* ---------- Bảng tin "Cảm hứng", lưu bài, muốn mua, báo sản phẩm, phối lại ---------- */

/** Lý do báo "sản phẩm không đúng" cho một món trong bài KOC. */
export const KOC_REPORT_REASONS = [
  { id: 'wrong-color', label: 'Sai màu' },
  { id: 'wrong-style', label: 'Sai kiểu dáng' },
  { id: 'wrong-material', label: 'Sai chất liệu' },
  { id: 'wrong-brand', label: 'Sai thương hiệu' },
  { id: 'other', label: 'Lý do khác' },
] as const

export type KocReportReason = (typeof KOC_REPORT_REASONS)[number]['id']

/** Độ dài tối đa của ghi chú khi báo (đếm theo ký tự thật). */
export const KOC_REPORT_NOTE_LIMIT = 300

/** Số người khác nhau báo (còn mở) để bài tự tạm ẩn khi không đặt KOC_REPORT_HIDE_THRESHOLD. */
export const KOC_REPORT_HIDE_THRESHOLD_DEFAULT = 3

/** Chủ bài như người xem thấy: không có email, không có số người theo dõi. */
export type KocFeedOwner = { id: string; name: string; username: string; avatar: string }

/** Sản phẩm của một món; chỉ có khi sản phẩm đang bán. `buyUrl` luôn là '/go/<id>'. */
export type KocFeedProduct = {
  id: string
  title: string
  priceVnd: number | null
  imageUrl: string | null
  buyUrl: string
  /** Người xem đã thêm vào "Muốn mua". */
  wishlisted: boolean
}

/** `product` null khi món chưa gắn sản phẩm, sản phẩm bị xoá hoặc không còn bán. */
export type KocFeedItem = {
  position: number
  imageIndex: number
  label: string
  category: GarmentCategory | null
  matchLevel: KocMatchLevel
  product: KocFeedProduct | null
  /** Người xem đã báo món này (mỗi người chỉ báo một lần mỗi món). */
  reportedByMe: boolean
}

/** Thẻ bài trên bảng tin "Cảm hứng". `hasCommission`: bài có link tiếp thị liên kết (nhãn "Có hoa hồng"). */
export type KocFeedCard = {
  id: string
  owner: KocFeedOwner
  title: string
  coverUrl: string
  imageCount: number
  itemCount: number
  hasCommission: boolean
  styleTags: string[]
  occasionTags: string[]
  publishedAt: string
  /** Người xem đã lưu bài. */
  saved: boolean
}

/** Chi tiết bài. `isOwner`: người xem là chủ bài (ẩn nút báo và lưu). */
export type KocFeedPost = KocFeedCard & {
  caption: string
  imageUrls: string[]
  affiliateDisclosed: boolean
  items: KocFeedItem[]
  isOwner: boolean
}

/** `nextCursor`: chuỗi mờ, gửi lại nguyên văn để lấy trang sau; null = hết. */
export type KocFeedPage = { items: KocFeedCard[]; nextCursor: string | null }

/** Bộ lọc bảng tin "Cảm hứng" sau khi đã kiểm tra. */
export type KocFeedQuery = {
  viewerId: string
  /** Lấy bài cũ hơn mốc này (giải mã từ cursor). */
  before: { publishedAt: string; id: string } | null
  /** Rỗng = không lọc; có nhiều thẻ thì chỉ cần trùng một thẻ. */
  styleTags: string[]
  occasionTags: string[]
  /** Chỉ bài của KOC người xem đang theo dõi. */
  followingOnly: boolean
  /** Chỉ bài người xem đã lưu. */
  savedOnly: boolean
  /** 1..30; repository nên lấy thêm 1 để biết còn trang sau. */
  limit: number
}

export type KocReportInput = { reason: KocReportReason; note?: string }

/** `hidden`: lần báo này làm bài tạm ẩn (đủ số người báo). */
export type KocReportResult = { reported: true; hidden: boolean }

/** Một sản phẩm trong "Muốn mua". `available`: sản phẩm còn bán. */
export type WishlistItem = {
  productId: string
  title: string
  priceVnd: number | null
  imageUrl: string | null
  buyUrl: string
  available: boolean
  /** Bài KOC đã lưu sản phẩm từ đó (null nếu không có hoặc bài đã xoá). */
  sourcePostId: string | null
  addedAt: string
}

/** Món người dùng chọn từ bài KOC để phối lại (gửi kèm yêu cầu tạo ảnh). */
export type KocRemixRef = { postId: string; position: number }

/** Món phối lại đã kiểm tra: bài đang hiện, sản phẩm đang bán và có ảnh hợp lệ. */
export type KocRemixItem = {
  postId: string
  position: number
  productId: string
  kocOwnerId: string
  label: string
  title: string
  imageUrl: string
  matchLevel: KocMatchLevel
  category: GarmentCategory | null
}

/** Ảnh chụp các món KOC lưu kèm bộ đồ (không vào tủ đồ). */
export type OutfitKocItem = {
  postId: string
  position: number
  productId: string
  label: string
  title: string
  imageUrl: string | null
  category: GarmentCategory | null
}

/**
 * Nguồn cảm hứng của bộ đồ, chỉ chủ bộ đồ thấy (GET /api/generations/outfits).
 * `kocName` đọc lúc trả về (null nếu không còn); `credit`: có ghi tên KOC khi chia sẻ; `published`: bài còn đăng.
 */
export type OutfitInspiration = { postId: string; kocName: string | null; credit: boolean; published: boolean }

// ---- Số liệu bài KOC ----

/** Loại tương tác ghi vào koc_post_events. */
export type KocEventKind = 'view' | 'item_save' | 'remix' | 'click'
/** Khoảng thời gian xem số liệu: 7 ngày, 30 ngày, hoặc từ đầu (chỉ cho từng bài). */
export const KOC_STATS_RANGES = [7, 30] as const
export type KocStatsRange = typeof KOC_STATS_RANGES[number]

/** Tổng các lượt tương tác (ẩn danh). */
export type KocStatsTotals = { views: number; itemSaves: number; remixes: number; clicks: number }
/** Một ngày trong biểu đồ; `newFollowers` null khi máy chủ không có lịch sử theo dõi (SQLite). */
export type KocStatsDay = KocStatsTotals & { day: string; newFollowers: number | null }
export type KocTopPost = KocStatsTotals & { postId: string; title: string; coverUrl: string; status: KocPostStatus }

/** GET /api/koc/stats?days=7|30: số liệu tổng của KOC. Không bao giờ có danh tính người xem. */
export type KocStats = {
  days: KocStatsRange
  since: string
  totals: KocStatsTotals
  /** Người theo dõi mới trong khoảng; null khi không có lịch sử (SQLite). Tổng người theo dõi lấy từ /api/social. */
  newFollowers: number | null
  daily: KocStatsDay[]
  topPosts: KocTopPost[]
}

export type KocItemStats = { position: number; label: string; productTitle: string | null; itemSaves: number; remixes: number; clicks: number }

/** GET /api/koc/posts/:id/stats?days=7|30|all: số liệu một bài, chỉ chủ bài xem được. */
export type KocPostStats = {
  postId: string
  days: KocStatsRange | 'all'
  since: string | null
  totals: KocStatsTotals
  daily: KocStatsDay[]
  items: KocItemStats[]
}
