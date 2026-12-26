import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { FeedbackFields } from './FeedbackFields'
import { supportEmail } from '../../lib/support-links'
import { t } from '../../i18n'

/** Hộp thoại "Liên hệ hỗ trợ" ở trang chủ: khách chưa đăng nhập vẫn gửi được phản hồi. */
export function SupportDialog({ open, night, onClose }: { open: boolean; night: boolean; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return }
      // L5: giữ Tab trong hộp thoại.
      if (event.key !== 'Tab' || !panel.current) return
      const focusable = [...panel.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),textarea,input:not([tabindex="-1"]),select,[tabindex]:not([tabindex="-1"])')]
      if (!focusable.length) return
      const first = focusable[0], last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !panel.current.contains(document.activeElement))) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || !panel.current.contains(document.activeElement))) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKey)
    panel.current?.querySelector<HTMLElement>('textarea')?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div aria-hidden="true" className="fixed inset-0 bg-black/45 backdrop-blur-sm" />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={t('Liên hệ hỗ trợ')}
        className={`${night ? 'dark bg-[#111111] text-[#F5F5F5] border-white/15' : 'bg-[#F7F3EC] text-[#241F1B] border-black/10'} relative w-full max-w-md rounded-2xl border p-5 shadow-2xl sm:p-6`}>
        <button type="button" onClick={onClose} aria-label={t('Đóng')}
          className="absolute right-3 top-3 grid size-9 place-items-center rounded-full opacity-60 transition hover:opacity-100">
          <X size={16} />
        </button>
        <h2 className="pr-8 font-display text-lg font-bold">{t('Liên hệ hỗ trợ')}</h2>
        <p className="mb-4 mt-1 text-xs leading-relaxed opacity-65">
          {t('Gửi câu hỏi hoặc góp ý, đội Fitsy sẽ trả lời qua email.')}
          {supportEmail ? <> {t('Hoặc viết thẳng tới')} <a href={`mailto:${supportEmail}`} className="font-semibold underline underline-offset-2">{supportEmail}</a>.</> : null}
        </p>
        <FeedbackFields guest />
      </div>
    </div>
  )
}
