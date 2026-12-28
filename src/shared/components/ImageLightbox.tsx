import { X } from 'lucide-react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../i18n'

type ImageLightboxProps = {
  open: boolean
  src: string
  alt: string
  onClose: () => void
}

export function ImageLightbox({ open, src, alt, onClose }: ImageLightboxProps) {
  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose, open])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[200] grid place-items-center bg-black/80 p-3 backdrop-blur-md sm:p-6"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section role="dialog" aria-modal="true" aria-label={t('Xem ảnh phóng to')} className="relative inline-flex max-h-[90dvh] max-w-[92vw] items-center justify-center overflow-hidden rounded-2xl shadow-2xl">
        <button autoFocus type="button" onClick={onClose} className="absolute right-2.5 top-2.5 z-10 grid size-9 place-items-center rounded-full bg-black/55 text-white shadow-md backdrop-blur-md transition hover:bg-black/75" aria-label={t('Đóng')}>
          <X size={18} />
        </button>
        <img src={src} alt={alt} className="block max-h-[90dvh] max-w-[92vw] select-none object-contain" />
      </section>
    </div>,
    document.body,
  )
}
