import { useEffect, useRef, useState } from 'react'

export interface UseInViewOptions {
  threshold?: number | number[]
  rootMargin?: string
  triggerOnce?: boolean
}

/**
 * Hook useInView using standard IntersectionObserver with JSDOM / SSR safety.
 */
export function useInView<T extends HTMLElement = HTMLDivElement>(options: UseInViewOptions = {}) {
  const { threshold = 0.15, rootMargin = '0px 0px -40px 0px', triggerOnce = true } = options
  const [inView, setInView] = useState(() => {
    return typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined'
  })
  const ref = useRef<T | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }

    const node = ref.current
    if (!node) return

    if (triggerOnce && inView) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setInView(true)
            if (triggerOnce) {
              observer.unobserve(entry.target)
            }
          } else if (!triggerOnce) {
            setInView(false)
          }
        })
      },
      { threshold, rootMargin }
    )

    observer.observe(node)

    return () => {
      observer.disconnect()
    }
  }, [threshold, rootMargin, triggerOnce, inView])

  return { ref, inView }
}
