import { AccountStarterCloset } from './AccountStarterCloset'
import { ArrowRight, Check, ImagePlus, LoaderCircle, Maximize2, Pencil, Plus, Shirt, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { matchGarments } from '../../../server/closet-search/match'
import { SearchField } from '../../shared/components/SearchField'
import { garmentApi } from '../../services/garment-api'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels, MAX_SELECTED_GARMENTS, MAX_WARDROBE_GARMENTS, type Garment, type GarmentCategory } from '../../types/fitting-room'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { EditGarmentModal } from './EditGarmentModal'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { thumbnailProps } from '../../services/image-url'
import { OutfitRecommendationModal } from '../outfits/recommendation/OutfitRecommendationModal'
import { OutfitExtractModal } from './OutfitExtractModal'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { wardrobePageCopy } from '../../shared/wardrobe/wardrobe-page-copy'
import { extractPhotoCopy } from '../../shared/wardrobe/intake-copy'

const categories = Object.keys(garmentCategoryLabels) as GarmentCategory[]
type SearchCategory = GarmentCategory | 'all'
const searchCategories: SearchCategory[] = ['all', ...categories]
const skipGarmentDeleteConfirmationKey = 'fitting-room:skip-garment-delete-confirmation-this-session'

type WardrobeGarmentCardProps = {
  garment: Garment
  isSelected: boolean
  onSelect: () => void
  onEdit?: (garment: Garment) => void
  onDelete: (id: string, name: string) => void
  onZoom: (url: string, title: string) => void
}

