import type { LandingCopy } from './landing-copy'
import { useAdaptiveLayout } from '../../shared/hooks/useAdaptiveLayout'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Bookmark, Camera, ChevronLeft, ChevronRight, CloudSun, Heart, Layers, MoveHorizontal, Palette, Shirt } from 'lucide-react'

type GalleryCard = {
  id: string
  icon: typeof Camera
  gradient: string
}

const CARDS: GalleryCard[] = [
  {
    id: '01',
    icon: Camera,
    gradient: 'linear-gradient(170deg, #9B93E8 0%, #5248B8 52%, #1C1742 100%)',
  },
  {
    id: '02',
    icon: CloudSun,
    gradient: 'linear-gradient(170deg, #B5E0CE 0%, #4E8F7B 54%, #132923 100%)',
  },
  {
    id: '03',
    icon: Palette,
    gradient: 'linear-gradient(170deg, #E3A78E 0%, #B35638 54%, #3B170D 100%)',
  },
  {
    id: '04',
    icon: Shirt,
    gradient: 'linear-gradient(170deg, #D5DAE2 0%, #7F8794 54%, #202329 100%)',
  },
  {
    id: '05',
    icon: Layers,
    gradient: 'linear-gradient(170deg, #E8CE82 0%, #B88B2B 54%, #382707 100%)',
  },
  {
    id: '06',
    icon: Heart,
    gradient: 'linear-gradient(170deg, #AFC8E8 0%, #4F78B0 54%, #15243B 100%)',
  },
  {
    id: '07',
    icon: Bookmark,
    gradient: 'linear-gradient(170deg, #DFBC8E 0%, #9E633A 54%, #331B0E 100%)',
  },
]

const TOTAL = CARDS.length

/** Khoảng cách vòng tròn có dấu trong [-TOTAL/2, TOTAL/2] để lặp vô tận mượt mà. */
function wrappedDelta(index: number, offset: number): number {
  let d = (((index - offset) % TOTAL) + TOTAL) % TOTAL
  if (d > TOTAL / 2) d -= TOTAL
  return d
}

