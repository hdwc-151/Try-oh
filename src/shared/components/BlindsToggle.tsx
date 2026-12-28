import { useEffect, useRef, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { t } from '../../i18n'

type BlindsToggleProps = {
  night: boolean
  onToggle: () => void
  label?: string
  lightLabel?: string
  darkLabel?: string
}

/**
 * Công tắc ngày/đêm kiểu rèm sáo: núm trượt mặt trời/mặt trăng và rèm kéo xuống khi chuyển sang chế độ tối.
 *
 * Chống giật: núm và rèm chỉ animate `transform` (chạy trên compositor). Công tắc đổi hình ngay khi bấm,
 * còn việc đổi giao diện cả trang (đổi lớp `dark`, render lại, hàng loạt transition màu) dời sang sau 2 khung hình,
 * để animation đã chạy trên compositor rồi thì việc nặng ở luồng chính không làm khựng nó.
 */
export function BlindsToggle({
  night,
  onToggle,
  label = t('Giao diện tối'),
  lightLabel = t('Chuyển sang giao diện sáng'),
  darkLabel = t('Chuyển sang giao diện tối'),
}: BlindsToggleProps) {
  /** Trạng thái hiển thị của công tắc: đổi ngay khi bấm, trước khi cả trang đổi giao diện. */
  const [shown, setShown] = useState(night)
  const frame = useRef(0)
  useEffect(() => { setShown(night) }, [night])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const handleClick = () => {
    setShown(!shown)
    // Bấm lại khi trang chưa kịp đổi: chỉ huỷ lần đổi đang chờ, công tắc về như cũ.
    if (frame.current) { cancelAnimationFrame(frame.current); frame.current = 0; return }
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || typeof requestAnimationFrame !== 'function') { onToggle(); return }
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => { frame.current = 0; onToggle() })
    })
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      aria-label={label}
      title={shown ? lightLabel : darkLabel}
      onClick={handleClick}
      className={`relative h-11 w-[68px] sm:w-[76px] shrink-0 overflow-hidden rounded-full border shadow-[inset_0_2px_5px_rgba(0,0,0,0.12),0_2px_8px_rgba(0,0,0,0.08)] transition-colors duration-500 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C6239] focus-visible:ring-offset-2 ${
        shown
          ? 'border-white/15 bg-[#5B4F45]'
          : 'border-black/10 bg-gradient-to-b from-[#EAE2D6] via-[#F6F1E9] to-[#FBF7F0]'
      }`}
    >
      {/* Khung cửa sổ mờ phía sau khi mở rèm (ẩn trên điện thoại: công tắc nhỏ, vạch chia trông như lỗi vẽ) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden grid-cols-3 transition-opacity duration-500 motion-reduce:transition-none sm:grid"
        style={{ opacity: shown ? 0.15 : 0.6 }}
      >
        <span className="border-r border-black/[0.08]" />
        <span className="border-r border-black/[0.08]" />
        <span />
      </span>

      {/* Rèm sáo kéo xuống khi chuyển sang chế độ tối */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-full origin-top bg-[#4A4038] transition-transform duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none"
        style={{
          transform: `scaleY(${shown ? 1 : 0})`,
          // Nan rèm 1px cách 8px, độ tương phản thấp: không bị sọc răng cưa trên màn hình mật độ cao.
          backgroundImage: 'repeating-linear-gradient(to bottom, rgba(255,255,255,0.07) 0 1px, transparent 1px 8px)',
        }}
      />

      {/* Núm trượt tròn: chỉ dịch bằng transform. Quãng trượt = bề rộng trong (68/76px trừ viền 2px) − núm 28px − 2 lề 3px. */}
      <span
        aria-hidden="true"
        className={`absolute left-[3px] top-1/2 flex size-[28px] -translate-y-1/2 items-center justify-center rounded-full bg-[#FAF8F4] shadow-[0_2px_6px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.06] transition-transform duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] will-change-transform motion-reduce:transition-none ${
          shown ? 'translate-x-8 sm:translate-x-10' : 'translate-x-0'
        }`}
      >
        {shown ? (
          <Moon size={13} className="text-[#5B4EC7]" />
        ) : (
          <Sun size={13} className="text-[#D99B26]" />
        )}
      </span>
    </button>
  )
}
