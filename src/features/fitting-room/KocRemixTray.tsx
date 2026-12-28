import { Check, LoaderCircle, RefreshCw, Sparkles, X } from 'lucide-react'
import { useId, useState } from 'react'
import { tryOnApi } from '../../services/try-on-api'
import { selectedItemCount, useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels } from '../../types/fitting-room'
import { appLocale, t } from '../../i18n'

const formatPrice = (value: number | null) => value === null ? null : `${value.toLocaleString(appLocale())}₫`

/**
 * Khay "Từ bài KOC" trong phòng thử: món tạm lấy từ bài KOC để phối cùng đồ của bạn.
 * Món ở đây không lưu vào tủ đồ, không tính vào giới hạn tủ đồ, nhưng tính vào số món mỗi lần tạo.
 */
export function KocRemixTray() {
  const tray = useFittingRoomStore((state) => state.kocTray)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const selectionLimit = useFittingRoomStore((state) => state.selectionLimit)
  const inspirationCredit = useFittingRoomStore((state) => state.inspirationCredit)
  const toggleKocItem = useFittingRoomStore((state) => state.toggleKocItem)
  const clearKocTray = useFittingRoomStore((state) => state.clearKocTray)
  const setInspirationCredit = useFittingRoomStore((state) => state.setInspirationCredit)
  const startRemix = useFittingRoomStore((state) => state.startRemix)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isReloading, setIsReloading] = useState(false)
  const headingId = useId()
  const hintId = useId()

  if (!tray) return null
  const total = selectedItemCount({ outfit, kocSelected })
  const overLimit = total > selectionLimit

  const toggle = (position: number) => {
    setError(null)
    if (toggleKocItem(position)) setNotice(null)
    else setNotice(t('Gói hiện tại chọn tối đa {0} món mỗi lần tạo. Bỏ bớt một món rồi chọn lại nhé.', selectionLimit))
  }

  // Bài có thể vừa bị ẩn hoặc món hết hàng: tải lại để khay khớp với bài hiện tại.
  const reload = async () => {
    setIsReloading(true)
    setError(null)
    setNotice(null)
    const keep = kocSelected
    const credit = inspirationCredit
    try {
      const post = await tryOnApi.getKocPost(tray.postId)
      startRemix(post, keep)
      setInspirationCredit(credit)
      setNotice(t('Đã tải lại bài.'))
    } catch (reloadError) {
      setError(reloadError instanceof Error ? reloadError.message : t('Bài không còn hiển thị.'))
    } finally {
      setIsReloading(false)
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="mb-5 rounded-[24px] border border-amber-200 bg-amber-50/70 p-4 shadow-xs dark:border-amber-400/25 dark:bg-amber-400/10 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={headingId} className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Sparkles size={15} className="text-amber-700" aria-hidden="true" />{t('Từ bài KOC')}</h3>
          <p className="mt-0.5 text-xs text-ink/70">{t('Phối lại theo')}{' '}{tray.kocName}{' '}{t('· đã chọn')}{' '}{kocSelected.length}{' '}{t('món. Món ở đây chỉ dùng để thử, không lưu vào tủ đồ.')}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void reload()}
            disabled={isReloading}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/85 px-3 py-1.5 text-xs font-bold text-ink/70 transition hover:bg-white hover:text-ink disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.06]"
          >
            {isReloading ? <LoaderCircle size={12} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}{t('Tải lại bài')}</button>
          <button
            type="button"
            onClick={clearKocTray}
            className="grid size-8 place-items-center rounded-full text-ink/60 transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
            aria-label={t('Bỏ các món từ bài KOC')}
            title={t('Bỏ khay này')}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {tray.items.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-black/10 bg-white/60 px-4 py-3 text-xs text-ink/70 dark:border-white/10 dark:bg-white/[0.04]">{t('Các món trong bài hiện không còn bán nên chưa thử được.')}</p>
      ) : (
        <ul className="mt-3 flex gap-2.5 overflow-x-auto pb-1 scrollbar-none" aria-label={t('Món từ bài KOC')}>
          {tray.items.map((item) => {
            const selected = kocSelected.includes(item.position)
            const price = formatPrice(item.product.priceVnd)
            return (
              <li key={item.position} className="shrink-0">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggle(item.position)}
                  className={
                    'relative flex w-36 flex-col overflow-hidden rounded-2xl border-2 bg-white text-left transition dark:bg-[#1d2220] ' +
                    (selected
                      ? 'border-sage-700 shadow-[0_10px_24px_rgba(55,88,65,0.16)]'
                      : 'border-black/[0.07] hover:-translate-y-0.5 hover:border-sage-500 dark:border-white/10')
                  }
                >
                  <span className="grid h-28 w-full place-items-center bg-[#f4f2ec] p-1.5 dark:bg-white/[0.06]">
                    <img src={item.product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-contain" />
                  </span>
                  {selected && (
                    <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-sage-700 text-white shadow ring-2 ring-white" aria-hidden="true">
                      <Check size={13} strokeWidth={3} />
                    </span>
                  )}
                  <span className="block px-2.5 pb-2 pt-1.5">
                    <span className="block truncate text-xs font-bold text-ink">{item.label}</span>
                    <span className="block truncate text-xs text-ink/65">{item.product.title}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {item.category && (
                        <span className="rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[11px] font-bold text-ink/70 dark:bg-white/10">{garmentCategoryLabels[item.category]}</span>
                      )}
                      {item.matchLevel === 'similar' && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{t('Món tương tự')}</span>
                      )}
                      {price && <span className="text-xs font-semibold text-ink/65">{price}</span>}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {tray.unavailableCount > 0 && (
        <p className="mt-2 text-xs text-ink/65">{tray.unavailableCount}{' '}{t('món trong bài không còn bán nên không thử được.')}</p>
      )}
      {overLimit && (
        <p className="mt-2 text-xs font-semibold text-amber-800" role="status">{t('Đang chọn')}{' '}{total}{' '}{t('món, gói hiện tại cho tối đa')}{' '}{selectionLimit}{' '}{t('món mỗi lần tạo. Bỏ bớt món để tạo ảnh.')}</p>
      )}
      {notice && <p className="mt-2 text-xs text-ink/70" role="status">{notice}</p>}
      {error && <p className="mt-2 text-xs font-semibold text-red-700" role="alert">{error}</p>}

      <div className="mt-3 flex items-start justify-between gap-3 rounded-2xl border border-black/[0.06] bg-white/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
        <div className="min-w-0">
          <p className="text-xs font-bold text-ink">{t('Ghi nguồn cảm hứng')}</p>
          <p id={hintId} className="mt-0.5 text-xs leading-4 text-ink/65">{t('Khi nhờ bạn bè chọn, bình chọn sẽ hiện “Lấy cảm hứng từ')}{' '}{tray.kocName}”.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={inspirationCredit}
          aria-label={t('Ghi nguồn cảm hứng')}
          aria-describedby={hintId}
          onClick={() => setInspirationCredit(!inspirationCredit)}
          className={'relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ' + (inspirationCredit ? 'bg-sage-700' : 'bg-black/20 dark:bg-white/20')}
        >
          <span className={'absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ' + (inspirationCredit ? 'left-[22px]' : 'left-0.5')} />
        </button>
      </div>
    </section>
  )
}
