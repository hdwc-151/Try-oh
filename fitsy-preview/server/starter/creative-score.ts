import type { GarmentCategory } from './types.js'

export const mixModes = ['safe', 'balanced', 'creative'] as const
export type MixMode = typeof mixModes[number]

type Piece = { id: string; category: GarmentCategory }

const noveltyWeight = { safe: 0.2, balanced: 0.35, creative: 0.5 } satisfies Record<MixMode, number>
const repeatWeight = { safe: 0, balanced: 3, creative: 6 } satisfies Record<MixMode, number>
const round = (value: number) => Math.round(value * 100) / 100

export function mixKey(pieces: readonly Piece[]) {
  return pieces.map(piece => piece.id).sort().join(',')
}

export function scoreCreativeMix(
  harmony: number,
  pieces: readonly Piece[],
  reference: readonly Piece[],
  mode: MixMode,
  recent: readonly string[] = [],
) {
  const baseline = new Map(reference.map(piece => [piece.category, piece.id]))
  const next = new Map(pieces.map(piece => [piece.category, piece.id]))
  const slots = new Set([...baseline.keys(), ...next.keys()])
  const changes = [...slots].filter(slot => baseline.get(slot) !== next.get(slot)).length
  const novelty = slots.size ? round(changes * 100 / slots.size) : 0
  const key = mixKey(pieces)
  const repeats = Math.min(2, recent.filter(item => item === key).length)
  const repetitionPenalty = repeats * repeatWeight[mode]
  const weight = noveltyWeight[mode]
  const score = round(Math.max(0, Math.min(100, harmony * (1 - weight) + novelty * weight - repetitionPenalty)))
  return { harmony, novelty, repetitionPenalty, score }
}
