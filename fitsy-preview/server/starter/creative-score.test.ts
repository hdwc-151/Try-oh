import { expect, it } from 'vitest'
import { STARTER_CLOSET_ITEMS } from './catalog.js'
import { preview } from './closet.js'
import { mixKey, scoreCreativeMix } from './creative-score.js'

it('scores novelty against the same reference and penalizes repeated combinations', () => {
  const top = { id: 'white', category: 'top' } as const
  const bottom = { id: 'jeans', category: 'bottom' } as const
  const candidate = [{ ...top, id: 'black' }, bottom]
  const reference = [top, bottom]
  const first = scoreCreativeMix(90, candidate, reference, 'creative')
  const repeated = scoreCreativeMix(90, candidate, reference, 'creative', [mixKey(candidate)])
  expect(first).toEqual({ harmony: 90, novelty: 50, repetitionPenalty: 0, score: 70 })
  expect(repeated.score).toBe(64)
})

it('offers a valid alternative through the existing closet API without changing locked items', () => {
  const closet = { revision: 0, itemIds: [] }
  const top = STARTER_CLOSET_ITEMS.find(item => item.category === 'top')!
  const bottom = STARTER_CLOSET_ITEMS.find(item => item.category === 'bottom')!
  const input = { itemIds: [top.id, bottom.id], lockedIds: [bottom.id], suggest: true }
  const result = preview(closet, { ...input, mode: 'balanced' })
  expect(result).toMatchObject({ changed: true, itemIds: [expect.not.stringMatching(top.id), bottom.id], creative: { novelty: 50 } })
  expect(preview(closet, input)?.creative).toBeUndefined()
  expect(preview(closet, { ...input, lockedIds: input.itemIds, mode: 'creative' })?.changed).toBe(false)
})
