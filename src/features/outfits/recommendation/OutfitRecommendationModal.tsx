import {
  ArrowRight,
  ChevronDown,
  Download,
  LoaderCircle,
  RefreshCw,
  Shirt,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { featureEnabled } from '../../../lib/features'
import { thumbnailProps } from '../../../services/image-url'
import { sendOutfitFeedback } from '../../../services/outfit-feedback-api'
import { fetchRecommendations, readCachedRecommendations, swapRecommendation, writeCachedRecommendations } from '../../../services/recommendation-api'
import { migrateLegacyStylePreferences } from '../../../services/style-profile-api'
import { saveWardrobeAnalysisConsent } from '../../../services/wardrobe-analysis-consent-api'
import { defaultVibe, localizeOutfitExplanation, outfitTitle, SCORE_TIER_LABELS, VIBE_OPTIONS, type Vibe } from '../../../shared/recommendation/vibes'
import { readWebWardrobeLanguage } from '../../../shared/wardrobe/ui-language'
import type { Garment } from '../../../types/fitting-room'
import type { OutfitSuggestion, SwapSlot } from '../../../types/recommendation-api'
import { downloadLookbookImage } from './lookbook-exporter'
import type { RecommendationWeatherInput, WeatherCondition } from './types'
import { fetchCurrentWeather, hasGeolocationPermission, readCachedWeather, writeCachedWeather } from './weather-service'
import { t as tx } from '../../../i18n'

type OutfitRecommendationModalProps = {
  open: boolean
  garments: Garment[]
  userId?: string
  onClose: () => void
  onApplyOutfit: (garmentIds: string[]) => void
  onAddGarment?: () => void
  /** Hiện thẳng trong trang (tab "Gợi ý" của Phòng thử) thay vì hộp thoại. */
  inline?: boolean
}


/** Bộ gợi ý từ máy chủ kèm tên ghép để hiển thị. */
type OutfitView = OutfitSuggestion & { title: string }

const toView = (outfit: OutfitSuggestion): OutfitView => ({
  ...outfit,
  title: outfitTitle(outfit.slots),
  // Máy chủ trả nhãn tiếng Việt (tính chất, cảm giác nhiệt độ); dịch ở đây như các câu khác.
  tags: outfit.tags.map((tag) => tx(tag)),
  explanation: localizeOutfitExplanation(outfit.explanation, readWebWardrobeLanguage()),
})

/** Nhãn mức điểm theo bộ luật: Xuất sắc / Tốt / Chấp nhận được (theo ngôn ngữ đang chọn), kèm điểm. */
const tierLabel = (rec: OutfitView) => `${SCORE_TIER_LABELS[readWebWardrobeLanguage()][rec.tier]} · ${rec.score}`

/** Id các món của một bộ gợi ý (để gửi tín hiệu hành vi và đổi món). */
const outfitGarmentIds = (rec: OutfitView) =>
  [rec.slots.onepiece, rec.slots.tops, rec.slots.outerwear, rec.slots.bottoms, rec.slots.shoes, ...rec.slots.accessories]
    .filter((garment): garment is Garment => Boolean(garment))
    .map((garment) => garment.id)

export function OutfitRecommendationModal({
  open,
  garments,
  userId,
  onClose,
  onApplyOutfit,
  onAddGarment,
  inline = false,
}: OutfitRecommendationModalProps) {
  // Trạng thái hoàn cảnh & thời tiết
  const [vibe, setVibe] = useState<Vibe>(() => defaultVibe(new Date()))
  const [cachedWeather] = useState(() => readCachedWeather())
  const [temperatureC, setTemperatureC] = useState<number>(cachedWeather?.temperatureC ?? 24)
  const [condition, setCondition] = useState<WeatherCondition>(cachedWeather?.condition ?? 'cloudy')
  const [isLoadingWeather, setIsLoadingWeather] = useState(false)
  const [weatherError, setWeatherError] = useState<string | null>(null)
  const [showMore, setShowMore] = useState(false)

  // Tủ đồ mẫu & Lookbook
  const [useSampleWardrobe, setUseSampleWardrobe] = useState(false)
  const [exportingOutfitId, setExportingOutfitId] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  const modalRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  // Điều khiển bàn phím: phím Escape đóng modal
  useEffect(() => {
    if (!open || inline) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, inline, onClose])

  // Focus khi mở modal
  useEffect(() => {
    if (open && !inline) {
      setTimeout(() => {
        closeBtnRef.current?.focus()
      }, 50)
    }
  }, [open, inline])

  // Khóa cuộn trang nền khi mở modal
  useEffect(() => {
    if (!open || inline) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open, inline])

  const resetFilters = () => {
    setVibe(defaultVibe(new Date()))
    setTemperatureC(24)
    setCondition('cloudy')
  }

  // Sở thích onboarding cũ (chỉ nằm trên máy) được đẩy lên máy chủ một lần.
  useEffect(() => {
    if (open && userId) void migrateLegacyStylePreferences(userId).catch(() => undefined)
  }, [open, userId])

  const weatherInput: RecommendationWeatherInput = useMemo(() => ({ temperatureC, condition }), [temperatureC, condition])

  const topsCount = garments.filter((g) => g && g.category === 'tops').length
  const bottomsCount = garments.filter((g) => g && g.category === 'bottoms').length
  const onepieceCount = garments.filter((g) => g && g.category === 'onepiece').length
  // Đồ một mảnh tự là một bộ, không cần cặp áo + quần. Tủ đồ mẫu luôn đủ.
  const hasEnoughGarments = useSampleWardrobe || (topsCount > 0 && bottomsCount > 0) || onepieceCount > 0

  // Gợi ý do máy chủ chấm theo bộ luật; mất mạng thì hiện kết quả gần nhất đã lưu.
  const [outfitList, setOutfitList] = useState<OutfitView[]>([])
  const [isLoadingOutfits, setIsLoadingOutfits] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [missingShoes, setMissingShoes] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  // null = máy chủ báo người dùng chưa chọn; undefined = chưa biết hoặc kết quả tủ đồ mẫu (không hỏi).
  const [analysisConsent, setAnalysisConsent] = useState<boolean | null | undefined>(undefined)
  const [savingConsent, setSavingConsent] = useState(false)
  const [consentError, setConsentError] = useState<string | null>(null)

  const answerConsent = async (consent: boolean) => {
    setSavingConsent(true)
    setConsentError(null)
    try {
      setAnalysisConsent(await saveWardrobeAnalysisConsent(consent))
      // Tải lại gợi ý để phân tích áp dụng ngay.
      setReloadKey((key) => key + 1)
    } catch (error) {
      setConsentError(error instanceof Error ? error.message : tx('Không lưu được lựa chọn phân tích tủ đồ.'))
    } finally {
      setSavingConsent(false)
    }
  }

  useEffect(() => {
    if (!open || !hasEnoughGarments) return
    let cancelled = false
    const timer = setTimeout(() => {
      setIsLoadingOutfits(true)
      const request = {
        vibe,
        weather: weatherInput,
        limit: 6,
        sample: useSampleWardrobe,
      }
      fetchRecommendations(request)
        .then((result) => {
          // Phản hồi của yêu cầu cũ (đã đổi tính chất/thời tiết) bị bỏ, kể cả không ghi vào bản lưu.
          if (cancelled) return
          setOutfitList(result.outfits.map(toView))
          setMissingShoes(result.missingShoes)
          setAnalysisConsent(request.sample ? undefined : result.analysisConsent)
          setLoadError(null)
          if (userId) writeCachedRecommendations(userId, request, result)
        })
        .catch((error: unknown) => {
          if (cancelled) return
          // Chỉ hiện lại bản lưu của đúng tài khoản và đúng tính chất; không có thì không giữ bộ của lựa chọn trước.
          const cached = userId ? readCachedRecommendations(userId, request) : null
          setOutfitList(cached ? cached.outfits.map(toView) : [])
          setMissingShoes(cached?.missingShoes ?? false)
          setLoadError(error instanceof Error ? error.message : tx('Không tải được gợi ý mới.'))
        })
        .finally(() => {
          if (!cancelled) setIsLoadingOutfits(false)
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, hasEnoughGarments, vibe, weatherInput, useSampleWardrobe, reloadKey, userId])

  // Lấy thời tiết thực tế từ Open-Meteo
  const handleDetectWeather = async () => {
    setIsLoadingWeather(true)
    setWeatherError(null)

    const applyWeather = (data: Awaited<ReturnType<typeof fetchCurrentWeather>>) => {
      if (data.isFallback) {
        setWeatherError(tx('Không lấy được thời tiết thực tế.'))
      } else {
        setTemperatureC(data.temperatureC)
        setCondition(data.condition)
        writeCachedWeather(data)
      }
      setIsLoadingWeather(false)
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void fetchCurrentWeather(pos.coords.latitude, pos.coords.longitude).then(applyWeather)
          },
          () => {
            void fetchCurrentWeather().then(applyWeather)
          },
          { timeout: 6000 }
        )
      } else {
        applyWeather(await fetchCurrentWeather())
      }
    } catch {
      setIsLoadingWeather(false)
      setWeatherError(tx('Không thể lấy thời tiết tự động.'))
    }
  }

  // Chỉ tự lấy khi đã có quyền vị trí, để không bật hộp hỏi quyền lúc vừa mở gợi ý.
  const detectWeatherRef = useRef(handleDetectWeather)
  detectWeatherRef.current = handleDetectWeather
  useEffect(() => {
    if (!open || cachedWeather) return
    let active = true
    void hasGeolocationPermission().then((granted) => {
      if (active && granted) void detectWeatherRef.current()
    })
    return () => { active = false }
  }, [open, cachedWeather])

  // Đổi món tại chỗ (Swap slot): máy chủ tìm món cùng loại hợp nhất, giữ nguyên các món còn lại.
  const handleSwapSlot = async (rec: OutfitView, slotCategory: SwapSlot) => {
    try {
      const updated = await swapRecommendation({ vibe, weather: weatherInput, slot: slotCategory, garmentIds: outfitGarmentIds(rec), sample: useSampleWardrobe })
      if (!updated) return
      const removed = rec.slots[slotCategory]
      if (removed && !useSampleWardrobe) sendOutfitFeedback('swapped', outfitGarmentIds(rec), removed.id)
      // Thay đúng thẻ vừa đổi (so theo đối tượng): bộ mới có thể trùng tổ hợp với một thẻ khác.
      setOutfitList((prev) => prev.map((item) => (item === rec ? toView(updated) : item)))
    } catch {
      setExportError(tx('Không đổi được món lúc này.'))
    }
  }

  // Xuất ảnh Lookbook
  const handleDownloadLookbook = async (rec: OutfitView) => {
    try {
      setExportError(null)
      setExportingOutfitId(rec.id)
      await downloadLookbookImage(rec)
    } catch {
      setExportError(tx('Không thể xuất thẻ Lookbook lúc này.'))
    } finally {
      setExportingOutfitId(null)
    }
  }

  // Áp dụng outfit vào phòng thử đồ
  const handleApply = (rec: OutfitView) => {
    const ids: string[] = []
    if (rec.slots.onepiece) ids.push(rec.slots.onepiece.id)
    if (rec.slots.tops) ids.push(rec.slots.tops.id)
    if (rec.slots.outerwear) ids.push(rec.slots.outerwear.id)
    if (rec.slots.bottoms) ids.push(rec.slots.bottoms.id)
    if (rec.slots.shoes) ids.push(rec.slots.shoes.id)
    rec.slots.accessories.forEach((a) => ids.push(a.id))
    if (!useSampleWardrobe) sendOutfitFeedback('applied', ids)
    onApplyOutfit(ids)
    onClose()
  }

  if (!open) return null

  const body = (
        <div className={'flex-1 overflow-y-auto space-y-4 sm:space-y-5 ' + (inline ? 'min-h-0 p-4' : 'px-4 py-4 sm:px-6 sm:py-5')}>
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
                aria-label={tx('Ẩn lỗi')}
              >
                ✕
              </button>
            </div>
          )}

          <div className="space-y-4">
              {/* Xin phép phân tích tủ đồ (chỉ khi máy chủ báo chưa chọn, không áp dụng cho tủ đồ mẫu) */}
              {!useSampleWardrobe && analysisConsent === null && (
                <div className="rounded-2xl border border-black/[0.08] bg-[#faf9f6] p-4 dark:border-white/10 dark:bg-stone-950">
                  <h3 className="text-sm font-bold text-ink dark:text-stone-100">{tx('Cho phép Fitsy phân tích tủ đồ?')}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink/65 dark:text-stone-300">
                    {tx('Ảnh món đồ được gửi cho AI để nhận diện kiểu dáng, màu và độ ấm. Fitsy học gu của bạn từ những bộ bạn áp dụng, bỏ qua hoặc đổi món. Bạn có thể đổi lựa chọn này trong Cài đặt bất cứ lúc nào.')}
                  </p>
                  {consentError && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{consentError}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void answerConsent(true)}
                      disabled={savingConsent}
                      className="inline-flex min-h-[44px] items-center rounded-full bg-[#111114] px-5 py-2 text-xs font-bold text-white transition hover:bg-black disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] dark:bg-white dark:text-black dark:hover:bg-stone-200 dark:focus-visible:ring-white"
                    >{tx('Cho phép')}</button>
                    <button
                      type="button"
                      onClick={() => void answerConsent(false)}
                      disabled={savingConsent}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-black/15 bg-white px-5 py-2 text-xs font-semibold text-ink transition hover:bg-black/[0.04] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] dark:border-white/15 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                    >{tx('Không, cảm ơn')}</button>
                  </div>
                </div>
              )}

              {/* Thời tiết và tính chất trên một hàng */}
              <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label={tx('Bộ lọc nhanh')}>
                {/* Weather chip */}
                <button
                  type="button"
                  onClick={handleDetectWeather}
                  disabled={isLoadingWeather}
                  className="inline-flex min-h-[44px] lg:min-h-9 items-center gap-1.5 shrink-0 rounded-full border border-black/10 dark:border-white/10 bg-white dark:bg-stone-800 px-3 py-1.5 text-xs font-medium text-ink dark:text-stone-200 hover:border-black/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
                  title={tx('Cập nhật thời tiết')}
                  aria-label={tx('Thời tiết {0} độ C, bấm để cập nhật', temperatureC)}
                >
                  {isLoadingWeather ? <LoaderCircle size={12} className="animate-spin" /> : <span>{condition === 'rainy' ? '🌧️' : '☀️'}</span>}
                  <span>{temperatureC}°C</span>
                </button>

                {/* Tính chất bộ đồ */}
                {VIBE_OPTIONS.map((occ) => {
                  const isSelected = vibe === occ.id

                  return (
                    <button
                      key={occ.id}
                      type="button"
                      onClick={() => setVibe(occ.id)}
                      className={`inline-flex min-h-[44px] lg:min-h-9 items-center gap-1.5 shrink-0 rounded-full px-3 py-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                        isSelected
                          ? 'bg-[#111114] dark:bg-white text-white dark:text-black font-bold'
                          : 'border border-black/10 dark:border-white/10 bg-white dark:bg-stone-800 text-ink/70 dark:text-stone-300 hover:border-black/20'
                      }`}
                      aria-pressed={isSelected}
                    >
                      <span>{occ.label[readWebWardrobeLanguage()]}</span>
                    </button>
                  )
                })}
              </div>

              {weatherError && (
                <p role="status" className="text-xs text-amber-800 dark:text-amber-300">{weatherError}</p>
              )}

              {/* Banner tủ đồ mẫu nếu đang bật */}
              {useSampleWardrobe && (
                <div className="flex items-center justify-between rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-700/50 px-3.5 py-2 text-xs">
                  <span className="text-amber-900 dark:text-amber-200">{tx('Đang dùng')}{' '}<strong>{tx('Tủ đồ mẫu')}</strong>. {tx('Chỉ để xem cách phối, thêm đồ vào tủ để mặc thử.')}</span>
                  <button
                    type="button"
                    onClick={() => setUseSampleWardrobe(false)}
                    className="text-xs font-semibold text-amber-950 dark:text-amber-300 underline hover:no-underline ml-2"
                  >{tx('Về tủ của bạn')}</button>
                </div>
              )}

              {loadError && hasEnoughGarments && (
                <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <span>{tx('Không tải được gợi ý mới.')}</span>
                  <button
                    type="button"
                    onClick={() => setReloadKey((key) => key + 1)}
                    className="inline-flex min-h-[44px] items-center gap-1 font-semibold underline hover:no-underline"
                  >
                    <RefreshCw size={12} />{' '}{tx('Thử lại')}</button>
                </div>
              )}

              {missingShoes && hasEnoughGarments && outfitList.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-black/[0.08] bg-[#faf9f6] px-3.5 py-2 text-xs text-ink/70 dark:border-white/10 dark:bg-stone-950 dark:text-stone-300">
                  <span>{tx('Thêm giày để hoàn thiện bộ đồ.')}</span>
                  {onAddGarment && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        onAddGarment()
                      }}
                      className="inline-flex min-h-[44px] items-center font-semibold text-ink underline hover:no-underline dark:text-stone-100"
                    >{tx('Thêm giày')}</button>
                  )}
                </div>
              )}

              {/* Danh sách outfit kết quả */}
              {!hasEnoughGarments ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 dark:border-white/15 p-6 sm:p-10 text-center bg-[#faf9f6] dark:bg-stone-950">
                  <Shirt size={28} className="text-ink/50 mb-2" />
                  <h3 className="text-sm font-bold text-ink dark:text-stone-100">
                    {garments.length === 0 ? tx('Tủ đồ đang trống') : tx('Cần thêm áo hoặc quần')}
                  </h3>
                  <p className="mt-1 text-xs text-ink/65 dark:text-stone-400">{tx('Thêm đồ để hệ thống tự ghép outfit.')}</p>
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
                        <span>{tx('+ Thêm món đồ')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setUseSampleWardrobe(true)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-black/[0.04] transition focus-visible:outline-none dark:border-white/15 dark:bg-stone-850 dark:text-stone-200 dark:hover:bg-stone-800"
                    >
                      <span>{tx('Thử bằng tủ đồ mẫu')}</span>
                    </button>
                  </div>
                </div>
              ) : outfitList.length === 0 && isLoadingOutfits ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.08] p-6 text-xs text-ink/70" role="status">
                  <LoaderCircle size={14} className="animate-spin" />
                  <span>{tx('Đang tìm bộ phù hợp…')}</span>
                </div>
              ) : outfitList.length === 0 ? (
                <div className="rounded-2xl border border-black/[0.08] p-6 text-center text-xs text-ink/70 space-y-2">
                  <p>{tx('Không tìm thấy outfit phù hợp.')}</p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-1.5 text-xs font-semibold text-ink hover:bg-black/[0.03] transition focus-visible:outline-none dark:border-white/15 dark:bg-stone-850 dark:text-stone-200"
                  >
                    <span>{tx('Đặt lại bộ lọc')}</span>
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
                          <span className="rounded-md bg-[#111114] dark:bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-white dark:text-stone-900 uppercase tracking-wider">{tx('Gợi ý tốt nhất')}</span>
                          {outfitList[0].tags.slice(0, 2).map((t) => (
                            <span
                              key={t}
                              className="rounded-md bg-black/[0.05] dark:bg-white/10 px-2 py-0.5 text-[11px] font-medium text-ink/70 dark:text-stone-300"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-700/50">
                          {tierLabel(outfitList[0])}
                        </span>
                      </div>

                      {/* Garment Images Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                        {/* Đồ một mảnh: thay cả áo lẫn quần */}
                        {outfitList[0].slots.onepiece && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[11px] font-semibold text-ink/65 uppercase">{tx('Đồ một mảnh')}</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'onepiece')}
                                className="text-ink/65 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title={tx('Đổi đồ một mảnh khác')}
                                aria-label={tx('Đổi áo khác')}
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
                            <span className="mt-1 truncate w-full text-xs font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.onepiece.name}>
                              {outfitList[0].slots.onepiece.name}
                            </span>
                          </div>
                        )}

                        {/* Tops */}
                        {outfitList[0].slots.tops && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[11px] font-semibold text-ink/65 uppercase">{tx('Áo')}</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'tops')}
                                className="text-ink/65 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title={tx('Đổi áo khác')}
                                aria-label={tx('Đổi áo khác')}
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
                            <span className="mt-1 truncate w-full text-xs font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.tops.name}>
                              {outfitList[0].slots.tops.name}
                            </span>
                          </div>
                        )}

                        {/* Outerwear */}
                        {outfitList[0].slots.outerwear && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[11px] font-semibold text-ink/65 uppercase">{tx('Khoác')}</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'outerwear')}
                                className="text-ink/65 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title={tx('Đổi áo khoác khác')}
                                aria-label={tx('Đổi áo khoác khác')}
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
                            <span className="mt-1 truncate w-full text-xs font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.outerwear.name}>
                              {outfitList[0].slots.outerwear.name}
                            </span>
                          </div>
                        )}

                        {/* Bottoms */}
                        {outfitList[0].slots.bottoms && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[11px] font-semibold text-ink/65 uppercase">{tx('Quần/Váy')}</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'bottoms')}
                                className="text-ink/65 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title={tx('Đổi quần/váy khác')}
                                aria-label={tx('Đổi quần/váy khác')}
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
                            <span className="mt-1 truncate w-full text-xs font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.bottoms.name}>
                              {outfitList[0].slots.bottoms.name}
                            </span>
                          </div>
                        )}

                        {/* Shoes */}
                        {outfitList[0].slots.shoes && (
                          <div className="group relative flex flex-col items-center rounded-xl border border-black/[0.08] dark:border-white/10 bg-[#fbfbfa] dark:bg-stone-950/80 p-2 text-center">
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[11px] font-semibold text-ink/65 uppercase">{tx('Giày')}</span>
                              <button
                                type="button"
                                onClick={() => handleSwapSlot(outfitList[0], 'shoes')}
                                className="text-ink/65 hover:text-ink transition p-1.5 sm:p-0.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center focus-visible:outline-none -mr-1 -mt-1"
                                title={tx('Đổi giày khác')}
                                aria-label={tx('Đổi giày khác')}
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
                            <span className="mt-1 truncate w-full text-xs font-medium text-ink/80 dark:text-stone-200" title={outfitList[0].slots.shoes.name}>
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
                      <div className="flex items-center gap-3 pt-3 empty:hidden border-t border-black/[0.06] dark:border-white/10">
                        {featureEnabled('lookbook') && <button
                          type="button"
                          onClick={() => void handleDownloadLookbook(outfitList[0])}
                          disabled={exportingOutfitId === outfitList[0].id}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 dark:border-white/15 bg-white dark:bg-stone-800 px-4 py-2 text-xs font-semibold text-ink/70 dark:text-stone-200 hover:text-ink transition focus-visible:outline-none"
                        >
                          {exportingOutfitId === outfitList[0].id ? <LoaderCircle size={13} className="animate-spin" /> : <Download size={13} />}
                          <span>{tx('Lưu ảnh')}</span>
                        </button>}

                        {/* Món tủ mẫu không có trong tủ người dùng nên Phòng thử không chọn được: chỉ để xem cách phối. */}
                        {!useSampleWardrobe && <button
                          type="button"
                          onClick={() => handleApply(outfitList[0])}
                          className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#111114] px-6 py-2.5 text-xs font-bold text-white transition hover:bg-black active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] shadow-sm dark:bg-white dark:text-black dark:hover:bg-stone-200 dark:focus-visible:ring-white"
                        >
                          <span>{tx('Thử ngay')}</span>
                          <ArrowRight size={14} />
                        </button>}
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
                            <span>{tx('Xem thêm (')}{outfitList.length - 1}{' '}{tx('gợi ý)')}</span>
                            <ChevronDown size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3 pt-2">
                          <div className="flex items-center justify-between border-t border-black/[0.06] pt-3">
                            <span className="text-xs font-bold text-ink/70 dark:text-stone-400">{tx('Gợi ý khác (')}{outfitList.length - 1})
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowMore(false)}
                              className="inline-flex min-h-[44px] items-center text-xs font-semibold text-ink/65 hover:text-ink dark:text-stone-400 dark:hover:text-stone-200 focus-visible:outline-none"
                            >{tx('Thu gọn ↑')}</button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {outfitList.slice(1).map((rec, recIndex) => (
                              <div
                                key={`${rec.id}-${recIndex}`}
                                className="rounded-xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-stone-900 p-3 flex flex-col justify-between"
                              >
                                <div>
                                  <div className="flex items-center justify-end gap-1 mb-2">
                                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                                      {tierLabel(rec)}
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

                                {!useSampleWardrobe && (
                                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.04]">
                                    <button
                                      type="button"
                                      onClick={() => handleApply(rec)}
                                      className="inline-flex min-h-[44px] items-center rounded-full border border-black/15 bg-white dark:bg-stone-800 px-3.5 py-1 text-xs font-bold text-ink dark:text-stone-200 hover:bg-black/[0.03] transition focus-visible:outline-none"
                                    >{tx('Thử bộ này')}</button>
                                  </div>
                                )}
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
        </div>
  )

  if (inline) return body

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
            <div>
              <h2 id="recommendation-modal-title" className="text-base font-bold tracking-tight text-ink dark:text-stone-100 sm:text-xl">{tx('Gợi ý phối đồ')}</h2>
              <p className="text-xs text-ink/65 dark:text-stone-400">{tx('Gợi ý trang phục từ tủ đồ.')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full p-2 text-ink/65 dark:text-stone-400 transition hover:bg-black/[0.05] dark:hover:bg-white/10 hover:text-ink dark:hover:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
              aria-label={tx('Đóng')}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {body}

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-black/[0.06] dark:border-white/10 px-4 py-3 sm:px-6 bg-[#faf9f6] dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/[0.1] dark:border-white/15 bg-white dark:bg-stone-800 px-5 py-1.5 text-xs font-semibold text-ink dark:text-stone-200 hover:bg-black/[0.04] dark:hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114]"
          >{tx('Đóng')}</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
