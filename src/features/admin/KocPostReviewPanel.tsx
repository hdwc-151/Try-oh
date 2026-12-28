import { BadgeCheck, CalendarClock, CheckCircle2, EyeOff, Flag, Loader2, ShieldAlert, XCircle } from 'lucide-react'
import { useState } from 'react'
import {
  KOC_OCCASION_TAGS,
  KOC_REPORT_REASONS,
  KOC_STYLE_TAGS,
  type KocPostReview,
  type KocProductReview,
  type KocQueuePost,
  type KocQueueReport,
  type KocReviewChecklist,
} from '../../../server/koc/types'
import type { KocPostQueue } from '../../services/admin-api'
import { formatVnd } from '../../services/shop-api'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { kocCategoryLabel } from '../koc/koc-post-utils'
import { formatDateTime, ProductStatusBadge, QueueState, ReasonForm, ReviewImage } from './review-ui'
import { t } from '../../i18n'

const checklistItems: Array<{ key: keyof KocReviewChecklist; label: string }> = [
  { key: 'color', label: t('Màu sắc') },
  { key: 'style', label: t('Kiểu dáng') },
  { key: 'material', label: t('Chất liệu') },
  { key: 'brand', label: t('Thương hiệu') },
]
const emptyChecklist: KocReviewChecklist = { color: false, style: false, material: false, brand: false }
const tagLabel = (tags: ReadonlyArray<{ id: string; label: string }>, id: string) => tags.find(tag => tag.id === id)?.label ?? id

/**
 * Duyệt bài KOC. "Chờ duyệt": bài chưa đăng, cần đối chiếu đủ 4 mục và mọi sản phẩm đã được duyệt.
 * "Duyệt mẫu": bài của KOC tin cậy đã tự đăng, được lấy mẫu để kiểm tra lại; không đạt thì gỡ bài.
 */
