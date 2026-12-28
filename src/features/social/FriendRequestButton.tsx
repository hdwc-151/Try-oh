import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { t } from '../../i18n'

/**
 * Nút "Kết bạn" / "Chấp nhận": bấm thì mở một ô nhỏ ngay tại chỗ để chọn có cho người này xem
 * bài "chỉ bạn bè" đăng trong 15 ngày trước khi kết bạn hay không (mặc định không), rồi mới gửi.
 * Lựa chọn gắn với đúng lời mời đó (share_past_15d), không phải cài đặt chung.
 */
export function FriendRequestButton({ className, children, confirmLabel, disabled, align = 'right', onConfirm }: {
  className: string
  children: ReactNode
  confirmLabel: string
  disabled?: boolean
  /** Mép canh ô chọn theo nút: 'right' khi nút ở mép phải (danh sách), 'left' khi nút ở đầu hàng (trang cá nhân). */
  align?: 'left' | 'right'
  onConfirm: (sharePast15d: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [sharePast15d, setSharePast15d] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <span ref={box} className="relative inline-flex">
      <button
        type="button"
        className={className}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => { setSharePast15d(false); setOpen(value => !value) }}
      >
        {children}
      </button>
      {open && (
        <span
          id={panelId}
          role="dialog"
          aria-label={confirmLabel}
          className={`absolute top-full ${align === 'left' ? 'left-0' : 'right-0'} z-30 mt-2 flex w-64 flex-col gap-3 rounded-2xl border border-black/[0.08] bg-white p-3 text-left shadow-lg`}
        >
          <label className="flex items-start gap-2 text-xs leading-5 text-ink/70">
            <input type="checkbox" className="mt-1" checked={sharePast15d} onChange={event => setSharePast15d(event.target.checked)} />
            {t('Cho người này xem bài chỉ bạn bè bạn đăng trong 15 ngày trước khi kết bạn')}
          </label>
          <span className="flex justify-end gap-1.5">
            <button
              type="button"
              className="rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 hover:bg-sage-50"
              onClick={() => setOpen(false)}
            >{t('Huỷ')}</button>
            <button
              type="button"
              className="rounded-full bg-[#16171b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-black"
              onClick={() => { setOpen(false); onConfirm(sharePast15d) }}
            >{confirmLabel}</button>
          </span>
        </span>
      )}
    </span>
  )
}
