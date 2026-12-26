import { Check, LoaderCircle, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SampleClosetFilter, type SampleFilterSection } from './SampleClosetFilter'
import { WardrobePagination } from './WardrobePagination'
import { clampWardrobePage, DEFAULT_WARDROBE_PAGE_SIZE, wardrobePageSlice, WARDROBE_PAGE_SIZES, type WardrobePageSize } from '../../shared/wardrobe/pagination'
import { createPortal } from 'react-dom'
import { garmentApi } from '../../services/garment-api'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels, type GarmentCategory } from '../../types/fitting-room'
import {
  ALL_LOOK_COLLECTIONS, SAMPLE_CLOSET_PACKS, sampleItemImagePath, sampleItemNames, sampleItemsOfPack,
  sampleLookCollectionsOf, sampleLookImagePath, sampleLookName, sampleLooksOf, type SampleClosetItem, type SampleLookGroup,
} from '../../shared/sample-closet/catalog'
import { readWebWardrobeLanguage } from '../../shared/wardrobe/ui-language'
import { t } from '../../i18n'

const LOOKS = 'looks'
const CATEGORY_ORDER = Object.keys(garmentCategoryLabels) as GarmentCategory[]

type SampleClosetProps = {
  /** Chuyển sang Phòng thử sau khi chọn một bộ phối sẵn. */
  onGoToFitting?: () => void
  isWardrobeFull: boolean
}

/**
 * Tủ đồ mẫu cho người mới: "Bộ phối sẵn" (ảnh cả bộ, bấm là mặc thử luôn) và các gói phong cách
 * (thêm từng món vào tủ của mình). Ảnh nằm trong public/sample-closet.
 */
