import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = 'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Hộp thoại xếp lớp: khi mở thì đưa focus vào trong, giữ Tab trong hộp thoại, Escape đóng lớp trên cùng,
 * khi đóng trả focus về chỗ cũ.
 * `enabled = false` khi có lớp khác mở đè lên (sheet báo cáo, ảnh phóng to) để lớp đó tự xử lý phím.
 * Phím được bắt ở pha capture của document và dừng lan truyền, nên hộp thoại bên dưới (vd. hồ sơ) không đóng theo.
 */
export function useDialogLayer(container: RefObject<HTMLElement | null>, { enabled = true, onEscape, initialFocus }: {
  enabled?: boolean
  onEscape: () => void
  initialFocus?: RefObject<HTMLElement | null>
}) {
  const escape = useRef(onEscape)
  escape.current = onEscape

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const target = initialFocus?.current ?? container.current?.querySelector<HTMLElement>(FOCUSABLE) ?? container.current
    target?.focus()
    return () => {
      if (previous?.isConnected) previous.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi mở/đóng hộp thoại
  }, [])

  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        event.preventDefault()
        escape.current()
        return
      }
      if (event.key !== 'Tab' || !container.current) return
      const nodes = Array.from(container.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => !node.closest('[aria-hidden="true"]'))
      if (!nodes.length) return
      const first = nodes[0]!
      const last = nodes[nodes.length - 1]!
      const active = document.activeElement
      if (!container.current.contains(active)) { event.preventDefault(); first.focus() }
      else if (event.shiftKey && active === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [enabled, container])
}
