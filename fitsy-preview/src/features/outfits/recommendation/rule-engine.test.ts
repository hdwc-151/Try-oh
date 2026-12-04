import { describe, expect, it } from 'vitest'
import type { Garment } from '../../../types/fitting-room'
import { inferGarmentAttributes } from './attribute-inferrer'
import { generateOutfitRecommendations, getTemperatureBand, swapGarmentInOutfit } from './rule-engine'

const mockGarments: Garment[] = [
  {
    id: 'top-1',
    name: 'Áo thun trắng basic cotton',
    category: 'tops',
    frontOriginalUrl: '/mock/top1.jpg',
    frontProcessedUrl: '/mock/top1-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'top-2',
    name: 'Áo sơ mi Oxford xanh navy',
    category: 'tops',
    frontOriginalUrl: '/mock/top2.jpg',
    frontProcessedUrl: '/mock/top2-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'top-3',
    name: 'Áo len dệt kim cổ lọ dày',
    category: 'tops',
    frontOriginalUrl: '/mock/top3.jpg',
    frontProcessedUrl: '/mock/top3-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'bottom-1',
    name: 'Quần tây xám xếp ly dáng suông',
    category: 'bottoms',
    frontOriginalUrl: '/mock/bot1.jpg',
    frontProcessedUrl: '/mock/bot1-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'bottom-2',
    name: 'Quần jean xanh denim regular',
    category: 'bottoms',
    frontOriginalUrl: '/mock/bot2.jpg',
    frontProcessedUrl: '/mock/bot2-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'bottom-3',
    name: 'Quần short đùi thể thao đen',
    category: 'bottoms',
    frontOriginalUrl: '/mock/bot3.jpg',
    frontProcessedUrl: '/mock/bot3-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'outer-1',
    name: 'Áo khoác blazer đen dạ',
    category: 'outerwear',
    frontOriginalUrl: '/mock/out1.jpg',
    frontProcessedUrl: '/mock/out1-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'outer-2',
    name: 'Áo phao măng tô lông vũ siêu dày',
    category: 'outerwear',
    frontOriginalUrl: '/mock/out2.jpg',
    frontProcessedUrl: '/mock/out2-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'shoe-1',
    name: 'Giày sneaker trắng da cổ thấp',
    category: 'shoes',
    frontOriginalUrl: '/mock/shoe1.jpg',
    frontProcessedUrl: '/mock/shoe1-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'shoe-2',
    name: 'Giày loafer da nâu bóng',
    category: 'shoes',
    frontOriginalUrl: '/mock/shoe2.jpg',
    frontProcessedUrl: '/mock/shoe2-cut.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
]

describe('Rule-Based Outfit Recommendation Engine', () => {
  it('correctly infers attributes without external AI calls', () => {
    const shirt = inferGarmentAttributes(mockGarments[1]!) // Áo sơ mi Oxford xanh navy
    expect(shirt.color).toBe('blue')
    expect(shirt.formality).toBe(3) // Smart-casual
    expect(shirt.subType).toBe('shirt')

    const sweater = inferGarmentAttributes(mockGarments[2]!) // Áo len dệt kim cổ lọ dày
    expect(sweater.warmth).toBe(4)
    expect(sweater.subType).toBe('sweater')
  })

  it('correctly assigns temperature bands', () => {
    expect(getTemperatureBand(10)).toBe('freezing')
    expect(getTemperatureBand(18)).toBe('cold')
    expect(getTemperatureBand(23)).toBe('cool')
    expect(getTemperatureBand(27)).toBe('mild')
    expect(getTemperatureBand(34)).toBe('hot')
  })

  it('never recommends heavy puffer coats in hot weather (Hard Rule)', () => {
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: { temperatureC: 35, condition: 'sunny' },
      occasion: 'casual',
    })

    expect(recommendations.length).toBeGreaterThan(0)
    for (const rec of recommendations) {
      // Áo khoác ngoài không được là áo phao dày
      if (rec.slots.outerwear) {
        expect(rec.slots.outerwear.id).not.toBe('outer-2')
      }
      // Không được chọn áo len dày trong trời 35°C
      expect(rec.slots.tops!.id).not.toBe('top-3')
    }
  })

  it('favors warm layers in cold weather', () => {
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: { temperatureC: 15, condition: 'cold' },
      occasion: 'casual',
    })

    expect(recommendations.length).toBeGreaterThan(0)
    const topPick = recommendations[0]!
    expect(topPick.score).toBeGreaterThanOrEqual(60)
    expect(topPick.explanation).toContain('lạnh')
  })

  it('prioritizes smart-casual items for work occasion', () => {
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: { temperatureC: 24, condition: 'cloudy' },
      occasion: 'work',
    })

    expect(recommendations.length).toBeGreaterThan(0)
    const topPick = recommendations[0]!
    // Sơ mi hoặc quần tây nên được ưu tiên
    const hasWorkItem =
      topPick.slots.tops!.id === 'top-2' ||
      topPick.slots.bottoms!.id === 'bottom-1' ||
      topPick.slots.outerwear?.id === 'outer-1'
    expect(hasWorkItem).toBe(true)
    expect(topPick.tags).toContain('Đi làm 💼')
  })

  it('generates rich, natural Vietnamese explanations with tags', () => {
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: { temperatureC: 22, condition: 'cloudy' },
      occasion: 'casual',
    })

    const first = recommendations[0]!
    expect(first.explanation.length).toBeGreaterThan(20)
    expect(first.title).toBeDefined()
    expect(first.tags.length).toBeGreaterThan(0)
    expect(first.slots.tops).toBeDefined()
    expect(first.slots.bottoms).toBeDefined()
  })

  it('allows in-place swapping of a single slot while keeping others', () => {
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: { temperatureC: 22, condition: 'cloudy' },
      occasion: 'casual',
    })
    const initial = recommendations[0]!
    const originalTopId = initial.slots.tops!.id

    const swapped = swapGarmentInOutfit(
      initial,
      'tops',
      mockGarments,
      {
        weather: { temperatureC: 22, condition: 'cloudy' },
        occasion: 'casual',
      }
    )

    expect(swapped).not.toBeNull()
    expect(swapped?.slots.tops!.id).not.toBe(originalTopId)
    expect(swapped?.slots.bottoms!.id).toBe(initial.slots.bottoms!.id)
  })

  it('strictly enforces beach/swimming event context (no sweaters, no heavy outerwear, favors shorts)', () => {
    const recommendations = generateOutfitRecommendations(mockGarments, {
      weather: { temperatureC: 33, condition: 'sunny' },
      occasion: 'casual',
      eventContext: {
        eventName: 'Đi biển Nha Trang',
        hint: 'Đi biển: Thoáng mát',
        preferShortsOrLight: true,
        avoidHeavyLayers: true,
      },
    })

    expect(recommendations.length).toBeGreaterThan(0)
    for (const rec of recommendations) {
      // Must not have sweater
      expect(rec.slots.tops!.id).not.toBe('top-3')
      // Must not have outerwear
      expect(rec.slots.outerwear).toBeFalsy()
      // Đi biển không mang sneaker hay giày tây trong mockGarments
      expect(rec.slots.shoes).toBeFalsy()
      // Explanation should mention the event
      expect(rec.explanation).toContain('Đi biển Nha Trang')
    }
    // Top recommendation should favor shorts
    expect(recommendations[0]?.slots.bottoms!.id).toBe('bottom-3')
  })

  it('recommends sandals for beach when available in wardrobe', () => {
    const garmentsWithSandals: Garment[] = [
      ...mockGarments,
      {
        id: 'shoe-sandal-1',
        name: 'Dép sandal quai chéo đi biển',
        category: 'shoes',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      },
    ]

    const recommendations = generateOutfitRecommendations(garmentsWithSandals, {
      weather: { temperatureC: 33, condition: 'sunny' },
      occasion: 'casual',
      eventContext: {
        eventName: 'Đi biển Vũng Tàu',
        hint: 'Đi biển: Thoáng mát',
        preferShortsOrLight: true,
        avoidHeavyLayers: true,
      },
    })

    expect(recommendations.length).toBeGreaterThan(0)
    // Phải ưu tiên chọn dép sandal
    expect(recommendations[0]?.slots.shoes?.id).toBe('shoe-sandal-1')
  })
})

