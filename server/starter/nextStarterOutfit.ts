import { evaluateOutfit } from './engine.js'
import type { GarmentCategory, WardrobeItem, WeatherSnapshot } from './types.js'

/** Cycle through valid combinations for the occupied slots of the starter closet. */
export function nextStarterOutfit(
  catalog: readonly WardrobeItem[],
  selected: readonly WardrobeItem[],
  locked: ReadonlySet<GarmentCategory>,
  occasion?: string,
  weather?: WeatherSnapshot,
): WardrobeItem[] | undefined {
  let combinations: WardrobeItem[][] = [[]]
  for (const current of selected) {
    const choices = locked.has(current.category)
      ? [current]
      : catalog.filter(item => item.category === current.category)
    combinations = combinations.flatMap(items => choices.map(item => [...items, item]))
  }
  const ranked = combinations.map(items => ({ items, evaluation: evaluateOutfit(items, { occasion, weather }) }))
    .filter(candidate => !candidate.evaluation.vetoed)
    .sort((a, b) => b.evaluation.score - a.evaluation.score)

  const currentIndex = ranked.findIndex(({ items }) => items.every((item, i) => item.id === selected[i]?.id))
  if (!ranked.length || (currentIndex === 0 && ranked.length === 1)) return undefined
  return ranked[(currentIndex + 1) % ranked.length]?.items
}
