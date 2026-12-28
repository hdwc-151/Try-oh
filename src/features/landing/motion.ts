import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
export const mix = (from: number, to: number, t: number) => from + (to - from) * t
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

const REDUCED = '(prefers-reduced-motion: reduce)'
export const prefersReducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(REDUCED).matches)

/** 0 khi đầu đoạn cuộn chạm đỉnh màn hình, 1 khi khung dính bên trong sắp trôi đi. */
export function trackProgress(track: HTMLElement) {
  const box = track.getBoundingClientRect()
  const stage = (track.firstElementChild as HTMLElement).offsetHeight
  return clamp(-box.top / Math.max(1, box.height - stage))
}

export const scrollToElement = (element: Element | null) =>
  element?.scrollIntoView?.({ behavior: prefersReducedMotion() ? 'instant' : 'smooth', block: 'start' })

/**
 * live: 3D chạy theo cuộn trang. calm: có 3D nhưng đứng yên (giảm chuyển động, hoặc màn hình dọc quá cao).
 * flat: máy không có WebGL2 hoặc cảnh 3D lỗi, chỉ dùng ảnh.
 */
export type LandingMode = 'live' | 'calm' | 'flat'

const TALL_SCREEN = 1700
const readMode = (): LandingMode => {
  if (typeof WebGL2RenderingContext === 'undefined') return 'flat'
  return prefersReducedMotion() || window.innerHeight > TALL_SCREEN ? 'calm' : 'live'
}

/** Phần đang nằm ở mép trên màn hình. */
const currentSection = () => [...document.querySelectorAll('.fitsy-landing :is(header, section)[id]')]
  .find(section => section.getBoundingClientRect().bottom > 1)?.id

export function useLandingMode() {
  const [failed, setFailed] = useState(false)
  const [mode, setMode] = useState(readMode)
  /** Đổi chế độ làm trang ngắn hoặc dài hẳn đi: nhớ phần khách đang xem để đưa về đúng chỗ. */
  const reading = useRef<string>()
  const shown: LandingMode = failed ? 'flat' : mode

  useLayoutEffect(() => {
    if (reading.current) document.getElementById(reading.current)?.scrollIntoView?.({ behavior: 'instant', block: 'start' })
    reading.current = undefined
  }, [shown])

  useEffect(() => {
    const sync = () => {
      const next = readMode()
      if (next === shown || failed) return
      reading.current = currentSection()
      setMode(next)
    }
    const reduced = window.matchMedia?.(REDUCED)
    window.addEventListener('resize', sync)
    reduced?.addEventListener('change', sync)
    return () => {
      window.removeEventListener('resize', sync)
      reduced?.removeEventListener('change', sync)
    }
  }, [shown, failed])
  const fail = useCallback((error: unknown) => {
    console.warn('Landing: tắt cảnh 3D.', error)
    reading.current = currentSection()
    setFailed(true)
  }, [])
  return { mode: shown, fail }
}
