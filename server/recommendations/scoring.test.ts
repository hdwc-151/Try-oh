import { describe, expect, it } from 'vitest'
import { context, garment, outfit } from './__tests__/helpers.js'
import { colorScore, learnedBonus, novelty, preferenceScore, proportionScore, RECENT_WORN_PENALTY, rankingPenalty, targetWarmth, tierOf, totalScore, UNANALYZED_PENALTY, weatherScore } from './scoring.js'

const tee = (attributes = {}) => garment('tee', 'tops', { subType: 't_shirt', warmth: 1, colors: ['white'], ...attributes })
const pants = (attributes = {}) => garment('pants', 'bottoms', { subType: 'trousers', warmth: 2, colors: ['black'], ...attributes })
const shoes = (attributes = {}) => garment('shoes', 'shoes', { subType: 'sneakers', warmth: 2, colors: ['gray'], ...attributes })

describe('targetWarmth', () => {
  it('ánh xạ nhiệt độ sang độ ấm mục tiêu theo file luật', () => {
    expect(targetWarmth(33)).toBe(1)
    expect(targetWarmth(28)).toBe(1.75)
    expect(targetWarmth(20)).toBe(2.75)
    expect(targetWarmth(12)).toBe(3.75)
    expect(targetWarmth(5)).toBe(4.75)
  })
})

describe('weatherScore', () => {
  it('áo len lúc 33°C kém hơn áo thun mỏng', () => {
    const hot = context({ weather: { temperatureC: 33, condition: 'sunny' } })
    const sweater = weatherScore(outfit({ tops: tee({ subType: 'sweater', warmth: 4, material: 'wool' }), bottoms: pants(), shoes: shoes() }), hot)
    const light = weatherScore(outfit({ tops: tee({ material: 'linen' }), bottoms: pants(), shoes: shoes() }), hot)
    expect(light).toBeGreaterThan(sweater)
    expect(light).toBeGreaterThanOrEqual(90)
  })

  it('trời mưa cộng điểm giày chống nước', () => {
    const rainy = context({ weather: { temperatureC: 24, condition: 'rainy' } })
    const dry = weatherScore(outfit({ tops: tee({ warmth: 2 }), outerwear: garment('jacket', 'outerwear', { warmth: 2 }), bottoms: pants(), shoes: shoes() }), rainy)
    const wet = weatherScore(outfit({ tops: tee({ warmth: 2 }), outerwear: garment('jacket', 'outerwear', { warmth: 2 }), bottoms: pants(), shoes: shoes({ waterproof: true }) }), rainy)
    expect(wet).toBeGreaterThan(dry)
  })
})

describe('proportionScore', () => {
  it('áo crop ôm + quần rộng điểm cao, ôm + ôm điểm thấp', () => {
    expect(proportionScore(outfit({ tops: tee({ length: 'crop', fit: 'tight' }), bottoms: pants({ fit: 'loose' }), shoes: shoes() }), context())).toBeGreaterThanOrEqual(95)
    expect(proportionScore(outfit({ tops: tee({ fit: 'tight' }), bottoms: pants({ fit: 'tight' }), shoes: shoes() }), context())).toBeLessThan(40)
  })

  it('thiếu phom thì tính như phối an toàn (regular + regular)', () => {
    expect(proportionScore(outfit({ tops: garment('a', 'tops', null), bottoms: garment('b', 'bottoms', null) }), context())).toBe(74)
  })
})

describe('colorScore', () => {
  it('bộ trung tính điểm cao, bốn màu nhấn điểm thấp', () => {
    expect(colorScore(outfit({ tops: tee(), bottoms: pants(), shoes: shoes() }))).toBeGreaterThanOrEqual(80)
    const loud = outfit({
      tops: tee({ colors: ['red'] }), bottoms: pants({ colors: ['green'] }),
      shoes: shoes({ colors: ['yellow'] }), outerwear: garment('jacket', 'outerwear', { colors: ['purple'] }),
    })
    expect(colorScore(loud)).toBeLessThan(20)
  })

  it('hai món họa tiết khác cỡ cùng màu được điểm, cùng cỡ bị trừ', () => {
    const mixed = colorScore(outfit({ tops: tee({ pattern: 'striped', patternScale: 'small', colors: ['navy'] }), bottoms: pants({ pattern: 'floral', patternScale: 'large', colors: ['navy'] }), shoes: shoes() }))
    const clash = colorScore(outfit({ tops: tee({ pattern: 'striped', patternScale: 'large', colors: ['navy'] }), bottoms: pants({ pattern: 'floral', patternScale: 'large', colors: ['red'] }), shoes: shoes() }))
    expect(mixed).toBeGreaterThan(clash)
  })
})

