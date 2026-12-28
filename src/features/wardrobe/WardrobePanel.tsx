import { featureEnabled } from '../../lib/features'
import { BarChart3, Check, ImagePlus, ListChecks, Maximize2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { matchGarments } from '../../../server/closet-search/match'
import { RoundTool } from '../../shared/components/RoundTool'
import { SearchField } from '../../shared/components/SearchField'
import { garmentApi } from '../../services/garment-api'
import { selectedItemCount, useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels, MAX_WARDROBE_GARMENTS, type Garment, type GarmentCategory } from '../../types/fitting-room'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { EditGarmentModal } from './EditGarmentModal'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { WardrobePagination } from './WardrobePagination'
import { clampWardrobePage, parseWardrobePageSize, WARDROBE_PAGE_SIZES, wardrobePageSlice, type WardrobePageSize } from '../../shared/wardrobe/pagination'
import { readStoredValue, storageKeys, writeStoredValue } from '../../services/local-storage-keys'
import { thumbnailProps } from '../../services/image-url'
import { AddGarmentCard } from './AddGarmentCard'
import { LEGACY_EXTRACT_ITEMS_PER_PHOTO } from '../../types/plans'
import { SampleCloset } from './SampleCloset'
import { t } from '../../i18n'
import { WardrobeInsightsModal } from './WardrobeInsightsModal'

const categories = Object.keys(garmentCategoryLabels) as GarmentCategory[]
type SearchCategory = GarmentCategory | 'all'
const searchCategories: SearchCategory[] = ['all', ...categories]
const skipGarmentDeleteConfirmationKey = 'fitting-room:skip-garment-delete-confirmation-this-session'

type WardrobeGarmentCardProps = {
  garment: Garment
  /** Mốc cho hướng dẫn người mới (features/guide). */
  guideId?: string
  isSelected: boolean
  onSelect: () => void
  onEdit?: (garment: Garment) => void
  onDelete: (id: string, name: string) => void
  onZoom: (url: string, title: string) => void
  /** Chế độ chọn nhiều món để xoá: bấm thẻ là đánh dấu, ẩn nút sửa/xoá từng món. */
  bulkMode?: boolean
  bulkChecked?: boolean
}

function WardrobeGarmentCard({ garment, guideId, isSelected, onSelect, onEdit, onDelete, onZoom, bulkMode = false, bulkChecked = false }: WardrobeGarmentCardProps) {
  const [viewSide, setViewSide] = useState<'front' | 'back'>('front')
  const hasBack = Boolean(garment.backProcessedUrl || garment.backOriginalUrl)
  const currentUrl = viewSide === 'front' || !hasBack
    ? (garment.frontProcessedUrl || garment.frontOriginalUrl)
    : (garment.backProcessedUrl || garment.backOriginalUrl)!

  return (
    <div
      className="group relative flex flex-col"
    >
      <div className="relative">
        <button
          type="button"
          onClick={onSelect}
          data-guide={guideId}
          aria-pressed={bulkMode ? bulkChecked : isSelected}
          aria-label={bulkMode ? t('Đánh dấu {0}', garment.name) : t('Chọn {0}', garment.name)}
          className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111114]"
        >
          <div className={'garment-well relative aspect-[4/5] overflow-hidden rounded-[20px] transition-shadow duration-200 ' + ((bulkMode ? bulkChecked : isSelected) ? 'ring-2 ring-ink ring-offset-2 ring-offset-canvas' : '')}>
            <img
              key={currentUrl}
              {...thumbnailProps(currentUrl)}
              alt={`${garment.name} (${viewSide === 'front' ? t('mặt trước') : t('mặt sau')})`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-contain p-4 group-hover:scale-[1.04]"
            />

            <span className="viewfinder-corner-tl opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="viewfinder-corner-tr opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="viewfinder-corner-bl opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <span className="viewfinder-corner-br opacity-0 transition-opacity duration-200 group-hover:opacity-100" />

            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation()
                onZoom(currentUrl, `${garment.name} (${viewSide === 'front' ? t('mặt trước') : t('mặt sau')})`)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation()
                  onZoom(currentUrl, `${garment.name} (${viewSide === 'front' ? t('mặt trước') : t('mặt sau')})`)
                }
              }}
              className="absolute left-2.5 bottom-2.5 z-10 flex size-7 items-center justify-center rounded-lg bg-black/50 text-white opacity-0 shadow-md backdrop-blur-md transition hover:bg-black/80 group-hover:opacity-100 cursor-zoom-in"
              aria-label={t('Phóng to {0}', garment.name)}
              title={t('Phóng to {0}', garment.name)}
            >
              <Maximize2 size={13} />
            </span>

            {bulkMode && (
              <span
                className={'absolute left-2.5 top-2.5 grid size-7 place-items-center rounded-full border-2 shadow-md ' + (bulkChecked ? 'border-ink bg-ink text-canvas' : 'border-white bg-white/70 text-transparent')}
                aria-hidden="true"
              >
                <Check size={14} strokeWidth={3} />
              </span>
            )}
            {!bulkMode && isSelected && (
              <span
                className="select-pop absolute left-2.5 top-2.5 grid size-7 place-items-center rounded-full bg-ink text-canvas shadow-md"
                aria-label={t('Đang chọn')}
                title={t('Đang chọn')}
              >
                <Check size={14} strokeWidth={3} />
              </span>
            )}
          </div>

          <div className="px-1 pt-2.5">
            <p className="truncate text-[13px] font-semibold tracking-tight text-ink" title={garment.name}>
              {garment.name}
            </p>
          </div>
        </button>


      </div>

      <div className="flex min-h-0 items-center justify-between px-1 pt-1">
        {hasBack ? (
          <div
            className="inline-flex items-center rounded-lg border border-black/[0.08] bg-black/[0.04] p-0.5 text-xs"
            role="group"
            aria-label={t('Chọn mặt hiển thị')}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setViewSide('front')
              }}
              className={
                'rounded-md px-2.5 py-0.5 text-xs transition-all ' +
                (viewSide === 'front'
                  ? 'bg-white font-bold text-ink shadow-xs border border-black/[0.06]'
                  : 'font-medium text-ink/65 hover:text-ink')
              }
              aria-pressed={viewSide === 'front'}
            >{t('Trước')}</button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setViewSide('back')
              }}
              className={
                'rounded-md px-2.5 py-0.5 text-xs transition-all ' +
                (viewSide === 'back'
                  ? 'bg-white font-bold text-ink shadow-xs border border-black/[0.06]'
                  : 'font-medium text-ink/65 hover:text-ink')
              }
              aria-pressed={viewSide === 'back'}
            >
              {t('Sau')}
            </button>
          </div>
        ) : (
          <span />
        )}

        <div className={'garment-actions absolute right-2 top-2 z-10 flex items-center gap-1 ' + (bulkMode ? 'hidden' : '')}>
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onEdit(garment)
              }}
              className="grid size-9 place-items-center rounded-full bg-white/85 text-ink/70 shadow-sm backdrop-blur-md transition hover:bg-white hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] sm:size-8"
              aria-label={t('Chỉnh sửa ') + garment.name}
              title={t('Chỉnh sửa ') + garment.name}
            >
              <Pencil size={12} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onDelete(garment.id, garment.name)}
            className="grid size-9 place-items-center rounded-full bg-white/85 text-ink/60 shadow-sm backdrop-blur-md transition hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 sm:size-8"
            aria-label={t('Xoá ') + garment.name}
            title={t('Xoá ') + garment.name}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}

