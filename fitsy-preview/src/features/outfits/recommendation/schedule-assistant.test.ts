import { describe, expect, it } from 'vitest'
import { inferOccasionFromEventText } from './schedule-assistant'
import { generateOutfitRecommendations } from './rule-engine'
import type { Garment } from '../../../types/fitting-room'

const mockGarments: Garment[] = [
  {
    id: 'top-1',
    name: 'Áo thun trắng basic cotton',
    category: 'tops',
    frontOriginalUrl: '',
    frontProcessedUrl: '',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '',
  },
  {
    id: 'top-sweater',
    name: 'Áo len cổ lọ dày xám',
    category: 'tops',
    frontOriginalUrl: '',
    frontProcessedUrl: '',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '',
  },
  {
    id: 'bot-shorts',
    name: 'Quần short phồng trắng',
    category: 'bottoms',
    frontOriginalUrl: '',
    frontProcessedUrl: '',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '',
  },
  {
    id: 'bot-trousers',
    name: 'Quần tây đen dáng suông',
    category: 'bottoms',
    frontOriginalUrl: '',
    frontProcessedUrl: '',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '',
  },
  {
    id: 'outer-heavy',
    name: 'Áo phao măng tô đại hàn',
    category: 'outerwear',
    frontOriginalUrl: '',
    frontProcessedUrl: '',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '',
  },
]

describe('Schedule & Event Assistant', () => {
  it('correctly infers beach / swimming trip context', () => {
    const res = inferOccasionFromEventText('đi bơi tại biển nha trang')
    expect(res.occasion).toBe('casual')
    expect(res.suggestedTemperatureC).toBeGreaterThanOrEqual(30)
    expect(res.preferShortsOrLight).toBe(true)
    expect(res.avoidHeavyLayers).toBe(true)
  })

  it('filters out heavy sweaters and coats when going to the beach', () => {
    const event = inferOccasionFromEventText('đi bơi tại biển nha trang')
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: {
        temperatureC: event.suggestedTemperatureC ?? 33,
        condition: event.suggestedCondition ?? 'sunny',
      },
      occasion: event.occasion,
      eventContext: {
        eventName: event.eventName,
        avoidHeavyLayers: event.avoidHeavyLayers,
        preferShortsOrLight: event.preferShortsOrLight,
      },
    })

    expect(recommendations.length).toBeGreaterThan(0)
    const topPick = recommendations[0]!
    // Tuyệt đối không chọn áo len cổ lọ
    expect(topPick.slots.tops!.id).not.toBe('top-sweater')
    // Ưu tiên quần shorts
    expect(topPick.slots.bottoms!.id).toBe('bot-shorts')
    // Không có áo khoác đại hàn
    expect(topPick.slots.outerwear).toBeFalsy()
    // Câu giải thích chứa tên sự kiện
    expect(topPick.explanation).toContain('đi bơi tại biển nha trang')
  })
})
