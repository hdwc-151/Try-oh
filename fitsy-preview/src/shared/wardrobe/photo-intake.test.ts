import { describe, expect, it } from 'vitest'
import { collectWardrobePhotos } from './photo-intake'

describe('wardrobe photo queue', () => {
  it('keeps valid photos in order and reports invalid and excess files separately', () => {
    const result = collectWardrobePhotos(['a', '', 'b', 'c', 'd'], 2, Boolean)
    expect(result).toEqual({ accepted: ['a', 'b', 'c'], rejected: 1, overflow: 1 })
  })

  it('cannot add photos when the current queue is full', () => {
    expect(collectWardrobePhotos(['a', 'b'], 5, Boolean))
      .toEqual({ accepted: [], rejected: 0, overflow: 2 })
  })
})
