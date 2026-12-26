import { useEffect, useRef, type RefObject } from 'react'
import type { Stage } from './scenes/stage'

type StageOptions<S extends Stage> = {
  /** Tải mã cảnh rồi dựng trên canvas; chỉ gọi khi khách cuộn gần tới. */
  load: (canvas: HTMLCanvasElement) => Promise<() => S>
  enabled: boolean
  night: boolean
  onFail: (error: unknown) => void
}

export function useStage<S extends Stage>(canvas: RefObject<HTMLCanvasElement>, options: StageOptions<S>) {
  const stage = useRef<S | null>(null)
  const latest = useRef(options)
  useEffect(() => { latest.current = options })
  const { enabled, night } = options

  useEffect(() => {
    const element = canvas.current
    if (!enabled || !element) return
    let cancelled = false
    const nearby = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      nearby.disconnect()
      latest.current.load(element)
        .then(build => {
          if (cancelled) return
          stage.current = build()
          stage.current.setNight(latest.current.night)
        })
        .catch((error: unknown) => { if (!cancelled) latest.current.onFail(error) })
    }, { rootMargin: '100% 0px' })
    nearby.observe(element)
    return () => {
      cancelled = true
      nearby.disconnect()
      stage.current?.dispose()
      stage.current = null
    }
  }, [canvas, enabled])

  useEffect(() => { stage.current?.setNight(night) }, [night])
  return stage
}
