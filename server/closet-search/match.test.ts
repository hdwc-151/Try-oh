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

  it('finds garments by AI attributes in Vietnamese or English, and by either AI name', () => {
    const closet = [
      { id: 'w', name: 'Áo trong 3', category: 'tops', attributes: { colors: ['white'], styles: ['office'], seasons: ['summer'], pattern: 'striped', subType: 'shirt', material: 'linen' } },
      { id: 'n', name: 'Áo khoác 1', category: 'outerwear', attributes: { colors: ['navy'], seasons: ['winter'], subType: 'puffer', warmth: 5, waterproof: true } },
      { id: 's', name: 'Giày trắng', category: 'shoes', names: { vi: 'Giày trắng', en: 'White sneakers' } },
      { id: 'x', name: 'Áo trong 4', category: 'tops', attributes: null },
    ] as const
    const ids = (query: string) => matchGarments(closet, query).map(item => item.id)
    expect(ids('áo màu trắng')).toEqual(['w'])
    expect(ids('ao trang')).toEqual(['w'])
    expect(ids('white').sort()).toEqual(['s', 'w'])
    expect(ids('đi làm')).toEqual(['w'])
    expect(ids('kẻ sọc')).toEqual(['w'])
    expect(ids('sơ mi lanh')).toEqual(['w'])
    expect(ids('mùa đông chống nước')).toEqual(['n'])
    expect(ids('xanh navy')).toEqual(['n'])
    expect(ids('áo phao')).toEqual(['n'])
    expect(ids('sneakers')).toEqual(['s'])
  })

  it('finds outfits through their garments’ attributes', () => {
    const closet = [{ id: 'r', name: 'Váy 1', category: 'onepiece', attributes: { colors: ['red'], styles: ['party'] } }] as const
    const outfits = [{ garmentIds: ['r'], backImageUrl: null }]
    expect(matchOutfits(outfits, closet, 'đi tiệc')).toEqual(outfits)
    expect(matchOutfits(outfits, closet, 'mùa đông')).toEqual([])
  })
})
