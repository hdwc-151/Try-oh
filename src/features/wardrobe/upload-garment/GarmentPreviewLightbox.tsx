import { X } from 'lucide-react'
import type { GarmentZoomImage } from './types'
import { t } from '../../../i18n'

type GarmentPreviewLightboxProps = {
  image: GarmentZoomImage
  garmentName: string
  categoryLabel: string
  onClose: () => void
}

export function GarmentPreviewLightbox({
  image,
  garmentName,
  categoryLabel,
  onClose,
}: GarmentPreviewLightboxProps) {
  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-3 backdrop-blur-md animate-in fade-in duration-200 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={t('Phóng to {0} — {1}', image.title, garmentName.trim() || categoryLabel)}
      onClick={onClose}
    >
      <div
        className="relative inline-flex max-h-[90dvh] max-w-[92vw] items-center justify-center overflow-hidden rounded-2xl shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2.5 top-2.5 z-10 grid size-9 place-items-center rounded-full bg-black/55 text-white shadow-md backdrop-blur-md transition hover:bg-black/75"
          aria-label={t('Đóng phóng to')}
        >
          <X size={18} />
        </button>
        <img
          src={image.url}
          alt={image.title}
          className="block max-h-[90dvh] max-w-[92vw] select-none object-contain"
        />
      </div>
    </div>
  )
}
