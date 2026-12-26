import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../i18n'
import type { GuideStep } from './guide-tasks'

export type AnchorRect = { top: number; left: number; width: number; height: number }

type GuideCoachProps = {
  step: GuideStep
  anchor: HTMLElement
  rect: AnchorRect
  /** Lỗi của thao tác vừa làm. */
  alert: string | null
  onAck: () => void
  onSkip: () => void
}

const EDGE = 12
const GAP = 14
const MAX_WIDTH = 320
/** Chỗ tối thiểu cho khung chữ ở trên hoặc dưới nút. */
const ROOM = 170
const ROOM_WITH_ALERT = 240

const cardPosition = (rect: AnchorRect, room: number) => {
  const width = Math.min(MAX_WIDTH, window.innerWidth - EDGE * 2)
  const left = Math.max(EDGE, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - EDGE))
  const bottom = rect.top + rect.height
  if (window.innerHeight - bottom >= room) return { width, left, top: bottom + GAP }
  if (rect.top >= room) return { width, left, bottom: window.innerHeight - rect.top + GAP }
  return { width, left, bottom: EDGE }
}

export function GuideCoach({ step, anchor, rect, alert, onAck, onSkip }: GuideCoachProps) {
  useEffect(() => {
    const box = anchor.getBoundingClientRect()
    if (box.top >= 80 && box.bottom <= window.innerHeight - 100) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    anchor.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ cuộn một lần khi sang ô mới, sau đó để người dùng tự cuộn
  }, [step.id])

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[130]">
      <div
        aria-hidden="true"
        className="fixed rounded-2xl ring-2 ring-white"
        style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12, boxShadow: '0 0 0 9999px rgba(0,0,0,.45)' }}
      />
      <div role="status" className="pointer-events-auto fixed rounded-2xl bg-panel p-4 text-ink shadow-2xl" style={cardPosition(rect, alert ? ROOM_WITH_ALERT : ROOM)}>
        {alert && <p className="mb-2 text-xs font-medium leading-5 text-red-700 dark:text-red-300">{alert}</p>}
        <p className="text-sm font-semibold leading-5">{step.body}</p>
        <div className="mt-3 flex items-center justify-end gap-2">
          <button type="button" onClick={onSkip} className="min-h-9 rounded-full px-3 text-xs font-semibold text-ink/70 transition hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/10">{t('Bỏ qua')}</button>
          {step.action !== 'none' && (
            <button
              type="button"
              onClick={() => (step.action === 'ack' ? onAck() : anchor.click())}
              className="min-h-9 rounded-full bg-ink px-4 text-xs font-bold text-canvas transition hover:opacity-85"
            >
              {step.action === 'ack' ? t('Tiếp') : step.actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
