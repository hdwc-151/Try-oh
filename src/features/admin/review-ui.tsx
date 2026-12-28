import { ImageOff, Loader2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { KOC_LIMITS } from '../../../server/koc/types'
import type { ShopProductStatus } from '../../../server/shop/types'
import { appLocale, t } from '../../i18n'

/** Nhãn và màu cho trạng thái sản phẩm, dùng chung giữa hai bảng duyệt. */
export const productStatusMeta: Record<ShopProductStatus, { label: string; className: string }> = {
  active: { label: t('Đang bán'), className: 'bg-emerald-50 text-emerald-700' },
  hidden: { label: t('Đã ẩn'), className: 'bg-black/[0.05] text-ink/70' },
  pending: { label: t('Chờ duyệt'), className: 'bg-amber-50 text-amber-800' },
  rejected: { label: t('Bị từ chối'), className: 'bg-red-50 text-red-700' },
}

export function ProductStatusBadge({ status }: { status: ShopProductStatus }) {
  const meta = productStatusMeta[status]
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.className}`}>{meta.label}</span>
}

/** Ảnh có khung cố định; ảnh lỗi hoặc thiếu thì hiện biểu tượng thay thế. */
export function ReviewImage({ src, alt, className = '', onOpen }: { src: string | null | undefined; alt: string; className?: string; onOpen?: () => void }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className={`grid place-items-center bg-black/[0.04] text-ink/65 ${className}`} role="img" aria-label={t('{0} (không có ảnh)', alt)}><ImageOff size={20} /></div>
  }
  const image = <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />
  if (!onOpen) return <div className={`overflow-hidden ${className}`}>{image}</div>
  return (
    <button type="button" onClick={onOpen} aria-label={t('Phóng to: {0}', alt)} className={`overflow-hidden transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ${className}`}>
      {image}
    </button>
  )
}

export const REASON_MIN = 5

/** Ô nhập lý do (từ chối/gỡ bài). Nút gửi chỉ bật khi lý do đủ 5 ký tự. */
export function ReasonForm({ label, submitLabel, busy, onCancel, onSubmit }: {
  label: string
  submitLabel: string
  busy: boolean
  onCancel: () => void
  onSubmit: (reason: string) => void
}) {
  const id = useId()
  const [reason, setReason] = useState('')
  const trimmed = reason.trim()
  const valid = trimmed.length >= REASON_MIN && trimmed.length <= KOC_LIMITS.reason
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (valid && !busy) onSubmit(trimmed)
  }
  return (
    <form onSubmit={submit} className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3">
      <label htmlFor={id} className="text-xs font-bold text-red-700">{label}</label>
      <textarea
        id={id}
        value={reason}
        maxLength={KOC_LIMITS.reason}
        rows={3}
        autoFocus
        onChange={event => setReason(event.target.value)}
        placeholder={t('Ví dụ: Ảnh sản phẩm khác màu với ảnh KOC mặc.')}
        className="mt-2 w-full resize-y rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-red-200"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink/65">{trimmed.length < REASON_MIN ? t('Ít nhất {0} ký tự.', REASON_MIN) : `${trimmed.length}/${KOC_LIMITS.reason}`}</p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-xl px-3 py-2 text-xs font-bold text-ink/70 hover:bg-black/[0.04] disabled:opacity-50">{t('Huỷ')}</button>
          <button type="submit" disabled={!valid || busy} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">
            {busy && <Loader2 size={13} className="animate-spin" />}{submitLabel}
          </button>
        </div>
      </div>
    </form>
  )
}

export function QueueState({ loading, error, empty, emptyText, onRetry }: { loading: boolean; error: string; empty: boolean; emptyText: string; onRetry: () => void }) {
  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}
        <button type="button" onClick={onRetry} className="ml-2 font-bold underline underline-offset-4">{t('Thử lại')}</button>
      </div>
    )
  }
  if (loading) return <div className="grid min-h-40 place-items-center text-ink/50" role="status" aria-label={t('Đang tải hàng chờ')}><Loader2 className="animate-spin" /></div>
  if (empty) return <p className="rounded-2xl border border-dashed border-black/10 p-10 text-center text-sm text-ink/65">{emptyText}</p>
  return null
}

export const formatDateTime = (value: string | null) => (value ? new Date(value).toLocaleString(appLocale()) : '')
