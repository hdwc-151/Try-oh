import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Download,
  Lightbulb,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Search,
  Shirt,
  ShoppingBag,
  Sparkles,
  Sun,
  Thermometer,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { thumbnailProps } from '../../../services/image-url'
import { readStoredValue, storageKeys } from '../../../services/local-storage-keys'
import { fetchOutfitAffinity, sendOutfitFeedback } from '../../../services/outfit-feedback-api'
import type { Garment } from '../../../types/fitting-room'
import { analyzeClosetGaps } from './closet-gap-analyzer'
import { downloadLookbookImage } from './lookbook-exporter'
import { generateOutfitRecommendations, swapGarmentInOutfit } from './rule-engine'
import { SAMPLE_WARDROBE } from './sample-wardrobe'
import { EVENT_PRESETS, inferOccasionFromEventText, type EventInferenceResult } from './schedule-assistant'
import { generateSmartShoppingList, type ShoppingItem } from './shopping-assistant'
import type { Occasion, OutfitAffinity, OutfitRecommendation, RecommendationCriteria, UserStylePreference, WeatherCondition } from './types'
import { fetchCurrentWeather } from './weather-service'

type OutfitRecommendationModalProps = {
  open: boolean
  garments: Garment[]
  userId?: string
  onClose: () => void
  onApplyOutfit: (garmentIds: string[]) => void
  onAddGarment?: () => void
}

type ModalTab = 'outfits' | 'shopping'

const OCCASIONS: { id: Occasion; label: string; icon: string; desc: string }[] = [
  { id: 'casual', label: 'Dạo phố', icon: '☕', desc: 'Năng động, thoải mái' },
  { id: 'work', label: 'Đi làm', icon: '💼', desc: 'Thanh lịch, chỉn chu' },
  { id: 'party', label: 'Dự tiệc', icon: '✨', desc: 'Nổi bật, sang trọng' },
  { id: 'sport', label: 'Thể thao', icon: '🏃', desc: 'Co giãn, thoáng mát' },
]

const WEATHER_PRESETS = [
  { temp: 16, cond: 'cold' as WeatherCondition, label: 'Lạnh 16°C', icon: '❄️' },
  { temp: 22, cond: 'cloudy' as WeatherCondition, label: 'Mát mẻ 22°C', icon: '⛅' },
  { temp: 26, cond: 'sunny' as WeatherCondition, label: 'Dễ chịu 26°C', icon: '🌤️' },
  { temp: 33, cond: 'sunny' as WeatherCondition, label: 'Nắng nóng 33°C', icon: '☀️' },
]

/**
 * Nhãn điểm: bộ có món chưa được AI phân tích (đoán từ tên) hiện "Gợi ý thử" thay vì con số
 * trông chắc chắn như "93% hài hòa".
 */
const scoreLabel = (rec: OutfitRecommendation, suffix: string) =>
  rec.confidence === 'low' ? 'Gợi ý thử' : `${rec.score}${suffix}`

/** Id các món của một bộ gợi ý (để gửi tín hiệu hành vi). */
const outfitGarmentIds = (rec: OutfitRecommendation) =>
  [rec.slots.onepiece, rec.slots.tops, rec.slots.outerwear, rec.slots.bottoms, rec.slots.shoes, ...(rec.slots.accessories ?? [])]
    .filter((garment): garment is Garment => Boolean(garment))
    .map((garment) => garment.id)

