import { describe, expect, it } from 'vitest'
import type { Garment } from '../../../types/fitting-room'
import { analyzeClosetGaps } from './closet-gap-analyzer'

describe('Closet Gap Analyzer', () => {
  it('identifies missing tops when user only has bottoms', () => {
    const garments: Garment[] = [
      {
        id: 'bot-1',
        name: 'Quần tây đen',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
      {
        id: 'bot-2',
        name: 'Quần jean xanh',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const insights = analyzeClosetGaps(garments)
    expect(insights.length).toBeGreaterThan(0)
    expect(insights[0]?.title).toContain('Thiếu trang phục phần trên')
    expect(insights[0]?.benefitText).toContain('2 bộ outfit')
  })

  it('identifies missing outerwear in cold weather', () => {
    const garments: Garment[] = [
      {
        id: 'top-1',
        name: 'Áo thun trắng',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
      {
        id: 'bot-1',
        name: 'Quần tây đen',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const insights = analyzeClosetGaps(garments, { temperatureC: 16, condition: 'cold' })
    const outerGap = insights.find((i) => i.type === 'weather_gap')
    expect(outerGap).toBeDefined()
    expect(outerGap?.title).toContain('áo khoác')
  })

  it('identifies palette gap when all clothes are dark', () => {
    const garments: Garment[] = [
      {
        id: 'top-1',
        name: 'Áo thun đen basic',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
      {
        id: 'bot-1',
        name: 'Quần tây đen công sở',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const insights = analyzeClosetGaps(garments)
    const paletteGap = insights.find((i) => i.type === 'palette_gap')
    expect(paletteGap).toBeDefined()
    expect(paletteGap?.title).toContain('màu sáng')
  })
})