describe('Accessory matching', () => {
  const accessory = (id: string, name: string): Garment => ({
    id,
    name,
    category: 'accessories',
    frontOriginalUrl: '',
    frontProcessedUrl: '',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '',
  })

  // Món đầu tủ cố tình là phụ kiện không liên quan để bắt lỗi "luôn kèm món đầu tiên"
  const mask = accessory('acc-mask', 'Mặt nạ hoá trang')
  const scarf = accessory('acc-scarf', 'Khăn len quàng cổ')
  const sunglasses = accessory('acc-sun', 'Kính râm thời trang')
  const umbrella = accessory('acc-umbrella', 'Ô gấp gọn')
  const tie = accessory('acc-tie', 'Cà vạt lụa xanh navy')

  const closet = [...mockGarments, mask, scarf, sunglasses, umbrella, tie]
  const accessoryIds = (recs: { slots: { accessories?: Garment[] } }[]) =>
    recs.map((rec) => (rec.slots.accessories ?? []).map((a) => a.id))

  it('does not blindly attach the first accessory in the closet', () => {
    const recommendations = generateOutfitRecommendations(closet, {
      weather: { temperatureC: 34, condition: 'sunny' },
      occasion: 'casual',
    })

    expect(recommendations.length).toBeGreaterThan(0)
    for (const ids of accessoryIds(recommendations)) {
      // Trời nắng nóng: chỉ kèm kính râm, không mặt nạ, không khăn len, không ô
      expect(ids).toEqual(['acc-sun'])
    }
  })

  it('attaches a scarf when cold and an umbrella when rainy, never sunglasses', () => {
    const cold = generateOutfitRecommendations(closet, {
      weather: { temperatureC: 15, condition: 'cold' },
      occasion: 'casual',
    })
    expect(cold.length).toBeGreaterThan(0)
    for (const ids of accessoryIds(cold)) expect(ids).toEqual(['acc-scarf'])

    const rainy = generateOutfitRecommendations(closet, {
      weather: { temperatureC: 26, condition: 'rainy' },
      occasion: 'casual',
    })
    expect(rainy.length).toBeGreaterThan(0)
    for (const ids of accessoryIds(rainy)) expect(ids).toEqual(['acc-umbrella'])
  })

  it('attaches no accessory when none fits the weather or occasion', () => {
    const recommendations = generateOutfitRecommendations([...mockGarments, mask, scarf, umbrella, tie], {
      weather: { temperatureC: 34, condition: 'sunny' },
      occasion: 'casual',
    })

    expect(recommendations.length).toBeGreaterThan(0)
    for (const rec of recommendations) {
      expect(rec.slots.accessories).toEqual([])
    }
  })

  it('only pairs a tie with a dressy work outfit', () => {
    const work = generateOutfitRecommendations([...mockGarments, mask, tie], {
      weather: { temperatureC: 24, condition: 'cloudy' },
      occasion: 'work',
    }, 20)

    expect(work.length).toBeGreaterThan(0)
    for (const rec of work) {
      const isDressy = (rec.slots.tops!.id === 'top-2' || rec.slots.outerwear?.id === 'outer-1') && rec.slots.bottoms!.id === 'bottom-1'
      expect(rec.slots.accessories).toEqual(isDressy ? [tie] : [])
    }
    expect(work.some((rec) => rec.slots.accessories?.length === 1)).toBe(true)

    const casual = generateOutfitRecommendations([...mockGarments, mask, tie], {
      weather: { temperatureC: 24, condition: 'cloudy' },
      occasion: 'casual',
    })
    for (const rec of casual) expect(rec.slots.accessories).toEqual([])
  })

  it('does not pair a tie with a T-shirt or sweatshirt', () => {
    const casualTops: Garment[] = [
      { ...mockGarments[0]!, id: 'top-tee', name: 'Áo T-shirt trắng' },
      { ...mockGarments[0]!, id: 'top-sweat', name: 'Áo sweatshirt xám' },
    ]
    const trousers: Garment = { ...mockGarments[3]!, id: 'bottom-trousers', name: 'Quần tây đen' }
    const recommendations = generateOutfitRecommendations([...casualTops, trousers, tie], {
      weather: { temperatureC: 24, condition: 'cloudy' },
      occasion: 'work',
    }, 20)

    expect(recommendations.length).toBeGreaterThan(0)
    for (const rec of recommendations) expect(rec.slots.accessories).toEqual([])
  })

  it('treats nylon/checkered bags and hats by their type, not as umbrellas', () => {
    const nylonBackpack = accessory('acc-nylon-bag', 'Balo vải dù')
    const nylonHat = accessory('acc-nylon-hat', 'Mũ bucket vải dù')
    const checkeredBag = accessory('acc-check-bag', 'Túi xách kẻ ô')
    const nylonCloset = [...mockGarments, nylonBackpack, checkeredBag, nylonHat, umbrella]

    const sunny = generateOutfitRecommendations(nylonCloset, {
      weather: { temperatureC: 33, condition: 'sunny' },
      occasion: 'casual',
    })
    expect(sunny.length).toBeGreaterThan(0)
    for (const ids of accessoryIds(sunny)) expect(ids).toEqual(['acc-nylon-hat'])

    const rainy = generateOutfitRecommendations(nylonCloset, {
      weather: { temperatureC: 26, condition: 'rainy' },
      occasion: 'casual',
    })
    expect(rainy.length).toBeGreaterThan(0)
    // Ô thật vẫn được chọn dù balo vải dù đứng trước trong tủ; mũ bị loại khi mưa
    for (const ids of accessoryIds(rainy)) expect(ids).toEqual(['acc-umbrella'])
  })

  it('is deterministic for the same input', () => {
    const criteria = { weather: { temperatureC: 34, condition: 'sunny' as const }, occasion: 'casual' as const }
    const first = generateOutfitRecommendations(closet, criteria)
    const second = generateOutfitRecommendations(closet, criteria)
    expect(accessoryIds(second)).toEqual(accessoryIds(first))
  })

  it('keeps the current accessories when swapping a garment', () => {
    const criteria = { weather: { temperatureC: 34, condition: 'sunny' as const }, occasion: 'casual' as const }
    const initial = generateOutfitRecommendations(closet, criteria)[0]!
    const customized = { ...initial, slots: { ...initial.slots, accessories: [mask] } }

    const swapped = swapGarmentInOutfit(customized, 'tops', closet, criteria)
    expect(swapped).not.toBeNull()
    expect(swapped?.slots.tops!.id).not.toBe(initial.slots.tops!.id)
    expect(swapped?.slots.accessories).toEqual([mask])

    const withoutAccessories = { ...initial, slots: { ...initial.slots, accessories: undefined } }
    expect(swapGarmentInOutfit(withoutAccessories, 'bottoms', closet, criteria)?.slots.accessories).toEqual([])
  })
})

