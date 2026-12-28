import { ImagePlus, LoaderCircle, RotateCcw } from 'lucide-react'
import { useRef, useState } from 'react'
import { wardrobePhotoTypes } from '../../../shared/wardrobe/photo-intake'
import { t } from '../../../i18n'

const iconClass = 'absolute bottom-2 left-2 grid size-8 place-items-center rounded-full bg-white/90 text-ink shadow-sm transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:opacity-45 dark:bg-black/60'

/** Ô ảnh trong khung "Thêm món": chưa có ảnh thì chọn hoặc thả vào, tách xong thì ảnh kết quả hiện ngay trong ô. */
export function PhotoBox({ label, hint, url, processed = false, busy = false, disabled = false, wide = false, guideId, onFiles, onZoom, onRedo }: {
  label: string
  hint?: string
  url: string | null
  processed?: boolean
  busy?: boolean
  disabled?: boolean
  /** Một ô chiếm hết bề ngang khung (Thêm tất cả). */
  wide?: boolean
  guideId?: string
  onFiles: (files: File[]) => void
  onZoom?: () => void
  /** Tách nền lại ảnh vừa tách. */
  onRedo?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const pick = () => input.current?.click()
  // Ảnh đã tách: bấm vào là xem phóng to; ảnh gốc: bấm vào là đổi ảnh.
  const zoomOnClick = processed && !busy ? onZoom : undefined
  return (
    <div
      className="relative min-w-0"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        if (!disabled) setOver(true)
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const files = Array.from(event.dataTransfer.files)
        if (!disabled && files.length) onFiles(files)
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        accept={wardrobePhotoTypes.join(',')}
        disabled={disabled}
        aria-label={t('Tệp ảnh: {0}', label)}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length) onFiles(files)
        }}
      />
      <button
        type="button"
        disabled={disabled}
        data-guide={guideId}
        onClick={zoomOnClick ?? pick}
        aria-label={zoomOnClick ? t('Phóng to: {0}', label) : url ? t('Đổi ảnh: {0}', label) : t('Chọn ảnh: {0}', label)}
        className={'relative flex w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border-2 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:cursor-not-allowed '
          + (wide ? 'min-h-[180px] ' : 'aspect-square ')
          + (over ? 'border-dashed border-sage-600 bg-sage-50 ' : url ? 'border-solid border-black/10 bg-white dark:bg-white/[0.06] ' : 'border-dashed border-black/15 bg-black/[0.015] hover:border-black/30 ')
          + (disabled && !busy ? 'opacity-45' : '')}
      >
        {url
          ? <img src={url} alt={processed ? t('{0}, đã tách nền', label) : t('{0}, ảnh gốc', label)} className={'w-full object-contain ' + (wide ? 'max-h-[280px]' : 'absolute inset-0 h-full p-1.5')} />
          : (
            <>
              <ImagePlus size={22} className="text-ink/55" aria-hidden="true" />
              <span className="text-sm font-bold text-ink">{label}</span>
              {hint && <span className="px-2 text-xs leading-snug text-ink/65">{hint}</span>}
            </>
          )}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-white/70 backdrop-blur-[2px] dark:bg-black/50">
            <LoaderCircle size={22} className="animate-spin text-ink motion-reduce:animate-none" aria-hidden="true" />
          </span>
        )}
      </button>
      {url && !busy && !wide && (
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-ink/80 px-2 py-0.5 text-[11px] font-bold text-canvas">{label}</span>
      )}
      {url && !busy && onRedo && (
        <button
          type="button"
          onClick={onRedo}
          disabled={disabled}
          aria-label={t('Tách nền lại')}
          title={t('Tách nền lại')}
          className={iconClass}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
