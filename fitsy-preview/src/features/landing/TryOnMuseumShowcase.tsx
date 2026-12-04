import { useState, useEffect, useCallback, useRef } from 'react'
import { Sparkles, Play, Pause, SlidersHorizontal, ChevronLeft, ChevronRight } from 'lucide-react'
import { useInView } from './useInView'
import { OutfitComposer } from './OutfitComposer'

export type CuratedLook = {
  id: string
  name: string
  shortName: string
  occasion: string
  material: string
  note: string
  image: string
  thumb: string
}

export const CURATED_LOOKS: CuratedLook[] = [
  {
    id: '01',
    name: 'Áo Khoác Cashmere Phối Nâu Ấm',
    shortName: 'Áo Khoác Cashmere',
    occasion: 'Dạo phố cuối tuần, gặp gỡ mùa lạnh',
    material: 'Len Cashmere cao cấp — Tông nâu ấm',
    note: 'Dáng suông thả nhẹ, dễ phối cùng áo len cổ lọ hoặc quần âu ống đứng.',
    image: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1000&q=85',
    thumb: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: '02',
    name: 'Blazer Đen Dáng Suông Hiện Đại',
    shortName: 'Blazer Đen Dáng Suông',
    occasion: 'Công sở hàng ngày, hội họp trang trọng',
    material: 'Vải Wool dệt mịn — Đen tuyền',
    note: 'Phom vai đệm nhẹ tạo dáng đứng chỉn chu, giữ nét thanh lịch tự nhiên.',
    image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=1000&q=85',
    thumb: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: '03',
    name: 'Áo Măng Tô Kèm Đai Thắt',
    shortName: 'Măng Tô Kèm Đai',
    occasion: 'Đi làm, dạo phố ngày trở gió',
    material: 'Lụa pha sợi tổng hợp cản gió — Xám khói',
    note: 'Đai thắt eo gọn gàng, vạt áo dài giữ ấm và tôn chiều cao người mặc.',
    image: 'https://images.unsplash.com/photo-1581044777550-4cfa60707c03?auto=format&fit=crop&w=1000&q=85',
    thumb: 'https://images.unsplash.com/photo-1581044777550-4cfa60707c03?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: '04',
    name: 'Đầm Lụa Dự Tiệc Dáng Suông',
    shortName: 'Đầm Lụa Dự Tiệc',
    occasion: 'Tiệc tối, sự kiện thân mật',
    material: 'Lụa Crepe mềm rủ — Trắng ngà',
    note: 'Đường cắt suông nhẹ nhàng lướt theo dáng người, tạo nét duyên dáng thoải mái.',
    image: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=1000&q=85',
    thumb: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: '05',
    name: 'Bộ Suit Phối Xanh Than Hiện Đại',
    shortName: 'Bộ Suit Công Sở',
    occasion: 'Gặp gỡ đối tác, sự kiện công việc',
    material: 'Vải Tweed pha len cao cấp — Xanh than',
    note: 'Cắt may vừa vặn, tạo cảm giác đĩnh đạc và tự tin trong mọi cuộc hẹn.',
    image: 'https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?auto=format&fit=crop&w=1000&q=85',
    thumb: 'https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?auto=format&fit=crop&w=400&q=80',
  },
]

export type TryOnMuseumShowcaseProps = {
  onTryNow?: () => void
}

