import { describe, expect, it } from 'vitest'
import type { Garment } from '../../../types/fitting-room'
import { generateSmartShoppingList } from './shopping-assistant'

describe('Shopping Assistant', () => {
  it('generates high priority essentials when wardrobe is empty', () => {
    const list = generateSmartShoppingList([])
    expect(list.length).toBeGreaterThan(0)

    const top = list.find((i) => i.category === 'tops')
    const bottom = list.find((i) => i.category === 'bottoms')
    const shoe = list.find((i) => i.category === 'shoes')
    const outer = list.find((i) => i.category === 'outerwear')

    expect(top).toBeDefined()
    expect(top?.priority).toBe('high')
    expect(bottom).toBeDefined()
    expect(bottom?.priority).toBe('high')
    expect(shoe).toBeDefined()
    expect(outer).toBeDefined()
  })

  it('recommends bottoms with high priority when wardrobe only has tops', () => {
    const garments: Garment[] = [
      {
        id: 't-1',
        name: 'Áo thun trắng basic',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
      {
        id: 't-2',
        name: 'Áo sơ mi xanh',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const list = generateSmartShoppingList(garments)
    const bottomItem = list.find((i) => i.category === 'bottoms')
    expect(bottomItem).toBeDefined()
    expect(bottomItem?.priority).toBe('high')

    // Không gợi ý thêm áo cơ bản vì đã có áo
    const topEssential = list.find((i) => i.id === 'shop-top-1')
    expect(topEssential).toBeUndefined()
  })

  it('recommends tops with high priority when wardrobe only has bottoms', () => {
    const garments: Garment[] = [
      {
        id: 'b-1',
        name: 'Quần tây đen dáng suông',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const list = generateSmartShoppingList(garments)
    const topItem = list.find((i) => i.category === 'tops')
    expect(topItem).toBeDefined()
    expect(topItem?.priority).toBe('high')
  })

  it('recommends outerwear with high priority in cool/cold weather', () => {
    const garments: Garment[] = [
      {
        id: 't-1',
        name: 'Áo sơ mi trắng',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
      {
        id: 'b-1',
        name: 'Quần jeans xanh',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const coolWeatherList = generateSmartShoppingList(garments, {
      temperatureC: 18,
      condition: 'cold',
    })
    const outerItem = coolWeatherList.find((i) => i.category === 'outerwear')
    expect(outerItem).toBeDefined()
    expect(outerItem?.priority).toBe('high')
  })

  it('recommends light contrast pieces when wardrobe has palette gap', () => {
    const darkGarments: Garment[] = [
      {
        id: 't-1',
        name: 'Áo thun đen tối màu',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
      {
        id: 'b-1',
        name: 'Quần jean đen than',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const list = generateSmartShoppingList(darkGarments)
    const paletteItem = list.find((i) => i.id === 'shop-palette-1')
    expect(paletteItem).toBeDefined()
    expect(paletteItem?.colorRecommendation).toContain('Trắng')
  })

  it('handles null or undefined input safely without throwing', () => {
    expect(() => generateSmartShoppingList(null)).not.toThrow()
    expect(() => generateSmartShoppingList(undefined)).not.toThrow()
  })
})
