import { formatScoreVi } from './engine.js'
import type { OutfitScoreBreakdown } from './types.js'

export const scoreCriteria = {
  color: { label: 'Hòa hợp màu sắc', max: 30 },
  silhouette: { label: 'Tỷ lệ phom dáng', max: 25 },
  formality: { label: 'Độ trang trọng và họa tiết', max: 20 },
  weather: { label: 'Thời tiết', max: 15 },
  contrast: { label: 'Tương phản sáng tối', max: 10 },
} satisfies Record<keyof OutfitScoreBreakdown['axes'], { label: string; max: number }>

export function compareOutfitScores(before: OutfitScoreBreakdown, after: OutfitScoreBreakdown) {
  const vetoReason = before.vetoReason ?? after.vetoReason
  const criteria = before.vetoed || after.vetoed ? [] :
    (Object.keys(scoreCriteria) as Array<keyof typeof scoreCriteria>).map(key => {
      const difference = Number((after.axes[key] - before.axes[key]).toFixed(2))
      return {
        label: scoreCriteria[key].label,
        change: difference === 0 ? '0' : `${difference > 0 ? '+' : '−'}${formatScoreVi(Math.abs(difference))}`,
      }
    })

  return { before: before.formattedScore, after: after.formattedScore, criteria, vetoReason }
}

export type OutfitScoreComparison = ReturnType<typeof compareOutfitScores>
