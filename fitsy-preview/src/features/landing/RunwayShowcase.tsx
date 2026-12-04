import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useAdaptiveLayout } from '../../shared/hooks/useAdaptiveLayout'
import type { LandingCopy, LandingLanguage } from './landing-copy'
import { runwayNames } from './runway-copy'

/**
 * Section "Sàn diễn" theo bố cục lookbook Odaline:
 * - Sidebar trái: danh sách món của cả bộ sưu tập, tự trượt tới các món của bộ đang chọn.
 * - Sân khấu: người mẫu xếp hàng chéo lùi về bên phải (xa hơn = nhỏ hơn, cao hơn, mờ hơn).
 *   Chuyển bộ: người đứng đầu phình to, trôi sang trái và tan đi; cả hàng tiến lên một bậc.
 * - Góc phải: tên bộ hiện từng chữ, "LOOK 0x" lăn số kiểu đồng hồ, thanh tiến độ tự chạy.
 *
 * Ảnh (đã tách nền, WebP trong suốt) nằm ở `public/showcase/runway/`: `look-XX.webp` là người mẫu,
 * `items/XX-<món>.webp` là ảnh sản phẩm từng món hiện ở sidebar.
 */

type RunwayItem = { name: string; src: string }
type RunwayLook = { title: string; image: string; items: RunwayItem[] }

const pad2 = (n: number) => String(n).padStart(2, '0')
const look = (n: number) => `/showcase/runway/look-${pad2(n)}.webp`
const items = (n: number, list: [slug: string, name: string][]): RunwayItem[] =>
  list.map(([slug, name]) => ({ name, src: `/showcase/runway/items/${pad2(n)}-${slug}.webp` }))

export const RUNWAY_LOOKS: RunwayLook[] = [
  {
    title: 'Sơ mi kẻ hồng',
    image: look(1),
    items: items(1, [['shirt', 'Sơ mi kẻ sọc hồng'], ['tie', 'Cà vạt sọc nâu kem'], ['joggers', 'Quần jogger kaki nâu'], ['sneakers', 'Giày vải cổ cao']]),
  },
  {
    title: 'Kaki & ren trắng',
    image: look(2),
    items: items(2, [['jacket', 'Áo khoác kaki viền caro'], ['skirt', 'Chân váy ren trắng'], ['cap', 'Mũ nồi dạ'], ['tie', 'Cà vạt họa tiết đỏ gạch'], ['scarf', 'Khăn lụa chấm bi'], ['bag', 'Túi da nâu'], ['boots', 'Bốt da lộn']]),
  },
  {
    title: 'Polo len kem',
    image: look(3),
    items: items(3, [['polo', 'Áo polo len dệt kim'], ['trousers', 'Quần âu xếp ly màu kem'], ['sneakers', 'Giày sneaker trắng']]),
  },
  {
    title: 'Cổ lọ nâu & quần ống loe',
    image: look(4),
    items: items(4, [['turtleneck', 'Áo len cổ lọ gân'], ['trousers', 'Quần âu cạp cao ống loe'], ['pumps', 'Giày mũi nhọn đen']]),
  },
  {
    title: 'Măng tô đen & quần âu',
    image: look(5),
    items: items(5, [['coat', 'Áo măng tô dạ đen'], ['sweater', 'Áo len vắt chéo'], ['trousers', 'Quần âu ống rộng'], ['belt', 'Thắt lưng da nâu'], ['bag', 'Túi đeo vai da nâu'], ['heels', 'Giày cao gót mũi nhọn']]),
  },
  {
    title: 'Hanbok đương đại',
    image: look(6),
    items: items(6, [['jeogori', 'Áo jeogori đen'], ['sash', 'Nơ thắt eo đen'], ['pants', 'Quần váy xếp ly kem'], ['shoes', 'Giày da buộc dây']]),
  },
  {
    title: 'Kimono hoa tím',
    image: look(7),
    items: items(7, [['kimono', 'Kimono họa tiết mẫu đơn'], ['robe', 'Áo lót trắng'], ['hakama', 'Quần váy trắng'], ['obi', 'Đai obi trắng'], ['sandals', 'Dép zori']]),
  },
  {
    title: 'Lệch vai & bốt nâu',
    image: look(8),
    items: items(8, [['shirt', 'Sơ mi trễ vai'], ['tie', 'Cà vạt nâu'], ['skirt', 'Chân váy chữ A nâu'], ['boots', 'Bốt da cao cổ']]),
  },
  {
    title: 'Henley & quần túi hộp',
    image: look(9),
    items: items(9, [['henley', 'Áo henley dài tay'], ['cargo', 'Quần túi hộp ống rộng'], ['shoes', 'Giày da buộc dây']]),
  },
  {
    title: 'Khuy đôi & jeans cong',
    image: look(10),
    items: items(10, [['jacket', 'Áo khoác hai hàng khuy'], ['top', 'Áo thun dài tay đen'], ['jeans', 'Quần jeans ống cong'], ['cap', 'Mũ beret'], ['bag', 'Túi xích']]),
  },
]