export function SampleCloset({ onGoToFitting, isWardrobeFull }: SampleClosetProps) {
  const language = readWebWardrobeLanguage()
  const [tab, setTab] = useState<string>(LOOKS)
  const [lookCollection, setLookCollection] = useState<string>(ALL_LOOK_COLLECTIONS)
  const [openLook, setOpenLook] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)
  const addGarment = useFittingRoomStore((state) => state.addGarment)
  const revealAddedGarments = useFittingRoomStore((state) => state.revealAddedGarments)
  const setSampleLook = useFittingRoomStore((state) => state.setSampleLook)

  const items = useMemo(() => tab === LOOKS ? [] : [...sampleItemsOfPack(tab)].sort((a, b) =>
    Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)), [tab])
  // Phân trang riêng từng mục (10/20/50/Tất cả); đổi mục thì về trang 1.
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<WardrobePageSize>(DEFAULT_WARDROBE_PAGE_SIZE)
  const gridTopRef = useRef<HTMLDivElement>(null)
  const looks = useMemo(() => sampleLooksOf(lookCollection), [lookCollection])
  const total = tab === LOOKS ? looks.length : items.length
  const currentPage = clampWardrobePage(page, total, pageSize)
  const visibleLooks = wardrobePageSlice(looks, currentPage, pageSize)
  const visibleItems = wardrobePageSlice(items, currentPage, pageSize)
  const pagination = total > WARDROBE_PAGE_SIZES[0] && (
    <WardrobePagination
      total={total}
      page={currentPage}
      pageSize={pageSize}
      onPageChange={(next) => { setPage(clampWardrobePage(next, total, pageSize)); gridTopRef.current?.scrollIntoView({ block: 'nearest' }) }}
      onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
    />
  )

  const lookOptions = (group: SampleLookGroup) => sampleLookCollectionsOf(group)
    .map((collection) => ({ id: collection.id, label: collection.label[language], count: sampleLooksOf(collection.id).length }))
  const filterSections: SampleFilterSection[] = tab === LOOKS
    ? [
        { id: 'all', options: [{ id: ALL_LOOK_COLLECTIONS, label: t('Tất cả'), count: sampleLooksOf(ALL_LOOK_COLLECTIONS).length }] },
        { id: 'men', label: t('Nam'), options: lookOptions('men') },
        { id: 'women', label: t('Nữ'), options: lookOptions('women') },
        { id: 'style', label: t('Phong cách'), options: lookOptions('style') },
      ]
    : [{ id: 'packs', options: SAMPLE_CLOSET_PACKS.map((pack) => ({ id: pack.id, label: pack.label[language], count: sampleItemsOfPack(pack.id).length })) }]

  const addToWardrobe = async (item: SampleClosetItem) => {
    if (adding) return
    setAdding(item.id)
    setError(null)
    try {
      const response = await fetch(sampleItemImagePath(item))
      if (!response.ok) throw new Error(t('Chưa tải được ảnh món mẫu.'))
      const blob = await response.blob()
      const names = sampleItemNames(item)
      const garment = await garmentApi.create({
        name: names[language],
        names,
        category: item.category,
        frontOriginal: new File([blob], `${item.id}.webp`, { type: 'image/webp' }),
        frontProcessed: blob,
        backOriginal: null,
        backProcessed: null,
      })
      addGarment(garment)
      revealAddedGarments([garment])
      setAdded((current) => new Set(current).add(item.id))
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : t('Chưa thêm được món vào tủ.'))
    } finally {
      setAdding(null)
    }
  }

  const wearLook = (id: string) => {
    setSampleLook(id)
    setOpenLook(null)
    onGoToFitting?.()
  }

  return (
    <div className="px-4 pb-4">
      <div className="relative mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex shrink-0 rounded-full bg-ink/[0.06] p-1" role="tablist" aria-label={t('Gói đồ mẫu')}>
          {[{ id: LOOKS, label: t('Bộ phối sẵn'), active: tab === LOOKS }, { id: SAMPLE_CLOSET_PACKS[0]!.id, label: t('Món lẻ'), active: tab !== LOOKS }].map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={entry.active}
              onClick={() => { if (!entry.active) { setTab(entry.id); setError(null); setPage(1) } }}
              className={'min-h-9 whitespace-nowrap rounded-full px-3.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' + (entry.active ? 'bg-ink text-canvas' : 'text-ink/65 hover:text-ink')}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <SampleClosetFilter
          key={tab === LOOKS ? 'looks' : 'items'}
          sections={filterSections}
          value={tab === LOOKS ? lookCollection : tab}
          onChange={(id) => { if (tab === LOOKS) setLookCollection(id); else setTab(id); setError(null); setPage(1) }}
        />
      </div>

      {error && (
        <p className="mb-3 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700" role="alert">{error}</p>
      )}

      {tab === LOOKS ? (
        <>
          <p className="mb-3 text-xs leading-5 text-ink/70">{t('Bấm một bộ để xem, rồi mặc thử cả bộ ngay ở Phòng thử.')}</p>
          <div ref={gridTopRef} className="grid scroll-mt-24 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visibleLooks.map((id) => {
              const name = sampleLookName(id, language)
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOpenLook(id)}
                  className="group overflow-hidden rounded-2xl border border-black/[0.08] bg-[#f4f2ec] text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 dark:bg-white/[0.05]"
                  aria-label={t('Xem bộ phối sẵn {0}', name)}
                >
                  <img src={sampleLookImagePath(id)} alt="" loading="lazy" decoding="async" className="aspect-[4/5] w-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.03]" />
                  <span className="block truncate border-t border-black/[0.05] bg-white px-3 py-2 text-xs font-bold text-ink dark:bg-white/[0.04]">{name}</span>
                </button>
              )
            })}
            {pagination}
          </div>
        </>
      ) : (
        <>
          {isWardrobeFull && <p className="mb-3 text-xs leading-5 text-ink/70">{t('Tủ đồ đã đầy. Xoá bớt món để thêm món mẫu.')}</p>}
          <div ref={gridTopRef} className="grid scroll-mt-24 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {visibleItems.map((item) => {
              const isAdded = added.has(item.id)
              const isAdding = adding === item.id
              return (
                <div key={item.id} className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:bg-white/[0.04]">
                  <div className="bg-[#f4f2ec] p-2 dark:bg-white/[0.05]">
                    <img src={sampleItemImagePath(item)} alt={sampleItemNames(item)[language]} loading="lazy" decoding="async" className="aspect-square w-full object-contain" />
                  </div>
                  <div className="flex flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2">
                    <span className="truncate text-xs font-semibold text-ink/70">{garmentCategoryLabels[item.category]}</span>
                    <button
                      type="button"
                      onClick={() => void addToWardrobe(item)}
                      disabled={isAdded || isWardrobeFull || Boolean(adding)}
                      className={'inline-flex min-h-[36px] shrink-0 grow items-center justify-center gap-1 rounded-full px-2.5 text-xs font-bold transition disabled:cursor-not-allowed sm:min-h-7 ' + (
                        isAdded ? 'bg-sage-100 text-sage-800' : 'bg-[#111114] text-white hover:bg-black disabled:opacity-45 dark:bg-white dark:text-black'
                      )}
                      aria-label={isAdded ? t('Đã thêm vào tủ') : t('Thêm {0} vào tủ', sampleItemNames(item)[language])}
                    >
                      {isAdding ? <LoaderCircle size={12} className="animate-spin" /> : isAdded ? <Check size={12} /> : <Plus size={12} />}
                      {isAdded ? t('Đã thêm') : t('Thêm vào tủ')}
                    </button>
                  </div>
                </div>
              )
            })}
            {pagination}
          </div>
        </>
      )}

      {openLook && <SampleLookDialog id={openLook} name={sampleLookName(openLook, language)} onClose={() => setOpenLook(null)} onWear={() => wearLook(openLook)} />}
    </div>
  )
}

function SampleLookDialog({ id, name, onClose, onWear }: { id: string; name: string; onClose: () => void; onWear: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={name}
        className="relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl dark:bg-panel"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-white/90 text-ink shadow-sm transition hover:bg-white dark:bg-black/50"
          aria-label={t('Đóng')}
        >
          <X size={16} />
        </button>
        <div className="min-h-0 flex-1 bg-[#f4f2ec] p-4 dark:bg-white/[0.05]">
          <img src={sampleLookImagePath(id)} alt={name} className="mx-auto max-h-[62vh] w-full object-contain" />
        </div>
        <div className="space-y-3 p-5">
          <div>
            <p className="font-display text-lg font-bold text-ink">{name}</p>
            <p className="mt-0.5 text-xs leading-5 text-ink/70">{t('Mặc thử cả bộ (áo, quần/váy, giày, phụ kiện) lên ảnh của bạn. Tạo ảnh trừ 1 lượt như bình thường.')}</p>
          </div>
          <button
            type="button"
            onClick={onWear}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#111114] px-5 text-sm font-bold text-white transition hover:bg-black dark:bg-white dark:text-black"
          >
            <Sparkles size={15} />
            {t('Mặc thử bộ này')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
