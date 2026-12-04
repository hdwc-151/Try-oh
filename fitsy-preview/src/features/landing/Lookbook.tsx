import { useState, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, Moon, Plus, Sun } from 'lucide-react'

type Garment = { src: string; name: string }
type Look = { title: string; note: string; items: [Garment, Garment, Garment] }
type Mode = 'day' | 'night'

const g = (file: string, name: string): Garment => ({ src: `/showcase/${file}.webp`, name })

const LOOKS: Record<Mode, Look[]> = {
  day: [
    { title: 'Cardigan nhẹ', note: 'Lớp mỏng mềm, hợp văn phòng se lạnh.', items: [g('cardigan', 'Cardigan'), g('wide-pants', 'Quần ống rộng'), g('loafers', 'Giày loafer')] },
    { title: 'Cuối tuần', note: 'Thoải mái, gọn nhẹ cho ngày nắng.', items: [g('white-tee', 'Áo thun trắng'), g('white-shorts', 'Quần short trắng'), g('sneakers', 'Sneaker')] },
    { title: 'Đi làm', note: 'Kẻ sọc nhã nhặn, phom đứng.', items: [g('plaid-shirt', 'Sơ mi kẻ'), g('wide-pants', 'Quần ống rộng'), g('loafers', 'Giày loafer')] },
  ],
  night: [
    { title: 'Phố đêm', note: 'Tông đen cá tính, đế dày làm điểm nhấn.', items: [g('black-croptop', 'Áo croptop đen'), g('wide-pants', 'Quần ống rộng'), g('chunky-sneakers', 'Sneaker đế dày')] },
    { title: 'Khoác bomber', note: 'Ba lớp gọn gàng cho gió đêm.', items: [g('bomber', 'Áo bomber'), g('turtleneck', 'Áo cổ lọ'), g('black-skirt', 'Chân váy đen')] },
    { title: 'Tối giản', note: 'Đen trơn, chỉ cần đúng phom.', items: [g('turtleneck', 'Áo cổ lọ'), g('black-skirt', 'Chân váy đen'), g('loafers', 'Giày loafer')] },
  ],
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Công tắc ngày/đêm: núm trượt, rèm kéo xuống phủ lòng công tắc khi sang chế độ tối.
 * Chỉ dùng transform + opacity + clip nên mượt; giảm chuyển động thì đổi ngay.
 */
function BlindsToggle({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const night = mode === 'night'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={night}
      aria-label={night ? 'Đang xem bộ buổi tối, chạm để chuyển sang ban ngày' : 'Đang xem bộ ban ngày, chạm để chuyển sang buổi tối'}
      onClick={() => onChange(night ? 'day' : 'night')}
      className={`relative h-12 w-[104px] shrink-0 overflow-hidden rounded-full border shadow-[inset_0_2px_6px_rgba(0,0,0,0.12),0_6px_16px_rgba(0,0,0,0.12)] transition-colors duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] focus-visible:ring-offset-2 motion-reduce:!transition-none ${
        night ? 'border-white/15 bg-[#5B4F45]' : 'border-black/10 bg-[#DDE8F3]'
      }`}
    >
      {/* Rèm: các thanh ngang, chiều cao phủ từ 0 tới 100% khi sang tối. */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 origin-top bg-[#B9AE9F] transition-transform duration-[700ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:!transition-none"
        style={{
          height: '100%',
          transform: `scaleY(${night ? 1 : 0.12})`,
          backgroundImage: 'repeating-linear-gradient(to bottom, rgba(0,0,0,0.14) 0 2px, transparent 2px 6px)',
        }}
      />
      <span
        aria-hidden="true"
        className="absolute top-1 flex size-10 items-center justify-center rounded-full bg-white shadow-[0_3px_10px_rgba(0,0,0,0.25)] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:!transition-none"
        style={{ left: 4, transform: `translateX(${night ? 56 : 0}px)` }}
      >
        {night ? <Moon size={16} className="text-[#4B3F8F]" /> : <Sun size={16} className="text-[#E0A526]" />}
      </span>
    </button>
  )
}

/**
 * Lookbook kiểu "runway": bộ đang chọn ở giữa, các bộ kế tiếp lùi dần về phía sau (nhỏ hơn, mờ hơn).
 * Công tắc ngày/đêm đổi cả bộ sưu tập lẫn nền. Danh sách món bên trái đổi theo bộ đang chọn.
 */
export function Lookbook({ onTryNow }: { onTryNow: () => void }) {
  const [mode, setMode] = useState<Mode>('day')
  const [index, setIndex] = useState(0)
  const looks = LOOKS[mode]
  const night = mode === 'night'
  const current = looks[index]

  const changeMode = (next: Mode) => {
    setMode(next)
    setIndex(0)
  }
  const go = (delta: number) => setIndex((i) => Math.min(looks.length - 1, Math.max(0, i + delta)))
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1) }
    if (event.key === 'ArrowRight') { event.preventDefault(); go(1) }
  }

  return (
    <section id="lookbook" className="border-b border-black/[0.06] bg-white px-3 py-10 sm:px-5 sm:py-16">
      <div
        className={`relative mx-auto max-w-[88rem] overflow-hidden rounded-[1.75rem] transition-colors duration-700 sm:rounded-[2.25rem] motion-reduce:!transition-none ${
          night ? 'bg-[#2B221C] text-[#F3ECE3]' : 'bg-[#EFEAE2] text-[#1B1712]'
        }`}
      >
        {/* Ánh nắng qua cửa sổ: các vệt chéo mờ dần khi sang tối. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-700 motion-reduce:!transition-none"
          style={{
            opacity: night ? 0 : 1,
            backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,0.55) 0 70px, transparent 70px 190px)',
            maskImage: 'linear-gradient(to bottom right, #000, transparent 75%)',
            WebkitMaskImage: 'linear-gradient(to bottom right, #000, transparent 75%)',
          }}
        />

        <div className="relative flex flex-wrap items-center justify-between gap-4 px-5 pt-6 sm:px-10 sm:pt-9">
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-[0.22em] ${night ? 'text-white/55' : 'text-black/45'}`}>
              Lookbook · {night ? 'Buổi tối' : 'Ban ngày'}
            </p>
            <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight sm:text-4xl">
              {night ? 'Rèm hạ xuống, đèn lên.' : 'Một buổi chiều nhiều nắng.'}
            </h2>
          </div>
          <BlindsToggle mode={mode} onChange={changeMode} />
        </div>

        <div className="relative grid gap-4 px-5 pb-8 pt-6 sm:px-10 sm:pb-10 md:grid-cols-[210px_1fr] md:gap-8">
          {/* Danh sách món trong bộ đang chọn */}
          <ul key={mode + index} className="order-2 grid grid-cols-3 gap-2.5 md:order-1 md:grid-cols-1 md:content-start motion-safe:animate-fade-in">
            {current.items.map((item) => (
              <li
                key={item.src + item.name}
                className={`flex items-center gap-3 rounded-2xl p-2 md:p-2.5 ${night ? 'bg-white/[0.06]' : 'bg-white/70'}`}
              >
                <img src={item.src} alt="" loading="lazy" draggable={false} className="size-12 shrink-0 rounded-xl bg-white object-contain p-1 md:size-14" />
                <span className="hidden min-w-0 flex-1 text-xs font-semibold leading-snug md:block">{item.name}</span>
                <Plus size={14} className="hidden shrink-0 opacity-50 md:block" aria-hidden="true" />
              </li>
            ))}
          </ul>

          {/* Sân khấu: bộ đang chọn ở trước, các bộ sau lùi dần và mờ đi */}
          <div className="order-1 md:order-2">
            <div
              role="group"
              aria-roledescription="carousel"
              aria-label="Các bộ phối đồ"
              tabIndex={0}
              onKeyDown={onKeyDown}
              className="relative h-[200px] overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] sm:h-[300px] lg:h-[340px]"
            >
              {looks.map((look, i) => {
                const offset = i - index
                const behind = offset > 0
                const gone = offset < 0
                const x = gone ? -70 : -8 + offset * 50
                const scale = gone ? 0.9 : Math.max(0.5, 1 - offset * 0.24)
                const blur = behind ? offset * 3 : 0
                return (
                  <button
                    key={mode + look.title}
                    type="button"
                    tabIndex={-1}
                    aria-label={look.title}
                    aria-current={offset === 0 ? 'true' : undefined}
                    onClick={() => setIndex(i)}
                    className="absolute left-1/2 top-1/2 flex w-[min(80%,500px)] items-center justify-center gap-1 rounded-3xl bg-white p-2 shadow-[0_18px_40px_rgba(20,16,10,0.16)] transition-[transform,opacity,filter] duration-[800ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:!transition-none"
                    style={{
                      transformOrigin: '50% 50%',
                      transform: `translate(calc(-50% + ${x}%), -50%) scale(${scale})`,
                      opacity: gone ? 0 : 1 - offset * 0.3,
                      filter: blur ? `blur(${blur}px)` : 'none',
                      pointerEvents: gone ? 'none' : 'auto',
                      zIndex: 10 - Math.abs(offset),
                    }}
                  >
                    {look.items.map((item, k) => (
                      <img
                        key={item.src + k}
                        src={item.src}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        className="aspect-[3/4] w-1/3 rounded-2xl object-contain"
                      />
                    ))}
                  </button>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
              <div key={mode + index} className="min-w-0 motion-safe:animate-fade-in">
                <p className="font-serif text-xl italic sm:text-2xl">{current.title}</p>
                <p className={`mt-1 max-w-xs text-xs sm:text-sm ${night ? 'text-white/60' : 'text-black/55'}`}>{current.note}</p>
              </div>
              <div className="flex items-center gap-4">
                <p className="font-display text-2xl font-light tracking-[0.18em] sm:text-4xl" aria-live="polite">
                  LOOK {pad(index + 1)}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => go(-1)}
                    disabled={index === 0}
                    aria-label="Bộ trước"
                    className={`flex size-10 items-center justify-center rounded-full border transition active:scale-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ${night ? 'border-white/25 hover:bg-white/10' : 'border-black/20 hover:bg-white'}`}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => go(1)}
                    disabled={index === looks.length - 1}
                    aria-label="Bộ sau"
                    className={`flex size-10 items-center justify-center rounded-full border transition active:scale-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ${night ? 'border-white/25 hover:bg-white/10' : 'border-black/20 hover:bg-white'}`}
                  >
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onTryNow}
              className={`btn-shine group relative mt-5 inline-flex min-h-[44px] items-center gap-2 overflow-hidden rounded-full px-6 py-3 text-xs font-bold transition-transform duration-200 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] focus-visible:ring-offset-2 ${
                night ? 'bg-[#F3ECE3] text-[#1B1712] focus-visible:ring-offset-[#2B221C]' : 'bg-[#1B1712] text-white focus-visible:ring-offset-[#EFEAE2]'
              }`}
            >
              <span>Thử bộ này lên người bạn</span>
              <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