function WardrobeGarmentCard({ garment, isSelected, onSelect, onEdit, onDelete, onZoom }: WardrobeGarmentCardProps) {
  const [viewSide, setViewSide] = useState<'front' | 'back'>('front')
  const hasBack = Boolean(garment.backProcessedUrl || garment.backOriginalUrl)
  const currentUrl = viewSide === 'front' || !hasBack
    ? (garment.frontProcessedUrl || garment.frontOriginalUrl)
    : (garment.backProcessedUrl || garment.backOriginalUrl)!

  return (
    <div
      className={
        'group relative flex flex-col justify-between overflow-hidden rounded-2xl border transition-all duration-200 ' +
        (isSelected
          ? 'border-[#111114] bg-white ring-1 ring-[#111114] dark:border-white dark:ring-white dark:bg-panel'
          : 'border-black/[0.08] bg-white hover:border-black/25 dark:border-white/10 dark:bg-panel')
      }
    >
      {/* Clickable Image & Title Area to select garment */}
      <div className="relative">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={isSelected}
          aria-label={`Chọn ${garment.name}`}
          className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111114]"
        >
          <div className="relative aspect-[4/5] overflow-hidden bg-[radial-gradient(circle_at_center,#ffffff_0%,#f1efe9_100%)] dark:bg-none dark:bg-black/20">
            <img
              key={currentUrl}
              {...thumbnailProps(currentUrl)}
              alt={`${garment.name} (${viewSide === 'front' ? 'mặt trước' : 'mặt sau'})`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-contain p-3 transition-transform duration-300 ease-out group-hover:scale-105"
            />

            {/* Viewfinder corner brackets on hover */}
            <span className="viewfinder-corner-tl opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="viewfinder-corner-tr opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="viewfinder-corner-bl opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="viewfinder-corner-br opacity-0 transition-opacity duration-200 group-hover:opacity-100" />

            {/* Quick zoom button on hover */}
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation()
                onZoom(currentUrl, `${garment.name} (${viewSide === 'front' ? 'mặt trước' : 'mặt sau'})`)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation()
                  onZoom(currentUrl, `${garment.name} (${viewSide === 'front' ? 'mặt trước' : 'mặt sau'})`)
                }
              }}
              className="absolute left-2.5 bottom-2.5 z-10 flex size-7 items-center justify-center rounded-lg bg-black/50 text-white opacity-0 shadow-md backdrop-blur-md transition hover:bg-black/80 group-hover:opacity-100 cursor-zoom-in"
              aria-label={`Phóng to ${garment.name}`}
              title={`Phóng to ${garment.name}`}
            >
              <Maximize2 size={13} />
            </span>

            {isSelected && (
              <span
                className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-ink dark:bg-white px-2.5 py-1 text-[10px] font-bold text-white dark:text-black shadow-md backdrop-blur-md"
                aria-label="Đang chọn"
              >
                <Check size={12} strokeWidth={3} className="text-white dark:text-black" />
                <span>Đang chọn</span>
              </span>
            )}
          </div>

          <div className="px-3 pt-2.5 pb-1">
            <p className="truncate text-xs font-bold tracking-tight text-ink" title={garment.name}>
              {garment.name}
            </p>
          </div>
        </button>

        {/* Top-right corner 2-goc badge (non-nested) */}
        <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-full border border-black/5 bg-white/90 px-2 py-0.5 text-[9px] font-bold text-ink/60 shadow-sm backdrop-blur-md">
          {hasBack ? '2 góc' : '1 góc'}
        </span>
      </div>

      {/* Bottom control row: [ Trước | Sau ] swap toggle and Delete button */}
      <div className="flex items-center justify-between px-3 pb-2.5 pt-0.5">
        {hasBack ? (
          <div
            className="inline-flex items-center rounded-lg border border-black/[0.08] bg-black/[0.04] p-0.5 text-[10px]"
            role="group"
            aria-label="Chọn mặt hiển thị"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setViewSide('front')
              }}
              className={
                'rounded-md px-2.5 py-0.5 text-[10px] transition-all ' +
                (viewSide === 'front'
                  ? 'bg-white font-bold text-ink shadow-xs border border-black/[0.06]'
                  : 'font-medium text-ink/45 hover:text-ink')
              }
              aria-pressed={viewSide === 'front'}
            >
              Trước
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setViewSide('back')
              }}
              className={
                'rounded-md px-2.5 py-0.5 text-[10px] transition-all ' +
                (viewSide === 'back'
                  ? 'bg-white font-bold text-ink shadow-xs border border-black/[0.06]'
                  : 'font-medium text-ink/45 hover:text-ink')
              }
              aria-pressed={viewSide === 'back'}
            >
              Sau
            </button>
          </div>
        ) : (
          <span className="text-[10px] font-medium text-ink/35">Chỉ có mặt trước</span>
        )}

        <div className="flex items-center gap-0.5">
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onEdit(garment)
              }}
              className="grid min-h-[44px] min-w-[44px] sm:min-h-7 sm:min-w-7 sm:size-7 place-items-center rounded-lg text-ink/40 transition hover:bg-black/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
              aria-label={'Chỉnh sửa ' + garment.name}
              title={'Chỉnh sửa ' + garment.name}
            >
              <Pencil size={12} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onDelete(garment.id, garment.name)}
            className="grid min-h-[44px] min-w-[44px] sm:min-h-7 sm:min-w-7 sm:size-7 place-items-center rounded-lg text-ink/30 transition hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            aria-label={'Xoá ' + garment.name}
            title={'Xoá ' + garment.name}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}

// Bổ sung thuộc tính AI cho đồ cũ: mỗi phiên trình duyệt chỉ chạy một lần, tối đa vài lô.
let attributeBackfillStarted = false
const MAX_BACKFILL_ROUNDS = 5

type WardrobePanelProps = {
  onAddGarment: () => void
  onGoToFitting?: () => void
  mode?: 'compact' | 'page'
  maxGarments?: number
  userId?: string
}

