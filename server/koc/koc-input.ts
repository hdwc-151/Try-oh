import { AuthError } from '../auth/auth-service.js'
import { GARMENT_CATEGORIES, type GarmentCategory } from '../garments/garment.js'
import {
  KOC_LIMITS, KOC_OCCASION_TAGS, KOC_REPORT_NOTE_LIMIT, KOC_REPORT_REASONS, KOC_STYLE_TAGS, textLength,
  type KocFeedQuery, type KocMatchLevel, type KocPostInput, type KocPostReview, type KocProductReview, type KocReportReason,
} from './types.js'

const STYLE_IDS = new Set<string>(KOC_STYLE_TAGS.map(tag => tag.id))
const OCCASION_IDS = new Set<string>(KOC_OCCASION_TAGS.map(tag => tag.id))
const CATEGORY_IDS = new Set<string>(GARMENT_CATEGORIES)
const REPORT_REASON_IDS = new Set<string>(KOC_REPORT_REASONS.map(reason => reason.id))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

const invalid = (message: string) => new AuthError(400, message)
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown, max: number, message: string): string => {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw invalid(message)
  const trimmed = value.trim()
  if (trimmed.length > max) throw invalid(message)
  return trimmed
}

const tags = (value: unknown, allowed: Set<string>, max: number, message: string): string[] => {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !allowed.has(item))) throw invalid(message)
  const unique = [...new Set(value as string[])]
  if (unique.length > max) throw invalid(message)
  return unique
}

/** Thời điểm lên lịch dạng ISO (UTC) hoặc null; còn trong tương lai hay không thì kiểm tra lúc gửi duyệt. */
const schedule = (value: unknown): string | null => {
  if (value === undefined || value === null || value === '') return null
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN
  if (!Number.isFinite(time)) throw invalid('Thời gian lên lịch không hợp lệ.')
  return new Date(time).toISOString()
}

/**
 * Kiểm tra và chuẩn hoá dữ liệu bài (lưu nháp hoặc sửa). Nháp được để trống tiêu đề và món chưa gắn
 * sản phẩm; đủ điều kiện đăng hay chưa thì kiểm tra lúc gửi duyệt.
 */
export const parseKocPostInput = (raw: unknown, imageCount: number): KocPostInput => {
  if (!isRecord(raw)) throw invalid('Dữ liệu bài đăng không hợp lệ.')
  const rawItems = raw.items === undefined || raw.items === null ? [] : raw.items
  if (!Array.isArray(rawItems)) throw invalid('Dữ liệu bài đăng không hợp lệ.')
  if (rawItems.length > KOC_LIMITS.items) throw invalid(`Mỗi bài tối đa ${KOC_LIMITS.items} món.`)
  const items = rawItems.map(item => {
    if (!isRecord(item)) throw invalid('Dữ liệu bài đăng không hợp lệ.')
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    if (!label || label.length > KOC_LIMITS.label) throw invalid(`Mỗi món cần một tên ngắn (1–${KOC_LIMITS.label} ký tự).`)
    const imageIndex = item.imageIndex === undefined ? 0 : item.imageIndex
    if (typeof imageIndex !== 'number' || !Number.isInteger(imageIndex) || imageIndex < 0 || imageIndex >= imageCount) {
      throw invalid('Mỗi món phải nằm trên một ảnh của bài.')
    }
    const productId = item.productId === undefined || item.productId === null || item.productId === '' ? null : item.productId
    if (productId !== null && typeof productId !== 'string') throw invalid('Có sản phẩm không gắn được vào bài.')
    const matchLevel = item.matchLevel === undefined ? 'exact' : item.matchLevel
    if (matchLevel !== 'exact' && matchLevel !== 'similar') throw invalid('Mức khớp sản phẩm không hợp lệ.')
    const category = item.category === undefined || item.category === null || item.category === '' ? null : item.category
    if (category !== null && (typeof category !== 'string' || !CATEGORY_IDS.has(category))) throw invalid('Loại món không hợp lệ.')
    return { imageIndex, label, productId, matchLevel: matchLevel as KocMatchLevel, category: category as GarmentCategory | null }
  })
  return {
    title: text(raw.title, KOC_LIMITS.title, `Tiêu đề tối đa ${KOC_LIMITS.title} ký tự.`),
    caption: text(raw.caption, KOC_LIMITS.caption, `Mô tả tối đa ${KOC_LIMITS.caption} ký tự.`),
    styleTags: tags(raw.styleTags, STYLE_IDS, KOC_LIMITS.styleTags, `Chọn tối đa ${KOC_LIMITS.styleTags} phong cách trong danh sách.`),
    occasionTags: tags(raw.occasionTags, OCCASION_IDS, KOC_LIMITS.occasionTags, `Chọn tối đa ${KOC_LIMITS.occasionTags} dịp mặc trong danh sách.`),
    scheduledAt: schedule(raw.scheduledAt),
    rightsConfirmed: raw.rightsConfirmed === true,
    affiliateDisclosed: raw.affiliateDisclosed === true,
    items,
  }
}

const REASON_MESSAGE = `Hãy ghi lý do từ chối (5–${KOC_LIMITS.reason} ký tự).`

export const parseReason = (value: unknown): string => {
  const reason = typeof value === 'string' ? value.trim() : ''
  if (reason.length < 5 || reason.length > KOC_LIMITS.reason) throw invalid(REASON_MESSAGE)
  return reason
}