describe('Bộ máy dùng thuộc tính AI: phong cách, đồ một mảnh, bộ gốc', () => {
  const attrs = (partial: Partial<NonNullable<Garment['attributes']>>): NonNullable<Garment['attributes']> => ({
    styles: ['casual'], formality: 2, warmth: 2, colors: [], pattern: 'solid', seasons: [],
    coverage: ['torso'], layer: 'base', setId: null, source: 'vision', ...partial,
  })
  const item = (id: string, name: string, category: Garment['category'], attributes?: Garment['attributes']): Garment => ({
    id, name, category, frontOriginalUrl: '', frontProcessedUrl: '', backOriginalUrl: null, backProcessedUrl: null, createdAt: '', attributes,
  })
  const SET = 'kimono-set'
  const wardrobe: Garment[] = [
    item('jersey', 'Áo bóng đá đỏ', 'tops', attrs({ styles: ['sport'], colors: ['red'], formality: 1 })),
    item('cloak', 'Áo choàng tím đen', 'outerwear', attrs({ styles: ['cosplay', 'traditional'], coverage: ['torso', 'arms'], layer: 'outer', formality: 3 })),
    item('kimono', 'Kimono họa tiết hoa', 'onepiece', attrs({ styles: ['traditional'], coverage: ['torso', 'arms', 'legs'], formality: 4, setId: SET })),
    item('hakama', 'Hakama đen', 'bottoms', attrs({ styles: ['traditional'], coverage: ['legs'], layer: null, formality: 4, setId: SET })),
    item('obi', 'Đai obi đen', 'accessories', attrs({ styles: ['traditional'], coverage: ['waist'], layer: null, setId: SET })),
    item('geta', 'Guốc Geta trắng', 'shoes', attrs({ styles: ['traditional'], coverage: ['feet'], layer: null, setId: SET })),
    item('tee', 'Áo thun trắng', 'tops'),
    item('jeans', 'Quần jean xanh', 'bottoms'),
    item('sneaker', 'Giày sneaker trắng', 'shoes'),
    item('shirt', 'Áo sơ mi trắng', 'tops'),
    item('trousers', 'Quần tây đen', 'bottoms'),
  ]
  const TRADITIONAL = ['kimono', 'hakama', 'geta', 'cloak', 'obi']
  const coreIds = (rec: ReturnType<typeof generateOutfitRecommendations>[number]) =>
    [rec.slots.outerwear, rec.slots.onepiece, rec.slots.tops, rec.slots.bottoms, rec.slots.shoes].filter(Boolean).map((g) => g!.id)

  it('không bao giờ trộn đồ truyền thống với đồ hiện đại, áo đấu không đi với hakama', () => {
    for (const occasion of ['casual', 'work', 'party', 'sport'] as const) {
      for (const temperatureC of [15, 24, 33]) {
        for (const rec of generateOutfitRecommendations(wardrobe, { weather: { temperatureC, condition: 'sunny' }, occasion }, 6)) {
          const ids = coreIds(rec)
          expect(ids.some((id) => TRADITIONAL.includes(id)) && ids.some((id) => !TRADITIONAL.includes(id))).toBe(false)
          expect(rec.slots.onepiece && rec.slots.tops).toBeFalsy()
          expect(rec.score).toBeGreaterThanOrEqual(0)
          expect(rec.score).toBeLessThanOrEqual(100)
        }
      }
    }
  })

  it('gợi ý lại nguyên bộ gốc kèm phụ kiện và giày cùng bộ', () => {
    const recs = generateOutfitRecommendations(wardrobe, { weather: { temperatureC: 24, condition: 'sunny' }, occasion: 'casual' }, 6)
    const set = recs.find((rec) => rec.isOriginalSet)
    expect(set?.slots.onepiece?.id).toBe('kimono')
    expect(set?.slots.bottoms?.id).toBe('hakama')
    expect(set?.slots.shoes?.id).toBe('geta')
    expect(set?.slots.accessories?.map((a) => a.id)).toEqual(['obi'])
    expect(set?.confidence).toBe('high')
    expect(set?.explanation).toContain('nguyên bộ')
    // Món chưa có thuộc tính AI (đoán từ tên) bị đánh dấu độ tin cậy thấp.
    expect(recs.filter((rec) => rec.slots.tops?.id === 'tee').every((rec) => rec.confidence === 'low')).toBe(true)
  })

  it('đi làm không có áo đấu và xếp đồ công sở trước kimono; đi tập không có kimono', () => {
    const work = generateOutfitRecommendations(wardrobe, { weather: { temperatureC: 24, condition: 'sunny' }, occasion: 'work' }, 6)
    expect(work.some((rec) => rec.slots.tops?.id === 'jersey')).toBe(false)
    expect(work[0]?.slots.tops?.id).toBe('shirt')
    const sport = generateOutfitRecommendations(wardrobe, { weather: { temperatureC: 24, condition: 'sunny' }, occasion: 'sport' }, 6)
    expect(sport.some((rec) => rec.slots.onepiece)).toBe(false)
    expect(sport[0]?.slots.tops?.id).toBe('jersey')
  })

  it('đổi món không bao giờ chọn món lệch phong cách', () => {
    const criteria = { weather: { temperatureC: 24, condition: 'sunny' as const }, occasion: 'casual' as const }
    const recs = generateOutfitRecommendations(wardrobe, criteria, 6)
    const set = recs.find((rec) => rec.isOriginalSet)!
    expect(swapGarmentInOutfit(set, 'shoes', wardrobe, criteria)?.slots.shoes?.id).not.toBe('sneaker')
    const modern = recs.find((rec) => rec.slots.tops?.id === 'tee')!
    expect(swapGarmentInOutfit(modern, 'bottoms', wardrobe, criteria)?.slots.bottoms?.id).not.toBe('hakama')
  })
})

