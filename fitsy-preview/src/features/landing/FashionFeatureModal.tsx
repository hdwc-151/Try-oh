import { ArrowRight, Sparkles, X } from 'lucide-react'
import type { FashionFrame } from './types'

type FashionFeatureModalProps = {
  frame: FashionFrame | null
  onClose: () => void
  onAction: (frame: FashionFrame) => void
}

export function FashionFeatureModal({ frame, onClose, onAction }: FashionFeatureModalProps) {
  if (!frame) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-[#0e121a] p-6 text-white shadow-2xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-white/60 transition hover:bg-white/15 hover:text-white"
          aria-label="Đóng"
        >
          <X size={18} />
        </button>

        {/* Visual Banner Preview */}
        <div
          className="relative mb-6 flex h-40 w-full flex-col justify-end overflow-hidden rounded-2xl p-6"
          style={{
            background: `linear-gradient(135deg, ${frame.colors[0]}, ${frame.colors[1]}, ${frame.colors[2]})`,
          }}
        >
          <div className="relative z-10">
            <span
              className="inline-block rounded-md px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: 'rgba(0,0,0,0.4)',
                color: frame.accent,
              }}
            >
              {frame.subtitle}
            </span>
            <h3 className="mt-2 font-display text-2xl font-extrabold text-white sm:text-3xl">
              {frame.title}
            </h3>
          </div>
        </div>

        {/* Category & Tag */}
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-white/60">
          <span>{frame.category}</span>
          <span>•</span>
          <span style={{ color: frame.accent }}>{frame.tag}</span>
        </div>

        {/* Description */}
        <p className="mb-8 text-sm leading-relaxed text-white/75">
          {frame.desc}
        </p>

        {/* Action CTA */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-xs font-semibold text-white/50 transition hover:text-white"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => onAction(frame)}
            className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-ink transition hover:scale-105 active:scale-95"
          >
            <Sparkles size={14} className="text-amber-500" />
            <span>Trải nghiệm tính năng này</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}
