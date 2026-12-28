import { Check, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { thumbnailProps } from '../../services/image-url'
import { SearchField } from '../../shared/components/SearchField'
import { t } from '../../i18n'

export type PickableOutfit = { id: string; frontImageUrl: string; title: string; note?: ReactNode }

/** Ít outfit thì nhìn một lượt là thấy, không cần ô tìm. */
const SEARCH_FROM = 9

/**
 * Chọn vài outfit trong danh sách dài: ô đã chọn luôn hiện ở trên, danh sách cuộn trong khung riêng
 * nên phần tuỳ chọn bên dưới không bị đẩy ra khỏi màn hình.
 */
export function OutfitPicker({ outfits, selected, onChange, slots, onSearch, disabled = false }: {
  outfits: PickableOutfit[]
  selected: string[]
  onChange: (ids: string[]) => void
  /** Nhãn từng ô đã chọn, ví dụ ['A', 'B']; số ô là số outfit tối đa. */
  slots: string[]
  /** Trả về id các outfit khớp từ khoá, xếp theo độ khớp. */
  onSearch: (query: string) => string[]
  disabled?: boolean
}) {
  const [query, setQuery] = useState('')
  const byId = new Map(outfits.map(outfit => [outfit.id, outfit]))
  const shown = query.trim() ? onSearch(query).flatMap(id => byId.get(id) ?? []) : outfits
  const full = selected.length >= slots.length
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id])

  return (
    <div className="space-y-3">
      <ul className="grid gap-2" style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>
        {slots.map((slot, index) => {
          const outfit = byId.get(selected[index])
          return (
            <li key={slot} className={`flex h-16 min-w-0 items-center gap-2 rounded-2xl p-1.5 pr-2 ${outfit ? 'bg-ink/[0.05]' : 'border border-dashed border-ink/20'}`}>
              {outfit ? (
                <>
                  <img {...thumbnailProps(outfit.frontImageUrl)} alt="" className="h-full w-10 shrink-0 rounded-xl bg-white object-contain" />
                  <span className="min-w-0 flex-1">
                    <b className="block text-xs text-ink/70">{slot}</b>
                    <span className={`truncate text-xs font-semibold text-ink ${slots.length > 2 ? 'hidden sm:block' : 'block'}`}>{outfit.title}</span>
                  </span>
                  <button type="button" disabled={disabled} onClick={() => toggle(outfit.id)} aria-label={t('Bỏ chọn {0}', outfit.title)}
                    className="grid size-7 shrink-0 place-items-center rounded-full text-ink/60 transition hover:bg-black/[0.07] hover:text-ink">
                    <X size={14} aria-hidden="true" />
                  </button>
                </>
              ) : <span className="w-full text-center text-sm font-bold text-ink/65">{slot}</span>}
            </li>
          )
        })}
      </ul>

      {outfits.length >= SEARCH_FROM && (
        <SearchField label={t('Tìm bộ đồ đã lưu')} placeholder={t('Tìm theo tên bộ hoặc món trong bộ…')} value={query} onChange={setQuery} />
      )}

      {shown.length === 0
        ? <p role="status" className="py-6 text-center text-xs text-ink/70">{t('Chưa tìm thấy bộ đồ phù hợp. Hãy thử tên bộ hoặc tên một món trong bộ.')}</p>
        : (
          <div className="scrollbar-thin-x relative -m-1 grid max-h-[272px] grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 overflow-y-auto overscroll-contain p-1 sm:grid-cols-[repeat(auto-fill,minmax(100px,1fr))]">
            {shown.map(outfit => {
              const order = selected.indexOf(outfit.id)
              const checked = order >= 0
              const locked = disabled || (!checked && full)
              return (
                <label key={outfit.id} aria-disabled={locked || undefined} title={outfit.title}
                  className={`relative min-w-0 rounded-2xl p-1 transition-colors focus-within:ring-2 focus-within:ring-sage-600 ${checked ? 'bg-ink text-canvas' : 'bg-ink/[0.04] text-ink'} ${locked ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'} ${!checked && !locked ? 'hover:bg-ink/[0.09]' : ''}`}>
                  <input type="checkbox" aria-label={outfit.title} checked={checked} disabled={locked} onChange={() => toggle(outfit.id)} className="sr-only" />
                  <img {...thumbnailProps(outfit.frontImageUrl)} alt="" loading="lazy" decoding="async" className="aspect-[3/4] w-full rounded-xl bg-white object-contain" />
                  {checked && (
                    <span className="select-pop absolute right-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-canvas ring-2 ring-canvas">
                      {slots[order] ?? <Check size={12} aria-hidden="true" />}
                    </span>
                  )}
                  <span className="block truncate px-1 py-1 text-center text-xs font-semibold">{outfit.title}</span>
                  {outfit.note && <span className={`block overflow-hidden px-1 pb-1 text-center ${checked ? 'rounded-lg bg-white' : ''}`}>{outfit.note}</span>}
                </label>
              )
            })}
          </div>
        )}
    </div>
  )
}
