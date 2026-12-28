import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { t } from '../../i18n'

export type SampleFilterSection = { id: string; label?: string; options: { id: string; label: string; count: number }[] }

/** Nút lọc của Tủ đồ mẫu: hiện lựa chọn đang dùng, bấm mới mở bảng các nhóm. */
export function SampleClosetFilter({ sections, value, onChange }: { sections: SampleFilterSection[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const current = sections.flatMap((section) => section.options).find((option) => option.id === value)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false) }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); buttonRef.current?.focus() } }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="min-w-0 sm:relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('Lọc: {0}', current?.label ?? '')}
        onClick={() => setOpen((shown) => !shown)}
        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-black/15 bg-white px-4 text-xs font-bold text-ink transition hover:border-black/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 dark:bg-white/[0.06]"
      >
        <SlidersHorizontal size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{current?.label}</span>
        <ChevronDown size={14} aria-hidden="true" className={'shrink-0 text-ink/50 transition-transform ' + (open ? 'rotate-180' : '')} />
      </button>

      {open && (
        <div id={panelId} role="group" aria-label={t('Bộ lọc tủ đồ mẫu')} className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(60vh,460px)] space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-black/10 bg-white p-4 shadow-xl dark:bg-panel sm:left-auto sm:w-[440px]">
          {sections.map((section) => (
            <div key={section.id}>
              {section.label && <p className="mb-2 text-xs font-bold text-ink/70">{section.label}</p>}
              <div className="flex flex-wrap gap-1.5">
                {section.options.map((option) => {
                  const active = option.id === value
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { onChange(option.id); setOpen(false); buttonRef.current?.focus() }}
                      className={'inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ' + (active ? 'bg-ink text-canvas' : 'bg-ink/[0.05] text-ink hover:bg-ink/[0.1]')}
                    >
                      {active && <Check size={12} aria-hidden="true" />}
                      {option.label}
                      <span className={active ? 'opacity-70' : 'text-ink/65'}>{option.count}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