export function TryOnMuseumShowcase({ onTryNow }: TryOnMuseumShowcaseProps = {}) {
  const [activeTab, setActiveTab] = useState<'interactive' | 'composer' | 'video'>('interactive')
  const [activeIndex, setActiveIndex] = useState(0)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const [progressKey, setProgressKey] = useState(0)

  const { ref: sectionRef, inView } = useInView<HTMLElement>({ threshold: 0.15, triggerOnce: false })
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isVideoPlaying, setIsVideoPlaying] = useState(true)

  const toggleVideoPlay = () => {
    if (!videoRef.current) return
    if (videoRef.current.paused) {
      void videoRef.current.play()
      setIsVideoPlaying(true)
    } else {
      videoRef.current.pause()
      setIsVideoPlaying(false)
    }
  }

  const currentLook = CURATED_LOOKS[activeIndex]

  const handleSelectLook = useCallback((idx: number) => {
    setActiveIndex(idx)
    setProgressKey((prev) => prev + 1)
    setIsTransitioning(true)
    setTimeout(() => {
      setIsTransitioning(false)
    }, 200)
  }, [])

  const handlePrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + CURATED_LOOKS.length) % CURATED_LOOKS.length)
    setProgressKey((prev) => prev + 1)
    setIsTransitioning(true)
    setTimeout(() => setIsTransitioning(false), 200)
  }, [])

  const handleNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % CURATED_LOOKS.length)
    setProgressKey((prev) => prev + 1)
    setIsTransitioning(true)
    setTimeout(() => setIsTransitioning(false), 200)
  }, [])

  // Auto-switch look every 4 seconds when in interactive mode
  useEffect(() => {
    if (activeTab !== 'interactive') return

    // Respect prefers-reduced-motion safely
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }

    // Pause when hovered, focused, out of view, or tab hidden
    if (isHovered || isFocused || !inView) return

    const interval = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      handleNext()
    }, 4000)

    return () => clearInterval(interval)
  }, [activeTab, isHovered, isFocused, inView, handleNext])

  // Keyboard arrow navigation (← / →) when interactive tab is active
  useEffect(() => {
    if (activeTab !== 'interactive') return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        handleNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        handlePrev()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeTab, handleNext, handlePrev])

  return (
    <section
      ref={sectionRef}
      id="try-on-demo"
      aria-label="Demo Trải Nghiệm Thử Đồ"
      className="relative overflow-hidden bg-[#111114] text-white py-16 sm:py-24 lg:py-28 rounded-3xl mx-2 sm:mx-4 lg:mx-8 my-10 sm:my-14 border border-white/10 shadow-2xl"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={() => setIsFocused(false)}
    >
      {/* Lưới chấm mờ rất nhẹ */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:24px_24px] opacity-60"
      />

      {/* Hai quầng aurora tím #6E4BF2 và hồng #FF5A6E trôi chậm phía sau */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-20 top-1/4 size-[480px] sm:size-[620px] rounded-full bg-[#6E4BF2]/20 blur-[120px] animate-aurora-1 motion-reduce:!animate-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 bottom-1/4 size-[440px] sm:size-[580px] rounded-full bg-[#FF5A6E]/18 blur-[120px] animate-aurora-2 motion-reduce:!animate-none"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-8 lg:px-12">
        {/* Section Header: Tiêu đề lớn, tối đa 8 từ */}
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end mb-10 sm:mb-14">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-[11px] font-semibold tracking-wider text-white uppercase backdrop-blur-md shadow-2xs">
              <Sparkles size={12} className="text-[#FF5A6E]" />
              <span>CÔNG NGHỆ THỬ ĐỒ AI THẾ HỆ MỚI</span>
            </div>

            {/* Tiêu đề lớn: 7 từ (<= 8 từ theo yêu cầu) */}
            <h2 className="mt-3.5 font-display text-[2rem] sm:text-[2.75rem] font-extrabold leading-[1.16] tracking-tight text-white">
              Thử đồ trực quan bằng ảnh AI
            </h2>

            <p className="mt-2 text-xs sm:text-sm text-white/70 font-light max-w-lg leading-relaxed">
              Trực quan hóa dáng người cùng chất liệu thực tế trước khi mặc mỗi ngày.
            </p>
          </div>

          {/* Ba tab dạng viên thuốc kính mờ, tab đang chọn là nút trắng chữ đen */}
          <div
            className="flex flex-wrap items-center gap-1.5 rounded-full border border-white/15 bg-white/10 p-1.5 backdrop-blur-xl shadow-lg self-start md:self-auto"
            aria-label="Chế độ trải nghiệm"
          >
            <button
              type="button"
              onClick={() => setActiveTab('interactive')}
              className={`flex items-center gap-1.5 sm:gap-2 rounded-full px-4 sm:px-5 py-2 text-xs font-bold tracking-wider uppercase transition-all duration-300 min-h-[44px] ${
                activeTab === 'interactive'
                  ? 'bg-white text-[#111114] shadow-md scale-[1.02]'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal size={13} className={activeTab === 'interactive' ? 'text-[#111114]' : 'text-[#6E4BF2]'} />
              <span>Thử đồ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('composer')}
              className={`flex items-center gap-1.5 sm:gap-2 rounded-full px-4 sm:px-5 py-2 text-xs font-bold tracking-wider uppercase transition-all duration-300 min-h-[44px] ${
                activeTab === 'composer'
                  ? 'bg-white text-[#111114] shadow-md scale-[1.02]'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
            >
              <Sparkles size={13} className={activeTab === 'composer' ? 'text-[#111114]' : 'text-[#FF5A6E]'} />
              <span>Phối thử</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`flex items-center gap-1.5 sm:gap-2 rounded-full px-4 sm:px-5 py-2 text-xs font-bold tracking-wider uppercase transition-all duration-300 min-h-[44px] ${
                activeTab === 'video'
                  ? 'bg-white text-[#111114] shadow-md scale-[1.02]'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
            >
              <Play size={13} className={activeTab === 'video' ? 'text-[#111114]' : 'text-[#6E4BF2]'} />
              <span>Video</span>
            </button>
          </div>
        </div>

        {/* ====================================================================
            TAB 1: THỬ ĐỒ (Nền tối, Ken Burns, viền tiến trình 4s, thumbnails tròn)
            ==================================================================== */}
        {activeTab === 'interactive' && (
          <div id="panel-interactive" role="tabpanel" aria-labelledby="tab-interactive" className="space-y-8 animate-in fade-in duration-300">
            {/* Centerpiece Try-on Card trên nền tối */}
            <div className="grid grid-cols-1 items-center gap-8 rounded-3xl border border-white/10 bg-white/5 p-5 sm:p-8 lg:p-10 backdrop-blur-md shadow-2xl lg:grid-cols-12 lg:gap-12">
              {/* Ảnh lớn bên trái */}
              <div className="lg:col-span-7">
                <div className="relative mx-auto max-w-md overflow-hidden rounded-2xl border border-white/15 bg-black/40 shadow-2xl">
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-stone-900">
                    <img
                      key={`look-img-${activeIndex}`}
                      src={currentLook.image}
                      alt={currentLook.name}
                      loading="lazy"
                      className={`h-full w-full object-cover object-top animate-ken-burns motion-reduce:!animate-none transition-opacity duration-300 ${
                        isTransitioning ? 'opacity-40 blur-xs' : 'opacity-100'
                      }`}
                    />

                    {/* AI Generated Badge (Hồng rất nhạt #FFF1F3) */}
                    <div className="absolute top-4 left-4 z-10 flex items-center gap-1.5 rounded-full bg-[#FFF1F3]/95 border border-[#FF5A6E]/30 px-3 py-1 shadow-md backdrop-blur-md">
                      <span className="size-1.5 rounded-full bg-[#FF5A6E]" />
                      <span className="text-[10px] font-bold text-[#111114] tracking-wide">
                        Tạo bởi AI
                      </span>
                    </div>

                    {/* Look counter badge */}
                    <div className="absolute top-4 right-4 z-10 flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-3 py-1 text-white shadow-md">
                      <span className="size-1.5 rounded-full bg-[#6E4BF2]" />
                      <span className="text-[10px] font-semibold tracking-wider">
                        Mẫu thử {currentLook.id} / 0{CURATED_LOOKS.length}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Thông tin bên phải: tên trang phục + dịp mặc + chất liệu ngắn */}
              <div className="flex flex-col justify-between lg:col-span-5">
                <div
                  className={`transition-all duration-300 ${
                    isTransitioning ? 'opacity-30 translate-y-1' : 'opacity-100 translate-y-0'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[10px] font-bold tracking-wider text-white uppercase backdrop-blur-md">
                    <span>Gợi ý phối đồ</span>
                  </div>

                  <h3 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl leading-snug">
                    {currentLook.name}
                  </h3>

                  <div className="my-5 h-px w-16 bg-gradient-to-r from-[#6E4BF2] to-[#FF5A6E]" />

                  <div className="space-y-4">
                    <div>
                      <p className="text-[10px] font-bold tracking-wider text-[#a38dfc] uppercase">
                        Dịp Mặc Phù Hợp
                      </p>
                      <p className="mt-1 text-[14px] font-medium text-white/90 leading-normal">
                        {currentLook.occasion}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] font-bold tracking-wider text-[#a38dfc] uppercase">
                        Chất Liệu Trang Phục
                      </p>
                      <p className="mt-1 text-[13px] font-light text-white/80 leading-normal">
                        {currentLook.material}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] font-bold tracking-wider text-[#a38dfc] uppercase">
                        Gợi Ý Mặc Đẹp
                      </p>
                      <p className="mt-1 text-[13px] font-light leading-relaxed text-white/70">
                        {currentLook.note}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Thumbnails TRÒN bên dưới với viền chạy sáng tiến trình 4 giây thay cho chấm */}
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold tracking-wider text-white/70 uppercase">
                    Danh Sách Mẫu Thử (5 Trang Phục)
                  </span>
                  <span className="hidden sm:inline-block rounded-md bg-white/10 border border-white/15 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-white/80 uppercase">
                    Phím ← / →
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Trang phục trước"
                    className="flex size-11 sm:size-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white shadow-md transition hover:bg-white hover:text-[#111114] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Trang phục tiếp theo"
                    className="flex size-11 sm:size-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white shadow-md transition hover:bg-white hover:text-[#111114] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              {/* Thumbnails tròn với viền chạy sáng tiến trình 4s quanh thumbnail đang chọn */}
              <div className="flex items-center justify-center gap-3 sm:gap-6 overflow-x-auto pb-2 scrollbar-none">
                {CURATED_LOOKS.map((look, idx) => {
                  const isActive = idx === activeIndex
                  return (
                    <button
                      key={look.id}
                      type="button"
                      onClick={() => handleSelectLook(idx)}
                      className="group relative flex flex-col items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded-full p-1 min-h-[44px] min-w-[44px]"
                      aria-label={`Chọn mẫu ${look.id} - ${look.shortName}`}
                    >
                      <div className="relative size-14 sm:size-16 rounded-full p-[2px] transition-transform duration-200 group-hover:scale-105">
                        {/* Viền tiến trình tròn 4 giây quanh thumbnail đang chọn */}
                        {isActive && (
                          <svg
                            key={`ring-${progressKey}`}
                            className="absolute inset-0 size-full -rotate-90 pointer-events-none z-10"
                            viewBox="0 0 44 44"
                          >
                            <circle
                              cx="22"
                              cy="22"
                              r="20"
                              fill="none"
                              stroke="url(#purplePinkGradient)"
                              strokeWidth="2.5"
                              strokeDasharray="125.6"
                              className="animate-progress-ring motion-reduce:!hidden"
                              style={{
                                strokeDashoffset: 125.6,
                                animation: 'progress-ring-spin 4s linear infinite',
                              }}
                            />
                            <defs>
                              <linearGradient id="purplePinkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#6E4BF2" />
                                <stop offset="100%" stopColor="#FF5A6E" />
                              </linearGradient>
                            </defs>
                          </svg>
                        )}

                        {/* Thumbnail tròn */}
                        <div
                          className={`size-full rounded-full overflow-hidden border-2 transition-all duration-300 ${
                            isActive
                              ? 'border-transparent shadow-lg scale-95'
                              : 'border-white/20 opacity-60 hover:opacity-100 hover:border-white/50'
                          }`}
                        >
                          <img
                            src={look.thumb}
                            alt={look.name}
                            loading="lazy"
                            className="size-full object-cover object-top"
                          />
                        </div>
                      </div>

                      <span
                        className={`mt-1.5 text-[10px] font-semibold transition-colors truncate max-w-[80px] text-center ${
                          isActive ? 'text-white' : 'text-white/40 group-hover:text-white/70'
                        }`}
                      >
                        {look.shortName}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* ====================================================================
            TAB 2: PHỐI THỬ (OutfitComposer trên nền tối)
            ==================================================================== */}
        {activeTab === 'composer' && (
          <div id="panel-composer" role="tabpanel" aria-labelledby="tab-composer" className="space-y-6 animate-in fade-in duration-300">
            <div className="text-center max-w-lg mx-auto">
              <span className="text-[11px] font-bold tracking-wider text-[#a38dfc] uppercase">
                Chọn từng món hoặc bấm Phối ngẫu nhiên
              </span>
              <p className="mt-1 text-xs text-white/70">
                Tự do kết hợp các trang phục trong tủ đồ để tạo bản phối phong cách của bạn.
              </p>
            </div>
            <OutfitComposer onTryNow={onTryNow} />
          </div>
        )}

        {/* ====================================================================
            TAB 3: VIDEO (Viền gradient tím-hồng mảnh, nút tròn kính mờ ở góc)
            ==================================================================== */}
        {activeTab === 'video' && (
          <div id="panel-video" role="tabpanel" aria-labelledby="tab-video" className="animate-in fade-in duration-300">
            <div
              role="button"
              tabIndex={0}
              onClick={toggleVideoPlay}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault()
                  toggleVideoPlay()
                }
              }}
              className="group relative mt-6 mx-auto max-w-4xl p-[1px] rounded-3xl bg-gradient-to-tr from-[#6E4BF2] via-[#FF5A6E] to-[#6E4BF2] shadow-2xl cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]"
              title={isVideoPlaying ? 'Bấm vào video để tạm dừng' : 'Bấm vào video để tiếp tục phát'}
              aria-label={isVideoPlaying ? 'Tạm dừng video' : 'Phát tiếp video'}
            >
              <div className="relative w-full overflow-hidden rounded-[23px] bg-black">
                <video
                  ref={videoRef}
                  src="/showcase/tryon-animation.mp4"
                  autoPlay
                  loop
                  muted
                  playsInline
                  onPlay={() => setIsVideoPlaying(true)}
                  onPause={() => setIsVideoPlaying(false)}
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-auto max-h-[640px] object-contain mx-auto block"
                >
                  Trình duyệt của bạn không hỗ trợ thẻ video.
                </video>

                {/* Nút phát/dừng tròn kính mờ ở góc */}
                <div className="absolute top-4 right-4 z-20 flex size-11 sm:size-12 items-center justify-center rounded-full bg-black/40 backdrop-blur-md border border-white/25 text-white shadow-lg transition-transform duration-200 group-hover:scale-110">
                  {isVideoPlaying ? <Pause size={18} /> : <Play size={18} className="translate-x-0.5" />}
                </div>

                {/* Lớp phủ giữa màn hình khi tạm dừng */}
                {!isVideoPlaying && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[2px] transition-all duration-300">
                    <div className="flex size-16 sm:size-20 items-center justify-center rounded-full bg-white/90 text-[#111114] shadow-2xl backdrop-blur-md transition-transform duration-200 group-hover:scale-110">
                      <Play size={26} className="translate-x-0.5 fill-[#111114]" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SVG animation keyframes */}
      <style>{`
        @keyframes progress-ring-spin {
          0% {
            stroke-dashoffset: 125.6;
          }
          100% {
            stroke-dashoffset: 0;
          }
        }
      `}</style>
    </section>
  )
}
