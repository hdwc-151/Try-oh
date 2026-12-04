import type { LandingCopy } from './landing-copy'
import { ArrowRight, Sparkles } from 'lucide-react'
import { Magnetic } from './LandingMotion'
import { Reveal } from './Reveal'

type ClosingProps = {
  copy: LandingCopy
  loggedIn: boolean
  onPrimary: () => void
  onSecondary: () => void
}

/**
 * Kêu gọi cuối trang trên nền mesh gradient: bốn quầng màu mờ trôi chậm chồng lên nhau
 * (san hô, tím Fitsy, đào, xanh đêm). Chỉ animate transform nên nhẹ; giảm chuyển động thì đứng yên.
 */
export function MeshCta({ copy, loggedIn, onPrimary, onSecondary }: ClosingProps) {
  return (
    <section className="flex min-h-[calc(100dvh-50px)] sm:min-h-[calc(100dvh-62px)] flex-col justify-center bg-transparent px-4 py-6 sm:px-6 sm:py-8">
      <div className="relative isolate mx-auto w-full max-w-6xl overflow-hidden rounded-[1.5rem] bg-[#241C16] px-6 py-16 text-center text-[#FAF8F4] sm:rounded-[2rem] sm:py-24">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="mesh-blob mesh-a absolute -left-[8%] -top-[20%] size-[58%] rounded-full bg-[#D4A86A]/45 opacity-100 blur-[90px]" />
          <div className="mesh-blob mesh-b absolute -right-[10%] top-[5%] size-[55%] rounded-full bg-[#A6784E]/45 opacity-90 blur-[100px]" />
          <div className="mesh-blob mesh-c absolute bottom-[-30%] left-[25%] size-[60%] rounded-full bg-[#7A5634]/50 opacity-100 blur-[110px]" />
          <div className="mesh-blob mesh-d absolute -bottom-[10%] -left-[10%] size-[40%] rounded-full bg-[#1B1510] opacity-80 blur-[90px]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(36,28,22,0.18),rgba(24,18,14,0.35)_70%)]" />
        </div>

        <Reveal y={24} duration={700}>
          <h2
            className="mx-auto mt-4 max-w-2xl font-display text-[1.75rem] font-bold leading-[1.24] tracking-[-0.01em] sm:text-[2.65rem] lg:text-[3.1rem]"
            style={{ textWrap: 'balance' }}
          >
            {copy.closing}
          </h2>
          <p className="mx-auto mt-4 max-w-md text-[13px] font-light leading-relaxed text-[#F3ECE3]/75 sm:text-[15px]">
            {copy.closingDetail}
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Magnetic>
              <button
                onClick={onPrimary}
                className="btn-shine group relative inline-flex min-h-[48px] items-center gap-2 overflow-hidden rounded-full bg-[#FAF8F4] px-7 py-3 text-sm font-bold text-[#241F1B] shadow-[0_12px_32px_rgba(12,8,4,0.45)] transition-transform duration-200 hover:scale-[1.04] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#241C16]"
              >
                <Sparkles size={15} className="text-[#8C6239]" />
                <span>{loggedIn ? copy.fitting : copy.tryNow}</span>
                <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </Magnetic>
            {!loggedIn && (
              <button
                onClick={onSecondary}
                className="min-h-[48px] rounded-full px-5 py-3 text-sm font-semibold text-[#FAF8F4] underline decoration-[#D4A86A]/50 underline-offset-4 transition hover:decoration-[#D4A86A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A86A]"
              >
                {copy.login}
              </button>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  )
}

const LETTERS = ['F', 'I', 'T', 'S', 'Y']

/**
 * Chữ FITSY khổng lồ, mờ dần xuống đáy trang; dấu lấp lánh vàng ấm của logo mọc trên chữ "I".
 * Mỗi chữ nhích lên một chút khi rê chuột qua.
 */
export function GiantWordmark({ night = false }: { night?: boolean }) {
  return (
    <div aria-hidden="true" className="relative mx-auto h-[7.5rem] max-w-[88rem] select-none overflow-hidden sm:h-[13rem] lg:h-[17rem]">
      <div
        className={`flex items-start justify-center font-display font-extrabold leading-[0.85] tracking-tighter ${
          night ? 'text-[#F3ECE3]/[0.08]' : 'text-[#241F1B]/[0.08]'
        }`}
        style={{
          fontSize: 'clamp(6rem, 27vw, 24rem)',
          WebkitMaskImage: 'linear-gradient(to bottom, #000 35%, transparent 95%)',
          maskImage: 'linear-gradient(to bottom, #000 35%, transparent 95%)',
        }}
      >
        {LETTERS.map((letter, index) => (
          <span
            key={letter + index}
            className={`relative inline-block transition-[transform,color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-2 motion-reduce:!transition-none ${
              night ? 'hover:text-[#D4A86A]/25' : 'hover:text-[#8C6239]/25'
            }`}
          >
            {letter}
            {letter === 'I' && (
              <Sparkles
                className="wordmark-spark absolute left-1/2 top-[-0.02em] -translate-x-1/2 text-[#E5484D]"
                style={{ width: '0.2em', height: '0.2em' }}
                strokeWidth={2}
              />
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
