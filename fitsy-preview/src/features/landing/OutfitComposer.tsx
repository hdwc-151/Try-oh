import { useState, useEffect, useRef } from 'react'
import { Shuffle, Check, Sparkles } from 'lucide-react'

export type GarmentCategory = 'tops' | 'bottoms' | 'shoes'

export type GarmentItem = {
  id: string
  name: string
  image: string
  category: GarmentCategory
}

export const COMPOSER_TOPS: GarmentItem[] = [
  { id: 'plaid-shirt', name: 'Sơ mi caro', image: '/showcase/plaid-shirt.webp', category: 'tops' },
  { id: 'black-croptop', name: 'Croptop đen', image: '/showcase/black-croptop.webp', category: 'tops' },
  { id: 'white-tee', name: 'Áo thun trắng', image: '/showcase/white-tee.webp', category: 'tops' },
  { id: 'turtleneck', name: 'Áo cổ lọ', image: '/showcase/turtleneck.webp', category: 'tops' },
  { id: 'cardigan', name: 'Cardigan', image: '/showcase/cardigan.webp', category: 'tops' },
  { id: 'bomber', name: 'Áo bomber', image: '/showcase/bomber.webp', category: 'tops' },
]

export const COMPOSER_BOTTOMS: GarmentItem[] = [
  { id: 'black-skirt', name: 'Chân váy đen', image: '/showcase/black-skirt.webp', category: 'bottoms' },
  { id: 'white-shorts', name: 'Quần short trắng', image: '/showcase/white-shorts.webp', category: 'bottoms' },
  { id: 'wide-pants', name: 'Quần ống rộng', image: '/showcase/wide-pants.webp', category: 'bottoms' },
]

export const COMPOSER_SHOES: GarmentItem[] = [
  { id: 'sneakers', name: 'Sneaker', image: '/showcase/sneakers.webp', category: 'shoes' },
  { id: 'chunky-sneakers', name: 'Sneaker đế dày', image: '/showcase/chunky-sneakers.webp', category: 'shoes' },
  { id: 'loafers', name: 'Giày lười', image: '/showcase/loafers.webp', category: 'shoes' },
]

export type ComposerOccasionPreset = {
  id: string
  label: string
  icon: string
  topId: string
  bottomId: string
  shoeId: string
  reason: string
  bgGradient: string
}

export const COMPOSER_OCCASIONS: ComposerOccasionPreset[] = [
  {
    id: 'work',
    label: 'Đi làm',
    icon: '💼',
    topId: 'cardigan',
    bottomId: 'wide-pants',
    shoeId: 'loafers',
    reason: 'Gọn gàng, dễ di chuyển và thanh lịch nơi công sở.',
    bgGradient: 'from-[#1e1b4b]/80 via-[#2e1065]/50 to-[#0f172a]/90',
  },
  {
    id: 'outing',
    label: 'Đi chơi',
    icon: '☀️',
    topId: 'white-tee',
    bottomId: 'white-shorts',
    shoeId: 'sneakers',
    reason: 'Trẻ trung, thoáng mát cho ngày năng động.',
    bgGradient: 'from-[#0f172a]/90 via-[#1e293b]/60 to-[#0369a1]/30',
  },
  {
    id: 'casual',
    label: 'Dạo phố',
    icon: '☕',
    topId: 'bomber',
    bottomId: 'wide-pants',
    shoeId: 'chunky-sneakers',
    reason: 'Cá tính, phóng khoáng khi dạo phố cuối tuần.',
    bgGradient: 'from-[#3b0764]/70 via-[#18181b]/90 to-[#27272a]/90',
  },
  {
    id: 'party',
    label: 'Dự tiệc',
    icon: '✨',
    topId: 'black-croptop',
    bottomId: 'black-skirt',
    shoeId: 'loafers',
    reason: 'Nổi bật, quyến rũ và cuốn hút trong ánh đèn tiệc.',
    bgGradient: 'from-[#4c0519]/70 via-[#18181b]/90 to-[#1e1b4b]/60',
  },
]

export type OutfitComposerProps = {
  onTryNow?: () => void
}

function checkReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface StageSlotProps {
  item: GarmentItem
  label: string
  slotIndex: number
  shuffleKey: number
  changedSlotKey: string
}

function StageSlot({ item, label, slotIndex, shuffleKey, changedSlotKey }: StageSlotProps) {
  const [displayItem, setDisplayItem] = useState(item)
  const [prevItem, setPrevItem] = useState<GarmentItem | null>(null)
  const [showSparkle, setShowSparkle] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (item.id === displayItem.id) return

    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }

    if (checkReducedMotion()) {
      setDisplayItem(item)
      setPrevItem(null)
      return
    }

    setPrevItem(displayItem)
    setDisplayItem(item)
    setShowSparkle(true)

    const sparkleTimer = setTimeout(() => {
      setShowSparkle(false)
    }, 600)

    timerRef.current = setTimeout(() => {
      setPrevItem(null)
      timerRef.current = null
    }, 220)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      clearTimeout(sparkleTimer)
    }
  }, [item, displayItem])

  return (
    <div
      key={`slot-${slotIndex}-${shuffleKey}`}
      className={`group relative flex-1 w-full min-w-0 h-[140px] sm:h-[160px] md:h-auto md:max-h-[145px] lg:max-h-[155px] bg-white rounded-2xl p-2.5 flex items-center justify-center overflow-hidden border border-white/20 shadow-md select-none animate-float-gentle motion-reduce:!animate-none ${
        shuffleKey > 0 ? 'animate-outfit-shuffle' : ''
      }`}
      style={{
        animationDelay: `${slotIndex * 120}ms`,
      }}
    >
      {/* Category tag */}
      <span className="pointer-events-none absolute top-1.5 left-2.5 z-10 text-[9px] font-bold text-ink/50 uppercase tracking-wider select-none">
        {label}
      </span>

      {/* Sparkle effect when item changes */}
      {showSparkle && (
        <span
          key={`sparkle-${displayItem.id}-${changedSlotKey}`}
          className="absolute top-2 right-2.5 z-20 pointer-events-none text-amber-500 animate-sparkle-pop motion-reduce:!hidden"
        >
          <Sparkles size={16} />
        </span>
      )}

      {/* Exiting previous image */}
      {prevItem && (
        <div
          key={`prev-${prevItem.id}`}
          className="absolute inset-0 flex items-center justify-center p-2 pointer-events-none animate-outfit-out"
        >
          <img
            src={prevItem.image}
            alt=""
            loading="lazy"
            className="max-h-full max-w-full object-contain filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.12)]"
          />
        </div>
      )}

      {/* Entering current image */}
      <div
        key={`curr-${displayItem.id}`}
        className={`flex h-full w-full items-center justify-center p-2 ${
          prevItem ? 'animate-outfit-in' : ''
        }`}
      >
        <img
          src={displayItem.image}
          alt={displayItem.name}
          loading="lazy"
          className="max-h-full max-w-full object-contain filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.12)]"
        />
      </div>
    </div>
  )
}

