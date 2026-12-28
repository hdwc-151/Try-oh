import { useRef, type ButtonHTMLAttributes } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { mix, smooth, type LandingMode } from '../motion'
import { useFrame } from '../frame-loop'

export function Wordmark() {
  return (
    <span className="fx-wordmark">
      fitsy
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14">
        <path d="M7 0l1.9 5.1L14 7 8.9 8.9 7 14 5.1 8.9 0 7l5.1-1.9z" fill="#FF5A6E" />
      </svg>
    </span>
  )
}

export function ArrowButton({ direction, ...props }: { direction: 'previous' | 'next' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const Icon = direction === 'previous' ? ChevronLeft : ChevronRight
  return <button type="button" className="fx-arrow" {...props}><Icon size={22} strokeWidth={1.8} aria-hidden="true" /></button>
}

/** Tiêu đề hẹp lúc mới trồi lên và giãn đủ bề ngang khi vào chỗ. */
export function StretchHeading({ lines, mode, className = '' }: { lines: string[]; mode: LandingMode; className?: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useFrame(() => {
    const element = heading.current
    if (!element) return
    const { top, bottom } = element.getBoundingClientRect()
    if (bottom < -50 || top > window.innerHeight + 50) return
    const stretch = `${mix(62, 112, smooth(window.innerHeight, window.innerHeight * 0.55, top)).toFixed(1)}%`
    return () => { if (element.style.fontStretch !== stretch) element.style.fontStretch = stretch }
  }, mode === 'live')
  return (
    <h2 ref={heading} className={`fx-heading ${className}`}>
      {lines.map((line, i) => <span key={line}>{line}{i < lines.length - 1 ? ' ' : ''}</span>)}
    </h2>
  )
}
