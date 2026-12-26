import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { SharedOutfit, SocialSnapshot } from '../../../server/social/types'
import type { Act } from '../social/SocialPage'
import { PollComposer } from '../social/Voting'
import { t } from '../../i18n'

type OutfitPollDialogProps = {
  data: SocialSnapshot
  outfits: (SharedOutfit & { title?: string })[]
  onSearch: (query: string) => string[]
  act: Act
  onClose: () => void
  onCreateOutfit: () => void
}

/** "Xin ý kiến bạn bè" từ Bộ đồ của tôi: mở khung tạo bình chọn outfit có sẵn trong một hộp thoại. */
export function OutfitPollDialog({ data, outfits, onSearch, act, onClose, onCreateOutfit }: OutfitPollDialogProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const titleId = useId()
  // Giữ hàm đóng mới nhất mà không chạy lại phần đặt con trỏ mỗi lần cha vẽ lại.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ) ?? [])
    // Vào thẳng outfit đầu tiên; đặt vào ô tìm thì điện thoại bật bàn phím che mất danh sách.
    ;(dialogRef.current?.querySelector<HTMLElement>('input[type="checkbox"]') ?? dialogRef.current)?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (!items.length) return
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus() }
      else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-[100] grid place-items-end bg-black/60 p-0 backdrop-blur-md sm:place-items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] bg-canvas shadow-2xl outline-none sm:max-h-[90dvh] sm:rounded-[28px]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <h2 id={titleId} className="font-display text-lg font-bold text-ink">{t('Xin ý kiến bạn bè')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Đóng')} className="grid size-9 shrink-0 place-items-center rounded-full text-ink/60 transition hover:bg-black/[0.06] hover:text-ink">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <PollComposer data={data} outfits={outfits} act={act} onDone={onClose} onCreateOutfit={onCreateOutfit} onSearch={onSearch} />
      </section>
    </div>,
    document.body,
  )
}
