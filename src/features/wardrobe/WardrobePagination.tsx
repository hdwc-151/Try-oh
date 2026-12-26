import { ChevronLeft, ChevronRight } from 'lucide-react'
import { wardrobePagingCopy } from '../../shared/wardrobe/intake-copy'
import { WARDROBE_PAGE_SIZES, wardrobePageButtons, wardrobePageCount, type WardrobePageSize } from '../../shared/wardrobe/pagination'
import { appLanguage } from '../../i18n'

type WardrobePaginationProps = {
  total: number
  page: number
  pageSize: WardrobePageSize
  onPageChange: (page: number) => void
  onPageSizeChange: (size: WardrobePageSize) => void
}

/** Thanh phân trang của Tủ đồ: chọn 10/20/50/Tất cả món mỗi trang và chuyển trang. */
export function WardrobePagination({ total, page, pageSize, onPageChange, onPageSizeChange }: WardrobePaginationProps) {
  const copy = wardrobePagingCopy[appLanguage()]
  const count = wardrobePageCount(total, pageSize)
  const chip = (active: boolean) =>
    'min-h-[36px] min-w-[36px] rounded-xl px-2.5 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' +
    (active ? 'bg-white text-ink shadow-xs dark:bg-white/15 dark:text-white' : 'text-ink/70 hover:text-ink dark:text-white/70 dark:hover:text-white')

  return (
    <div className="col-span-full mt-2 flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label={copy.perPage} className="inline-flex items-center rounded-2xl border border-black/[0.06] bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/5">
        {WARDROBE_PAGE_SIZES.map((size) => (
          <button key={size} type="button" aria-pressed={pageSize === size} onClick={() => onPageSizeChange(size)} className={chip(pageSize === size)}>
            {size === 'all' ? copy.all : size}
          </button>
        ))}
      </div>

      {count > 1 && (
        <nav aria-label={copy.pages} className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            aria-label={copy.previous}
            className="grid size-9 place-items-center rounded-xl text-ink/60 transition hover:bg-black/[0.04] hover:text-ink disabled:opacity-30 dark:text-white/60"
          >
            <ChevronLeft size={16} />
          </button>
          {wardrobePageButtons(page, count).map((value, index) => value === 'gap'
            ? <span key={`gap-${index}`} aria-hidden="true" className="px-1 text-xs text-ink/65">…</span>
            : (
              <button
                key={value}
                type="button"
                onClick={() => onPageChange(value)}
                aria-label={copy.page(value)}
                aria-current={value === page ? 'page' : undefined}
                className={chip(value === page) + (value === page ? '' : ' hover:bg-black/[0.04]')}
              >
                {value}
              </button>
            ))}
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= count}
            aria-label={copy.next}
            className="grid size-9 place-items-center rounded-xl text-ink/60 transition hover:bg-black/[0.04] hover:text-ink disabled:opacity-30 dark:text-white/60"
          >
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
    </div>
  )
}