const AUTOPLAY_MS = 3400
const MOVE_MS = 1050
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'

/** Vị trí từng bậc trong hàng: tâm X (tỉ lệ bề ngang), đáy (tỉ lệ chiều cao), tỉ lệ thu nhỏ, độ mờ. */
const SLOTS = [
  { x: 0.27, bottom: 0.04, scale: 1, blur: 0, opacity: 1 },
  { x: 0.52, bottom: 0.1, scale: 0.7, blur: 0, opacity: 1 },
  { x: 0.65, bottom: 0.14, scale: 0.58, blur: 1.5, opacity: 0.92 },
  { x: 0.76, bottom: 0.17, scale: 0.5, blur: 3.5, opacity: 0.7 },
  { x: 0.85, bottom: 0.19, scale: 0.44, blur: 6, opacity: 0.5 },
  { x: 0.93, bottom: 0.21, scale: 0.4, blur: 8, opacity: 0.3 },
]
/** Bậc "rời sân khấu": to hơn, lệch trái và tan đi (không làm mờ). */
const EXIT = { x: 0.06, bottom: -0.02, scale: 1.22, blur: 0, opacity: 0 }

/** Một chữ số lăn dọc tới giá trị mới (cột 0-9 trượt trong khung cao 1em). */
function RollingDigit({ value, reduce }: { value: number; reduce: boolean }) {
  return (
    <span className="relative inline-block h-[1em] overflow-hidden align-top leading-none" aria-hidden="true">
      <span
        className="flex flex-col"
        style={{
          transform: `translateY(-${value}em)`,
          transition: reduce ? 'none' : `transform 700ms ${EASE}`,
        }}
      >
        {Array.from({ length: 10 }, (_, digit) => (
          <span key={digit} className="block h-[1em] leading-none">{digit}</span>
        ))}
      </span>
    </span>
  )
}

/** Tách theo chữ hiển thị (giữ dấu tiếng Việt dính với chữ cái), không theo code point. */
function splitGraphemes(text: string): string[] {
  const normalized = text.normalize('NFC')
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale: string, options: { granularity: 'grapheme' }) => { segment: (input: string) => Iterable<{ segment: string }> } }).Segmenter
  if (Segmenter) return Array.from(new Segmenter('vi', { granularity: 'grapheme' }).segment(normalized), (part) => part.segment)
  return Array.from(normalized)
}

/** Tên bộ hiện dần từng chữ (mờ → rõ, trồi nhẹ), chạy lại mỗi lần đổi bộ. */
function LetterReveal({ text, reduce }: { text: string; reduce: boolean }) {
  return (
    <span key={text} aria-label={text} className="inline-block">
      {splitGraphemes(text).map((char, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={reduce ? 'inline-block' : 'runway-letter inline-block'}
          style={{ animationDelay: `${180 + index * 38}ms` }}
        >
          {char === ' ' ? ' ' : char}
        </span>
      ))}
    </span>
  )
}