export function KocPostReviewPanel({ queue, onQueue, pending, sampled, loading, error, onRetry, onReview, onReviewProduct }: {
  queue: KocPostQueue
  onQueue: (queue: KocPostQueue) => void
  pending: KocQueuePost[] | null
  sampled: KocQueuePost[] | null
  loading: boolean
  error: string
  onRetry: () => void
  /** Ném lỗi nếu thất bại để thẻ tự hiện lỗi. */
  onReview: (post: KocQueuePost, review: KocPostReview) => Promise<void>
  onReviewProduct: (productId: string, review: KocProductReview) => Promise<void>
}) {
  const posts = queue === 'pending' ? pending : sampled
  const items = posts ?? []
  const queues: Array<{ id: KocPostQueue; label: string; count: number | null }> = [
    { id: 'pending', label: t('Chờ duyệt'), count: pending?.length ?? null },
    { id: 'sampled', label: t('Duyệt mẫu'), count: sampled?.length ?? null },
  ]
  return (
    <section className="rounded-[28px] border border-black/[0.06] bg-panel p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">KOC Studio</p>
          <h2 className="mt-1 font-display text-xl font-bold text-ink">{t('Duyệt bài KOC')}</h2>
          <p className="mt-1 max-w-2xl text-xs text-ink/65">
            {queue === 'pending'
              ? t('Đối chiếu ảnh KOC với ảnh sản phẩm trong cửa hàng. Bài chỉ được đăng khi mọi sản phẩm đã được duyệt.')
              : t('Bài của KOC tin cậy đã tự đăng. Kiểm tra lại một phần ngẫu nhiên; bài không đạt sẽ bị gỡ và KOC được báo lý do.')}
          </p>
        </div>
        <div role="group" aria-label={t('Hàng chờ bài KOC')} className="flex shrink-0 gap-1 rounded-2xl bg-black/[0.04] p-1">
          {queues.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={queue === item.id}
              onClick={() => onQueue(item.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${queue === item.id ? 'bg-white text-ink shadow-sm' : 'text-ink/65 hover:text-ink'}`}
            >
              {item.label}{item.count ? ` (${item.count})` : ''}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 space-y-4">
        <QueueState
          loading={loading && !posts}
          error={posts ? '' : error}
          empty={items.length === 0}
          emptyText={queue === 'pending' ? t('Không có bài nào đang chờ duyệt.') : t('Không có bài nào cần kiểm tra lại.')}
          onRetry={onRetry}
        />
        {posts && error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {items.map(post => <KocPostCard key={post.id} post={post} mode={queue} onReview={onReview} onReviewProduct={onReviewProduct} />)}
      </div>
    </section>
  )
}

function KocPostCard({ post, mode, onReview, onReviewProduct }: {
  post: KocQueuePost
  mode: KocPostQueue
  onReview: (post: KocQueuePost, review: KocPostReview) => Promise<void>
  onReviewProduct: (productId: string, review: KocProductReview) => Promise<void>
}) {
  const [checklist, setChecklist] = useState<KocReviewChecklist>(emptyChecklist)
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [productBusy, setProductBusy] = useState('')
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null)

  const title = post.title || t('Bài chưa có tiêu đề')
  const allChecked = checklistItems.every(item => checklist[item.key])
  const productsReady = post.items.length > 0 && post.items.every(item => item.product?.status === 'active')
  // Sản phẩm bị từ chối/ẩn hoặc món chưa gắn thì người duyệt không tự sửa được: bài cần được trả lại cho KOC.
  const productsBlocked = post.items.length === 0 || post.items.some(item => !item.product || item.product.status === 'rejected' || item.product.status === 'hidden')
  const sampledScheduled = mode === 'sampled' && post.status === 'scheduled'
  const canApprove = allChecked && (mode === 'sampled' || productsReady) && !busy
  const scheduledLater = Boolean(post.scheduledAt && new Date(post.scheduledAt).getTime() > Date.now())
  const reportHidden = mode === 'pending' && post.reportHidden
  const approveLabel = mode === 'sampled' ? t('Đạt yêu cầu') : reportHidden ? t('Duyệt và đăng lại') : scheduledLater ? t('Duyệt và lên lịch') : t('Duyệt và đăng')
  const reports = post.reports ?? []
  const reportsAt = (position: number) => reports.find(report => report.position === position)
  // Báo cáo của món không còn trong bài (vị trí đã đổi) vẫn hiện để người duyệt không bỏ sót.
  const orphanReports = reports.filter(report => !post.items.some(item => item.position === report.position))

  const review = async (value: KocPostReview) => {
    setBusy(true)
    setError('')
    try {
      await onReview(post, value)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể duyệt bài.'))
      setBusy(false)
    }
  }

  const approveProduct = async (product: { id: string; title: string; imageUrl: string | null }) => {
    setProductBusy(product.id)
    setError('')
    try {
      // Gửi kèm tên/ảnh đang thấy: nếu KOC vừa sửa sản phẩm, máy chủ không duyệt bản mình chưa xem.
      await onReviewProduct(product.id, { decision: 'approve', expected: { title: product.title, imageUrl: product.imageUrl } })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể duyệt sản phẩm.'))
    } finally {
      setProductBusy('')
    }
  }

  return (
    <article aria-label={t('Bài KOC {0}', title)} className="rounded-[24px] border border-black/[0.06] bg-white/70 p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
            {post.owner.name || 'KOC'}
            {post.owner.trusted && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"><BadgeCheck size={11} />{t('KOC tin cậy')}</span>}
          </p>
          <p className="truncate text-xs text-ink/65">{post.owner.email}</p>
        </div>
        <div className="text-right text-xs text-ink/65">
          {sampledScheduled
            ? <p>{t('Sẽ tự đăng lúc')}{' '}{formatDateTime(post.scheduledAt)}</p>
            : mode === 'sampled'
              ? <p>{t('Đã tự đăng')}{' '}{formatDateTime(post.publishedAt)}</p>
              : <p>{t('Gửi duyệt')}{' '}{formatDateTime(post.submittedAt)}</p>}
          {post.scheduledAt && !sampledScheduled && <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-sage-700"><CalendarClock size={11} />{t('Hẹn đăng')}{' '}{formatDateTime(post.scheduledAt)}</p>}
        </div>
      </header>

      {reportHidden && (
        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
          <EyeOff size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="text-xs">
            <p className="text-sm font-bold">{t('Tạm ẩn do báo cáo')}</p>
            <p className="mt-0.5">{t('Nhiều người báo sản phẩm không đúng với ảnh nên bài đã được gỡ khỏi bảng tin. Duyệt lại thì bài hiện trở lại, từ chối thì KOC sẽ sửa bài. Cả hai cách đều đóng các báo cáo bên dưới.')}</p>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>
          <div className="grid grid-cols-3 gap-2">
            {post.imageUrls.map((src, index) => {
              const alt = t('Ảnh {0} của bài {1}', index + 1, title)
              return (
                <ReviewImage
                  key={`${index}-${src}`}
                  src={src}
                  alt={alt}
                  onOpen={() => setZoom({ src, alt })}
                  className={`rounded-2xl ${index === 0 ? 'col-span-3 aspect-[4/3]' : 'aspect-square'}`}
                />
              )
            })}
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-ink">{title}</h3>
          {post.caption && <p className="mt-1 whitespace-pre-wrap text-sm text-ink/65">{post.caption}</p>}
          {(post.styleTags.length > 0 || post.occasionTags.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {post.styleTags.map(id => <span key={`s-${id}`} className="rounded-full bg-sage-50 px-2.5 py-1 text-[11px] font-semibold text-sage-700">{tagLabel(KOC_STYLE_TAGS, id)}</span>)}
              {post.occasionTags.map(id => <span key={`o-${id}`} className="rounded-full bg-black/[0.04] px-2.5 py-1 text-[11px] font-semibold text-ink/70">{tagLabel(KOC_OCCASION_TAGS, id)}</span>)}
            </div>
          )}
          <ul className="mt-3 space-y-1 text-xs text-ink/65">
            <li>{post.rightsConfirmed ? '✓' : '✗'}{' '}{t('KOC xác nhận có quyền dùng ảnh')}</li>
            <li>{post.affiliateDisclosed ? '✓' : '✗'}{' '}{t('KOC đã công bố link tiếp thị liên kết')}</li>
          </ul>
          {post.rejectionReason && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{t('Lần trước bị từ chối:')}{' '}{post.rejectionReason}</p>}
        </div>

        <div>
          <p className="text-xs font-bold text-ink">{t('Món trong bài (')}{post.items.length})</p>
          <ul className="mt-2 space-y-2.5">
            {post.items.map(item => {
              const product = item.product
              const price = product ? formatVnd(product.priceVnd) : null
              return (
                <li key={item.position} className="rounded-2xl border border-black/[0.06] bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink">{item.label}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${item.matchLevel === 'exact' ? 'bg-sage-100 text-sage-700' : 'bg-amber-50 text-amber-800'}`}>
                      {item.matchLevel === 'exact' ? t('Đúng sản phẩm') : t('Món tương tự')}
                    </span>
                    {kocCategoryLabel(item.category) && <span className="rounded-full bg-black/[0.04] px-2 py-0.5 text-[11px] font-semibold text-ink/70">{kocCategoryLabel(item.category)}</span>}
                    <span className="text-xs text-ink/65">{t('Ảnh')}{' '}{item.imageIndex + 1}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <figure>
                      <ReviewImage
                        src={post.imageUrls[item.imageIndex]}
                        alt={t('Ảnh KOC của {0}', item.label)}
                        onOpen={post.imageUrls[item.imageIndex] ? () => setZoom({ src: post.imageUrls[item.imageIndex], alt: t('Ảnh KOC của {0}', item.label) }) : undefined}
                        className="aspect-square w-full rounded-xl"
                      />
                      <figcaption className="mt-1 text-center text-xs text-ink/65">{t('Ảnh KOC')}</figcaption>
                    </figure>
                    <figure>
                      <ReviewImage
                        src={product?.imageUrl}
                        alt={product ? t('Ảnh sản phẩm {0}', product.title) : t('Chưa có sản phẩm')}
                        onOpen={product?.imageUrl ? () => setZoom({ src: product.imageUrl as string, alt: t('Ảnh sản phẩm {0}', product.title) }) : undefined}
                        className="aspect-square w-full rounded-xl"
                      />
                      <figcaption className="mt-1 text-center text-xs text-ink/65">{t('Ảnh sản phẩm')}</figcaption>
                    </figure>
                  </div>
                  {product ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-xs text-ink/70" title={product.title}>{product.title}</p>
                      {price && <span className="text-xs font-bold text-[#ee4d2d]">{price}</span>}
                      <ProductStatusBadge status={product.status} />
                      {product.status === 'pending' && (
                        <button
                          type="button"
                          disabled={productBusy === product.id}
                          onClick={() => void approveProduct(product)}
                          aria-label={t('Duyệt sản phẩm {0}', product.title)}
                          className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {productBusy === product.id ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />}{t('Duyệt sản phẩm')}</button>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-xs text-red-700">{t('Món này chưa gắn sản phẩm hoặc sản phẩm đã bị xoá.')}</p>
                  )}
                  {reportsAt(item.position) && <ItemReports report={reportsAt(item.position) as KocQueueReport} />}
                </li>
              )
            })}
          </ul>
          {orphanReports.length > 0 && (
            <div className="mt-2.5 space-y-2">
              {orphanReports.map(report => (
                <div key={report.position} className="rounded-2xl border border-black/[0.06] bg-white p-3">
                  <p className="text-sm font-semibold text-ink">{report.label || t('Món {0}', report.position + 1)} <span className="text-xs font-normal text-ink/65">{t('(không còn trong bài)')}</span></p>
                  <ItemReports report={report} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <fieldset className="mt-5 rounded-2xl bg-black/[0.025] p-3">
        <legend className="float-left w-full text-xs font-bold text-ink">{t('Đối chiếu ảnh KOC với sản phẩm')}</legend>
        <div className="clear-both flex pt-2 flex-wrap gap-2">
          {checklistItems.map(item => (
            <label key={item.key} className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${checklist[item.key] ? 'border-sage-500 bg-sage-50 text-sage-700' : 'border-black/10 bg-white text-ink/65'}`}>
              <input
                type="checkbox"
                checked={checklist[item.key]}
                disabled={busy}
                onChange={event => setChecklist(current => ({ ...current, [item.key]: event.target.checked }))}
                className="size-4 accent-sage-700"
              />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink/65">
          {!allChecked
            ? t('Đánh dấu đủ 4 mục đối chiếu để duyệt.')
            : mode === 'pending' && productsBlocked
              ? t('Có món chưa gắn sản phẩm hoặc sản phẩm đã bị từ chối/ẩn. Hãy từ chối bài để KOC đổi sản phẩm.')
              : mode === 'pending' && !productsReady
              ? t('Còn sản phẩm đang chờ duyệt. Duyệt sản phẩm trước khi đăng bài.')
              : mode === 'sampled' ? t('Bài đạt yêu cầu sẽ rời khỏi hàng kiểm tra.') : reportHidden ? t('Bài sẽ hiện lại trên bảng tin.') : scheduledLater ? t('Bài sẽ tự đăng đúng giờ hẹn.') : t('Bài sẽ hiện ngay trên bảng tin.')}
        </p>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || rejecting}
            onClick={() => setRejecting(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-700 disabled:opacity-50"
          >
            {mode === 'sampled' ? <ShieldAlert size={13} /> : <XCircle size={13} />}{mode === 'sampled' ? t('Gỡ bài') : t('Từ chối')}
          </button>
          <button
            type="button"
            disabled={!canApprove}
            onClick={() => void review({ decision: 'approve', checklist })}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
          >
            {busy && !rejecting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}{approveLabel}
          </button>
        </div>
      </div>

      {rejecting && (
        <ReasonForm
          label={mode === 'sampled' ? t('Lý do gỡ bài (KOC sẽ thấy)') : t('Lý do từ chối (KOC sẽ thấy)')}
          submitLabel={mode === 'sampled' ? t('Gỡ bài và báo KOC') : t('Gửi từ chối')}
          busy={busy}
          onCancel={() => setRejecting(false)}
          onSubmit={reason => void review({ decision: 'reject', reason })}
        />
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      <ImageLightbox open={Boolean(zoom)} src={zoom?.src ?? ''} alt={zoom?.alt ?? ''} onClose={() => setZoom(null)} />
    </article>
  )
}

/** Báo cáo "sản phẩm không đúng" của một món: số lượt, lý do và ghi chú. Không hiện người báo. */
function ItemReports({ report }: { report: KocQueueReport }) {
  const reasons = KOC_REPORT_REASONS.filter(reason => (report.reasons[reason.id] ?? 0) > 0)
  return (
    <div className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-red-700">
      <p className="flex items-center gap-1.5 text-xs font-bold"><Flag size={11} aria-hidden="true" />{report.count}{' '}{t('lượt báo sản phẩm không đúng')}</p>
      {reasons.length > 0 && (
        <ul aria-label={t('Lý do báo')} className="mt-1.5 flex flex-wrap gap-1">
          {reasons.map(reason => (
            <li key={reason.id} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold">{reason.label} · {report.reasons[reason.id]}</li>
          ))}
        </ul>
      )}
      {report.notes.length > 0 && (
        <ul aria-label={t('Ghi chú của người báo')} className="mt-1.5 space-y-1 text-xs font-normal text-red-700">
          {report.notes.map((note, index) => <li key={index} className="whitespace-pre-wrap break-words">“{note}”</li>)}
        </ul>
      )}
    </div>
  )
}