describe('Gu học từ hành vi (affinity)', () => {
  const g = (id: string, name: string, category: Garment['category']): Garment => ({
    id, name, category, frontOriginalUrl: '', frontProcessedUrl: '', backOriginalUrl: null, backProcessedUrl: null, createdAt: '',
  })
  const wardrobe = [g('tee', 'Áo thun trắng', 'tops'), g('polo', 'Áo polo trắng', 'tops'), g('jeans', 'Quần jean xanh', 'bottoms'), g('chinos', 'Quần kaki be', 'bottoms')]
  const criteria = { weather: { temperatureC: 26, condition: 'sunny' as const }, occasion: 'casual' as const }
  const scoreOf = (recs: ReturnType<typeof generateOutfitRecommendations>, top: string, bottom: string) =>
    recs.find((rec) => rec.slots.tops?.id === top && rec.slots.bottoms?.id === bottom)?.score ?? -1

  it('cặp món hay mặc/lưu chung lên đầu và có nhãn đúng gu', () => {
    const recs = generateOutfitRecommendations(wardrobe, { ...criteria, affinity: { items: { polo: 1.4, chinos: 1.4 }, pairs: { 'chinos|polo': 6 } } }, 4)
    expect(recs[0]?.slots.tops?.id).toBe('polo')
    expect(recs[0]?.slots.bottoms?.id).toBe('chinos')
    expect(recs[0]?.tags).toContain('Đúng gu bạn ❤️')
  })

  it('cặp có món hay bị đổi đi bị trừ điểm', () => {
    const base = generateOutfitRecommendations(wardrobe, criteria, 4)
    const disliked = generateOutfitRecommendations(wardrobe, { ...criteria, affinity: { items: {}, pairs: { 'jeans|tee': -6 } } }, 4)
    expect(scoreOf(disliked, 'tee', 'jeans')).toBeLessThan(scoreOf(base, 'tee', 'jeans'))
  })
})
