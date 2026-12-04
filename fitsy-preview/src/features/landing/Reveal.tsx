import React, { Children, type ReactNode } from 'react'
import { useInView } from './useInView'

export interface RevealProps {
  children: ReactNode
  className?: string
  delay?: number // ms
  duration?: number // ms
  y?: number // px, 16-24px default 20
  stagger?: number // ms, 60-80ms default 70
  as?: React.ElementType
}

/**
 * Component Reveal:
 * - Slides up 16-24px (default 20px) and fades in when in view
 * - Staggers child items 60-80ms (default 70ms)
 * - Runs once per element
 * - Strictly animates only transform & opacity
 * - Fully respects prefers-reduced-motion
 */
export function Reveal({
  children,
  className = '',
  delay = 0,
  duration = 500,
  y = 20,
  stagger = 70,
  as: Component = 'div',
}: RevealProps) {
  const { ref, inView } = useInView({ triggerOnce: true })

  const childCount = Children.count(children)
  const isMultiple = childCount > 1

  return (
    <Component
      ref={ref}
      className={`reveal-wrapper ${className}`}
      style={{ willChange: 'opacity, transform' }}
    >
      {isMultiple && stagger > 0 ? (
        Children.map(children, (child, idx) => {
          const childDelay = delay + idx * stagger
          return (
            <div
              key={idx}
              className="h-full w-full transition-all motion-reduce:!opacity-100 motion-reduce:!transform-none motion-reduce:!transition-none"
              style={{
                opacity: inView ? 1 : 0,
                transform: inView ? 'translateY(0)' : `translateY(${y}px)`,
                transitionDuration: `${duration}ms`,
                transitionDelay: `${childDelay}ms`,
                transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                willChange: 'opacity, transform',
              }}
            >
              {child}
            </div>
          )
        })
      ) : (
        <div
          className="h-full w-full transition-all motion-reduce:!opacity-100 motion-reduce:!transform-none motion-reduce:!transition-none"
          style={{
            opacity: inView ? 1 : 0,
            transform: inView ? 'translateY(0)' : `translateY(${y}px)`,
            transitionDuration: `${duration}ms`,
            transitionDelay: `${delay}ms`,
            transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
            willChange: 'opacity, transform',
          }}
        >
          {children}
        </div>
      )}
    </Component>
  )
}
