import {
  KOC_LIMITS,
  KOC_PUBLISHED_TEXT_LIMIT,
  kocPublishedText,
  textLength,
  KOC_OCCASION_TAGS,
  KOC_STYLE_TAGS,
  type KocItemProduct,
  type KocMatchLevel,
  type KocPost,
  type KocPostInput,
  type KocPostStatus,
} from '../../../server/koc/types'
import type { GarmentCategory } from '../../../server/garments/garment'
import type { ShopProductStatus } from '../../../server/shop/types'
import { appLocale, t } from '../../i18n'

export const statusLabel: Record<KocPostStatus, string> = {
  draft: t('Nháp'),
  pending: t('Chờ duyệt'),
  scheduled: t('Đã lên lịch'),
  published: t('Đã đăng'),
  rejected: t('Bị từ chối'),
}

export const statusTone: Record<KocPostStatus, string> = {
  draft: 'bg-black/[0.06] text-ink/70',
  pending: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  scheduled: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  published: 'bg-sage-100 text-sage-700 ring-1 ring-sage-300',
  rejected: 'bg-red-50 text-red-700 ring-1 ring-red-200',
}

export const productStatusLabel: Record<ShopProductStatus, string> = {
  active: t('Đang bán'),
  hidden: t('Đã ẩn'),
  pending: t('Chờ duyệt'),
  rejected: t('Bị từ chối'),
}

/** Loại món KOC chọn (không bắt buộc) để phòng thử thay đúng món khi người xem "Phối lại". */
export const kocCategoryOptions: ReadonlyArray<{ id: GarmentCategory; label: string }> = [
  { id: 'tops', label: t('Áo') },
  { id: 'outerwear', label: t('Áo khoác') },
  { id: 'bottoms', label: t('Quần/Váy') },
  { id: 'onepiece', label: t('Đồ một mảnh') },
  { id: 'shoes', label: t('Giày') },
  { id: 'accessories', label: t('Phụ kiện') },
]
const categoryLabels = new Map<string, string>(kocCategoryOptions.map((option) => [option.id, option.label]))
export const kocCategoryLabel = (category: GarmentCategory | null | undefined) => (category ? categoryLabels.get(category) ?? null : null)
export const isKocCategory = (value: string): value is GarmentCategory => categoryLabels.has(value)

const tagLabels = new Map<string, string>([...KOC_STYLE_TAGS, ...KOC_OCCASION_TAGS].map((tag) => [tag.id, tag.label]))
export const tagLabel = (id: string) => tagLabels.get(id) ?? id

/** Một món trong trình soạn bài (giữ cả sản phẩm để hiện ảnh/giá). */
export type DraftItem = {
  key: string
  imageIndex: number
  label: string
  productId: string | null
  product: KocItemProduct | null
  matchLevel: KocMatchLevel
  /** null = KOC không chọn loại món. */
  category: GarmentCategory | null
}

export type DraftForm = {
  title: string
  caption: string
  styleTags: string[]
  occasionTags: string[]
  /** Giá trị của ô datetime-local (giờ máy người dùng), '' = đăng ngay khi được duyệt. */
  scheduledAt: string
  rightsConfirmed: boolean
  affiliateDisclosed: boolean
  items: DraftItem[]
}

let itemSeed = 0
export const newItemKey = () => `item-${Date.now().toString(36)}-${(itemSeed += 1)}`

export const emptyForm = (): DraftForm => ({
  title: '',
  caption: '',
  styleTags: [],
  occasionTags: [],
  scheduledAt: '',
  rightsConfirmed: false,
  affiliateDisclosed: false,
  items: [],
})

const pad = (value: number) => String(value).padStart(2, '0')

/** ISO -> 'YYYY-MM-DDTHH:mm' theo giờ máy (cho ô datetime-local). */
export const toLocalInput = (value: string | Date | null) => {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export const fromLocalInput = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export const formFromPost = (post: KocPost): DraftForm => ({
  title: post.title,
  caption: post.caption,
  styleTags: [...post.styleTags],
  occasionTags: [...post.occasionTags],
  scheduledAt: toLocalInput(post.scheduledAt),
  rightsConfirmed: post.rightsConfirmed,
  affiliateDisclosed: post.affiliateDisclosed,
  items: [...post.items]
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      key: newItemKey(),
      imageIndex: item.imageIndex,
      label: item.label,
      productId: item.productId,
      product: item.product,
      matchLevel: item.matchLevel,
      category: item.category ?? null,
    })),
})

