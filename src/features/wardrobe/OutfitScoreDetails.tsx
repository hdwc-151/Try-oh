import { formatScoreVi } from '../../plugins/outfit-rule-engine/engine'
import type { OutfitScoreBreakdown } from '../../plugins/outfit-rule-engine/types'

const criteria = {
  color: { label: 'Hòa hợp màu sắc', max: 30 },
  silhouette: { label: 'Tỷ lệ phom dáng', max: 25 },
  formality: { label: 'Độ trang trọng và họa tiết', max: 20 },
  weather: { label: 'Thời tiết', max: 15 },
  contrast: { label: 'Tương phản sáng tối', max: 10 },
} satisfies Record<keyof OutfitScoreBreakdown['axes'], { label: string; max: number }>

export function OutfitScoreDetails({ result, temperatureC }: { result: OutfitScoreBreakdown; temperatureC?: number }) {
  if (result.vetoed) return null

  return (
    <details className="mt-2 rounded-lg border border-black/10 px-3 py-2">
      <summary className="cursor-pointer text-xs font-bold">Xem điểm theo tiêu chí</summary>
      <dl className="mt-2 space-y-2">
        {Object.entries(result.axes).map(([key, value]) => {
          const { label, max } = criteria[key as keyof typeof criteria]
          return (
            <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
              <dt className="text-xs">{label}</dt>
              <dd className="text-xs tabular-nums">{formatScoreVi(value)} / {max}</dd>
              <div aria-hidden="true" className="col-span-2 mt-1 h-1 overflow-hidden rounded bg-black/10">
                <div className="h-full bg-ink" style={{ width: `${100 * value / max}%` }} />
              </div>
            </div>
          )
        })}
      </dl>
      <p className="mt-2 text-xs">{temperatureC === undefined
        ? 'Chưa chọn thời tiết nên tiêu chí này dùng điểm mặc định.'
        : `Điểm thời tiết dựa trên nhiệt độ bạn nhập: ${temperatureC} °C.`}</p>
    </details>
  )
}