export function OutfitComposer({ onTryNow }: OutfitComposerProps) {
  // Default values keep existing tests passing
  const [selectedTop, setSelectedTop] = useState<GarmentItem>(COMPOSER_TOPS[0])
  const [selectedBottom, setSelectedBottom] = useState<GarmentItem>(COMPOSER_BOTTOMS[1])
  const [selectedShoe, setSelectedShoe] = useState<GarmentItem>(COMPOSER_SHOES[0])
  const [isAiGenerated, setIsAiGenerated] = useState(false)
  const [shuffleKey, setShuffleKey] = useState(0)

  // New Occasion Features: Occasion preset, purple sweep, typewriter reason, stage gradient
  const [selectedOccasionId, setSelectedOccasionId] = useState<string | null>(null)
  const [activeReason, setActiveReason] = useState<string>('')
  const [displayedReason, setDisplayedReason] = useState<string>('')
  const [sweepKey, setSweepKey] = useState(0)
  const [changedSlotKey, setChangedSlotKey] = useState('')

  // Typewriter effect for reason text
  useEffect(() => {
    if (!activeReason) {
      setDisplayedReason('')
      return
    }

    if (checkReducedMotion()) {
      setDisplayedReason(activeReason)
      return
    }

    let charIdx = 0
    setDisplayedReason('')
    const interval = setInterval(() => {
      charIdx++
      setDisplayedReason(activeReason.slice(0, charIdx))
      if (charIdx >= activeReason.length) {
        clearInterval(interval)
      }
    }, 20)

    return () => clearInterval(interval)
  }, [activeReason])

  const handleSelectTop = (item: GarmentItem) => {
    setSelectedTop(item)
    setIsAiGenerated(false)
    setSelectedOccasionId(null)
    setChangedSlotKey(`top-${Date.now()}`)
  }

  const handleSelectBottom = (item: GarmentItem) => {
    setSelectedBottom(item)
    setIsAiGenerated(false)
    setSelectedOccasionId(null)
    setChangedSlotKey(`bottom-${Date.now()}`)
  }

  const handleSelectShoe = (item: GarmentItem) => {
    setSelectedShoe(item)
    setIsAiGenerated(false)
    setSelectedOccasionId(null)
    setChangedSlotKey(`shoe-${Date.now()}`)
  }

  const handleSelectOccasionPreset = (preset: ComposerOccasionPreset) => {
    const top = COMPOSER_TOPS.find((t) => t.id === preset.topId) || COMPOSER_TOPS[0]
    const bottom = COMPOSER_BOTTOMS.find((b) => b.id === preset.bottomId) || COMPOSER_BOTTOMS[0]
    const shoe = COMPOSER_SHOES.find((s) => s.id === preset.shoeId) || COMPOSER_SHOES[0]

    setSelectedOccasionId(preset.id)
    setSelectedTop(top)
    setSelectedBottom(bottom)
    setSelectedShoe(shoe)
    setIsAiGenerated(true)
    setActiveReason(preset.reason)
    setSweepKey((prev) => prev + 1)
    setShuffleKey((prev) => prev + 1)
    setChangedSlotKey(`preset-${preset.id}-${Date.now()}`)
  }

  const handleRandomize = () => {
    const availableTops = COMPOSER_TOPS.filter((t) => t.id !== selectedTop.id)
    const availableBottoms = COMPOSER_BOTTOMS.filter((b) => b.id !== selectedBottom.id)
    const availableShoes = COMPOSER_SHOES.filter((s) => s.id !== selectedShoe.id)

    const nextTop = availableTops[Math.floor(Math.random() * availableTops.length)]
    const nextBottom = availableBottoms[Math.floor(Math.random() * availableBottoms.length)]
    const nextShoe = availableShoes[Math.floor(Math.random() * availableShoes.length)]

    setSelectedTop(nextTop)
    setSelectedBottom(nextBottom)
    setSelectedShoe(nextShoe)
    setIsAiGenerated(true)
    setSelectedOccasionId(null)
    setActiveReason('Bản phối ngẫu nhiên ngẫu hứng tạo nét riêng cho bạn.')
    setSweepKey((prev) => prev + 1)
    setShuffleKey((prev) => prev + 1)
    setChangedSlotKey(`random-${Date.now()}`)
  }

  const activeOccasionPreset = COMPOSER_OCCASIONS.find((o) => o.id === selectedOccasionId)
  const stageGradientClass = activeOccasionPreset
    ? activeOccasionPreset.bgGradient
    : 'from-[#1e1b4b]/60 via-[#18181b]/90 to-[#27272a]/80'

  const outfitDescription = `${selectedTop.name} + ${selectedBottom.name} + ${selectedShoe.name}`

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5">
      {/* Screen reader live region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {`Bản phối hiện tại: ${selectedTop.name}, ${selectedBottom.name}, ${selectedShoe.name}`}
      </div>

      {/* HÀNG CHIP DỊP: Đi làm, Đi chơi, Dạo phố, Dự tiệc */}
      <div
        className="flex items-center justify-center gap-2 sm:gap-3 overflow-x-auto pb-1 scrollbar-none"
        role="group"
        aria-label="Chọn bộ theo dịp"
      >
        <span className="text-[11px] font-semibold text-white/50 uppercase tracking-wider shrink-0 mr-1 hidden sm:inline">
          Gợi ý dịp:
        </span>
        {COMPOSER_OCCASIONS.map((occ) => {
          const isSelected = selectedOccasionId === occ.id
          return (
            <button
              key={occ.id}
              type="button"
              onClick={() => handleSelectOccasionPreset(occ)}
              aria-pressed={isSelected}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] shrink-0 ${
                isSelected
                  ? 'bg-white text-[#111114] shadow-md font-bold scale-[1.03]'
                  : 'bg-white/10 text-white/80 hover:bg-white/20 hover:text-white border border-white/10'
              }`}
            >
              <span>{occ.icon}</span>
              <span>{occ.label}</span>
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-stretch">
        {/* ====================================================================
            LEFT COLUMN: SÂN KHẤU (Stage nền gradient đổi nhẹ theo dịp)
            ==================================================================== */}
        <div
          className={`relative flex flex-col justify-between rounded-3xl border border-white/15 bg-gradient-to-b ${stageGradientClass} p-4 sm:p-6 lg:p-7 overflow-hidden max-h-[360px] md:max-h-none shadow-xl transition-all duration-500`}
        >
          {/* Vệt quét tím chạy qua sân khấu khi đổi dịp / ngẫu nhiên */}
          <div
            key={`stage-sweep-${sweepKey}`}
            className="pointer-events-none absolute inset-0 z-30 bg-gradient-to-r from-transparent via-[#6E4BF2]/40 to-transparent -translate-x-full animate-stage-sweep motion-reduce:!hidden"
          />

          {/* AI-Generated Badge */}
          {isAiGenerated && (
            <div className="absolute top-3.5 left-3.5 z-20 flex items-center gap-1.5 rounded-full bg-[#FFF1F3] border border-[#FF5A6E]/30 px-3 py-1 shadow-2xs">
              <span className="size-1.5 rounded-full bg-[#FF5A6E] motion-safe:animate-pulse" />
              <span className="text-[10px] sm:text-[11px] font-bold text-[#FF5A6E] tracking-wide">
                Tạo bởi AI
              </span>
            </div>
          )}

          {/* Dòng chữ gõ dần ngắn giải thích lý do */}
          {displayedReason && (
            <div className="relative z-20 mb-2 mt-6 sm:mt-8 min-h-[22px] text-center">
              <p className="text-xs sm:text-[13px] text-white/90 italic font-medium drop-shadow-xs">
                &ldquo;{displayedReason}&rdquo;
                <span className="inline-block w-1 h-3 ml-0.5 bg-amber-400 animate-pulse motion-reduce:!hidden" />
              </p>
            </div>
          )}

          {/* Three Garment Slots */}
          <div className="flex flex-row md:flex-col gap-2.5 sm:gap-3.5 flex-1 justify-center items-center md:items-stretch my-1 sm:my-2 relative z-10">
            <StageSlot
              item={selectedTop}
              label="Áo"
              slotIndex={0}
              shuffleKey={shuffleKey}
              changedSlotKey={changedSlotKey}
            />
            <StageSlot
              item={selectedBottom}
              label="Quần / Váy"
              slotIndex={1}
              shuffleKey={shuffleKey}
              changedSlotKey={changedSlotKey}
            />
            <StageSlot
              item={selectedShoe}
              label="Giày"
              slotIndex={2}
              shuffleKey={shuffleKey}
              changedSlotKey={changedSlotKey}
            />
          </div>

          {/* Outfit Name Label */}
          <div className="mt-2 sm:mt-3 pt-2.5 sm:pt-3 border-t border-white/10 text-center relative z-10">
            <p className="text-xs sm:text-sm font-semibold text-white/90 line-clamp-1">
              {outfitDescription}
            </p>
          </div>
        </div>

        {/* ====================================================================
            RIGHT COLUMN: TỦ ĐỒ (Wardrobe trên nền tối với thẻ trắng dễ nhìn)
            ==================================================================== */}
        <div className="flex flex-col justify-between rounded-3xl border border-white/10 bg-white/5 backdrop-blur-md p-4 sm:p-6 lg:p-7 shadow-lg">
          <div className="space-y-4 sm:space-y-5">
            {/* Row 1: Áo (Tops) */}
            <div>
              <span className="block text-[11px] font-bold tracking-wider text-white/70 uppercase mb-2">
                Áo
              </span>
              <div
                role="group"
                aria-label="Áo"
                className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto scrollbar-none snap-x snap-mandatory py-1 px-0.5"
              >
                {COMPOSER_TOPS.map((item) => {
                  const isSelected = item.id === selectedTop.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTop(item)}
                      aria-pressed={isSelected}
                      aria-label={item.name}
                      className={`group relative size-[74px] sm:size-[80px] shrink-0 snap-start rounded-2xl flex items-center justify-center p-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px] min-w-[44px] ${
                        isSelected
                          ? 'border-2 border-white bg-white shadow-md scale-105'
                          : 'border border-white/20 bg-white/90 hover:bg-white hover:border-white/50'
                      }`}
                    >
                      <img
                        src={item.image}
                        alt=""
                        loading="lazy"
                        className="max-h-full max-w-full object-contain filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition-transform duration-200 group-hover:scale-105"
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-[#111114] text-white shadow-2xs">
                          <Check size={10} strokeWidth={3} className="text-white" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Row 2: Quần và váy (Bottoms) */}
            <div>
              <span className="block text-[11px] font-bold tracking-wider text-white/70 uppercase mb-2">
                Quần và váy
              </span>
              <div
                role="group"
                aria-label="Quần và váy"
                className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto scrollbar-none snap-x snap-mandatory py-1 px-0.5"
              >
                {COMPOSER_BOTTOMS.map((item) => {
                  const isSelected = item.id === selectedBottom.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectBottom(item)}
                      aria-pressed={isSelected}
                      aria-label={item.name}
                      className={`group relative size-[74px] sm:size-[80px] shrink-0 snap-start rounded-2xl flex items-center justify-center p-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px] min-w-[44px] ${
                        isSelected
                          ? 'border-2 border-white bg-white shadow-md scale-105'
                          : 'border border-white/20 bg-white/90 hover:bg-white hover:border-white/50'
                      }`}
                    >
                      <img
                        src={item.image}
                        alt=""
                        loading="lazy"
                        className="max-h-full max-w-full object-contain filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition-transform duration-200 group-hover:scale-105"
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-[#111114] text-white shadow-2xs">
                          <Check size={10} strokeWidth={3} className="text-white" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Row 3: Giày (Shoes) */}
            <div>
              <span className="block text-[11px] font-bold tracking-wider text-white/70 uppercase mb-2">
                Giày
              </span>
              <div
                role="group"
                aria-label="Giày"
                className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto scrollbar-none snap-x snap-mandatory py-1 px-0.5"
              >
                {COMPOSER_SHOES.map((item) => {
                  const isSelected = item.id === selectedShoe.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectShoe(item)}
                      aria-pressed={isSelected}
                      aria-label={item.name}
                      className={`group relative size-[74px] sm:size-[80px] shrink-0 snap-start rounded-2xl flex items-center justify-center p-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px] min-w-[44px] ${
                        isSelected
                          ? 'border-2 border-white bg-white shadow-md scale-105'
                          : 'border border-white/20 bg-white/90 hover:bg-white hover:border-white/50'
                      }`}
                    >
                      <img
                        src={item.image}
                        alt=""
                        loading="lazy"
                        className="max-h-full max-w-full object-contain filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition-transform duration-200 group-hover:scale-105"
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-[#111114] text-white shadow-2xs">
                          <Check size={10} strokeWidth={3} className="text-white" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Action Buttons: "Phối ngẫu nhiên" & "Thử ngay" */}
          <div className="mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRandomize}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-bold text-[#111114] uppercase tracking-wider transition hover:bg-stone-200 hover:shadow-[0_4px_16px_rgba(255,255,255,0.2)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
            >
              <Shuffle size={14} className="text-[#111114]" />
              <span>Phối ngẫu nhiên</span>
            </button>
            {onTryNow && (
              <button
                type="button"
                onClick={onTryNow}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/30 bg-white/10 px-5 py-3 text-xs font-bold text-white uppercase tracking-wider transition hover:bg-white/20 hover:border-white/60 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] min-h-[44px]"
              >
                <span>Thử ngay</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
