import type { ReactNode } from 'react'

/**
 * Nút chức năng của trang. Màn rộng: nút tròn trong cột bên phải, tên hiện khi rê chuột.
 * Màn hẹp: nút dài có tên bên cạnh, vì không rê chuột được.
 */
export function RoundTool({ label, pressed, primary = false, disabled, busy, guide, onClick, children }: {
  label: string
  pressed?: boolean
  primary?: boolean
  disabled?: boolean
  busy?: boolean
  guide?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      aria-busy={busy}
      data-guide={guide}
      className={'group relative inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 text-xs font-bold shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed lg:p-0 '
        + (primary ? 'lg:size-14 ' : 'lg:size-12 ')
        + (primary || pressed ? 'border-ink bg-ink text-canvas' : 'border-black/10 bg-panel text-ink hover:border-black/25')}
    >
      <span className={disabled ? 'opacity-45' : undefined}>{children}</span>
      <span aria-hidden="true" className="whitespace-nowrap lg:pointer-events-none lg:absolute lg:right-full lg:top-1/2 lg:mr-2 lg:-translate-y-1/2 lg:rounded-full lg:bg-ink lg:px-3 lg:py-1.5 lg:font-semibold lg:text-canvas lg:opacity-0 lg:transition-opacity lg:group-hover:opacity-100 lg:group-focus-visible:opacity-100">{label}</span>
    </button>
  )
}

/** Cột nút bên phải của trang (màn hẹp: một hàng nút dưới tiêu đề).. */
export function ToolRail({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 lg:sticky lg:top-[88px] lg:z-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mb-0 lg:w-14 lg:flex-col lg:gap-3 lg:self-start">
      {children}
    </div>
  )
}
