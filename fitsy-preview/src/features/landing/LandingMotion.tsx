import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'

/** Máy có chuột/trackpad và người dùng không bật "Giảm chuyển động" thì mới chạy hiệu ứng theo con trỏ. */
function usePointerMotionAllowed() {
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const hover = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setAllowed(hover.matches && !reduce.matches)
    update()
    hover.addEventListener('change', update)
    reduce.addEventListener('change', update)
    return () => {
      hover.removeEventListener('change', update)
      reduce.removeEventListener('change', update)
    }
  }, [])
  return allowed
}

/** Thanh tiến độ cuộn mảnh ở đỉnh trang; chỉ animate transform nên không gây reflow. */
export function ScrollProgress() {
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      if (barRef.current) barRef.current.style.transform = `scaleX(${ratio})`
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px]">
      <div
        ref={barRef}
        className="h-full origin-left bg-gradient-to-r from-[#8C6239] to-[#D4A86A]"
        style={{ transform: 'scaleX(0)', willChange: 'transform' }}
      />
    </div>
  )
}

/**
 * Thẻ có vệt sáng tím đi theo con trỏ và nghiêng nhẹ (tối đa ~5°) theo hướng chuột.
 * Trên cảm ứng hoặc khi giảm chuyển động thì chỉ còn hiệu ứng hover CSS thường.
 */
export function SpotlightCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  const allowed = usePointerMotionAllowed()
  const ref = useRef<HTMLDivElement>(null)

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el || !allowed) return
    const rect = el.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    el.style.setProperty('--mx', `${x}px`)
    el.style.setProperty('--my', `${y}px`)
    const tiltX = ((y / rect.height) - 0.5) * -8
    const tiltY = ((x / rect.width) - 0.5) * 8
    el.style.transform = `perspective(800px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) translateY(-4px)`
  }
  const onLeave = () => {
    const el = ref.current
    if (el) el.style.transform = ''
  }

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={`group relative h-full overflow-hidden transition-[transform,box-shadow,border-color] duration-200 ease-out ${className}`}
      style={{ transformStyle: 'preserve-3d' } as CSSProperties}
    >
      {allowed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: 'radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), rgba(110,75,242,0.14), transparent 70%)' }}
        />
      )}
      <div className="relative flex h-full flex-col">{children}</div>
    </div>
  )
}

/** Nút "từ tính": nhích về phía con trỏ khi con trỏ lại gần, trả về chỗ cũ bằng spring CSS khi rời đi. */
export function Magnetic({ children, strength = 0.25, className = '' }: { children: ReactNode; strength?: number; className?: string }) {
  const allowed = usePointerMotionAllowed()
  const ref = useRef<HTMLSpanElement>(null)

  const onMove = (event: PointerEvent<HTMLSpanElement>) => {
    const el = ref.current
    if (!el || !allowed) return
    const rect = el.getBoundingClientRect()
    const dx = (event.clientX - (rect.left + rect.width / 2)) * strength
    const dy = (event.clientY - (rect.top + rect.height / 2)) * strength
    el.style.transition = 'transform 80ms linear'
    el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`
  }
  const onLeave = () => {
    const el = ref.current
    if (!el) return
    el.style.transition = 'transform 500ms cubic-bezier(0.34, 1.56, 0.64, 1)'
    el.style.transform = ''
  }

  return (
    <span ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} className={`inline-block ${className}`}>
      {children}
    </span>
  )
}

/** Tách tiêu đề thành từng từ, mỗi từ trồi lên lệch nhau một nhịp khi trang vừa mở. */
export function WordRise({ text, className = '', startDelay = 0 }: { text: string; className?: string; startDelay?: number }) {
  const words = text.split(' ')
  return (
    <span className={className}>
      {words.map((word, index) => (
        <span key={`${word}-${index}`} className="inline-block overflow-hidden align-bottom pt-[0.22em] -mt-[0.22em] pb-[0.12em] -mb-[0.12em]">
          <span
            className="word-rise inline-block"
            style={{ animationDelay: `${startDelay + index * 70}ms` }}
          >
            {word}
            {index < words.length - 1 ? ' ' : ''}
          </span>
        </span>
      ))}
    </span>
  )
}