export function WardrobePanel({ onAddGarment, onGoToFitting, mode = 'compact', maxGarments = MAX_WARDROBE_GARMENTS, userId }: WardrobePanelProps) {
  const { language } = useWebLanguage()
  const copy = wardrobePageCopy[language]
  const labels = language === 'vi' ? garmentCategoryLabels : extractPhotoCopy[language].categories
  const [query, setQuery] = useState('')
  const [searchCategory, setSearchCategory] = useState<SearchCategory>('all')
  const [editingGarment, setEditingGarment] = useState<Garment | null>(null)
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [zoomImage, setZoomImage] = useState<{ url: string; title: string } | null>(null)
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null)
  const [visibleLimit, setVisibleLimit] = useState(mode === 'page' ? 40 : 20)
  const [isRecommendationOpen, setIsRecommendationOpen] = useState(false)
  const [isOutfitExtractOpen, setIsOutfitExtractOpen] = useState(false)
  const activeCategory = useFittingRoomStore((state) => state.activeCategory)
  const garments = useFittingRoomStore((state) => state.garments)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const isLoading = useFittingRoomStore((state) => state.isLoadingGarments)
  const error = useFittingRoomStore((state) => state.wardrobeError)
  const setActiveCategory = useFittingRoomStore((state) => state.setActiveCategory)
  const selectGarment = useFittingRoomStore((state) => state.selectGarment)
  const removeGarment = useFittingRoomStore((state) => state.removeGarment)
  const setWardrobeError = useFittingRoomStore((state) => state.setWardrobeError)
  const tabListRef = useRef<HTMLDivElement>(null)
  const updateGarment = useFittingRoomStore((state) => state.updateGarment)
  const needsAttributes = !isLoading && garments.some((garment) => !garment.attributes)

  useEffect(() => {
    if (!needsAttributes || attributeBackfillStarted) return
    attributeBackfillStarted = true
    void (async () => {
      try {
        for (let round = 0; round < MAX_BACKFILL_ROUNDS; round++) {
          const { items, remaining } = await garmentApi.backfillAttributes()
          items.forEach(updateGarment)
          if (remaining === 0 || items.length === 0) break
        }
      } catch {
        // Không bổ sung được (hết hạn mức, mất mạng…): gợi ý vẫn chạy bằng cách suy ra từ tên.
      }
    })()
  }, [needsAttributes, updateGarment])
  const tabRefs = useRef<Partial<Record<SearchCategory, HTMLButtonElement | null>>>({})

  const searching = Boolean(query.trim())
  const currentTab = searching ? searchCategory : activeCategory
  const groupedGarments = currentTab === 'all' ? garments : garments.filter(garment => garment.category === currentTab)
  const visibleGarments = searching ? matchGarments(groupedGarments, query) : groupedGarments
  const renderedGarments = visibleGarments.slice(0, visibleLimit)
  const isWardrobeFull = garments.length >= maxGarments
  const selectedCount = [outfit.tops, outfit.outerwear, outfit.bottoms, outfit.onepiece, outfit.shoes]
    .filter(Boolean).length + outfit.accessories.length
  const isGarmentSelected = (garment: Garment) =>
    garment.category === 'accessories'
      ? outfit.accessories.includes(garment.id)
      : outfit[garment.category] === garment.id

  const handleSelect = (garment: Garment) => {
    const isSelected = isGarmentSelected(garment)
    const replacesCurrent = garment.category !== 'accessories' && Boolean(outfit[garment.category])
    if (!isSelected && !replacesCurrent && selectedCount >= MAX_SELECTED_GARMENTS) {
      setSelectionNotice(`Tối đa ${MAX_SELECTED_GARMENTS} món cho một bộ đồ.`)
      return
    }
    setSelectionNotice(null)
    selectGarment(garment.category, garment.id)
  }

  useEffect(() => {
    setVisibleLimit(mode === 'page' ? 40 : 20)
  }, [activeCategory, mode, searching])

  useLayoutEffect(() => {
    const tabList = tabListRef.current
    const activeTab = tabRefs.current[currentTab]
    if (!tabList || !activeTab) return

    const positionIndicator = () => {
      tabList.style.setProperty('--wardrobe-tab-x', `${activeTab.offsetLeft}px`)
      tabList.style.setProperty('--wardrobe-tab-width', `${activeTab.offsetWidth}px`)
      tabList.dataset.indicatorReady = 'true'
    }

    positionIndicator()
    if (typeof ResizeObserver === 'undefined') return
    const resizeObserver = new ResizeObserver(positionIndicator)
    resizeObserver.observe(tabList)
    resizeObserver.observe(activeTab)
    return () => resizeObserver.disconnect()
  }, [currentTab])

  const deleteGarment = async (id: string) => {
    setIsDeleting(true)
    try {
      await garmentApi.delete(id)
      removeGarment(id)
      setPendingDelete(null)
    } catch (deleteError) {
      setWardrobeError(deleteError instanceof Error ? deleteError.message : 'Không thể xoá món đồ.')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleDelete = (id: string, name: string) => {
    try {
      if (window.sessionStorage.getItem(skipGarmentDeleteConfirmationKey) === 'true') {
        void deleteGarment(id)
        return
      }
    } catch {
      // sessionStorage có thể bị chặn; khi đó vẫn hiển thị xác nhận an toàn.
    }
    setPendingDelete({ id, name })
  }

  const confirmDelete = (rememberChoice: boolean) => {
    if (!pendingDelete) return
    if (rememberChoice) {
      try {
        window.sessionStorage.setItem(skipGarmentDeleteConfirmationKey, 'true')
      } catch {
        // Không lưu được lựa chọn không ảnh hưởng thao tác xoá hiện tại.
      }
    }
    void deleteGarment(pendingDelete.id)
  }

  return (
    <aside lang={language} className={'flex min-h-0 flex-col overflow-hidden rounded-[24px] border border-ink/10 bg-panel sm:rounded-[32px] ' + (mode === 'page' ? 'min-h-[520px] sm:min-h-[620px]' : 'lg:h-full')}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3.5 pt-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">{copy.wardrobe}</h2>
          <span className="rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 text-xs font-semibold text-ink/60">
            {copy.count(garments.length)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsRecommendationOpen(true)}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
            title={copy.suggest}
          >
            <Sparkles size={13} className="text-amber-500" />
            <span>{copy.suggest}</span>
          </button>
          {onGoToFitting && (
            <button
              type="button"
              onClick={onGoToFitting}
              className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
            >
              <span>{copy.fitting}</span>
              <ArrowRight size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOutfitExtractOpen(true)}
            disabled={isWardrobeFull}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-black/[0.03] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
          >
            <ImagePlus size={13} />
            <span>{copy.extract}</span>
          </button>
          <button
            type="button"
            onClick={onAddGarment}
            disabled={isWardrobeFull}
            className="inline-flex min-h-[44px] sm:min-h-9 items-center gap-1.5 rounded-full bg-[#111114] px-4 text-xs font-bold text-white transition hover:bg-black dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
            aria-label={copy.add(labels[activeCategory])}
          >
            <Plus size={15} />
            <span>{isWardrobeFull ? copy.full : copy.add(labels[activeCategory])}</span>
          </button>
        </div>
      </div>

      {mode === 'page' && <AccountStarterCloset />}
      <div className="px-4 pb-3">
        <div className="mb-3">
          <SearchField label={copy.search} placeholder={copy.searchGarmentHint} value={query} onChange={value => {
            if (!value.trim()) setSearchCategory('all')
            setQuery(value)
            setVisibleLimit(mode === 'page' ? 40 : 20)
          }} />
          {searching && !isLoading && !error && (
            <p role="status" className="mt-2 text-xs text-ink/70">{copy.found(visibleGarments.length)}</p>
          )}
        </div>
        {selectionNotice && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800" role="alert">
            {selectionNotice}
          </p>
        )}
        <div
          ref={tabListRef}
          className="wardrobe-tab-track scrollbar-none flex gap-1 overflow-x-auto rounded-2xl border border-black/[0.04] bg-black/[0.03] p-1"
          role="tablist"
          aria-label={copy.groups}
        >
          <span className="wardrobe-tab-indicator" aria-hidden="true" />
          {(searching ? searchCategories : categories).map((category) => (
            <button
              key={category}
              ref={(element) => { tabRefs.current[category] = element }}
              type="button"
              role="tab"
              aria-selected={currentTab === category}
              onClick={() => {
                if (searching) setSearchCategory(category)
                if (category !== 'all') setActiveCategory(category)
                setVisibleLimit(mode === 'page' ? 40 : 20)
              }}
              className={'wardrobe-tab-button relative z-[1] whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' + (
                currentTab === category ? 'wardrobe-tab-button-active font-bold text-white' : 'text-ink/55 hover:text-ink'
              )}
            >
              {category === 'all' ? copy.all : labels[category]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-2.5 text-xs leading-5 text-red-700" role="alert">
          {error}
        </div>
      )}

      <div className="min-h-[260px] flex-1 overflow-y-auto p-4">
        <div key={currentTab} className="wardrobe-tab-panel">
          {isLoading ? (
            <div className="grid h-full min-h-[240px] place-items-center text-ink/40">
              <LoaderCircle className="animate-spin" size={24} aria-label={copy.loading} />
            </div>
          ) : visibleGarments.length === 0 ? (
            <div className="grid h-full min-h-[240px] place-items-center rounded-2xl border border-dashed border-black/10 bg-black/[0.015] p-6 text-center">
              <div>
                <span className="mx-auto mb-2 grid size-10 place-items-center rounded-xl border border-black/[0.08] bg-white text-ink/60">
                  <ImagePlus size={18} />
                </span>
                <p className="text-xs font-bold text-ink">{searching ? copy.none : copy.emptyGarments}</p>
                <p className="mt-0.5 text-xs text-ink/60">{searching ? copy.tryFilter : copy.addPhoto}</p>
                {!searching && (
                <button
                  type="button"
                  onClick={onAddGarment}
                  className="mt-3 inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full bg-[#111114] px-4 py-2 text-xs font-bold text-white transition hover:bg-black dark:bg-white dark:text-black dark:hover:bg-neutral-200 focus-visible:outline-none"
                >
                  <Plus size={13} />
                  <span>{copy.first}</span>
                </button>
                )}
              </div>
            </div>
          ) : (
            <div className={'grid grid-cols-2 gap-3 sm:grid-cols-3 ' + (mode === 'page' ? 'lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6' : 'lg:grid-cols-2')}>
              {renderedGarments.map((garment) => (
                <WardrobeGarmentCard
                  key={garment.id}
                  garment={garment}
                  isSelected={isGarmentSelected(garment)}
                  onSelect={() => handleSelect(garment)}
                  onEdit={(g) => setEditingGarment(g)}
                  onDelete={handleDelete}
                  onZoom={(url, title) => setZoomImage({ url, title })}
                />
              ))}
              {renderedGarments.length < visibleGarments.length && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((current) => current + (mode === 'page' ? 40 : 20))}
                  className="col-span-full mx-auto mt-2 min-h-[44px] sm:min-h-0 rounded-full border border-black/10 bg-white px-5 py-2.5 text-xs font-bold text-ink shadow-sm transition hover:border-black/20 hover:bg-black/[0.03]"
                >
                  {copy.more(Math.min(mode === 'page' ? 40 : 20, visibleGarments.length - renderedGarments.length))}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Xoá món đồ?"
        description={pendingDelete ? `“${pendingDelete.name}” sẽ bị xoá khỏi tủ đồ. Hành động này không thể hoàn tác.` : ''}
        rememberLabel="Không hỏi lại trong phiên này"
        isBusy={isDeleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />

      {zoomImage && (
        <ImageLightbox
          open={Boolean(zoomImage)}
          src={zoomImage.url}
          alt={zoomImage.title}
          onClose={() => setZoomImage(null)}
        />
      )}

      {editingGarment && (
        <EditGarmentModal
          garment={editingGarment}
          onClose={() => setEditingGarment(null)}
        />
      )}

      {isRecommendationOpen && (
        <OutfitRecommendationModal
          open={isRecommendationOpen}
          garments={garments}
          onClose={() => setIsRecommendationOpen(false)}
          onApplyOutfit={(garmentIds) => {
            useFittingRoomStore.getState().loadOutfitGarments(garmentIds)
            onGoToFitting?.()
          }}
          onAddGarment={onAddGarment}
        />
      )}

      {isOutfitExtractOpen && (
        <OutfitExtractModal
          userId={userId}
          remainingSlots={Math.max(0, maxGarments - garments.length)}
          onClose={() => setIsOutfitExtractOpen(false)}
        />
      )}
    </aside>
  )
}