export const inputFromForm = (form: DraftForm): KocPostInput => ({
  title: form.title.trim(),
  caption: form.caption.trim(),
  styleTags: form.styleTags,
  occasionTags: form.occasionTags,
  scheduledAt: fromLocalInput(form.scheduledAt),
  rightsConfirmed: form.rightsConfirmed,
  affiliateDisclosed: form.affiliateDisclosed,
  items: form.items.map((item) => ({
    imageIndex: item.imageIndex,
    label: item.label.trim(),
    productId: item.productId,
    matchLevel: item.matchLevel,
    category: item.category,
  })),
})

export type FormIssue = { step: 1 | 2 | 3; message: string }

/** Điều kiện tối thiểu để lưu nháp (máy chủ cũng kiểm tra lại). */
export const draftIssues = (form: DraftForm, imageCount: number): FormIssue[] => {
  const issues: FormIssue[] = []
  if (imageCount < 1) issues.push({ step: 1, message: t('Hãy thêm ít nhất một ảnh.') })
  if (form.items.some((item) => !item.label.trim())) {
    issues.push({ step: 2, message: t('Mỗi món cần có tên, ví dụ "Áo sơ mi trắng".') })
  }
  return issues
}

/** Số ký tự bài chiếm trên bảng tin (tiêu đề + dòng trống + mô tả), đếm như máy chủ. */
export const publishedTextLength = (form: Pick<DraftForm, 'title' | 'caption'>) => textLength(kocPublishedText(form.title, form.caption))

/** Kiểm tra trước khi gửi duyệt, khớp với các lỗi máy chủ trả về. */
export const submitIssues = (form: DraftForm, imageCount: number, now = new Date()): FormIssue[] => {
  const issues = draftIssues(form, imageCount)
  if (!form.items.length) issues.push({ step: 2, message: t('Hãy gắn ít nhất một món đồ.') })
  if (form.items.some((item) => !item.productId)) issues.push({ step: 2, message: t('Mỗi món cần gắn một sản phẩm.') })
  const unavailable = form.items.find((item) => item.product && (item.product.status === 'rejected' || item.product.status === 'hidden'))
  if (unavailable?.product) {
    issues.push({ step: 2, message: t('Sản phẩm "{0}" không còn gắn được. Hãy chọn sản phẩm khác.', unavailable.product.title) })
  }
  if (!form.title.trim()) issues.push({ step: 3, message: t('Hãy đặt tiêu đề cho bài.') })
  if (publishedTextLength(form) > KOC_PUBLISHED_TEXT_LIMIT) {
    issues.push({ step: 3, message: t('Tiêu đề và mô tả cộng lại tối đa {0} ký tự. Hãy rút gọn một chút.', KOC_PUBLISHED_TEXT_LIMIT - 2) })
  }
  if (!form.rightsConfirmed || !form.affiliateDisclosed) {
    issues.push({ step: 3, message: t('Hãy tích cả hai ô xác nhận quyền dùng ảnh và link tiếp thị liên kết.') })
  }
  if (form.scheduledAt) {
    const at = new Date(form.scheduledAt).getTime()
    const latest = now.getTime() + KOC_LIMITS.scheduleDays * 24 * 60 * 60 * 1000
    if (Number.isNaN(at) || at <= now.getTime() || at > latest) {
      issues.push({ step: 3, message: t('Giờ đăng phải sau bây giờ và trong vòng {0} ngày.', KOC_LIMITS.scheduleDays) })
    }
  }
  return issues
}

/** Bỏ dấu để tìm sản phẩm không phân biệt dấu/hoa thường. */
export const foldText = (value: string) => value
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .toLowerCase()
  .trim()

export const formatDateTime = (value: string | null) => (value ? new Date(value).toLocaleString(appLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '')