export function OutfitRecommendationModal({
  open,
  garments,
  userId,
  onClose,
  onApplyOutfit,
  onAddGarment,
}: OutfitRecommendationModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('outfits')

  // Trạng thái sự kiện / ngữ cảnh
  const [activeEvent, setActiveEvent] = useState<EventInferenceResult | null>(null)
  const [eventInputText, setEventInputText] = useState('')

  // Trạng thái hoàn cảnh & thời tiết
  const [occasion, setOccasion] = useState<Occasion>('casual')
  const [temperatureC, setTemperatureC] = useState<number>(24)
  const [condition, setCondition] = useState<WeatherCondition>('cloudy')
  const [isLoadingWeather, setIsLoadingWeather] = useState(false)
  const [weatherNotice, setWeatherNotice] = useState<string | null>(null)
  const [weatherError, setWeatherError] = useState<string | null>(null)
  const [showManualFilters, setShowManualFilters] = useState(false)
  const [showMore, setShowMore] = useState(false)

  // Tủ đồ mẫu & Lookbook
  const [useSampleWardrobe, setUseSampleWardrobe] = useState(false)
  const [exportingOutfitId, setExportingOutfitId] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  // Thông báo mỗi sáng

  // Danh sách mua sắm
  const [purchasedItemIds, setPurchasedItemIds] = useState<string[]>([])

  const modalRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const sliderId = useId()
  const eventInputId = useId()

  const userPreferences: UserStylePreference | null = useMemo(() => {
    if (!userId) return null
    try {
      const raw = readStoredValue(storageKeys.stylePreferences(userId))
      return raw ? (JSON.parse(raw) as UserStylePreference) : null
    } catch {
      return null
    }
  }, [userId])

  // Điều khiển bàn phím: phím Escape đóng modal
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  // Focus khi mở modal
  useEffect(() => {
    if (open) {
      setTimeout(() => {
        closeBtnRef.current?.focus()
      }, 50)
    }
  }, [open])

  // Khóa cuộn trang nền khi mở modal
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  // Áp dụng sự kiện (tự động điều chỉnh thời tiết & hoàn cảnh & luật lọc)
  const handleApplyEvent = (text: string) => {
    if (!text.trim()) return
    const inferred = inferOccasionFromEventText(text)
    setActiveEvent(inferred)
    setOccasion(inferred.occasion)
    if (inferred.suggestedTemperatureC !== undefined) {
      setTemperatureC(inferred.suggestedTemperatureC)
    }
    if (inferred.suggestedCondition !== undefined) {
      setCondition(inferred.suggestedCondition)
    }
  }

  const handleResetEvent = () => {
    setActiveEvent(null)
    setEventInputText('')
    setOccasion('casual')
    setTemperatureC(24)
    setCondition('cloudy')
  }

  // Gu học từ hành vi (áp dụng, lưu, mặc, đổi món): tải một lần khi mở hộp gợi ý.
  const [affinity, setAffinity] = useState<OutfitAffinity | null>(null)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void fetchOutfitAffinity().then((value) => {
      if (!cancelled) setAffinity(value)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  // Tiêu chí gợi ý outfit
  const criteria: RecommendationCriteria = useMemo(
    () => ({
      weather: { temperatureC, condition },
      occasion,
      preferences: userPreferences,
      affinity: useSampleWardrobe ? null : affinity,
      eventContext: activeEvent
        ? {
            eventName: activeEvent.eventName,
            hint: activeEvent.hint,
            preferShortsOrLight: activeEvent.preferShortsOrLight,
            avoidHeavyLayers: activeEvent.avoidHeavyLayers,
          }
        : null,
    }),
    [temperatureC, condition, occasion, userPreferences, activeEvent, affinity, useSampleWardrobe]
  )

  const effectiveGarments = useSampleWardrobe ? SAMPLE_WARDROBE : garments
  const topsCount = effectiveGarments.filter((g) => g && g.category === 'tops').length
  const bottomsCount = effectiveGarments.filter((g) => g && g.category === 'bottoms').length
  const onepieceCount = effectiveGarments.filter((g) => g && g.category === 'onepiece').length
  // Đồ một mảnh tự là một bộ, không cần cặp áo + quần.
  const hasEnoughGarments = (topsCount > 0 && bottomsCount > 0) || onepieceCount > 0

  const closetGaps = useMemo(() => {
    return analyzeClosetGaps(garments, criteria.weather)
  }, [garments, criteria.weather])

  const shoppingList = useMemo(() => {
    return generateSmartShoppingList(garments, criteria.weather)
  }, [garments, criteria.weather])

  const generatedOutfits = useMemo(() => {
    return generateOutfitRecommendations(effectiveGarments, criteria, 6)
  }, [effectiveGarments, criteria])

  // Danh sách outfit hiện hành (hỗ trợ đổi món in-place)
  const [outfitList, setOutfitList] = useState<OutfitRecommendation[]>([])

  useEffect(() => {
    setOutfitList(generatedOutfits)
  }, [generatedOutfits])

  // Lấy thời tiết thực tế từ Open-Meteo
  const handleDetectWeather = async () => {
    setIsLoadingWeather(true)
    setWeatherNotice(null)
    setWeatherError(null)

    const applyWeather = (data: Awaited<ReturnType<typeof fetchCurrentWeather>>, located: boolean) => {
      if (data.isFallback) {
        setWeatherError('Không lấy được thời tiết thực tế.')
      } else {
        setTemperatureC(data.temperatureC)
        setCondition(data.condition)
        setWeatherNotice(
          located
            ? `Thời tiết: ${data.temperatureC}°C, ${data.condition === 'rainy' ? 'mưa' : 'tạnh'}.`
            : `Thời tiết: ${data.temperatureC}°C, ${data.condition === 'rainy' ? 'mưa' : 'tạnh'}.`
        )
      }
      setIsLoadingWeather(false)
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void fetchCurrentWeather(pos.coords.latitude, pos.coords.longitude).then((data) => applyWeather(data, true))
          },
          () => {
            void fetchCurrentWeather().then((data) => applyWeather(data, false))
          },
          { timeout: 6000 }
        )
      } else {
        applyWeather(await fetchCurrentWeather(), false)
      }
    } catch {
      setIsLoadingWeather(false)
      setWeatherError('Không thể lấy thời tiết tự động.')
    }
  }

  // Đổi món tại chỗ (Swap slot)
  const handleSwapSlot = (
    rec: OutfitRecommendation,
    slotCategory: 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes'
  ) => {
    const updated = swapGarmentInOutfit(rec, slotCategory, effectiveGarments, criteria)
    if (!updated) return
    const removed = rec.slots[slotCategory]
    if (removed && !useSampleWardrobe) sendOutfitFeedback('swapped', outfitGarmentIds(rec), removed.id)
    setOutfitList((prev) => prev.map((item) => (item.id === rec.id ? updated : item)))
  }

  // Xuất ảnh Lookbook
  const handleDownloadLookbook = async (rec: OutfitRecommendation) => {
    try {
      setExportError(null)
      setExportingOutfitId(rec.id)
      await downloadLookbookImage(rec)
    } catch {
      setExportError('Không thể xuất thẻ Lookbook lúc này.')
    } finally {
      setExportingOutfitId(null)
    }
  }

  // Áp dụng outfit vào phòng thử đồ
  const handleApply = (rec: OutfitRecommendation) => {
    const ids: string[] = []
    if (rec.slots.onepiece) ids.push(rec.slots.onepiece.id)
    if (rec.slots.tops) ids.push(rec.slots.tops.id)
    if (rec.slots.outerwear) ids.push(rec.slots.outerwear.id)
    if (rec.slots.bottoms) ids.push(rec.slots.bottoms.id)
    if (rec.slots.shoes) ids.push(rec.slots.shoes.id)
    if (rec.slots.accessories) {
      rec.slots.accessories.forEach((a) => ids.push(a.id))
    }
    if (!useSampleWardrobe) sendOutfitFeedback('applied', ids)
    onApplyOutfit(ids)
    onClose()
  }

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="presentation"
    >
      <div
        ref={modalRef}
        className="relative flex flex-col w-full max-w-4xl max-h-[92vh] overflow-hidden rounded-3xl bg-white dark:bg-stone-900 shadow-2xl border border-black/[0.08] dark:border-white/10 text-ink dark:text-stone-100"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recommendation-modal-title"
        tabIndex={-1}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/10 px-4 py-3.5 sm:px-6 sm:py-4 bg-[#faf9f6] dark:bg-stone-950">
          <div className="flex items-center gap-3">
            <div className="flex size-9 sm:size-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 to-rose-400 text-white shadow-sm shrink-0">
              <Sparkles size={18} className="sm:size-5" />
            </div>
            <div>
              <h2 id="recommendation-modal-title" className="text-base font-bold tracking-tight text-ink dark:text-stone-100 sm:text-xl">
                Gợi ý phối đồ
              </h2>
              <p className="text-xs text-ink/50 dark:text-stone-400">Gợi ý trang phục từ tủ đồ.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full p-2 text-ink/40 dark:text-stone-400 transition hover:bg-black/[0.05] dark:hover:bg-white/10 hover:text-ink dark:hover:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
              aria-label="Đóng"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className="flex border-b border-black/[0.06] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 px-4 sm:px-6"
          role="tablist"
          aria-label="Chế độ xem gợi ý phối đồ"
        >
          <button
            id="tab-outfits"
            type="button"
            role="tab"
            aria-selected={activeTab === 'outfits'}
            aria-controls="panel-outfits"
            onClick={() => setActiveTab('outfits')}
            className={`flex items-center gap-2 border-b-2 py-3 px-3 min-h-[44px] text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
              activeTab === 'outfits'
                ? 'border-ink dark:border-stone-100 text-ink dark:text-stone-100'
                : 'border-transparent text-ink/45 dark:text-stone-400 hover:text-ink/80 dark:hover:text-stone-200'
            }`}
          >
            <Sparkles size={14} />
            <span>Gợi ý trang phục</span>
          </button>
          <button
            id="tab-shopping"
            type="button"
            role="tab"
            aria-selected={activeTab === 'shopping'}
            aria-controls="panel-shopping"
            onClick={() => setActiveTab('shopping')}
            className={`flex items-center gap-2 border-b-2 py-3 px-3 min-h-[44px] text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
              activeTab === 'shopping'
                ? 'border-ink dark:border-stone-100 text-ink dark:text-stone-100'
                : 'border-transparent text-ink/45 dark:text-stone-400 hover:text-ink/80 dark:hover:text-stone-200'
            }`}
          >
            <ShoppingBag size={14} />
            <span>Món nên mua</span>
            {shoppingList.length > 0 && (
              <span className="rounded-full bg-amber-500/15 dark:bg-amber-500/25 text-amber-900 dark:text-amber-300 px-1.5 py-0.2 text-[10px]">
                {shoppingList.length}
              </span>
            )}
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4 sm:space-y-5">
          {exportError && (
            <div
              className="rounded-xl bg-red-50 dark:bg-red-950/40 px-3.5 py-2 text-xs text-red-800 dark:text-red-200 border border-red-200/70 dark:border-red-800/50 flex items-center justify-between"
              role="alert"
            >
              <span>{exportError}</span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="text-red-700 dark:text-red-300 hover:text-red-950 dark:hover:text-red-100 text-xs font-bold ml-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                aria-label="Ẩn lỗi"
              >
                ✕
              </button>
            </div>
          )}

          {/* TAB 1: GỢI Ý TRANG PHỤC */}
          {activeTab === 'outfits' && (
            <div id="panel-outfits" role="tabpanel" aria-labelledby="tab-outfits" className="space-y-4">
              {/* Chip Row: Bộ lọc / Lịch / Thời tiết gom gọn 1 hàng */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none" role="toolbar" aria-label="Bộ lọc nhanh">
                {/* Weather chip */}
                <button
                  type="button"
                  onClick={handleDetectWeather}
                  disabled={isLoadingWeather}
                  className="inline-flex min-h-[44px] items-center gap-1.5 shrink-0 rounded-full border border-black/10 dark:border-white/10 bg-white dark:bg-stone-800 px-3 py-1.5 text-xs font-medium text-ink dark:text-stone-200 hover:border-black/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
                  title="Cập nhật thời tiết"
                  aria-label={`Thời tiết ${temperatureC} độ C, bấm để cập nhật`}
                >
                  {isLoadingWeather ? <LoaderCircle size={12} className="animate-spin" /> : <span>{condition === 'rainy' ? '🌧️' : '☀️'}</span>}
                  <span>{temperatureC}°C</span>
                </button>

                {/* Occasion chips (Khử trùng theo khóa dịp: mỗi dịp duy nhất 1 chip, gộp lịch vào chip cùng dịp) */}
                {OCCASIONS.map((occ) => {
                  const isScheduledToday = occ.id === (new Date().getDay() >= 1 && new Date().getDay() <= 5 ? 'work' : 'casual')
                  const hasActiveEvent = activeEvent?.occasion === occ.id
                  const isSelected = occasion === occ.id

                  return (
                    <button
                      key={occ.id}
                      type="button"
                      onClick={() => {
                        setOccasion(occ.id)
                        if (activeEvent && activeEvent.occasion !== occ.id) {
                          setActiveEvent(null)
                        }
                      }}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 shrink-0 rounded-full px-3 py-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                        isSelected
                          ? 'bg-[#111114] dark:bg-white text-white dark:text-black font-bold'
                          : 'border border-black/10 dark:border-white/10 bg-white dark:bg-stone-800 text-ink/70 dark:text-stone-300 hover:border-black/20'
                      }`}
                      aria-pressed={isSelected}
                    >
                      <span>{occ.icon}</span>
                      <span>{occ.label}</span>
                      {/* Dấu chỉ báo sự kiện lịch trình / Hôm nay gộp vào chip cố định */}
                      {hasActiveEvent ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500 dark:text-amber-400">
                          <span>• {activeEvent.eventName}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleResetEvent()
                            }}
                            className="hover:opacity-75 focus-visible:outline-none ml-0.5"
                            aria-label={`Xoá sự kiện ${activeEvent.eventName}`}
                          >
                            ✕
                          </button>
                        </span>
                      ) : isScheduledToday ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6E4BF2] dark:text-[#a38dfc]">
                          <span className="size-1.5 rounded-full bg-[#6E4BF2] dark:bg-[#a38dfc]" />
                          <span>Hôm nay</span>
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>

              {/* Banner tủ đồ mẫu nếu đang bật */}
              {useSampleWardrobe && (
                <div className="flex items-center justify-between rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-700/50 px-3.5 py-2 text-xs">
                  <span className="text-amber-900 dark:text-amber-200">Đang dùng <strong>Tủ đồ mẫu</strong>.</span>
                  <button
                    type="button"
                    onClick={() => setUseSampleWardrobe(false)}
                    className="text-xs font-semibold text-amber-950 dark:text-amber-300 underline hover:no-underline ml-2"
                  >
                    Về tủ của bạn
                  </button>
                </div>
              )}

              {/* Danh sách outfit kết quả */}
              {!hasEnoughGarments ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 dark:border-white/15 p-6 sm:p-10 text-center bg-[#faf9f6] dark:bg-stone-950">
                  <Shirt size={28} className="text-ink/35 mb-2" />
                  <h3 className="text-sm font-bold text-ink dark:text-stone-100">
                    {garments.length === 0 ? 'Tủ đồ đang trống' : 'Cần thêm áo hoặc quần'}
                  </h3>
                  <p className="mt-1 text-xs text-ink/50 dark:text-stone-400">
                    Thêm đồ để hệ thống tự ghép outfit.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    {onAddGarment && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose()
                          onAddGarment()
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#111114] px-4 py-2 text-xs font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] dark:bg-white dark:text-black dark:hover:bg-stone-200 dark:focus-visible:ring-white"
                      >
                        <span>+ Thêm món đồ</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setUseSampleWardrobe(true)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-black/[0.04] transition focus-visible:outline-none dark:border-white/15 dark:bg-stone-850 dark:text-stone-200 dark:hover:bg-stone-800"
                    >
                      <Sparkles size={13} className="text-amber-600" />
                      <span>Thử bằng tủ đồ mẫu</span>
                    </button>
                  </div>
                </div>
              ) : outfitList.length === 0 ? (
                <div className="rounded-2xl border border-black/[0.08] p-6 text-center text-xs text-ink/60 space-y-2">
                  <p>Không tìm thấy outfit phù hợp.</p>
                  <button
                    type="button"
                    onClick={handleResetEvent}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-1.5 text-xs font-semibold text-ink hover:bg-black/[0.03] transition focus-visible:outline-none dark:border-white/15 dark:bg-stone-850 dark:text-stone-200"
                  >
                    <span>Đặt lại bộ lọc</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* MỘT OUTFIT TỐT NHẤT (Mặc định) */}
                  {outfitList[0] && (
                    <div className="rounded-2xl border border-black/15 dark:border-white/15 bg-white dark:bg-stone-900 p-4 sm:p-5">
                      {/* Card Header: Best tag & Score */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-[#111114] dark:bg-stone-100 px-2.5 py-0.5 text-[10px] font-bold text-white dark:text-stone-900 uppercase tracking-wider">
                            Gợi ý tốt nhất
                          </span>
                          {outfitList[0].tags.slice(0, 2).map((t) => (
                            <span
                              key={t}
                              className="rounded-md bg-black/[0.05] dark:bg-white/10 px-2 py-0.5 text-[10px] font-medium text-ink/70 dark:text-stone-300"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-700/50">
                          {scoreLabel(outfitList[0], '% hài hòa')}
                        </span>
                      </div>

                      {/* Title */}
                      <h3 className="text-sm font-bold text-ink dark:text-stone-100 mb-3 truncate" title={outfitList[0].title}>
                        {outfitList[0].title}
                      </h3>

                      {/* Garment Images Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                        {/* Đồ một mảnh: thay cả áo lẫn quần */}
                        {outfitList[0].slots.onepiece && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[9px] font-semibold text-ink/40 uppercase">Đồ một mảnh</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'onepiece')}
                                className="text-ink/35 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title="Đổi đồ một mảnh khác"
                                aria-label="Đổi áo khác"
                              >
                                <RefreshCw size={11} />
                              </button>
                            </div>
                            <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-white dark:bg-stone-850">
                              <img
                                {...thumbnailProps(
                                  outfitList[0].slots.onepiece.frontProcessedUrl || outfitList[0].slots.onepiece.frontOriginalUrl
                                )}
                                alt={outfitList[0].slots.onepiece.name}
                                className="h-full w-full object-contain p-1"
                              />
                            </div>
                            <span className="mt-1 truncate w-full text-[10px] font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.onepiece.name}>
                              {outfitList[0].slots.onepiece.name}
                            </span>
                          </div>
                        )}

                        {/* Tops */}
                        {outfitList[0].slots.tops && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[9px] font-semibold text-ink/40 uppercase">Áo</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'tops')}
                                className="text-ink/35 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title="Đổi áo khác"
                                aria-label="Đổi áo khác"
                              >
                                <RefreshCw size={11} />
                              </button>
                            </div>
                            <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-white dark:bg-stone-850">
                              <img
                                {...thumbnailProps(
                                  outfitList[0].slots.tops.frontProcessedUrl || outfitList[0].slots.tops.frontOriginalUrl
                                )}
                                alt={outfitList[0].slots.tops.name}
                                className="h-full w-full object-contain p-1"
                              />
                            </div>
                            <span className="mt-1 truncate w-full text-[10px] font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.tops.name}>
                              {outfitList[0].slots.tops.name}
                            </span>
                          </div>
                        )}

                        {/* Outerwear */}
                        {outfitList[0].slots.outerwear && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[9px] font-semibold text-ink/40 uppercase">Khoác</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'outerwear')}
                                className="text-ink/35 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title="Đổi áo khoác khác"
                                aria-label="Đổi áo khoác khác"
                              >
                                <RefreshCw size={11} />
                              </button>
                            </div>
                            <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-white dark:bg-stone-850">
                              <img
                                {...thumbnailProps(
                                  outfitList[0].slots.outerwear.frontProcessedUrl || outfitList[0].slots.outerwear.frontOriginalUrl
                                )}
                                alt={outfitList[0].slots.outerwear.name}
                                className="h-full w-full object-contain p-1"
                              />
                            </div>
                            <span className="mt-1 truncate w-full text-[10px] font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.outerwear.name}>
                              {outfitList[0].slots.outerwear.name}
                            </span>
                          </div>
                        )}

                        {/* Bottoms */}
                        {outfitList[0].slots.bottoms && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[9px] font-semibold text-ink/40 uppercase">Quần/Váy</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'bottoms')}
                                className="text-ink/35 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title="Đổi quần/váy khác"
                                aria-label="Đổi quần/váy khác"
                              >
                                <RefreshCw size={11} />
                              </button>
                            </div>
                            <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-white dark:bg-stone-850">
                              <img
                                {...thumbnailProps(
                                  outfitList[0].slots.bottoms.frontProcessedUrl || outfitList[0].slots.bottoms.frontOriginalUrl
                                )}
                                alt={outfitList[0].slots.bottoms.name}
                                className="h-full w-full object-contain p-1"
                              />
                            </div>
                            <span className="mt-1 truncate w-full text-[10px] font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.bottoms.name}>
                              {outfitList[0].slots.bottoms.name}
                            </span>
                          </div>
                        )}

                        {/* Shoes */}
                        {outfitList[0].slots.shoes && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[9px] font-semibold text-ink/40 uppercase">Giày</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'shoes')}
                                className="text-ink/35 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title="Đổi giày khác"
                                aria-label="Đổi giày khác"
                              >
                                <RefreshCw size={11} />
                              </button>
                            </div>
                            <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-white dark:bg-stone-850">
                              <img
                                {...thumbnailProps(
                                  outfitList[0].slots.shoes.frontProcessedUrl || outfitList[0].slots.shoes.frontOriginalUrl
                                )}
                                alt={outfitList[0].slots.shoes.name}
                                className="h-full w-full object-contain p-1"
                              />
                            </div>
                            <span className="mt-1 truncate w-full text-[10px] font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.shoes.name}>
                              {outfitList[0].slots.shoes.name}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Explanation */}
                      <p className="text-xs text-ink/65 dark:text-stone-300 italic mb-4">
                        &ldquo;{outfitList[0].explanation}&rdquo;
                      </p>

                      {/* Single Primary Black Button: "Thử ngay" */}
                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-black/[0.06] dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => void handleDownloadLookbook(outfitList[0])}
                          disabled={exportingOutfitId === outfitList[0].id}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 dark:border-white/15 bg-white dark:bg-stone-800 px-4 py-2 text-xs font-semibold text-ink/70 dark:text-stone-200 hover:text-ink transition focus-visible:outline-none"
                        >
                          {exportingOutfitId === outfitList[0].id ? <LoaderCircle size={13} className="animate-spin" /> : <Download size={13} />}
                          <span>Lưu ảnh</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleApply(outfitList[0])}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#111114] px-6 py-2.5 text-xs font-bold text-white transition hover:bg-black active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] shadow-sm dark:bg-white dark:text-black dark:hover:bg-stone-200 dark:focus-visible:ring-white"
                        >
                          <Sparkles size={14} className="text-amber-400" />
                          <span>Thử ngay</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* NÚT XEM THÊM CÁC OUTFIT KHÁC */}
                  {outfitList.length > 1 && (
                    <>
                      {!showMore ? (
                        <div className="text-center pt-1">
                          <button
                            type="button"
                            onClick={() => setShowMore(true)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-white dark:bg-stone-800 px-5 py-2 text-xs font-bold text-ink dark:text-stone-200 hover:bg-black/[0.03] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
                          >
                            <span>Xem thêm ({outfitList.length - 1} gợi ý)</span>
                            <ChevronDown size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3 pt-2">
                          <div className="flex items-center justify-between border-t border-black/[0.06] pt-3">
                            <span className="text-xs font-bold text-ink/60 dark:text-stone-400">
                              Gợi ý khác ({outfitList.length - 1})
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowMore(false)}
                              className="inline-flex min-h-[44px] items-center text-xs font-semibold text-ink/50 hover:text-ink dark:text-stone-400 dark:hover:text-stone-200 focus-visible:outline-none"
                            >
                              Thu gọn ↑
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {outfitList.slice(1).map((rec) => (
                              <div
                                key={rec.id}
                                className="rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-stone-900 p-3 flex flex-col justify-between"
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-1 mb-2">
                                    <h4 className="text-xs font-bold text-ink dark:text-stone-100 truncate" title={rec.title}>
                                      {rec.title}
                                    </h4>
                                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                                      {scoreLabel(rec, '%')}
                                    </span>
                                  </div>

                                  <div className="flex gap-1.5 mb-2">
                                    {[rec.slots.onepiece, rec.slots.tops, rec.slots.outerwear, rec.slots.bottoms, rec.slots.shoes]
                                      .filter(Boolean)
                                      .map((slot, sIdx) => (
                                        <div key={sIdx} className="size-12 rounded-lg border border-black/[0.06] bg-stone-50 overflow-hidden shrink-0">
                                          <img
                                            {...thumbnailProps(slot!.frontProcessedUrl || slot!.frontOriginalUrl)}
                                            alt={slot!.name}
                                            className="size-full object-contain p-0.5"
                                          />
                                        </div>
                                      ))}
                                  </div>
                                </div>

                                <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.04]">
                                  <button
                                    type="button"
                                    onClick={() => handleApply(rec)}
                                    className="inline-flex min-h-[44px] items-center rounded-full border border-black/15 bg-white dark:bg-stone-800 px-3.5 py-1 text-[11px] font-bold text-ink dark:text-stone-200 hover:bg-black/[0.03] transition focus-visible:outline-none"
                                  >
                                    Thử bộ này
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DANH SÁCH MÓN ĐỒ NÊN BỔ SUNG (SHOPPING) */}
          {activeTab === 'shopping' && (
            <div id="panel-shopping" role="tabpanel" aria-labelledby="tab-shopping" className="space-y-5">
              <div>
                <h3 className="text-sm font-bold text-ink dark:text-stone-100">Danh sách gợi ý bổ sung cho tủ đồ</h3>
                <p className="text-xs text-ink/50 dark:text-stone-400 mt-1">
                  Món đồ nên sắm thêm để phối đồ.
                </p>
              </div>

              {shoppingList.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-6 text-center text-xs text-emerald-800 dark:text-emerald-300">
                  🎉 Tủ đồ đã đầy đủ các món cơ bản.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {shoppingList.map((item) => {
                    const isDone = purchasedItemIds.includes(item.id)
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                          isDone
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/30 opacity-75'
                            : 'border-black/[0.08] dark:border-white/10 bg-white dark:bg-stone-900 shadow-xs'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                item.priority === 'high'
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {item.priority === 'high' ? 'Nên ưu tiên' : 'Gợi ý thêm'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setPurchasedItemIds((prev) =>
                                  prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
                                )
                              }
                              className={`inline-flex min-h-[44px] items-center gap-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#111114] rounded px-1 ${
                                isDone ? 'text-emerald-700 dark:text-emerald-300' : 'text-ink/40 dark:text-stone-400 hover:text-ink dark:hover:text-stone-200'
                              }`}
                            >
                              <CheckCircle2 size={14} className={isDone ? 'fill-emerald-600 text-white dark:fill-emerald-500' : ''} />
                              <span>{isDone ? 'Đã có món này' : 'Đánh dấu đã mua'}</span>
                            </button>
                          </div>

                          <h4 className={`text-sm font-bold text-ink dark:text-stone-100 ${isDone ? 'line-through text-ink/50 dark:text-stone-500' : ''}`}>
                            {item.name}
                          </h4>
                          <p className="text-xs text-ink/60 dark:text-stone-400 mt-1 leading-relaxed">{item.reason}</p>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-black/[0.05] dark:border-white/10 flex items-center justify-between text-[11px]">
                          <span className="text-ink/40 dark:text-stone-400">Gợi ý màu:</span>
                          <span className="font-semibold text-ink/80 dark:text-stone-200">{item.colorRecommendation}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-black/[0.06] dark:border-white/10 px-4 py-3 sm:px-6 bg-[#faf9f6] dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/[0.1] dark:border-white/15 bg-white dark:bg-stone-800 px-5 py-1.5 text-xs font-semibold text-ink dark:text-stone-200 hover:bg-black/[0.04] dark:hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
