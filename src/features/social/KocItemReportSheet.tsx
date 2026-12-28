import { CheckCircle2, Loader2, X } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { KOC_REPORT_NOTE_LIMIT, KOC_REPORT_REASONS, textLength, type KocFeedItem, type KocReportReason, type KocReportResult } from '../../../server/koc/types'
import { KocApiError, kocApi } from '../../services/koc-api'
import { useDialogLayer } from './use-dialog-layer'
import { t } from '../../i18n'

/**
 * "Báo sản phẩm không đúng" cho một món trong bài KOC: chọn lý do, ghi chú tuỳ chọn.
 * Mỗi người chỉ báo một món một lần; đã báo thì form bị khoá.
 */
export function KocItemReportSheet({ postId, item, onClose, onReported }: {
  postId: string
  item: KocFeedItem
  onClose: () => void
  onReported: (position: number, result: KocReportResult) => void
}) {
  const sheet = useRef<HTMLElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const noteId = useId()
  const [reason, setReason] = useState<KocReportReason | ''>('')
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  useDialogLayer(sheet, { onEscape: onClose, initialFocus: closeButton })

  const noteLength = textLength(note.trim())
  const tooLong = noteLength > KOC_REPORT_NOTE_LIMIT
  const locked = item.reportedByMe && !done

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!reason || tooLong || sending || locked) return
    setSending(true)
    setError('')
    try {
      const trimmed = note.trim()
      const result = await kocApi.reportItem(postId, item.position, trimmed ? { reason, note: trimmed } : { reason })
      setDone(true)
      onReported(item.position, result)
    } catch (cause) {
      // 409: đã báo từ trước (vd. ở thiết bị khác) thì coi như đã báo.
      if (cause instanceof KocApiError && cause.status === 409) onReported(item.position, { reported: true, hidden: false })
      setError(cause instanceof Error ? cause.message : t('Không gửi được báo cáo.'))
    } finally {
      setSending(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[28px] bg-white p-5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px]"
      >
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-base font-bold text-ink">{t('Báo sản phẩm không đúng')}</h2>
            <p className="mt-0.5 truncate text-xs text-ink/65">{item.label}{item.product ? ` · ${item.product.title}` : ''}</p>
          </div>
          <button ref={closeButton} type="button" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full bg-black/[0.06] text-ink/60 hover:bg-black/10" aria-label={t('Đóng')}><X size={15} /></button>
        </header>

        {done ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
            <span className="grid size-12 place-items-center rounded-full bg-sage-50 text-sage-700"><CheckCircle2 size={24} aria-hidden="true" /></span>
            <p className="text-sm font-bold text-ink">{t('Cảm ơn bạn, Fitsy sẽ kiểm tra.')}</p>
            <button type="button" onClick={onClose} className="rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white hover:bg-black">{t('Xong')}</button>
          </div>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            {locked && <p className="rounded-2xl bg-sage-50 px-3 py-2.5 text-xs font-semibold text-sage-700" role="status">{t('Bạn đã báo món này rồi. Fitsy đang kiểm tra.')}</p>}
            <fieldset disabled={locked || sending} className="space-y-1.5">
              <legend className="mb-2 text-xs font-semibold text-ink/70">{t('Món này sai ở đâu?')}</legend>
              {KOC_REPORT_REASONS.map((option) => (
                <label key={option.id} className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2.5 text-sm transition ${reason === option.id ? 'border-sage-700 bg-sage-50 font-semibold text-ink' : 'border-black/[0.08] text-ink/75 hover:border-black/20'}`}>
                  <input type="radio" name="koc-report-reason" value={option.id} checked={reason === option.id} onChange={() => setReason(option.id)} className="size-4 accent-sage-700" />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <div>
              <label htmlFor={noteId} className="mb-1 block text-xs font-semibold text-ink/70">{t('Ghi chú thêm')}{' '}<span className="font-normal text-ink/65">{t('(không bắt buộc)')}</span></label>
              <textarea
                id={noteId}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={locked || sending}
                rows={3}
                placeholder={t('Ví dụ: ảnh là áo xanh nhưng sản phẩm màu đen')}
                aria-invalid={tooLong || undefined}
                aria-describedby={`${noteId}-count`}
                className="w-full resize-none rounded-xl border border-black/[0.09] bg-white px-3 py-2 text-sm text-ink outline-none placeholder:text-ink/65 focus:ring-2 focus:ring-sage-500"
              />
              <p id={`${noteId}-count`} className={`mt-1 text-right text-xs ${tooLong ? 'font-semibold text-red-600' : 'text-ink/65'}`}>{noteLength}/{KOC_REPORT_NOTE_LIMIT}</p>
            </div>
            {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
            <button type="submit" disabled={!reason || tooLong || sending || locked} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#16171b] px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-black disabled:opacity-45">
              {sending && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
              {sending ? t('Đang gửi…') : t('Gửi báo cáo')}
            </button>
          </form>
        )}
      </section>
    </div>,
    document.body,
  )
}
