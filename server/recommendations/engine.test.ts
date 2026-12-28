import { describe, expect, it } from 'vitest'
import { context, garment, outfit } from './__tests__/helpers.js'
import { recommendOutfits, swapOutfitSlot } from './engine.js'
import { VIBES, type EngineGarment } from './types.js'

const wardrobe = (): EngineGarment[] => [
  garment('white-tee', 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 1, colors: ['white'], fit: 'regular', material: 'cotton' }),
  garment('black-tee', 'tops', { subType: 't_shirt', styles: ['casual', 'street'], formality: 2, warmth: 1, colors: ['black'], fit: 'loose', material: 'cotton' }),
  garment('jeans', 'bottoms', { subType: 'jeans', styles: ['casual', 'street'], formality: 2, warmth: 2, colors: ['blue'], fit: 'regular', material: 'denim' }),
  garment('chinos', 'bottoms', { subType: 'trousers', styles: ['casual'], formality: 2, warmth: 2, colors: ['beige'], fit: 'regular', material: 'cotton' }),
  garment('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
]

describe('recommendOutfits', () => {
  it('không bao giờ trả bộ áo bóng đá cùng đồ truyền thống, với mọi tính chất', () => {
    const items = [
      ...wardrobe(),
      garment('jersey', 'tops', { styles: ['sport', 'casual'], formality: 2, warmth: 1, colors: ['red'] }),
      garment('kimono', 'outerwear', { subType: 'kimono', styles: ['traditional', 'casual'], formality: 2, warmth: 2, colors: ['purple'] }, 'set-1'),
      garment('hakama', 'bottoms', { subType: 'hakama', styles: ['traditional'], formality: 2, warmth: 2, colors: ['black'] }, 'set-1'),
      garment('geta', 'shoes', { subType: 'geta', styles: ['traditional'], formality: 2, warmth: 1, colors: ['white'] }, 'set-1'),
    ]
    for (const vibe of VIBES) {
      for (const temperatureC of [12, 24, 33]) {
        const { outfits } = recommendOutfits(items, context({ vibe, weather: { temperatureC, condition: 'cloudy' } }), 6)
        for (const result of outfits) {
          const ids = [result.slots.tops, result.slots.outerwear, result.slots.bottoms, result.slots.shoes].map((item) => item?.id)
          const hasTraditional = ids.some((id) => id === 'kimono' || id === 'hakama' || id === 'geta')
          expect(ids.includes('jersey') && hasTraditional).toBe(false)
        }
      }
    }
  })

  it('tính chất Truyền thống chỉ trả bộ toàn đồ truyền thống', () => {
    const items = [
      ...wardrobe(),
      garment('kimono', 'onepiece', { subType: 'kimono', styles: ['traditional'], formality: 3, warmth: 2, colors: ['purple'] }, 'set-1'),
      garment('hakama', 'bottoms', { subType: 'hakama', styles: ['traditional'], formality: 3, warmth: 2, colors: ['black'] }, 'set-1'),
      garment('geta', 'shoes', { subType: 'geta', styles: ['traditional'], formality: 3, warmth: 2, colors: ['white'] }, 'set-1'),
    ]
    const { outfits } = recommendOutfits(items, context({ vibe: 'traditional' }), 6)
    expect(outfits.length).toBeGreaterThan(0)
    for (const result of outfits) {
      expect([result.slots.onepiece, result.slots.bottoms, result.slots.shoes].every((item) => !item || item.attributes?.styles.includes('traditional'))).toBe(true)
    }
  })

  it('thử giày ngoài nhóm đầu trước khi gợi ý thiếu giày', () => {
    // Trời mưa: 12 đôi da lộn (được ưa thích hơn) đều hỏng HC-09, chỉ đôi loafer ngoài nhóm đầu dùng được.
    const items = [
      garment('tee', 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
      garment('jeans', 'bottoms', { subType: 'jeans', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'] }),
      ...Array.from({ length: 12 }, (_, i) => garment(`suede-${i}`, 'shoes', { subType: 'suede_shoes', styles: ['casual', 'street'], formality: 2, warmth: 2, colors: ['brown'] })),
      garment('loafers', 'shoes', { subType: 'loafers', styles: ['office'], formality: 2, warmth: 2, colors: ['black'] }),
    ]
    const { outfits } = recommendOutfits(items, context({ weather: { temperatureC: 24, condition: 'rainy' } }), 3)
    expect(outfits.length).toBeGreaterThan(0)
    expect(outfits.every((result) => result.slots.shoes?.id === 'loafers')).toBe(true)
  })

  it('quá mốc dừng thì không dò tiếp giày ngoài nhóm đầu', () => {
    const items = [
      ...wardrobe().filter((item) => item.category !== 'shoes'),
      ...Array.from({ length: 12 }, (_, i) => garment(`suede-${i}`, 'shoes', { subType: 'suede_shoes', styles: ['casual', 'street'], formality: 2, warmth: 2, colors: ['brown'] })),
      garment('loafers', 'shoes', { subType: 'loafers', styles: ['office'], formality: 2, warmth: 2, colors: ['black'] }),
    ]
    const rainy = context({ weather: { temperatureC: 24, condition: 'rainy' } })
    const { outfits } = recommendOutfits(items, rainy, 3, { deadline: 0 })
    expect(outfits.every((result) => !result.slots.shoes)).toBe(true)
  })

  it('món AI gắn trái mùa xuống sau món đúng mùa', () => {
    const items = [
      garment('winter-tee', 'tops', { subType: 't_shirt', styles: ['casual', 'street'], formality: 2, warmth: 2, seasons: ['winter'], colors: ['white'] }),
      garment('summer-tee', 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 2, seasons: ['summer'], colors: ['white'] }),
      garment('jeans', 'bottoms', { subType: 'jeans', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'] }),
      garment('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
    ]
    const { outfits } = recommendOutfits(items, context({ weather: { temperatureC: 30, condition: 'sunny' } }), 2)
    expect(outfits[0]?.slots.tops?.id).toBe('summer-tee')
  })

  it('gợi ý túi/trang sức hợp tính chất và không lặp cùng phụ kiện giữa các bộ', () => {
    const items = [
      ...['a', 'b', 'c'].map((id) => garment(`tee-${id}`, 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] })),
      garment('jeans', 'bottoms', { subType: 'jeans', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'] }),
      garment('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
      garment('bag-1', 'accessories', { subType: 'bag', styles: ['casual'], formality: 2, colors: ['black'] }),
      garment('bag-2', 'accessories', { subType: 'bag', styles: ['casual'], formality: 2, colors: ['beige'] }),
      garment('ring', 'accessories', { subType: 'jewelry', styles: ['casual'], formality: 2, colors: ['white'] }),
      garment('gala-clutch', 'accessories', { subType: 'bag', styles: ['formal'], formality: 5, colors: ['black'] }),
    ]
    const { outfits } = recommendOutfits(items, context(), 3)
    expect(outfits.length).toBe(3)
    const picked = outfits.map((result) => result.slots.accessories.find((item) => item.id !== 'belt')?.id)
    expect(picked.every(Boolean)).toBe(true)
    expect(new Set(picked).size).toBe(3)
    expect(picked).not.toContain('gala-clutch')
  })

  it('tủ rỗng trả outfits rỗng và gaps đủ ba ô', () => {
    const result = recommendOutfits([], context(), 5)
    expect(result.outfits).toEqual([])
    expect(result.gaps.map((gap) => gap.slot).sort()).toEqual(['bottoms', 'shoes', 'tops'])
    expect(result.missingShoes).toBe(true)
  })

  it('tủ chưa có giày vẫn gợi ý và báo missingShoes', () => {
    const items = wardrobe().filter((item) => item.category !== 'shoes')
    const result = recommendOutfits(items, context(), 5)
    expect(result.outfits.length).toBeGreaterThan(0)
    expect(result.missingShoes).toBe(true)
    expect(result.outfits.every((item) => !item.slots.shoes)).toBe(true)
  })

  it('món attributes null vẫn được gợi ý', () => {
    const items = [garment('a', 'tops', null), garment('b', 'bottoms', null), garment('c', 'shoes', null)]
    expect(recommendOutfits(items, context(), 5).outfits.length).toBeGreaterThan(0)
  })

  it('không trả bộ dưới 55 điểm, và điểm khớp mức', () => {
    const { outfits } = recommendOutfits(wardrobe(), context(), 6)
    for (const result of outfits) {
      expect(result.score).toBeGreaterThanOrEqual(55)
      expect(result.tier).toBe(result.score >= 85 ? 'excellent' : result.score >= 70 ? 'good' : 'acceptable')
    }
  })

  it('tủ 1000 món trả trong dưới 400ms', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]!
    const colors = ['white', 'black', 'gray', 'navy', 'beige', 'red', 'blue', 'green', 'brown', 'pink'] as const
    const styles = ['casual', 'street', 'office', 'formal', 'sport', 'party'] as const
    const make = (category: EngineGarment['category'], count: number) => Array.from({ length: count }, (_, index) => garment(`${category}-${index}`, category, {
      styles: [pick(styles)], formality: (1 + Math.floor(random() * 5)) as 1 | 2 | 3 | 4 | 5, warmth: (1 + Math.floor(random() * 5)) as 1 | 2 | 3 | 4 | 5,
      colors: [pick(colors)], fit: pick(['tight', 'regular', 'loose'] as const),
    }))
    const items = [...make('tops', 300), ...make('bottoms', 300), ...make('outerwear', 150), ...make('shoes', 150), ...make('accessories', 100)]
    const started = performance.now()
    recommendOutfits(items, context({ vibe: 'smart', weather: { temperatureC: 20, condition: 'cloudy' } }), 5)
    expect(performance.now() - started).toBeLessThan(400)
  })
})

describe('swapOutfitSlot', () => {
  it('đổi áo, giữ nguyên quần và giày', () => {
    const items = wardrobe()
    const current = outfit({ tops: items[0], bottoms: items[2], shoes: items[4] })
    const swapped = swapOutfitSlot(items, current, 'tops', context())
    expect(swapped?.slots.tops?.id).toBe('black-tee')
    expect(swapped?.slots.bottoms?.id).toBe('jeans')
    expect(swapped?.slots.shoes?.id).toBe('sneakers')
  })

  it('trả null khi không còn áo hợp lệ', () => {
    const items = wardrobe().filter((item) => item.id !== 'black-tee')
    const current = outfit({ tops: items[0], bottoms: items[1], shoes: items[3] })
    expect(swapOutfitSlot(items, current, 'tops', context())).toBeNull()
  })

  it('khi hết thời gian vẫn đã xét những thân bộ triển vọng nhất, gồm cả đồ một mảnh', () => {
    const items = [
      ...Array.from({ length: 30 }, (_, index) => garment(`top-${index}`, 'tops', { styles: ['casual'], formality: 2, warmth: 2, colors: ['gray'] })),
      ...Array.from({ length: 30 }, (_, index) => garment(`bottom-${index}`, 'bottoms', { styles: ['casual'], formality: 2, warmth: 2, colors: ['gray'] })),
      garment('dress', 'onepiece', { subType: 'dress', styles: ['casual', 'street'], formality: 2, warmth: 2, colors: ['navy'] }),
      garment('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
    ]
    const ctx = context({ profile: { ...context().profile, favoriteColors: ['navy'], favoriteStyles: ['street'] } })
    // -1: hết giờ ngay sau thân bộ đầu tiên, bất kể máy nhanh hay chậm. Với 0, máy nhanh xong nhiều thân bộ
    // trong cùng 1ms, các bộ áo + quần điểm cao đẩy váy ra khỏi 5 bộ đầu nên test chập chờn.
    const { outfits } = recommendOutfits(items, ctx, 5, { timeBudgetMs: -1 })
    expect(outfits.some((item) => item.slots.onepiece?.id === 'dress')).toBe(true)
  })

  it('tủ có giày nhưng không đôi nào dùng được vẫn gợi ý và báo thiếu giày', () => {
    const items = [...wardrobe().filter((item) => item.category !== 'shoes'), garment('red-shoes', 'shoes', { subType: 'sneakers', formality: 2, warmth: 2, colors: ['red'] })]
    const result = recommendOutfits(items, context({ profile: { ...context().profile, bannedColors: ['red'] } }), 5)
    expect(result.outfits.length).toBeGreaterThan(0)
    expect(result.missingShoes).toBe(true)
  })

  it('trời mưa mà chỉ có giày da lộn vẫn gợi ý phần quần áo', () => {
    const items = [...wardrobe().filter((item) => item.category !== 'shoes'), garment('suede', 'shoes', { subType: 'suede_shoes', formality: 2, warmth: 2, colors: ['brown'] })]
    const result = recommendOutfits(items, context({ weather: { temperatureC: 24, condition: 'rainy' } }), 5)
    expect(result.outfits.length).toBeGreaterThan(0)
    expect(result.outfits.every((item) => !item.slots.shoes)).toBe(true)
  })

  it('ghép yếm với áo bên trong và áo dài với quần', () => {
    const items = [
      ...wardrobe(),
      garment('overalls', 'onepiece', { subType: 'overalls', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'] }),
      garment('aodai', 'onepiece', { subType: 'ao_dai', styles: ['traditional'], formality: 3, warmth: 2, colors: ['white'] }),
      garment('silk-pants', 'bottoms', { subType: 'trousers', styles: ['traditional'], formality: 3, warmth: 2, colors: ['white'] }),
      garment('heels', 'shoes', { subType: 'heels', styles: ['traditional'], formality: 3, warmth: 2, colors: ['white'] }),
    ]
    const everyday = recommendOutfits(items, context(), 6).outfits
    expect(everyday.some((item) => item.slots.onepiece?.id === 'overalls' && item.slots.tops)).toBe(true)
    const traditional = recommendOutfits(items, context({ vibe: 'traditional' }), 6).outfits
    expect(traditional.some((item) => item.slots.onepiece?.id === 'aodai' && item.slots.bottoms?.id === 'silk-pants')).toBe(true)
  })

  it('preferLight ưu tiên quần short khi đi biển', () => {
    const items = [...wardrobe(), garment('shorts', 'bottoms', { subType: 'shorts', styles: ['casual'], formality: 2, warmth: 1, colors: ['beige'] })]
    const ctx = context({ weather: { temperatureC: 31, condition: 'sunny' }, preferLight: true })
    expect(recommendOutfits(items, ctx, 3).outfits[0]?.slots.bottoms?.id).toBe('shorts')
  })
})

describe('swapOutfitSlot với bộ gốc', () => {
  it('đổi đồ một mảnh của bộ gốc thì bỏ quần cùng bộ thay vì trả null', () => {
    const kimono = garment('kimono', 'onepiece', { subType: 'kimono', styles: ['traditional'], formality: 3, warmth: 2, colors: ['purple'] }, 'set-1')
    const hakama = garment('hakama', 'bottoms', { subType: 'hakama', styles: ['traditional'], formality: 3, warmth: 2, colors: ['black'] }, 'set-1')
    const yukata = garment('yukata', 'onepiece', { subType: 'kimono', styles: ['traditional'], formality: 3, warmth: 2, colors: ['blue'] })
    const geta = garment('geta', 'shoes', { subType: 'geta', styles: ['traditional'], formality: 3, warmth: 2, colors: ['white'] })
    const swapped = swapOutfitSlot([kimono, hakama, yukata, geta], outfit({ onepiece: kimono, bottoms: hakama, shoes: geta }), 'onepiece', context({ vibe: 'traditional' }))
    expect(swapped?.slots.onepiece?.id).toBe('yukata')
  })
})

describe('recommendOutfits: đa dạng, bỏ qua và khám phá', () => {
  const bigWardrobe = (): EngineGarment[] => [
    ...['white', 'black', 'gray', 'navy', 'beige'].map((color) =>
      garment(`tee-${color}`, 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 1, colors: [color], fit: 'regular', material: 'cotton' })),
    garment('jeans', 'bottoms', { subType: 'jeans', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'], fit: 'regular', material: 'denim' }),
    garment('chinos', 'bottoms', { subType: 'trousers', styles: ['casual'], formality: 2, warmth: 2, colors: ['beige'], fit: 'regular', material: 'cotton' }),
    garment('shorts', 'bottoms', { subType: 'shorts', styles: ['casual'], formality: 2, warmth: 1, colors: ['black'], fit: 'regular', material: 'cotton' }),
    garment('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
    garment('loafers', 'shoes', { subType: 'loafers', styles: ['casual'], formality: 2, warmth: 2, colors: ['black'] }),
    garment('canvas', 'shoes', { subType: 'canvas_shoes', styles: ['casual'], formality: 2, warmth: 2, colors: ['gray'] }),
  ]

  it('một đôi giày hay một chiếc quần xuất hiện tối đa 2 lần trong 5 bộ khi tủ đủ đồ', () => {
    const { outfits } = recommendOutfits(bigWardrobe(), context(), 5)
    expect(outfits).toHaveLength(5)
    for (const slot of ['shoes', 'bottoms'] as const) {
      const counts = new Map<string, number>()
      for (const item of outfits) counts.set(item.slots[slot]!.id, (counts.get(item.slots[slot]!.id) ?? 0) + 1)
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(2)
    }
  })

  it('tủ ít đồ vẫn đủ bộ: nới giới hạn lặp khi cần (một đôi giày cho cả 4 bộ)', () => {
    const { outfits } = recommendOutfits(wardrobe(), context(), 4)
    expect(outfits).toHaveLength(4)
    expect(outfits.every((item) => item.slots.shoes?.id === 'sneakers')).toBe(true)
  })

  it('không gợi ý lại bộ đã bỏ qua trong phiên', () => {
    const first = recommendOutfits(bigWardrobe(), context(), 5).outfits
    const skipped = first.map((item) => item.id)
    const next = recommendOutfits(bigWardrobe(), context(), 5, { excludeOutfitIds: skipped }).outfits
    expect(next.length).toBeGreaterThan(0)
    expect(next.some((item) => skipped.includes(item.id))).toBe(false)
  })

  it('bộ có món chưa phân tích xếp sau bộ tương đương đã biết rõ', () => {
    const items = [
      garment('known', 'tops', { subType: 't_shirt', styles: ['casual'], formality: 2, warmth: 1, colors: ['white'], fit: 'regular', material: 'cotton' }),
      garment('unknown', 'tops', { colors: ['white'], warmth: 1 }),
      garment('jeans', 'bottoms', { subType: 'jeans', styles: ['casual'], formality: 2, warmth: 2, colors: ['blue'], fit: 'regular', material: 'denim' }),
      garment('sneakers', 'shoes', { subType: 'sneakers', styles: ['casual'], formality: 2, warmth: 2, colors: ['white'] }),
    ]
    expect(recommendOutfits(items, context(), 2).outfits[0]?.slots.tops?.id).toBe('known')
  })

  it('bộ được mặc/lưu nhiều được cộng điểm, bộ hay bị bỏ qua bị trừ', () => {
    const base = recommendOutfits(bigWardrobe(), context(), 5).outfits
    const top = base[0]!
    const pair = [top.slots.tops!.id, top.slots.bottoms!.id].sort().join('|')
    const disliked = recommendOutfits(bigWardrobe(), context({ affinity: { items: {}, pairs: { [pair]: -0.8 }, eventCount: 6 } }), 5).outfits
    expect(disliked[0]?.id).not.toBe(top.id)
    const liked = recommendOutfits(bigWardrobe(), context({ affinity: { items: {}, pairs: { [pair]: 0.8 }, eventCount: 6 } }), 5).outfits
    expect(liked[0]?.id).toBe(top.id)
    expect(liked[0]!.score).toBeGreaterThan(top.score)
  })

  it('khám phá có kiểm soát: không truyền nguồn ngẫu nhiên thì kết quả cố định', () => {
    const a = recommendOutfits(bigWardrobe(), context(), 5).outfits.map((item) => item.id)
    const b = recommendOutfits(bigWardrobe(), context(), 5).outfits.map((item) => item.id)
    expect(a).toEqual(b)
    let seed = 1
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const explored = recommendOutfits(bigWardrobe(), context(), 5, { random }).outfits
    expect(explored).toHaveLength(5)
  })
})
