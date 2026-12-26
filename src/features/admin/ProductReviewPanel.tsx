import { CheckCircle2, ExternalLink, Loader2, XCircle } from 'lucide-react'
import { useState } from 'react'
import type { KocProductReview, KocQueueProduct } from '../../../server/koc/types'
import { formatVnd } from '../../services/shop-api'
import { formatDateTime, QueueState, ReasonForm, ReviewImage } from './review-ui'
import { t } from '../../i18n'
import { safeExternalHref } from '../../lib/safe-url'

/** Hàng chờ sản phẩm KOC đề xuất. Chỉ sản phẩm được duyệt mới hiện trong cửa hàng và gắn được vào bài. */
export function ProductReviewPanel({ products, loading, error, onRetry, onReview }: {
  products: KocQueueProduct[] | null
  loading: boolean
  error: string
  onRetry: () => void
  /** Ném lỗi nếu thất bại để thẻ tự hiện lỗi. */
  onReview: (product: KocQueueProduct, review: KocProductReview) => Promise<void>
}) {
  const items = products ?? []
  return (
    <section className="rounded-[28px] border border-black/[0.06] bg-panel p-5 shadow-sm sm:p-6">
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">{t('Cửa hàng')}</p>
      <h2 className="mt-1 font-display text-xl font-bold text-ink">{t('Sản phẩm chờ duyệt')}</h2>
      <p className="mt-1 text-xs text-ink/65">{t('Mở link Shopee để kiểm tra tên, giá và ảnh trước khi duyệt. Sản phẩm được duyệt sẽ hiện trong cửa hàng.')}</p>
      <div className="mt-5 space-y-3">
        <QueueState loading={loading && !products} error={products ? '' : error} empty={items.length === 0} emptyText={t('Không có sản phẩm nào đang chờ duyệt.')} onRetry={onRetry} />
        {products && error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {items.map(product => <ProductCard key={product.id} product={product} onReview={onReview} />)}
      </div>
    </section>
  )
}

function ProductCard({ product, onReview }: { product: KocQueueProduct; onReview: (product: KocQueueProduct, review: KocProductReview) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [error, setError] = useState('')
  const price = formatVnd(product.priceVnd)

  const review = async (value: KocProductReview) => {
    setBusy(true)
    setError('')
    try {
      // Gửi kèm tên/ảnh đang thấy: nếu KOC vừa sửa sản phẩm, máy chủ không xử lý bản mình chưa xem.
      await onReview(product, { ...value, expected: { title: product.title, imageUrl: product.imageUrl } })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể duyệt sản phẩm.'))
      setBusy(false)
    }
  }

  return (
    <article aria-label={t('Sản phẩm {0}', product.title)} className="rounded-2xl border border-black/[0.06] bg-white/70 p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <ReviewImage src={product.imageUrl} alt={product.title} className="size-24 shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">{product.title}</p>
          {price && <p className="mt-1 text-sm font-bold text-[#ee4d2d]">{price}</p>}
          <p className="mt-2 text-xs text-ink/65">{t('Đề xuất bởi')}{' '}{product.ownerName || 'KOC'}{product.ownerEmail ? ` · ${product.ownerEmail}` : ''}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-ink/65">
            <span>{formatDateTime(product.createdAt)}</span>
            {product.subId && <span>Sub_id: {product.subId}</span>}
            <a href={safeExternalHref(product.affiliateUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-sage-700 hover:underline">
              <ExternalLink size={11} />{t('Xem trên Shopee')}</a>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
          <button type="button" disabled={busy} onClick={() => void review({ decision: 'approve' })} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
            {busy && !rejecting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}{t('Duyệt')}</button>
          <button type="button" disabled={busy || rejecting} onClick={() => setRejecting(true)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-700 disabled:opacity-50">
            <XCircle size={13} />{t('Từ chối')}</button>
        </div>
      </div>
      {rejecting && (
        <ReasonForm
          label={t('Lý do từ chối (KOC sẽ thấy)')}
          submitLabel={t('Gửi từ chối')}
          busy={busy}
          onCancel={() => setRejecting(false)}
          onSubmit={note => void review({ decision: 'reject', note })}
        />
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
    </article>
  )
}