describe('preferenceScore', () => {
  it('màu yêu thích và phong cách hợp tính chất được cộng', () => {
    const base = preferenceScore(outfit({ tops: tee({ styles: ['casual'] }), bottoms: pants({ styles: ['casual'] }), shoes: shoes({ styles: ['casual'] }) }), context())
    const liked = preferenceScore(
      outfit({ tops: tee({ styles: ['casual'] }), bottoms: pants({ styles: ['casual'] }), shoes: shoes({ styles: ['casual'] }) }),
      context({ profile: { ...context().profile, favoriteColors: ['white'] } }),
    )
    expect(liked).toBeGreaterThan(base)
  })

  it('món vừa mặc bị hạ hạng (không đổi điểm hiển thị)', () => {
    const slots = outfit({ tops: tee(), bottoms: pants(), shoes: shoes() })
    const worn = context({ recentWornIds: ['tee', 'pants'] })
    expect(preferenceScore(slots, worn)).toBe(preferenceScore(slots, context()))
    expect(rankingPenalty(slots, worn)).toBe(2 * RECENT_WORN_PENALTY)
  })

  it('món chưa phân tích bị hạ hạng; món model đã điền kiểu thì không', () => {
    const unanalyzed = garment('raw', 'tops', { source: 'inferred', colors: [] })
    const filled = garment('filled', 'tops', { source: 'inferred', subType: 't_shirt', colors: [] })
    expect(rankingPenalty(outfit({ tops: unanalyzed, bottoms: pants() }), context())).toBe(UNANALYZED_PENALTY)
    expect(rankingPenalty(outfit({ tops: filled, bottoms: pants() }), context())).toBe(0)
  })

  it('cộng điểm gu học từ hành vi, kẹp trong khoảng cho phép', () => {
    const slots = outfit({ tops: tee(), bottoms: pants(), shoes: shoes() })
    expect(learnedBonus(slots, context({ affinity: { items: {}, pairs: { 'pants|tee': 1 }, eventCount: 10 } }))).toBe(5)
    expect(learnedBonus(slots, context({ affinity: { items: { tee: 1, pants: 1, shoes: 1 }, pairs: { 'pants|tee': 1, 'shoes|tee': 1 }, eventCount: 10 } }))).toBe(8)
    expect(learnedBonus(slots, context({ affinity: { items: { tee: -1, pants: -1 }, pairs: { 'pants|tee': -1, 'shoes|tee': -1, 'pants|shoes': -1 }, eventCount: 10 } }))).toBe(-12)
    expect(learnedBonus(slots, context())).toBe(0)
  })

  it('bộ đã có phản hồi ít được khám phá hơn bộ mới', () => {
    const slots = outfit({ tops: tee(), bottoms: pants(), shoes: shoes() })
    expect(novelty(slots, context())).toBe(1)
    expect(novelty(slots, context({ affinity: { items: {}, pairs: { 'pants|tee': 0.5 }, eventCount: 3 } }))).toBeLessThan(1)
  })
})

describe('colorScore với màu đo từ ảnh', () => {
  const withPalette = (id: string, category: 'tops' | 'bottoms' | 'shoes', hex: string) =>
    garment(id, category, { colors: [], palette: [{ hex, share: 1 }] })

  it('màu trung tính phối được với nhau, hai màu nhấn lệch tông bị trừ', () => {
    const neutral = colorScore(outfit({ tops: withPalette('t', 'tops', '#f2efe9'), bottoms: withPalette('b', 'bottoms', '#1f2a44'), shoes: withPalette('s', 'shoes', '#ffffff') }))
    const clash = colorScore(outfit({ tops: withPalette('t', 'tops', '#e02020'), bottoms: withPalette('b', 'bottoms', '#20c020'), shoes: withPalette('s', 'shoes', '#e0d020') }))
    expect(neutral).toBeGreaterThan(clash)
  })
})

describe('totalScore và tierOf', () => {
  it('tổng 25% mỗi phần, bộ gốc +5, kẹp 100', () => {
    expect(totalScore({ weather: 100, proportion: 100, color: 100, preference: 100 }, true)).toBe(100)
    expect(totalScore({ weather: 80, proportion: 60, color: 70, preference: 50 }, false)).toBe(65)
    expect(totalScore({ weather: 80, proportion: 60, color: 70, preference: 50 }, true)).toBe(70)
  })

  it('xếp mức theo ngưỡng 85/70/55', () => {
    expect(tierOf(85)).toBe('excellent')
    expect(tierOf(84)).toBe('good')
    expect(tierOf(55)).toBe('acceptable')
    expect(tierOf(54)).toBeNull()
  })
})