export const parsePostReview = (raw: unknown): KocPostReview => {
  if (!isRecord(raw) || (raw.decision !== 'approve' && raw.decision !== 'reject')) throw invalid('Hãy chọn duyệt hoặc từ chối.')
  const checklist = isRecord(raw.checklist)
    ? { color: raw.checklist.color === true, style: raw.checklist.style === true, material: raw.checklist.material === true, brand: raw.checklist.brand === true }
    : undefined
  return { decision: raw.decision, reason: typeof raw.reason === 'string' ? raw.reason : undefined, checklist }
}

export const parseProductReview = (raw: unknown): KocProductReview => {
  if (!isRecord(raw) || (raw.decision !== 'approve' && raw.decision !== 'reject')) throw invalid('Hãy chọn duyệt hoặc từ chối.')
  const expected = isRecord(raw.expected) && typeof raw.expected.title === 'string'
    && (typeof raw.expected.imageUrl === 'string' || raw.expected.imageUrl === null)
    ? { title: raw.expected.title, imageUrl: raw.expected.imageUrl }
    : undefined
  return { decision: raw.decision, note: typeof raw.note === 'string' ? raw.note : undefined, ...(expected ? { expected } : {}) }
}

export const FEED_LIMIT_DEFAULT = 20
export const FEED_LIMIT_MAX = 30
/** Số món tối đa lấy từ một bài KOC cho một lần phối lại. */
export const REMIX_ITEMS_MAX = 8

/** Cursor bảng tin: base64url của "publishedAt|id". */
export const encodeFeedCursor = (publishedAt: string, id: string) => Buffer.from(`${publishedAt}|${id}`, 'utf8').toString('base64url')

export const decodeFeedCursor = (value: string): { publishedAt: string; id: string } => {
  const decoded = /^[A-Za-z0-9_-]{1,200}$/.test(value) ? Buffer.from(value, 'base64url').toString('utf8') : ''
  const [publishedAt = '', id = '', extra] = decoded.split('|')
  const time = Date.parse(publishedAt)
  if (extra !== undefined || !isUuid(id) || !Number.isFinite(time)) throw invalid('Không tải được trang tiếp theo. Hãy tải lại bảng tin.')
  return { publishedAt: new Date(time).toISOString(), id }
}

const queryText = (value: unknown): string => typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : ''

/** Danh sách thẻ "a,b" trong query; thẻ lạ thì bỏ qua (link cũ vẫn mở được). */
const queryTags = (value: unknown, allowed: Set<string>): string[] =>
  [...new Set(queryText(value).split(',').map(tag => tag.trim()).filter(tag => allowed.has(tag)))]

const queryFlag = (value: unknown) => ['1', 'true'].includes(queryText(value))

/** GET /api/koc-feed/inspiration?cursor=&style=a,b&occasion=x&following=1&saved=1&limit=20 */
export const parseFeedQuery = (query: Record<string, unknown>, viewerId: string): KocFeedQuery => {
  const rawLimit = queryText(query.limit)
  const limit = rawLimit ? Number(rawLimit) : FEED_LIMIT_DEFAULT
  if (!Number.isInteger(limit) || limit < 1 || limit > FEED_LIMIT_MAX) throw invalid(`Mỗi trang lấy 1–${FEED_LIMIT_MAX} bài.`)
  const cursor = queryText(query.cursor)
  return {
    viewerId,
    before: cursor ? decodeFeedCursor(cursor) : null,
    styleTags: queryTags(query.style, STYLE_IDS),
    occasionTags: queryTags(query.occasion, OCCASION_IDS),
    followingOnly: queryFlag(query.following),
    savedOnly: queryFlag(query.saved),
    limit,
  }
}

/** Vị trí món trong bài (0..19); sai thì coi như không có món đó. */
export const parseItemPosition = (value: unknown): number | null => {
  const text = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
  if (!/^\d{1,2}$/.test(text)) return null
  const position = Number(text)
  return position < KOC_LIMITS.items ? position : null
}

/** Báo "sản phẩm không đúng" (KocReportInput): lý do trong danh sách, ghi chú không bắt buộc (trống = null). */
export const parseReportInput = (raw: unknown): { reason: KocReportReason; note: string | null } => {
  if (!isRecord(raw) || typeof raw.reason !== 'string' || !REPORT_REASON_IDS.has(raw.reason)) throw invalid('Hãy chọn lý do báo.')
  if (raw.note !== undefined && raw.note !== null && typeof raw.note !== 'string') throw invalid('Ghi chú không hợp lệ.')
  const note = typeof raw.note === 'string' ? raw.note.trim() : ''
  if (textLength(note) > KOC_REPORT_NOTE_LIMIT) throw invalid(`Ghi chú tối đa ${KOC_REPORT_NOTE_LIMIT} ký tự.`)
  return { reason: raw.reason as KocReportReason, note: note || null }
}

/** Thêm vào "Muốn mua": { productId, sourcePostId? }. sourcePostId sai thì bỏ qua. */
export const parseWishlistInput = (raw: unknown): { productId: string; sourcePostId: string | null } => {
  if (!isRecord(raw) || !isUuid(raw.productId)) throw new AuthError(404, 'Sản phẩm không còn bán.')
  return { productId: raw.productId.toLowerCase(), sourcePostId: isUuid(raw.sourcePostId) ? raw.sourcePostId.toLowerCase() : null }
}
