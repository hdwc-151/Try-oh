import { LoaderCircle, X } from 'lucide-react'
import { thumbnailUrl } from '../../services/image-url'
import type { PersonImage, PersonImageHistoryItem } from '../../types/fitting-room'
import { t } from '../../i18n'

type PersonImageHistoryProps = {
  items: PersonImageHistoryItem[]
  /** Ảnh đang dùng: vẫn hiện khi chưa tải được danh sách ảnh đã dùng. */
  current: PersonImage | null
  busyId: string | null
  disabled: boolean
  onSelect: (item: PersonImageHistoryItem) => void
  onDelete: (item: PersonImageHistoryItem) => void
  onZoomCurrent: () => void
  onRemoveCurrent: () => void
}

/** Dải ảnh toàn thân: ảnh đang dùng có viền đậm (bấm để phóng to), bấm ảnh cũ để dùng lại kèm kết quả cũ của ảnh. */
export function PersonImageHistory({ items, current, busyId, disabled, onSelect, onDelete, onZoomCurrent, onRemoveCurrent }: PersonImageHistoryProps) {
  const showCurrentAlone = current !== null && !items.some((item) => item.active)
  return (
    <ul className="scrollbar-none flex min-w-0 flex-1 gap-2 overflow-x-auto p-1" aria-label={t('Ảnh của bạn')}>
      {showCurrentAlone && (
        <Photo src={current.imageUrl} active disabled={disabled} onClick={onZoomCurrent} onRemove={onRemoveCurrent} />
      )}
      {items.map((item) => (
        <Photo
          key={item.id}
          src={thumbnailUrl(item.imageUrl, 320)}
          active={item.active}
          busy={busyId === item.id}
          disabled={disabled}
          onClick={item.active ? onZoomCurrent : () => onSelect(item)}
          onRemove={item.active ? onRemoveCurrent : () => onDelete(item)}
        />
      ))}
    </ul>
  )
}

function Photo({ src, active, busy = false, disabled, onClick, onRemove }: { src: string; active: boolean; busy?: boolean; disabled: boolean; onClick: () => void; onRemove: () => void }) {
  const label = active ? t('Ảnh đang dùng, bấm để phóng to') : t('Dùng lại ảnh này')
  const removeLabel = active ? t('Gỡ ảnh') : t('Xoá ảnh này khỏi lịch sử')
  return (
    <li className="relative h-[84px] w-[68px] shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled && !active}
        aria-current={active ? 'true' : undefined}
        aria-label={label}
        title={label}
        className={'relative block size-full overflow-hidden rounded-2xl border bg-[#eae7de] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:cursor-wait dark:bg-[#191d1b] '
          + (active ? 'cursor-zoom-in border-ink ring-2 ring-ink/20' : 'border-black/10 opacity-75 hover:border-black/30 hover:opacity-100 dark:border-white/10')}
      >
        <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" />
        {busy && <span className="absolute inset-0 grid place-items-center bg-black/45"><LoaderCircle size={16} className="animate-spin text-white" aria-hidden="true" /></span>}
      </button>
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={removeLabel}
        title={removeLabel}
        className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-[#111114]/70 text-white transition hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:opacity-45"
      >
        <X size={12} aria-hidden="true" />
      </button>
    </li>
  )
}
