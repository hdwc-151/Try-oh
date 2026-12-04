import { LoaderCircle, Sparkles, X } from 'lucide-react'
import { thumbnailUrl } from '../../services/image-url'
import type { PersonImageHistoryItem } from '../../types/fitting-room'

type PersonImageHistoryProps = {
  items: PersonImageHistoryItem[]
  max: number
  busyId: string | null
  disabled: boolean
  onSelect: (item: PersonImageHistoryItem) => void
  onDelete: (item: PersonImageHistoryItem) => void
}

/** Ảnh toàn thân dùng gần đây: chọn để dùng lại (kèm kết quả cũ của ảnh), hoặc xoá khỏi lịch sử. */
export function PersonImageHistory({ items, max, busyId, disabled, onSelect, onDelete }: PersonImageHistoryProps) {
  if (items.length < 2) return null
  return (
    <section className="mt-4" aria-label="Ảnh toàn thân đã dùng">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-bold text-ink/60">Ảnh đã dùng</p>
        <span className="font-mono text-[10px] text-ink/35">{items.length}/{max}</span>
      </div>
      <ul className="grid grid-cols-5 gap-2">
        {items.map((item) => (
          <li key={item.id} className="group/item relative">
            <button
              type="button"
              onClick={() => onSelect(item)}
              disabled={item.active || disabled}
              aria-pressed={item.active}
              aria-label={item.active ? 'Ảnh đang dùng' : 'Dùng lại ảnh này'}
              className={
                'relative block aspect-[4/5] w-full overflow-hidden rounded-xl border bg-[#eae7de]/80 transition ' +
                (item.active
                  ? 'cursor-default border-ink ring-2 ring-ink/15'
                  : 'border-black/[0.08] hover:border-black/30 disabled:cursor-wait')
              }
            >
              <img src={thumbnailUrl(item.imageUrl, 160)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
              {busyId === item.id && (
                <span className="absolute inset-0 grid place-items-center bg-black/45">
                  <LoaderCircle size={14} className="animate-spin text-white" aria-hidden="true" />
                </span>
              )}
              {item.hasResults && !item.active && (
                <span className="absolute bottom-1 left-1 grid size-4 place-items-center rounded-full bg-white/90 text-ink shadow-xs" title="Có kết quả thử đồ sẽ hiện lại">
                  <Sparkles size={9} aria-hidden="true" />
                </span>
              )}
            </button>
            {!item.active && (
              <button
                type="button"
                onClick={() => onDelete(item)}
                disabled={disabled}
                aria-label="Xoá ảnh này khỏi lịch sử"
                className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full border border-black/[0.06] bg-white text-ink/60 shadow-xs transition hover:text-red-600 sm:opacity-0 sm:group-hover/item:opacity-100 sm:focus-visible:opacity-100"
              >
                <X size={10} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[10px] leading-4 text-ink/40">Chọn ảnh cũ để dùng lại, kèm kết quả thử đồ trước đó của ảnh.</p>
    </section>
  )
}