type WardrobePanelProps = {
  /** Mở khung "Thêm món". */
  onAddGarment: () => void
  addPanelOpen?: boolean
  onAddPanelChange?: (open: boolean) => void
  /** Số món tối đa AI tách từ một ảnh theo gói; 0 = gói không có "Thêm tất cả". */
  extractLimit?: number
  /** Khoá bản nháp của khung "Thêm món". */
  userId?: string
  onGoToFitting?: () => void
  mode?: 'compact' | 'page'
  maxGarments?: number
}

// Tab "Tủ đồ mẫu" nằm trên URL (?tab=samples) để thanh bên mở thẳng được và nút Back hoạt động.
const readWardrobeView = (): 'mine' | 'samples' => new URLSearchParams(window.location.search).get('tab') === 'samples' ? 'samples' : 'mine'

/** Nút tròn dưới dấu +; rê chuột hoặc focus thì hiện tên ở bên trái. */
export function WardrobePanel({ onAddGarment, onGoToFitting, mode = 'compact', maxGarments = MAX_WARDROBE_GARMENTS, addPanelOpen = false, onAddPanelChange, extractLimit = LEGACY_EXTRACT_ITEMS_PER_PHOTO, userId }: WardrobePanelProps) {
  const [query, setQuery] = useState('')
  const [searchCategory, setSearchCategory] = useState<SearchCategory>('all')
  const [bulkMode, setBulkMode] = useState(false)
  const [bulkIds, setBulkIds] = useState<Set<string>>(() => new Set())
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false)
  const [isInsightsOpen, setIsInsightsOpen] = useState(false)
  const [editingGarment, setEditingGarment] = useState<Garment | null>(null)
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [zoomImage, setZoomImage] = useState<{ url: string; title: string } | null>(null)
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null)
  // Phân trang trong từng tab: 10/20/50/Tất cả món mỗi trang, nhớ lựa chọn trên máy.
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<WardrobePageSize>(() => parseWardrobePageSize(readStoredValue(storageKeys.wardrobePageSize)))
  const gridTopRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState(readWardrobeView)
  const showView = (next: 'mine' | 'samples') => {
    window.history.replaceState(window.history.state, '', window.location.pathname + (next === 'samples' ? '?tab=samples' : ''))
    setView(next)
  }
  useEffect(() => {
    const onPop = () => setView(readWardrobeView())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const showSamples = mode === 'page' && view === 'samples'
  const activeCategory = useFittingRoomStore((state) => state.activeCategory)
  const garments = useFittingRoomStore((state) => state.garments)
  const outfit = useFittingRoomStore((state) => state.outfit)
  // Một giới hạn chung cho tủ đồ và khay "Từ bài KOC": số món mỗi lần tạo theo gói.
  const selectionLimit = useFittingRoomStore((state) => state.selectionLimit)
  const isLoading = useFittingRoomStore((state) => state.isLoadingGarments)
  const error = useFittingRoomStore((state) => state.wardrobeError)
  const setActiveCategory = useFittingRoomStore((state) => state.setActiveCategory)
  const selectGarment = useFittingRoomStore((state) => state.selectGarment)
  const removeGarment = useFittingRoomStore((state) => state.removeGarment)
  const setWardrobeError = useFittingRoomStore((state) => state.setWardrobeError)
  const tabListRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Partial<Record<SearchCategory, HTMLButtonElement | null>>>({})

  const searching = Boolean(query.trim())
  const currentTab = searching ? searchCategory : activeCategory
  const groupedGarments = currentTab === 'all' ? garments : garments.filter(garment => garment.category === currentTab)
  const visibleGarments = searching ? matchGarments(groupedGarments, query) : groupedGarments
  const currentPage = clampWardrobePage(page, visibleGarments.length, pageSize)
  const renderedGarments = wardrobePageSlice(visibleGarments, currentPage, pageSize)
  const goToPage = (next: number) => {
    setPage(clampWardrobePage(next, visibleGarments.length, pageSize))
    gridTopRef.current?.scrollIntoView({ block: 'nearest' })
  }
  const changePageSize = (size: WardrobePageSize) => {
    setPageSize(size)
    setPage(1)
    writeStoredValue(storageKeys.wardrobePageSize, String(size))
  }
  const isWardrobeFull = garments.length >= maxGarments
  const selectedCount = [outfit.tops, outfit.outerwear, outfit.bottoms, outfit.onepiece, outfit.shoes]
    .filter(Boolean).length + outfit.accessories.length
  // Tính cả bộ phối sẵn và món từ bài KOC, khác selectedCount chỉ đếm đồ trong tủ.
  const selectedTotal = useFittingRoomStore(selectedItemCount)
  const isGarmentSelected = (garment: Garment) =>
    garment.category === 'accessories'
      ? outfit.accessories.includes(garment.id)
      : outfit[garment.category] === garment.id

  const handleSelect = (garment: Garment) => {
    const isSelected = isGarmentSelected(garment)
    const replacesCurrent = garment.category !== 'accessories' && Boolean(outfit[garment.category])
    if (!isSelected && !replacesCurrent && selectedCount >= selectionLimit) {
      setSelectionNotice(t('Gói hiện tại chọn tối đa {0} món mỗi lần tạo.', selectionLimit))
      return
    }
    setSelectionNotice(null)
    const before = useFittingRoomStore.getState().outfit
    selectGarment(garment.category, garment.id)
    // Món từ bài KOC cũng tính vào giới hạn: store từ chối thì báo thay vì im lặng.
    if (!isSelected && useFittingRoomStore.getState().outfit === before) {
      setSelectionNotice(t('Gói hiện tại chọn tối đa {0} món mỗi lần tạo{1}.', selectionLimit, featureEnabled('koc') ? t(' (tính cả món từ bài KOC)') : ''))
    }
  }

  useEffect(() => {
    setPage(1)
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
  }, [currentTab, showSamples])

  const deleteGarment = async (id: string) => {
    setIsDeleting(true)
    try {
      await garmentApi.delete(id)
      removeGarment(id)
      setPendingDelete(null)
    } catch (deleteError) {
      setWardrobeError(deleteError instanceof Error ? deleteError.message : t('Không thể xoá món đồ.'))
    } finally {
      setIsDeleting(false)
    }
  }

  const toggleBulk = (id: string) => setBulkIds(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const exitBulk = () => { setBulkMode(false); setBulkIds(new Set()); setBulkConfirmOpen(false) }
  const deleteSelected = async () => {
    setIsDeleting(true)
    try {
      const deleted = await garmentApi.deleteMany([...bulkIds])
      deleted.forEach(removeGarment)
      exitBulk()
    } catch (deleteError) {
      setWardrobeError(deleteError instanceof Error ? deleteError.message : t('Không thể xoá các món đồ.'))
      setBulkConfirmOpen(false)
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
    <aside className={'flex min-h-0 flex-col ' + (mode === 'page' ? 'min-h-[520px] sm:min-h-[620px]' : 'overflow-hidden rounded-[24px] border border-black/[0.08] bg-white sm:rounded-[32px] lg:h-full')}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3.5 pt-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <h2 className={'font-display font-bold tracking-tight text-ink ' + (mode === 'page' ? 'text-3xl' : 'text-2xl')}>{showSamples ? t('Tủ đồ mẫu') : t('Tủ đồ')}</h2>
          {!showSamples && <span className="rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 text-xs font-semibold text-ink/70">
            {garments.length}{' '}{t('món')}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Từ lg trở lên hai nút này nằm dọc dưới dấu + (AddGarmentCard). */}
          {mode === 'page' && !showSamples && garments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setIsInsightsOpen(true)}
                className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] dark:bg-white/[0.06]"
              >
                <BarChart3 size={13} aria-hidden="true" />
                <span>{t('Thống kê')}</span>
              </button>
              <button
                type="button"
                onClick={() => (bulkMode ? exitBulk() : setBulkMode(true))}
                aria-pressed={bulkMode}
                className={'inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ' + (bulkMode ? 'border-ink bg-ink text-canvas' : 'border-black/15 bg-white text-ink hover:bg-black/[0.03] dark:bg-white/[0.06]')}
              >
                <ListChecks size={13} aria-hidden="true" />
                <span>{bulkMode ? t('Xong') : t('Chọn nhiều')}</span>
              </button>
            </div>
          )}
          {mode !== 'page' && <button
            type="button"
            onClick={onAddGarment}
            disabled={isWardrobeFull}
            className="inline-flex min-h-[44px] sm:min-h-9 items-center gap-1.5 rounded-full bg-[#111114] px-4 text-xs font-bold text-white transition hover:bg-black dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
            aria-label={t('Thêm món')}
          >
            <Plus size={15} />
            <span>{isWardrobeFull ? t('Tủ đồ đã đầy') : t('Thêm món')}</span>
          </button>}
        </div>
      </div>

      {/* Từ lg trở lên đã có hai mục này trên thanh bên (SideNavigation). */}
      {mode === 'page' && (
        <div className="px-4 pb-3 lg:hidden">
          <div className="inline-flex rounded-full border border-black/[0.06] bg-black/[0.03] p-1" role="tablist" aria-label={t('Chế độ tủ đồ')}>
            {([['mine', t('Tủ của tôi')], ['samples', t('Tủ đồ mẫu')]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={view === value}
                onClick={() => showView(value)}
                className={'min-h-[40px] rounded-full px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 sm:min-h-8 ' + (
                  view === value ? 'bg-white text-ink shadow-xs dark:bg-white/15' : 'text-ink/70 hover:text-ink'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {showSamples ? <SampleCloset onGoToFitting={onGoToFitting} isWardrobeFull={isWardrobeFull} /> : (
      <div className={mode === 'page' ? 'flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-2' : 'contents'}>
      {mode === 'page' && (
        <AddGarmentCard
          open={addPanelOpen}
          onOpenChange={(next) => onAddPanelChange?.(next)}
          activeCategory={activeCategory}
          remainingSlots={Math.max(0, maxGarments - garments.length)}
          extractLimit={extractLimit}
          userId={userId}
          tools={garments.length > 0 && (
            <>
              <RoundTool label={t('Thống kê')} onClick={() => setIsInsightsOpen(true)}><BarChart3 size={18} aria-hidden="true" /></RoundTool>
              <RoundTool label={bulkMode ? t('Xong') : t('Chọn nhiều')} pressed={bulkMode} onClick={() => (bulkMode ? exitBulk() : setBulkMode(true))}><ListChecks size={18} aria-hidden="true" /></RoundTool>
            </>
          )}
        />
      )}
      <div className={mode === 'page' ? 'min-w-0 lg:order-first' : 'contents'}>
      <div className={mode === 'page' ? 'wardrobe-toolbar sticky top-[64px] z-20 flex flex-col gap-3 px-4 py-3 min-[1400px]:flex-row min-[1400px]:items-center' : 'px-4 pb-3'}>
        <div className={mode === 'page' ? 'shrink-0 min-[1400px]:w-[240px]' : 'mb-3'}>
          <SearchField label={t('Tìm trong tủ đồ')} placeholder={t('Tìm trang phục hoặc phụ kiện…')} value={query} onChange={value => {
            if (!value.trim()) setSearchCategory('all')
            setQuery(value)
            setPage(1)
          }} />
          {searching && !isLoading && !error && (
            <p role="status" className="mt-2 text-xs text-ink/70">{visibleGarments.length}{' '}{t('món phù hợp')}</p>
          )}
        </div>
        {selectionNotice && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800" role="alert">
            {selectionNotice}
          </p>
        )}
        <div
          ref={tabListRef}
          className={'wardrobe-tab-track scrollbar-none flex gap-1 overflow-x-auto rounded-2xl border border-black/[0.04] bg-black/[0.03] p-1 ' + (mode === 'page' ? 'min-w-0 min-[1400px]:flex-1' : '')}
          role="tablist"
          aria-label={t('Nhóm trang phục và phụ kiện')}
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
                setPage(1)
              }}
              className={'wardrobe-tab-button relative z-[1] whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' + (
                currentTab === category ? 'wardrobe-tab-button-active font-bold text-white' : 'text-ink/70 hover:text-ink'
              )}
            >
              {category === 'all' ? t('Tất cả') : garmentCategoryLabels[category]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-2.5 text-xs leading-5 text-red-700" role="alert">
          {error}
        </div>
      )}

      <div className={'min-h-[260px] flex-1 p-4 ' + (mode === 'page' ? '' : 'overflow-y-auto')}>
        <div key={currentTab} className="wardrobe-tab-panel">
          {isLoading ? (
            <div className={'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 ' + (mode === 'page' ? 'xl:grid-cols-4 min-[1400px]:grid-cols-5' : 'lg:grid-cols-2')} role="status" aria-label={t('Đang tải tủ đồ')}>
              {Array.from({ length: mode === 'page' ? 12 : 6 }, (_, index) => (
                <div key={index}>
                  <div className="skeleton aspect-[4/5] rounded-[20px]" />
                  <div className="skeleton mt-3 h-3 w-3/4 rounded-full" />
                </div>
              ))}
            </div>
          ) : visibleGarments.length === 0 ? (
            <div className="grid h-full min-h-[240px] place-items-center rounded-2xl border border-dashed border-black/10 bg-black/[0.015] p-6 text-center">
              <div>
                <span className="mx-auto mb-2 grid size-10 place-items-center rounded-xl border border-black/[0.08] bg-white text-ink/60">
                  <ImagePlus size={18} />
                </span>
                <p className="text-xs font-bold text-ink">{searching ? t('Không tìm thấy món phù hợp') : t('Chưa có {0}', garmentCategoryLabels[activeCategory].toLowerCase())}</p>
                <p className="mt-0.5 text-xs text-ink/65">{searching ? t('Đổi từ khóa hoặc chọn Tất cả để tìm trong các nhóm.') : t('Tải ảnh trang phục lên.')}</p>
                {!searching && (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={onAddGarment}
                    className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full bg-[#111114] px-4 py-2 text-xs font-bold text-white transition hover:bg-black dark:bg-white dark:text-black dark:hover:bg-neutral-200 focus-visible:outline-none"
                  >
                    <Plus size={13} />
                    <span>{t('Thêm món đầu tiên')}</span>
                  </button>
                  {mode === 'page' && garments.length === 0 && (
                    <button
                      type="button"
                      onClick={() => showView('samples')}
                      className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-2 text-xs font-bold text-ink transition hover:bg-black/[0.03] focus-visible:outline-none dark:bg-white/[0.06]"
                    >
                      <span>{t('Xem tủ đồ mẫu')}</span>
                    </button>
                  )}
                </div>
                )}
              </div>
            </div>
          ) : (
            <div ref={gridTopRef} className={'grid scroll-mt-40 grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 ' + (mode === 'page' ? 'xl:grid-cols-4 min-[1400px]:grid-cols-5' : 'lg:grid-cols-2')}>
              {renderedGarments.map((garment, index) => (
                <WardrobeGarmentCard
                  key={garment.id}
                  garment={garment}
                  guideId={index === 0 && selectedTotal === 0 && !bulkMode ? 'try-pick' : undefined}
                  isSelected={isGarmentSelected(garment)}
                  onSelect={() => (bulkMode ? toggleBulk(garment.id) : handleSelect(garment))}
                  bulkMode={bulkMode}
                  bulkChecked={bulkIds.has(garment.id)}
                  onEdit={(g) => setEditingGarment(g)}
                  onDelete={handleDelete}
                  onZoom={(url, title) => setZoomImage({ url, title })}
                />
              ))}
              {visibleGarments.length > WARDROBE_PAGE_SIZES[0] && (
                <WardrobePagination
                  total={visibleGarments.length}
                  page={currentPage}
                  pageSize={pageSize}
                  onPageChange={goToPage}
                  onPageSizeChange={changePageSize}
                />
              )}
            </div>
          )}
        </div>
      </div>
      </div>
      </div>
      )}

      {bulkMode && !showSamples && (
        <div className="sticky bottom-4 z-30 mx-auto mt-2 flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center justify-center gap-2 rounded-full border border-black/10 bg-white/95 px-3 py-2 shadow-lg backdrop-blur-md dark:bg-panel/95" role="toolbar" aria-label={t('Thao tác với các món đã chọn')}>
          <span className="px-2 text-xs font-semibold text-ink">{t('Đã chọn {0} món', bulkIds.size)}</span>
          <button
            type="button"
            onClick={() => setBulkIds(new Set(visibleGarments.map(garment => garment.id)))}
            className="min-h-[36px] rounded-full px-3 text-xs font-semibold text-ink/70 hover:bg-black/[0.04] hover:text-ink"
          >{t('Chọn cả {0} món đang hiện', visibleGarments.length)}</button>
          <button
            type="button"
            onClick={exitBulk}
            className="min-h-[36px] rounded-full px-3 text-xs font-semibold text-ink/70 hover:bg-black/[0.04] hover:text-ink"
          >{t('Huỷ')}</button>
          <button
            type="button"
            disabled={bulkIds.size === 0 || isDeleting}
            onClick={() => setBulkConfirmOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-40"
          >
            <Trash2 size={13} aria-hidden="true" />{t('Xoá {0} món', bulkIds.size)}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={bulkConfirmOpen}
        title={t('Xoá {0} món đồ?', bulkIds.size)}
        description={t('Các món đã chọn sẽ bị xoá khỏi tủ đồ. Hành động này không thể hoàn tác.')}
        confirmLabel={t('Xoá {0} món', bulkIds.size)}
        isBusy={isDeleting}
        onCancel={() => setBulkConfirmOpen(false)}
        onConfirm={() => void deleteSelected()}
      />

      {isInsightsOpen && (
        <WardrobeInsightsModal garments={garments} onClose={() => setIsInsightsOpen(false)} />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('Xoá món đồ?')}
        description={pendingDelete ? t('“{0}” sẽ bị xoá khỏi tủ đồ. Hành động này không thể hoàn tác.', pendingDelete.name) : ''}
        rememberLabel={t('Không hỏi lại trong phiên này')}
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

    </aside>
  )
}