export function FeatureDeck({ night = false, copy }: { night?: boolean; copy: LandingCopy }) {
  const { compact, reducedMotion } = useAdaptiveLayout()
  const cards = CARDS.map((card, index) => ({ ...card, ...copy.cards[index] }))
  // offset là vị trí liên tục (float) đang ở tâm vòng cung
  const [offset, setOffset] = useState(3)
  const [dragging, setDragging] = useState(false)
  const [activeIndex, setActiveIndex] = useState(3)

  const offsetRef = useRef(3)
  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number; lastX: number; lastT: number; vel: number }>({
    active: false,
    startX: 0,
    startOffset: 3,
    lastX: 0,
    lastT: 0,
    vel: 0,
  })
  const rafRef = useRef<number>(0)

  const syncActive = (val: number) => {
    const idx = ((Math.round(val) % TOTAL) + TOTAL) % TOTAL
    setActiveIndex(idx)
  }

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    cancelAnimationFrame(rafRef.current)
    e.currentTarget.setPointerCapture(e.pointerId)
    const now = performance.now()
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startOffset: offsetRef.current,
      lastX: e.clientX,
      lastT: now,
      vel: 0,
    }
    setDragging(true)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    const dx = e.clientX - dragRef.current.startX
    const nextOffset = dragRef.current.startOffset - dx / 210
    const now = performance.now()
    const dt = Math.max(8, now - dragRef.current.lastT)
    const step = -(e.clientX - dragRef.current.lastX) / 210
    dragRef.current.vel = step / dt
    dragRef.current.lastX = e.clientX
    dragRef.current.lastT = now

    offsetRef.current = nextOffset
    setOffset(nextOffset)
    syncActive(nextOffset)
  }

  const animateTo = (target: number) => {
    cancelAnimationFrame(rafRef.current)
    if (reducedMotion) {
      offsetRef.current = target
      setOffset(target)
      syncActive(target)
      return
    }
    const step = () => {
      const diff = target - offsetRef.current
      if (Math.abs(diff) < 0.003) {
        offsetRef.current = target
        setOffset(target)
        syncActive(target)
        return
      }
      offsetRef.current += diff * 0.14
      setOffset(offsetRef.current)
      syncActive(offsetRef.current)
      rafRef.current = requestAnimationFrame(step)
    }
    rafRef.current = requestAnimationFrame(step)
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    dragRef.current.active = false
    setDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    // Quán tính nhẹ rồi bắt về thẻ gần nhất
    const projected = offsetRef.current + dragRef.current.vel * 220
    animateTo(Math.round(projected))
  }

  const moveBy = (delta: number) => {
    animateTo(Math.round(offsetRef.current) + delta)
  }

  const current = cards[activeIndex]

  return (
    <section
      id="how-it-works"
      aria-label={copy.features}
      className={`relative z-10 flex min-h-[calc(100dvh-50px)] sm:min-h-[calc(100dvh-62px)] flex-col justify-center overflow-hidden bg-transparent py-8 sm:py-10 transition-colors duration-700 ${
        night ? 'text-[#F3ECE3]' : 'text-[#241F1B]'
      }`}
    >
      {/* Header tinh gọn trực tiếp trên nền trang */}
      <div className="mx-auto flex w-full max-w-6xl flex-col justify-between gap-3 px-4 sm:flex-row sm:items-end sm:px-6">
        <div>
          <h2 className="mt-1.5 font-display text-xl font-bold tracking-tight sm:text-2xl">
            {copy.featureTitle}
          </h2>
        </div>
        <p className={`text-xs font-light max-w-sm sm:text-right ${night ? 'text-[#F3ECE3]/70' : 'text-[#241F1B]/65'}`}>
          {current.desc}
        </p>
      </div>

      {/* Sân khấu vòng cung 3D kéo ngang trên nền trong suốt */}
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={copy.carousel}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); moveBy(-1) }
          if (e.key === 'ArrowRight') { e.preventDefault(); moveBy(1) }
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative mt-6 flex h-[320px] sm:h-[380px] w-full items-center justify-center overflow-hidden select-none touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4A86A] ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ perspective: '1200px', perspectiveOrigin: '50% 50%' }}
      >
        {cards.map((card, index) => {
          const d = wrappedDelta(index, offset)
          const abs = Math.abs(d)
          const hidden = abs > 4.5
          const Icon = card.icon

          const tx = d * (compact ? 156 : 195)
          const tz = -70 + Math.pow(abs, 1.55) * 24
          const ry = -d * 12
          const scale = 0.94 + Math.min(abs, 3.5) * 0.035
          const opacity = hidden ? 0 : Math.max(0.35, 1 - Math.max(0, abs - 3.0) * 0.65)
          const zIndex = Math.round(10 + abs * 5)

          return (
            <div
              key={card.id}
              onClick={() => {
                if (!dragging && Math.abs(d) > 0.25) {
                  animateTo(offsetRef.current + d)
                }
              }}
              className="group absolute flex h-[240px] w-[166px] sm:h-[285px] sm:w-[196px] flex-col justify-between overflow-hidden rounded-2xl p-4 shadow-[0_18px_38px_rgba(24,18,12,0.20)] ring-1 ring-black/10"
              style={{
                background: card.gradient,
                transform: `translate3d(${tx.toFixed(1)}px, 0, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
                opacity,
                zIndex,
                pointerEvents: hidden ? 'none' : 'auto',
                willChange: reducedMotion ? undefined : 'transform, opacity',
              }}
            >
              <div className="flex items-center justify-between text-white/75">
                <span className="text-[11px] font-medium text-white/90">
                  {card.tag}
                </span>
              </div>

              <div className="my-auto flex flex-col items-center text-center px-1">
                <div className="mb-3.5 flex size-12 sm:size-14 items-center justify-center rounded-2xl border border-white/20 bg-white/15 text-white shadow-inner backdrop-blur-xs transition-transform duration-300 group-hover:scale-105">
                  <Icon size={24} strokeWidth={1.75} />
                </div>
                <h3 aria-current={card.id === current.id || undefined} className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
                  {card.title}
                </h3>
                <p className="mt-2 text-[11px] sm:text-xs font-light leading-relaxed text-white/85 line-clamp-3">
                  {card.desc}
                </p>
              </div>

              <div className="h-2" aria-hidden="true" />
            </div>
          )
        })}

        {/* Nhãn gợi ý kéo góc dưới trái */}
        <div
          className={`pointer-events-none absolute bottom-3 left-5 z-40 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-medium backdrop-blur-md sm:bottom-4 sm:left-8 ${
            night
              ? 'border-white/15 bg-white/15 text-white/90'
              : 'border-black/10 bg-[#241F1B]/80 text-[#FAF8F4]'
          }`}
        >
          <MoveHorizontal size={13} className="text-[#D4A86A]" />
          <span>{copy.swipe}</span>
        </div>
      </div>
      <div className="mx-auto mt-2 flex gap-3">
        <button type="button" aria-label={copy.previousFeature} onClick={() => moveBy(-1)} className="grid size-11 place-items-center rounded-full border [border-color:var(--fitsy-line)]"><ChevronLeft size={18} /></button>
        <button type="button" aria-label={copy.nextFeature} onClick={() => moveBy(1)} className="grid size-11 place-items-center rounded-full border [border-color:var(--fitsy-line)]"><ChevronRight size={18} /></button>
      </div>
    </section>
  )
}
