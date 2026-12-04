import { describe, expect, it } from 'vitest'
import { matchGarments, matchOutfits } from './match.js'

describe('private catalog search', () => {
  const garments = [
    { id: '1', name: 'Áo sơ mi trắng', category: 'tops' },
    { id: '2', name: 'Túi đeo vai', category: 'accessories' },
    { id: '3', name: 'Áo sơ mi', category: 'tops' },
  ] as const

  it('prefers the exact name and supports accent-free category aliases', () => {
    expect(matchGarments(garments, '  AO SO MI  ').map(item => item.id)).toEqual(['3', '1'])
    expect(matchGarments(garments, 'phu kien').map(item => item.id)).toEqual(['2'])
    expect(matchGarments(garments, 'tui ĐEO vai').map(item => item.id)).toEqual(['2'])
    expect(matchGarments(garments, ';;;')).toEqual([])
  })

  it('finds a saved outfit by its title and its own garment names', () => {
    const outfits = [
      { title: 'Bộ đi làm', garmentIds: ['1'], backImageUrl: null },
      { title: 'Cuối tuần', garmentIds: ['2'], backImageUrl: '/back.webp' },
    ]
    expect(matchOutfits(outfits, garments, 'bo di lam')).toEqual([outfits[0]])
    expect(matchOutfits(outfits, garments, 'tui deo')).toEqual([outfits[1]])
    expect(matchOutfits(outfits, garments.slice(0, 1), 'tui deo')).toEqual([])
  })
})
