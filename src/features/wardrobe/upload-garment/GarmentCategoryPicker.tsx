import { useId, useState } from 'react'
import { featureEnabled } from '../../../lib/features'
import { garmentCategoryLabels, type GarmentCategory } from '../../../types/fitting-room'
import { t } from '../../../i18n'
import type { AddGarmentCategory } from './types'

const optionClass = (checked: boolean) =>
  'truncate rounded-lg border px-2 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100 disabled:opacity-50 ' +
  (checked ? 'border-sage-500 bg-sage-100 text-sage-800' : 'border-black/10 bg-white text-ink/65 hover:border-black/25')

/** Chọn loại đồ khi thêm món; "Thêm tất cả" = AI tách mọi món có trong một ảnh. */
export function GarmentCategoryPicker({ value, onChange, disabled = false, narrow = false, guideId }: {
  value: AddGarmentCategory
  onChange: (value: AddGarmentCategory) => void
  disabled?: boolean
  /** Khung hẹp (cột bên phải Tủ đồ): xếp 2 cột để tên loại không bị cắt. */
  narrow?: boolean
  guideId?: string
}) {
  const labelId = useId()
  const hintId = useId()
  const [hintOpen, setHintOpen] = useState(false)
  return (
    <div role="radiogroup" aria-labelledby={labelId} data-guide={guideId}>
      <p id={labelId} className="mb-1.5 text-xs font-bold text-ink/75">{t('Loại đồ')}</p>
      <div className={'grid gap-1.5 ' + (narrow ? 'grid-cols-2' : 'grid-cols-3')}>
        {(Object.keys(garmentCategoryLabels) as GarmentCategory[]).map((category) => (
          <button
            key={category}
            type="button"
            role="radio"
            aria-checked={value === category}
            disabled={disabled}
            onClick={() => onChange(category)}
            className={optionClass(value === category)}
          >
            {garmentCategoryLabels[category]}
          </button>
        ))}
      </div>
      {featureEnabled('ai_extract') && (
        <div className="relative mt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={value === 'all'}
            aria-describedby={hintId}
            disabled={disabled}
            onClick={() => onChange('all')}
            className={'min-w-0 flex-1 ' + optionClass(value === 'all')}
          >
            {t('Thêm tất cả')}
          </button>
          <button
            type="button"
            aria-label={t('Thêm tất cả là gì?')}
            aria-describedby={hintId}
            onClick={() => setHintOpen(true)}
            onPointerEnter={() => setHintOpen(true)}
            onPointerLeave={() => setHintOpen(false)}
            onFocus={() => setHintOpen(true)}
            onBlur={() => setHintOpen(false)}
            className="grid size-6 shrink-0 place-items-center rounded-full border border-black/15 text-[11px] font-bold text-ink/65 transition hover:border-black/30 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100"
          >
            ?
          </button>
          <span
            id={hintId}
            role="tooltip"
            className={'pointer-events-none absolute bottom-full right-0 z-10 mb-1.5 max-w-full rounded-lg bg-ink px-3 py-2 text-xs font-medium leading-snug text-canvas shadow-lg ' + (hintOpen ? '' : 'invisible')}
          >
            {t('Thêm tất cả các món đồ có trong ảnh')}
          </span>
        </div>
      )}
    </div>
  )
}
