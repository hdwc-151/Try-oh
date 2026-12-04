import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'

type ArcItem = { src: string; title: string; caption: string }

const ITEMS: ArcItem[] = [
  { src: '/showcase/turtleneck.webp', title: 'Áo cổ lọ', caption: 'Nền tảng của mọi bản phối mùa lạnh.' },
  { src: '/showcase/bomber.webp', title: 'Áo bomber', caption: 'Khoác ngoài gọn gàng, trẻ trung.' },
  { src: '/showcase/white-tee.webp', title: 'Áo thun trắng', caption: 'Đơn giản mà ăn với mọi thứ.' },
  { src: '/showcase/wide-pants.webp', title: 'Quần ống rộng', caption: 'Thoải mái, dáng đứng và hiện đại.' },
  { src: '/showcase/black-skirt.webp', title: 'Chân váy đen', caption: 'Từ đi làm tới đi chơi chỉ cần đổi áo.' },
  { src: '/showcase/cardigan.webp', title: 'Cardigan', caption: 'Lớp mỏng mềm cho ngày se lạnh.' },
  { src: '/showcase/chunky-sneakers.webp', title: 'Sneaker đế dày', caption: 'Điểm nhấn cuối cùng của cả bộ.' },
]

const STEP = 0.3 // rad giữa hai thẻ liền kề
const VISIBLE = 3 // số thẻ hiện mỗi bên thẻ đang chọn

/**
 * Carousel dạng vòng cung: thẻ đang chọn ở giữa, các thẻ còn lại xoay dần ra hai bên.
 * Kéo, bấm thẻ, bấm mũi tên hoặc phím ←/→ để đổi. Chỉ animate transform + opacity.
 */
export function ArcCarousel({ night = false }: { night?: boolean }) {
  const [active, setActive] = useState(2)
  const [width, setWidth] = useState(0)
  const stageRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number } | null>(null)
  const justDragged = useRef(false)

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => setWidth(el.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const go = useCallback((delta: number) => {
    setActive((current) => Math.min(ITEMS.length - 1, Math.max(0, current + delta)))
  }, [])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: event.clientX }
    justDragged.current = false
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    drag.current = null
    if (!start) return
    const dx = event.clientX - start.x
    if (Math.abs(dx) > 40) {
      // Cú kéo kết thúc bằng một sự kiện click; chặn nó để thẻ dưới tay không bị chọn nhầm.
      justDragged.current = true
      go(dx < 0 ? 1 : -1)
    }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1) }
    if (event.key === 'ArrowRight') { event.preventDefault(); go(1) }
  }

  const radius = Math.max(260, width * 0.62)
  const cardWidth = Math.min(210, Math.max(110, width * 0.26))
  const current = ITEMS[active]

  return (
    <section id="collection" className={`border-b bg-transparent py-14 sm:py-24 ${night ? 'border-white/[0.08]' : 'border-black/[0.06]'}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-8 lg:px-12">
        <div className="mx-auto mb-6 max-w-2xl text-center sm:mb-10">
          <p className={`text-[11px] font-semibold uppercase tracking-wider ${night ? 'text-[#D4A86A]' : 'text-[#8C6239]'}`}>Tủ đồ của bạn</p>
          <h2 className="mt-3 font-display text-2xl font-bold text-current sm:text-3xl">Mỗi món một vị trí</h2>
          <p className="mx-auto mt-2 max-w-sm text-xs opacity-65 sm:text-sm">Kéo hoặc bấm để xem từng món trong tủ đồ ảo.</p>
        </div>

        <div
          ref={stageRef}
          role="group"
          aria-roledescription="carousel"
          aria-label="Các món đồ trong tủ"
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { drag.current = null }}
          className="relative mx-auto h-[300px] w-full max-w-4xl cursor-grab touch-pan-y select-none overflow-hidden rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] active:cursor-grabbing sm:h-[380px]"
        >
          {ITEMS.map((item, index) => {
            const offset = index - active
            const hidden = Math.abs(offset) > VISIBLE
            const angle = offset * STEP
            const x = Math.sin(angle) * radius
            const y = (1 - Math.cos(angle)) * radius * 0.9
            const focus = offset === 0
            return (
              <button
                key={item.src}
                type="button"
                tabIndex={-1}
                aria-label={item.title}
                aria-current={focus ? 'true' : undefined}
                onClick={() => { if (!justDragged.current) setActive(index) }}
                className="absolute left-1/2 top-[8%] overflow-hidden rounded-2xl border border-black/[0.06] bg-gradient-to-br from-[#F5F2FF] to-white shadow-[0_18px_40px_rgba(20,26,60,0.14)] transition-[transform,opacity] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:!transition-none"
                style={{
                  width: cardWidth,
                  aspectRatio: '4 / 5',
                  opacity: hidden ? 0 : focus ? 1 : Math.max(0.35, 1 - Math.abs(offset) * 0.22),
                  pointerEvents: hidden ? 'none' : 'auto',
                  zIndex: 10 - Math.abs(offset),
                  transform: `translateX(calc(-50% + ${x.toFixed(1)}px)) translateY(${y.toFixed(1)}px) rotate(${angle.toFixed(3)}rad) scale(${focus ? 1.12 : 0.92})`,
                }}
              >
                <img src={item.src} alt="" draggable={false} loading="lazy" className="size-full object-contain p-3" />
              </button>
            )
          })}
        </div>

        <div className="mx-auto mt-2 flex max-w-md flex-col items-center text-center">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={active === 0}
              aria-label="Món trước"
              className="flex size-10 items-center justify-center rounded-full border border-current/20 text-current transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] active:scale-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]"
            >
              <ArrowLeft size={16} />
            </button>
            <h3 key={current.title} aria-live="polite" className="min-w-[10ch] font-display text-xl font-bold text-current sm:text-2xl motion-safe:animate-fade-in">
              {current.title}
            </h3>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={active === ITEMS.length - 1}
              aria-label="Món sau"
              className="flex size-10 items-center justify-center rounded-full border border-current/20 text-current transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] active:scale-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]"
            >
              <ArrowRight size={16} />
            </button>
          </div>
          <p className="mt-1.5 text-xs opacity-60 sm:text-sm">{current.caption}</p>
          <div className="mt-4 flex items-center gap-1.5" role="tablist" aria-label="Chọn món">
            {ITEMS.map((item, index) => (
              <button
                key={item.src}
                type="button"
                role="tab"
                aria-selected={index === active}
                aria-label={item.title}
                onClick={() => setActive(index)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  index === active
                    ? `w-5 ${night ? 'bg-[#D4A86A]' : 'bg-[#8C6239]'}`
                    : `w-1.5 ${night ? 'bg-white/25 hover:bg-white/45' : 'bg-black/20 hover:bg-black/40'}`
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
