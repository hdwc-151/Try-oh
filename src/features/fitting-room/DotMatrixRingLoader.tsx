import { useEffect, useMemo, useState } from 'react'
import { buildDotMatrixGrid, MATRIX_COLS } from '../../shared/dot-matrix-loader'
import { t } from '../../i18n'

type DotMatrixRingLoaderProps = {
  label?: string
  /** Lúc bắt đầu tạo ảnh (ms). */
  startedAt: number
}

const RING_DOTS = 60
const CENTER = 110
const RADIUS = 88

/**
 * Khung loading vòng chấm phát sáng + ma trận điểm ở giữa, mô phỏng hiệu ứng Cairn.
 */
/** Các bước hiện cho người dùng theo thời gian chờ (máy chủ chưa báo tiến độ thật, nên chỉ nói đang làm gì). */
const STAGES = [
  { from: 0, label: () => t('Đang đọc ảnh của bạn') },
  { from: 8, label: () => t('Đang mặc đồ lên người') },
  { from: 25, label: () => t('Đang hoàn thiện chi tiết') },
]

const secondsSince = (startedAt: number) => Math.max(0, (Date.now() - startedAt) / 1000)

export function DotMatrixRingLoader({ label, startedAt }: DotMatrixRingLoaderProps) {
  const [elapsed, setElapsed] = useState(() => secondsSince(startedAt))

  useEffect(() => {
    // 4 lần/giây là đủ mượt cho vòng chấm; trước đây cập nhật mỗi khung hình (60 lần/giây).
    const timer = window.setInterval(() => setElapsed(secondsSince(startedAt)), 250)
    return () => window.clearInterval(timer)
  }, [startedAt])

  const progress = Math.min(95, Math.max(1, 1 + 94 * (1 - Math.exp(-elapsed / 16))))
  const stage = [...STAGES].reverse().find((item) => elapsed >= item.from) ?? STAGES[0]
  const stageLabel = stage.label()

  const percent = Math.round(progress)
  const matrix = useMemo(() => buildDotMatrixGrid(percent, false), [percent])

  const headAngleRad = ((-90 + (progress / 100) * 360) * Math.PI) / 180
  const headX = CENTER + Math.cos(headAngleRad) * RADIUS
  const headY = CENTER + Math.sin(headAngleRad) * RADIUS

  const dots = useMemo(() => {
    return Array.from({ length: RING_DOTS }, (_, i) => {
      const frac = i / RING_DOTS
      const rad = ((-90 + frac * 360) * Math.PI) / 180
      return {
        i,
        frac,
        cx: CENTER + Math.cos(rad) * RADIUS,
        cy: CENTER + Math.sin(rad) * RADIUS,
      }
    })
  }, [])

  return (
    <div
      className="absolute inset-0 grid place-items-center overflow-hidden bg-gradient-to-br from-[#8c95a3]/85 via-[#a6a4a0]/85 to-[#c9b6a4]/85 backdrop-blur-md dark:from-[#161922]/90 dark:via-[#1e222d]/90 dark:to-[#272320]/90"
    >
      {/* Trình đọc màn hình chỉ đọc khi đổi bước, không đọc phần trăm thay đổi liên tục. */}
      <span className="sr-only" role="status" aria-live="polite">{label ? t('Đang tạo ảnh {0}: {1}', label, stageLabel) : stageLabel}</span>
      <div className="relative flex size-48 items-center justify-center sm:size-52">
        <svg viewBox="0 0 220 220" className="h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <radialGradient id="cairn-head-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="35%" stopColor="#FFF7E0" stopOpacity="0.85" />
              <stop offset="70%" stopColor="#FFFFFF" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </radialGradient>
            <filter id="cairn-dot-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {dots.map((dot) => {
            const lit = dot.frac * 100 <= progress
            return (
              <circle
                key={dot.i}
                cx={dot.cx}
                cy={dot.cy}
                r={lit ? 2.4 : 2}
                fill={lit ? '#FFFFFF' : 'rgba(255, 255, 255, 0.34)'}
                filter={lit ? 'url(#cairn-dot-glow)' : undefined}
              />
            )
          })}

          <circle cx={headX} cy={headY} r={16} fill="url(#cairn-head-glow)" />
          <circle cx={headX} cy={headY} r={4.2} fill="#FFFFFF" filter="url(#cairn-dot-glow)" />
        </svg>

        <div
          className="pointer-events-none absolute grid gap-[3px]"
          style={{ gridTemplateColumns: `repeat(${MATRIX_COLS}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          {matrix.flatMap((row, rIdx) =>
            row.map((lit, cIdx) => (
              <span
                key={`${rIdx}-${cIdx}`}
                className={
                  'size-[4.5px] rounded-[1.5px] transition-opacity duration-150 sm:size-[5px] ' +
                  (lit
                    ? 'bg-white shadow-[0_0_7px_rgba(255,255,255,0.95)]'
                    : 'bg-white/15')
                }
              />
            )),
          )}
        </div>
      </div>
    </div>
  )
}