export function RunwayShowcase({ onTryNow, copy, language }: {
  onTryNow?: () => void
  copy: LandingCopy
  language: LandingLanguage
}) {
  const translated = language === 'vi' ? null : runwayNames[language]
  const looks = RUNWAY_LOOKS.map((look, index) => {
    const [title, names] = translated?.[index] ?? [look.title, []]
    return { ...look, title, items: look.items.map((item, position) => ({ ...item, name: names[position] ?? item.name })) }
  })
  const count = looks.length
  const { reducedMotion: reduce, finePointer } = useAdaptiveLayout()
  const [active, setActive] = useState(0)
  /** Bộ vừa rời sân khấu: đang chạy hiệu ứng "tan sang trái". */
  const [leaving, setLeaving] = useState<number | null>(null)
  /** Bộ đang tắt transition một nhịp để đặt vị trí khởi đầu (về cuối hàng hoặc từ EXIT đi vào). */
  const [snapping, setSnapping] = useState<number | null>(null)
  /** Bộ vừa được gọi lùi từ EXIT vào SLOTS[0]. */
  const [enteringFromExit, setEnteringFromExit] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [interacting, setInteracting] = useState(false)
  const [stage, setStage] = useState({ w: 0, h: 0 })
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [cursorPressed, setCursorPressed] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    activeRef.current = active
  }, [active])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => setStage({ w: el.clientWidth, h: el.clientHeight })
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), [])

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }

  const goTo = useCallback((targetIndex: number) => {
    const current = activeRef.current
    if (targetIndex === current) return
    clearTimers()
    activeRef.current = targetIndex
    setEnteringFromExit(null)
    setSnapping(null)
    setLeaving(reduce ? null : current)
    setActive(targetIndex)
    if (reduce) return

    timers.current.push(window.setTimeout(() => {
      setLeaving(null)
      setSnapping(current)
      timers.current.push(window.setTimeout(() => setSnapping(null), 50))
    }, MOVE_MS))
  }, [reduce])

  const next = useCallback(() => {
    goTo((activeRef.current + 1) % count)
  }, [count, goTo])

  const prev = useCallback(() => {
    const current = activeRef.current
    const target = (current - 1 + count) % count
    clearTimers()
    activeRef.current = target
    setLeaving(null)
    setSnapping(target)
    setEnteringFromExit(target)
    setActive(target)
    if (reduce) {
      setEnteringFromExit(null)
      setSnapping(null)
      return
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setSnapping(null)
        setEnteringFromExit(null)
      })
    })
  }, [count, reduce])

  // Tự chuyển bộ liên tục theo nhịp video mẫu (chỉ dừng khi rê vào nút Thử bộ này).
  useEffect(() => {
    if (paused || interacting || reduce) return
    const id = window.setTimeout(next, AUTOPLAY_MS)
    return () => window.clearTimeout(id)
  }, [active, paused, interacting, reduce, next])

  const baseH = stage.h * 0.9
  const baseW = baseH * 0.46

  // Sidebar: mỗi bộ chiếm một đoạn liên tiếp; trượt để món đầu của bộ đang chọn nằm trên cùng.
  const itemStarts = looks.reduce<number[]>((acc, look, index) => {
    acc.push(index === 0 ? 0 : acc[index - 1] + looks[index - 1].items.length)
    return acc
  }, [])
  const allItems = looks.flatMap((look, lookIndex) => look.items.map((entry) => ({ ...entry, lookIndex })))
  const current = looks[active]
  const lookNumber = active + 1

  const onStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!finePointer) return
    const rect = event.currentTarget.getBoundingClientRect()
    setCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top })
  }

  return (
    <section id="try-on-demo" className="flex min-h-[calc(100dvh-50px)] sm:min-h-[calc(100dvh-62px)] flex-col justify-center bg-transparent px-4 py-4 sm:px-6 sm:py-5">
      <div className="mx-auto w-full max-w-6xl overflow-hidden rounded-[1.25rem] border border-black/[0.06] bg-[#F7F5F1] text-[#1C1A17] shadow-[0_24px_64px_rgba(30,24,16,0.10)] sm:rounded-[1.5rem]">
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] px-4 text-sm font-semibold sm:px-6">
          <h2>{copy.runway}</h2>
          {!reduce && <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded px-2 text-xs"
            onClick={() => setPaused(value => !value)}
          >
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            {paused ? copy.play : copy.pause}
          </button>}
        </div>

        <div className="flex h-[420px] sm:h-[470px] lg:h-[520px]">
          {/* Sidebar món đồ */}
          <aside className="relative hidden w-[150px] shrink-0 overflow-hidden border-r border-black/[0.05] bg-[#FBFAF8] sm:block lg:w-[176px]" aria-label={`${copy.piecesIn} ${current.title}`}>
            <ul
              className="flex flex-col"
              style={{
                transform: `translateY(calc(-${itemStarts[active]} * var(--runway-item-h)))`,
                transition: reduce ? 'none' : `transform ${MOVE_MS}ms ${EASE}`,
                ['--runway-item-h' as string]: '168px',
              }}
            >
              {allItems.map((entry, index) => {
                const inLook = entry.lookIndex === active
                return (
                  <li
                    key={`${entry.lookIndex}-${index}`}
                    className="relative flex h-[168px] shrink-0 flex-col px-3 pb-2.5 pt-2 transition-all duration-700"
                    style={{
                      opacity: inLook ? 1 : 0.35,
                      transform: inLook ? 'scale(1)' : 'scale(0.95)',
                    }}
                    aria-hidden={!inLook}
                  >
                    <div className="mx-auto flex h-[112px] w-full items-center justify-center px-2 py-2">
                      <img src={entry.src} alt="" loading="lazy" draggable={false} className="max-h-full max-w-full object-contain drop-shadow-[0_6px_10px_rgba(40,30,20,0.12)]" />
                    </div>
                    <div className="mt-auto flex items-end justify-between gap-2">
                      <p className="min-w-0 text-xs font-medium leading-snug">{entry.name}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </aside>

          {/* Sân khấu */}
          <div
            ref={stageRef}
            role="group"
            aria-label={`${copy.runway} · ${current.title} · ${lookNumber}/${count}`}
            tabIndex={0}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              if (event.clientX - rect.left < rect.width * 0.18) {
                prev()
              } else {
                next()
              }
            }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return
              if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') { event.preventDefault(); next() }
              if (event.key === 'ArrowLeft') { event.preventDefault(); prev() }
            }}
            onFocus={() => setInteracting(true)}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false) }}
            onPointerDown={() => setCursorPressed(true)}
            onPointerUp={() => setCursorPressed(false)}
            onPointerLeave={() => { setCursor(null); setCursorPressed(false) }}
            onPointerMove={onStagePointerMove}
            className={`relative flex-1 select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/40 ${finePointer ? 'cursor-none' : 'cursor-pointer'}`}
            style={{ background: 'radial-gradient(120% 90% at 35% 80%, #F3EEE7 0%, #ECE6DD 55%, #E4DDD2 100%)' }}
          >
            {/* Sàn: vệt sáng mờ dưới chân hàng người mẫu */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-t from-[#E7E0D5] to-transparent" />

            {stage.w > 0 && looks.map((look, index) => {
              const slotIndex = index === leaving || index === enteringFromExit ? -1 : (index - active + count) % count
              const slot = slotIndex === -1 ? EXIT : SLOTS[Math.min(slotIndex, SLOTS.length - 1)]
              const hiddenBack = slotIndex >= SLOTS.length
              const x = stage.w * slot.x - baseW / 2
              const y = -stage.h * slot.bottom
              const animate = !reduce && snapping !== index
              return (
                <div
                  key={look.image}
                  aria-hidden={slotIndex !== 0}
                  className="pointer-events-none absolute bottom-0 left-0"
                  style={{
                    width: baseW,
                    height: baseH,
                    transformOrigin: '50% 100%',
                    transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${slot.scale})`,
                    filter: slot.blur ? `blur(${slot.blur}px)` : 'none',
                    opacity: hiddenBack ? 0 : slot.opacity,
                    zIndex: slotIndex === -1 ? 30 : 20 - slotIndex,
                    transition: animate
                      ? `transform ${MOVE_MS}ms ${EASE}, filter ${MOVE_MS}ms ${EASE}, opacity ${slotIndex === -1 ? MOVE_MS * 0.8 : MOVE_MS}ms ${EASE}`
                      : 'none',
                    willChange: 'transform, filter, opacity',
                  }}
                >
                  {/* Bóng đổ dưới chân */}
                  <div className="absolute -bottom-1 left-1/2 h-5 w-[55%] -translate-x-1/2 rounded-[50%] bg-[#5A4632]/25 blur-lg" />
                  <img
                    src={look.image}
                    alt={slotIndex === 0 ? look.title : ''}
                    draggable={false}
                    className="relative size-full object-contain object-bottom"
                  />
                </div>
              )
            })}

            {/* Chữ góc trên phải */}
            <div className="pointer-events-none absolute right-4 top-5 z-40 max-w-[230px] text-right sm:right-8 sm:top-8">
              <p className="text-[9px] uppercase tracking-[0.24em] text-black/45">{copy.collection}</p>
              <p className="mt-1.5 font-display text-[15px] font-light uppercase tracking-[0.32em] sm:text-[20px]">{copy.season}</p>
              <p className="mt-2 hidden text-left text-[10px] leading-relaxed text-black/55 sm:block">
                {copy.collectionDetail}
              </p>
            </div>

            {/* Chữ góc dưới phải */}
            <div className="pointer-events-none absolute bottom-5 right-4 z-40 text-right sm:bottom-8 sm:right-8">
              <p className="text-[17px] italic leading-none sm:text-[22px]" >
                <LetterReveal text={current.title} reduce={reduce} />
              </p>
              <p className="mt-2 flex items-start justify-end font-display text-[26px] font-light leading-none tracking-[0.3em] sm:text-[38px]" aria-hidden="true">
                <span>{copy.look}&nbsp;</span>
                <RollingDigit value={Math.floor(lookNumber / 10)} reduce={reduce} />
                <RollingDigit value={lookNumber % 10} reduce={reduce} />
              </p>
              <div className="pointer-events-auto mt-3 flex items-center justify-end gap-4">
                <button
                  type="button"
                  onClick={(event) => { event.stopPropagation(); onTryNow?.() }}
                  onPointerEnter={() => setInteracting(true)}
                  onPointerLeave={() => { if (!stageRef.current?.contains(document.activeElement)) setInteracting(false) }}
                  className="text-[9px] font-semibold uppercase tracking-[0.2em] underline underline-offset-4 hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black"
                >
                  {copy.tryLook}
                </button>
                {/* Thanh tiến độ phân đoạn giống video gốc */}
                <div className="flex items-center gap-1" role="tablist" aria-label={copy.chooseLook}>
                  {looks.map((entry, idx) => {
                    const isActive = idx === active
                    return (
                      <button
                        key={entry.image}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`${copy.look} ${idx + 1} · ${entry.title}`}
                        onClick={(event) => { event.stopPropagation(); goTo(idx) }}
                        className="group py-1.5 focus-visible:outline-none"
                      >
                        <span className={`relative block h-[2px] overflow-hidden rounded-full transition-all duration-500 ${isActive ? 'w-5 bg-black/20' : 'w-2 bg-black/15 group-hover:bg-black/35'}`}>
                          {isActive && (
                            <span
                              key={`${active}-${paused}`}
                              className="absolute inset-0 origin-left bg-[#1C1A17]"
                              style={{
                                transform: 'scaleX(0)',
                                animation: !reduce && !paused && !interacting ? `runway-progress ${AUTOPLAY_MS}ms linear forwards` : 'none',
                              }}
                            />
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Nút điều hướng cho cảm ứng / bàn phím (con trỏ chuột dùng vòng tròn theo chuột) */}
            {!finePointer && (
              <div className="absolute bottom-5 left-4 z-40 flex gap-2">
                <button type="button" aria-label={copy.previous} onClick={(event) => { event.stopPropagation(); prev() }} className="flex size-11 items-center justify-center rounded-full border border-black/20 bg-white/60 backdrop-blur">
                  <ChevronLeft size={15} />
                </button>
                <button type="button" aria-label={copy.next} onClick={(event) => { event.stopPropagation(); next() }} className="flex size-11 items-center justify-center rounded-full border border-black/20 bg-white/60 backdrop-blur">
                  <ChevronRight size={15} />
                </button>
              </div>
            )}

            {/* Con trỏ tuỳ biến: vòng tròn biến hình pill khi bấm / chuyển bộ */}
            {finePointer && cursor && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 top-0 z-50 flex items-center justify-center gap-0.5 rounded-full border border-black/60 text-black/70 transition-[width,height,background-color] duration-300 ${
                  cursorPressed || leaving !== null ? 'h-8 w-14 bg-white/25 backdrop-blur-[1px]' : 'size-9'
                }`}
                style={{
                  transform: `translate3d(${cursor.x - (cursorPressed || leaving !== null ? 28 : 18)}px, ${cursor.y - (cursorPressed || leaving !== null ? 16 : 18)}px, 0)`,
                }}
              >
                <ChevronLeft size={10} strokeWidth={2.5} />
                <ChevronRight size={10} strokeWidth={2.5} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
