import type { Garment, GarmentStyle } from '../../../types/fitting-room'
import { inferGarmentAttributes } from './attribute-inferrer'
import {
  buildGarmentProfile,
  dominantStyle,
  outfitStylesCompatible,
  STYLE_PHRASES,
  stylesCompatible,
  type GarmentProfile,
} from './garment-profile'
import type {
  InferredAttributes,
  Occasion,
  OutfitRecommendation,
  RecommendationCriteria,
  RecommendedOutfitSlots,
  TemperatureBand,
  WeatherCondition,
} from './types'

export function getTemperatureBand(tempC: number): TemperatureBand {
  if (typeof tempC !== 'number' || !Number.isFinite(tempC)) return 'mild'
  if (tempC < 14) return 'freezing'
  if (tempC < 20) return 'cold'
  if (tempC < 25) return 'cool'
  if (tempC < 30) return 'mild'
  return 'hot'
}

const NEUTRAL_COLORS = new Set(['white', 'black', 'gray', 'beige', 'blue', 'brown'])

/**
 * Tính điểm phối màu giữa các món đồ trong bộ outfit.
 * Kế thừa triết lý bảng màu của daily-fit: Ưu tiên tông trung tính, tương phản giá trị,
 * tối đa 1 màu nhấn (accent), và các cặp màu kinh điển.
 */
function scoreColorCombination(
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): { score: number; reason: string } {
  let score = 15 // Điểm cơ bản
  const reasons: string[] = []

  const topColor = topAttr.color
  const bottomColor = bottomAttr.color
  const outerColor = outerAttr?.color

  const isTopNeutral = NEUTRAL_COLORS.has(topColor)
  const isBottomNeutral = NEUTRAL_COLORS.has(bottomColor)

  // 1. Phối màu trung tính kinh điển
  if (isTopNeutral && isBottomNeutral) {
    score += 6
    reasons.push('tông màu trung tính tinh tế')
  }

  // 2. Tương phản sáng - tối (Sáng trên tối dưới hoặc ngược lại)
  const isLight = (c: string) => c === 'white' || c === 'beige' || c === 'yellow' || c === 'pink'
  const isDark = (c: string) => c === 'black' || c === 'blue' || c === 'gray' || c === 'brown'

  if ((isLight(topColor) && isDark(bottomColor)) || (isDark(topColor) && isLight(bottomColor))) {
    score += 5
    reasons.push('tương phản sáng - tối hài hòa')
  }

  // 3. Các cặp màu ăn ý kinh điển
  if ((topColor === 'white' && bottomColor === 'blue') || (topColor === 'blue' && bottomColor === 'white')) {
    score += 4
    reasons.push('cặp màu Trắng - Denim kinh điển')
  } else if ((topColor === 'beige' && bottomColor === 'white') || (topColor === 'white' && bottomColor === 'beige')) {
    score += 4
    reasons.push('tông Be - Trắng nhã nhặn')
  } else if (topColor === 'black' && bottomColor === 'black') {
    score += 3
    reasons.push('set đồ All-Black cá tính')
  }

  // 4. Áo khoác ngoài (nếu có)
  if (outerColor) {
    if (NEUTRAL_COLORS.has(outerColor)) {
      score += 3
    }
  }

  return {
    score: Math.min(25, score),
    reason: reasons[0] ?? 'màu sắc hài hòa, dễ mặc',
  }
}

/**
 * Tính điểm phù hợp thời tiết & nhiệt độ.
 */
function scoreWeatherSuitability(
  band: TemperatureBand,
  condition: WeatherCondition,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): { score: number; reason: string; passedHardRules: boolean } {
  const hasOuter = Boolean(outerAttr)
  const totalWarmth = topAttr.warmth + bottomAttr.warmth + (outerAttr ? outerAttr.warmth : 0)

  // Hard rules (loại bỏ nếu vi phạm nghiêm trọng)
  if (band === 'hot') {
    // Trời nóng cấm áo khoác dày, cấm áo len/nỉ dày
    if (outerAttr && outerAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
    if (topAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
  }

  if (band === 'mild') {
    // Thời tiết dễ chịu: không mặc áo len cổ lọ dày hay áo phao/khoác đại hàn
    if (outerAttr && outerAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
    if (topAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
  }

  // Quy tắc phối layer: Áo khoác ngoài không được mỏng hơn áo bên trong (ví dụ: cấm sơ mi mỏng đè lên áo len dày)
  if (outerAttr && topAttr.warmth > outerAttr.warmth && topAttr.warmth >= 3) {
    return { score: 0, reason: '', passedHardRules: false }
  }

  if (condition === 'rainy' && (topAttr.subType === 'tanktop' || bottomAttr.subType === 'shorts')) {
    // Trời mưa hạn chế mặc áo ba lỗ phong phanh
    return { score: 0, reason: '', passedHardRules: false }
  }

  let score = 15
  const reasons: string[] = []

  switch (band) {
    case 'hot':
      if (topAttr.warmth <= 2 && bottomAttr.warmth <= 2) {
        score += 10
        reasons.push('chất liệu mỏng nhẹ, thoáng mát cho ngày nắng nóng')
      } else {
        score += 4
      }
      break

    case 'mild':
      if (!hasOuter && topAttr.warmth <= 3) {
        score += 10
        reasons.push('độ dày vừa vặn, thoải mái cho thời tiết dịu nhẹ')
      } else {
        score += 6
      }
      break

    case 'cool':
      if (hasOuter || topAttr.warmth >= 3) {
        score += 10
        reasons.push('phối layer nhẹ nhàng giữ ấm vừa đủ khi trời se lạnh')
      } else {
        score += 5
      }
      break

    case 'cold':
    case 'freezing':
      if (hasOuter && (outerAttr?.warmth ?? 0) >= 3) {
        score += 10
        reasons.push('áo khoác ngoài giữ ấm tối ưu cho ngày thời tiết lạnh')
      } else if (totalWarmth >= 7) {
        score += 8
        reasons.push('trang phục dày dặn, giữ ấm cơ thể hiệu quả')
      } else {
        score += 2
      }
      break
  }

  if (condition === 'rainy' && outerAttr?.isRainSafe) {
    score += 5
    reasons.push('áo khoác chống gió mưa tiện lợi')
  }

  return {
    score: Math.min(25, score),
    reason: reasons[0] ?? 'phù hợp với điều kiện nhiệt độ hiện tại',
    passedHardRules: true,
  }
}

/**
 * Tính điểm hoàn cảnh sử dụng (Occasion).
 */
function scoreOccasion(
  occasion: Occasion,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null,
  shoesAttr?: InferredAttributes | null
): { score: number; reason: string; passedHardRules: boolean } {
  // Hard rule: Không cọc cạch phong cách giữa áo và quần
  const topFormality = outerAttr ? Math.max(topAttr.formality, outerAttr.formality) : topAttr.formality
  const bottomFormality = bottomAttr.formality

  if (Math.abs(topFormality - bottomFormality) >= 3) {
    // Vest đi với quần nỉ thể thao -> loại
    return { score: 0, reason: '', passedHardRules: false }
  }

  let score = 14
  const reasons: string[] = []

  switch (occasion) {
    case 'work':
      // Ưu tiên đồ thanh lịch, công sở (formality >= 3)
      if (topFormality >= 3 && bottomFormality >= 3) {
        score += 11
        reasons.push('thanh lịch, chỉn chu công sở')
      } else if (topFormality >= 2 && bottomFormality >= 3) {
        score += 7
        reasons.push('gọn gàng, lịch sự cho ngày đi làm')
      }
      break

    case 'casual':
      // Thoải mái dạo phố, cà phê (formality 2)
      if (topFormality === 2 && bottomFormality === 2) {
        score += 11
        reasons.push('năng động, thoải mái dạo phố')
      } else {
        score += 8
        reasons.push('thoải mái, phù hợp dạo phố')
      }
      break

    case 'party':
      // Tiệc tùng, hẹn hò (formality 3-4)
      if (topFormality >= 3 || (outerAttr && outerAttr.formality >= 3)) {
        score += 11
        reasons.push('sang trọng, nổi bật cho buổi tiệc')
      } else {
        score += 6
        reasons.push('tinh tế, thanh lịch cho buổi hẹn')
      }
      break

    case 'sport':
      // Vận động, thể thao (formality 1)
      if (topFormality === 1 || bottomFormality === 1) {
        score += 11
        reasons.push('co giãn, năng động vận động thể thao')
      } else {
        score += 5
        reasons.push('thoải mái cho hoạt động thể thao')
      }
      break
  }

  if (shoesAttr) {
    if (occasion === 'work' && shoesAttr.formality >= 3) score += 3
    if (occasion === 'casual' && shoesAttr.formality <= 3) score += 3
    if (occasion === 'sport' && shoesAttr.formality === 1) score += 3
    if (occasion === 'party' && shoesAttr.formality >= 3) score += 3
  }

  return {
    score: Math.min(25, score),
    reason: reasons[0] ?? 'phù hợp hoàn cảnh sử dụng',
    passedHardRules: true,
  }
}

/**
 * Tính điểm phù hợp của một phụ kiện với thời tiết, hoàn cảnh và bộ đồ đang phối.
 * Chỉ phụ kiện có điểm > 0 mới được kèm vào bộ. Phụ kiện trái thời tiết (khăn len giữa trời nóng,
 * mũ/kính râm khi mưa, ô khi trời tạnh) luôn bị loại dù hợp hoàn cảnh. Phụ kiện không rõ công dụng
 * (túi, thắt lưng, trang sức, mặt nạ...) được 0 điểm nên không tự động kèm.
 */
function scoreAccessory(
  band: TemperatureBand,
  criteria: RecommendationCriteria,
  accAttr: InferredAttributes,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): number {
  const isRainy = criteria.weather.condition === 'rainy'
  const isWarm = band === 'hot' || band === 'mild'
  const occasion = criteria.occasion
  const isDressy = occasion === 'work' || occasion === 'party'

  // 1. Thời tiết (điểm âm là trái thời tiết -> loại ngay)
  let weatherFit = 0
  switch (accAttr.subType) {
    case 'umbrella':
      weatherFit = isRainy ? 3 : -1
      break
    case 'cold_accessory':
      if (criteria.eventContext?.avoidHeavyLayers) weatherFit = -2
      else weatherFit = band === 'freezing' || band === 'cold' ? 2 : band === 'cool' ? 0 : -2
      break
    case 'sun_accessory':
    case 'cap':
      weatherFit = isRainy ? -1 : isWarm ? 2 : 0
      break
  }
  if (weatherFit < 0) return weatherFit

  // 2. Hoàn cảnh & độ trang trọng của bộ đồ
  let occasionFit = 0
  switch (accAttr.subType) {
    case 'tie': {
      // Cà vạt chỉ hợp khi đi làm/dự tiệc với sơ mi hoặc blazer và quần tây/váy dài
      const hasDressTop = topAttr.subType === 'shirt' || outerAttr?.subType === 'blazer'
      occasionFit = isDressy && hasDressTop && bottomAttr.formality >= 3 ? 2 : -2
      break
    }
    case 'watch':
      occasionFit = isDressy ? 1 : 0
      break
    case 'cap':
    case 'sport_accessory':
      occasionFit = occasion === 'sport' ? 2 : isDressy ? -3 : 0
      break
    case 'sun_accessory':
      // Tiệc thường diễn ra trong nhà/buổi tối nên mũ, kính râm kém hợp hơn
      occasionFit = occasion === 'party' ? -1 : 0
      break
  }

  // Đi biển: ưu tiên mũ, kính che nắng
  if (criteria.eventContext?.preferShortsOrLight && (accAttr.subType === 'sun_accessory' || accAttr.subType === 'cap')) {
    occasionFit += 1
  }

  return weatherFit + occasionFit
}

/**
 * Chọn tối đa 1 phụ kiện hợp nhất với bộ đồ (điểm > 0). Không có món nào hợp thì không kèm.
 * Cùng điểm thì giữ món đứng trước trong tủ để kết quả ổn định với cùng đầu vào.
 */
function pickMatchingAccessories(
  accessories: Garment[],
  accessoryAttrs: Map<string, InferredAttributes>,
  band: TemperatureBand,
  criteria: RecommendationCriteria,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): Garment[] {
  let best: Garment | null = null
  let bestScore = 0
  for (const acc of accessories) {
    const accAttr = accessoryAttrs.get(acc.id) ?? inferGarmentAttributes(acc)
    const score = scoreAccessory(band, criteria, accAttr, topAttr, bottomAttr, outerAttr)
    if (score > bestScore) {
      bestScore = score
      best = acc
    }
  }
  return best ? [best] : []
}

// ---------------------------------------------------------------------------
// Chấm một bộ đồ hoàn chỉnh. Dùng chung cho sinh gợi ý và đổi món tại chỗ, để hai đường không
// lệch luật nhau. Trả null khi bộ vi phạm luật cứng (thời tiết, phong cách, hoàn cảnh, lớp áo).
// ---------------------------------------------------------------------------

type EngineContext = {
  criteria: RecommendationCriteria
  band: TemperatureBand
  isColdOrRain: boolean
  profiles: Map<string, GarmentProfile>
}

type EvaluatedOutfit = {
  score: number
  confidence: 'high' | 'low'
  isOriginalSet: boolean
  breakdown: OutfitRecommendation['breakdown']
  tags: string[]
  explanation: string
}

const OCCASION_TAGS: Record<Occasion, string> = {
  work: 'Đi làm 💼',
  party: 'Dự tiệc ✨',
  sport: 'Thể thao 🏃',
  casual: 'Dạo phố ☕',
}

const createContext = (garments: Garment[], criteria: RecommendationCriteria): EngineContext => {
  const band = getTemperatureBand(criteria.weather.temperatureC)
  return {
    criteria,
    band,
    isColdOrRain: band === 'freezing' || band === 'cold' || band === 'cool' || criteria.weather.condition === 'rainy',
    profiles: new Map(garments.map((garment) => [garment.id, buildGarmentProfile(garment)])),
  }
}

const profileOf = (ctx: EngineContext, garment: Garment): GarmentProfile => {
  const cached = ctx.profiles.get(garment.id)
  if (cached) return cached
  const profile = buildGarmentProfile(garment)
  ctx.profiles.set(garment.id, profile)
  return profile
}

/** Các món chính của bộ (không tính phụ kiện), theo thứ tự trên xuống. */
const coreGarments = (slots: RecommendedOutfitSlots): Garment[] =>
  [slots.outerwear, slots.onepiece ?? slots.tops, slots.bottoms, slots.shoes].filter((garment): garment is Garment => Boolean(garment))

/** Bộ gốc: mọi món chính tách từ cùng một ảnh outfit (cùng setId). */
const originalSetId = (ctx: EngineContext, slots: RecommendedOutfitSlots): string | null => {
  const core = coreGarments(slots)
  if (core.length < 2) return null
  const first = profileOf(ctx, core[0]!).setId
  return first && core.every((garment) => profileOf(ctx, garment).setId === first) ? first : null
}

const pairKeyOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/**
 * Điểm gu của bộ: tổng điểm các cặp món (mạnh) và từng món (nhẹ), giới hạn trong [-15, +10] để
 * gu không lấn át luật thời tiết/phong cách. Cặp bị đổi đi nhiều lần trừ nhiều hơn mức cộng tối đa.
 */
function affinityScore(criteria: RecommendationCriteria, garments: Garment[]): number {
  const affinity = criteria.affinity
  if (!affinity) return 0
  const ids = [...new Set(garments.map((garment) => garment.id))]
  let pairSum = 0
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) pairSum += affinity.pairs[pairKeyOf(ids[i]!, ids[j]!)] ?? 0
  }
  let itemSum = 0
  for (const id of ids) itemSum += affinity.items[id] ?? 0
  return Math.round(Math.min(10, Math.max(-15, pairSum * 1.2 + itemSum * 0.5)))
}

/** Phong cách so với hoàn cảnh: null là loại hẳn, số âm là trừ điểm. */
const styleOccasionFit = (occasion: Occasion, profiles: GarmentProfile[]): number | null => {
  const has = (style: string) => profiles.some((profile) => profile.styles.includes(style as never))
  // Món chỉ mang phong cách thể thao (vd. áo đấu), không lẫn thường ngày/công sở.
  const pureSport = profiles.some((profile) => profile.styles.length > 0 && profile.styles.every((style) => style === 'sport'))
  switch (occasion) {
    case 'work':
      if (pureSport || (has('sport') && !has('office') && !has('formal'))) return null
      if (has('loungewear') || has('cosplay')) return null
      // Đồ truyền thống đi làm hiếm: vẫn cho (vd. áo dài công sở) nhưng xếp sau đồ công sở.
      return has('traditional') ? -22 : 0
    case 'party':
      if (has('loungewear')) return null
      return has('sport') && !has('party') && !has('street') ? -10 : 0
    case 'sport':
      if (has('formal') || has('traditional') || has('cosplay')) return null
      return has('sport') ? 4 : -8
    default:
      return profiles.length > 0 && profiles.every((profile) => profile.styles.every((style) => style === 'formal')) ? -4 : 0
  }
}

/** Đồ một mảnh: không có cặp áo-quần để so màu, chấm theo độ trung tính và áo khoác. */
const scoreOnepieceColor = (base: GarmentProfile, outer?: GarmentProfile | null) => {
  let score = 18
  let reason = 'một món liền mạch, gọn gàng'
  if (NEUTRAL_COLORS.has(base.color)) {
    score += 4
    reason = 'tông màu trang nhã, dễ phối'
  }
  if (outer && NEUTRAL_COLORS.has(outer.color)) score += 3
  return { score: Math.min(25, score), reason }
}

function evaluateOutfit(slots: RecommendedOutfitSlots, ctx: EngineContext): EvaluatedOutfit | null {
  const { criteria, band, isColdOrRain } = ctx
  const base = slots.onepiece ?? slots.tops
  const lower = slots.onepiece ? slots.bottoms ?? slots.onepiece : slots.bottoms
  if (!base || !lower) return null

  const tAttr = profileOf(ctx, base)
  const bAttr = profileOf(ctx, lower)
  const oAttr = slots.outerwear ? profileOf(ctx, slots.outerwear) : null
  const sAttr = slots.shoes ? profileOf(ctx, slots.shoes) : null
  const core = coreGarments(slots)
  const coreProfiles = core.map((garment) => profileOf(ctx, garment))

  // Luật cứng 1: phong cách. Một cặp lệch (áo bóng đá + hakama) là loại cả bộ.
  if (!outfitStylesCompatible(coreProfiles)) return null
  // Luật cứng 2: lớp áo. Áo ngoài chỉ mặc một chiếc; món "lớp ngoài" không làm áo trong.
  if (oAttr && tAttr.layer === 'outer') return null
  if (criteria.eventContext?.avoidHeavyLayers && (tAttr.warmth >= 4 || (oAttr && oAttr.warmth >= 4))) return null
  if (criteria.eventContext?.preferShortsOrLight && sAttr && sAttr.subType !== 'sandals') return null

  const weatherCheck = scoreWeatherSuitability(band, criteria.weather.condition, tAttr, bAttr, oAttr)
  if (!weatherCheck.passedHardRules) return null
  const occasionCheck = scoreOccasion(criteria.occasion, tAttr, bAttr, oAttr, sAttr)
  if (!occasionCheck.passedHardRules) return null
  const styleFit = styleOccasionFit(criteria.occasion, coreProfiles)
  if (styleFit === null) return null

  const colorCheck = slots.onepiece ? scoreOnepieceColor(tAttr, oAttr) : scoreColorCombination(tAttr, bAttr, oAttr)

  let varietyScore = 10
  for (const garment of core) if (criteria.recentWornIds?.includes(garment.id)) varietyScore -= 4
  varietyScore = Math.max(0, varietyScore)

  let layeringScore = 10
  if (isColdOrRain && slots.outerwear) layeringScore = 15
  else if (!isColdOrRain && !slots.outerwear) layeringScore = 15

  let preferenceBonus = 0
  let matchesUserPreference = false
  if (criteria.preferences) {
    const userStyles = criteria.preferences.styles ?? []
    const userPalettes = criteria.preferences.palette ?? []
    if (userStyles.includes('minimal') && colorCheck.reason.includes('trung tính')) { preferenceBonus += 4; matchesUserPreference = true }
    if (userStyles.includes('smart_casual') && (tAttr.formality >= 3 || bAttr.formality >= 3)) { preferenceBonus += 4; matchesUserPreference = true }
    if (userStyles.includes('streetwear') && (bAttr.subType === 'jeans' || bAttr.subType === 'joggers' || coreProfiles.some((p) => p.styles.includes('street')))) { preferenceBonus += 4; matchesUserPreference = true }
    if (userPalettes.includes('neutral') && colorCheck.reason.includes('trung tính')) { preferenceBonus += 3; matchesUserPreference = true }
  }

  let eventBonus = 0
  if (criteria.eventContext?.preferShortsOrLight) {
    if (bAttr.subType === 'shorts' || bAttr.subType === 'skirt') eventBonus += 15
    if (tAttr.warmth <= 2) eventBonus += 5
  }

  // Gu học từ hành vi: cặp món hay mặc/lưu chung được cộng, cặp có món hay bị đổi đi bị trừ.
  const affinityBonus = affinityScore(criteria, [...core, ...(slots.accessories ?? [])])
  if (affinityBonus >= 4) matchesUserPreference = true

  let rainShoePenalty = 0
  if (criteria.weather.condition === 'rainy' && sAttr?.subType === 'sandals') rainShoePenalty = 5

  // Bộ gốc (các món tách từ cùng một ảnh) được ưu tiên mặc lại nguyên bộ.
  const isOriginalSet = originalSetId(ctx, slots) !== null
  // Bộ càng đủ món gốc càng được ưu tiên (kimono + hakama + geta hơn kimono + geta).
  const setBonus = isOriginalSet ? 10 + Math.min(6, (core.length - 2) * 2) : 0

  // Món chưa có thuộc tính AI (đoán từ tên) không được điểm tối đa: điểm phản ánh độ chắc chắn.
  const guessedCount = coreProfiles.filter((profile) => !profile.fromAI).length
  const confidencePenalty = Math.min(12, guessedCount * 3)
  const confidence: 'high' | 'low' = guessedCount === 0 ? 'high' : 'low'

  const score = Math.round(Math.min(100, Math.max(0,
    weatherCheck.score + colorCheck.score + occasionCheck.score + layeringScore + varietyScore
    + preferenceBonus + eventBonus + setBonus + styleFit + affinityBonus - rainShoePenalty - confidencePenalty,
  )))

  const style = dominantStyle(coreProfiles)
  const tags: string[] = []
  if (criteria.eventContext?.eventName) tags.push(criteria.eventContext.eventName)
  if (isOriginalSet) tags.push('Bộ gốc 👘')
  tags.push(band === 'hot' ? 'Mát mẻ ☀️' : band === 'cold' || band === 'freezing' ? 'Ấm áp ❄️' : 'Dễ chịu 🌤️')
  tags.push(OCCASION_TAGS[criteria.occasion])
  if (matchesUserPreference) tags.push('Đúng gu bạn ❤️')
  if (colorCheck.reason.includes('tương phản')) tags.push('Tương phản sáng - tối')
  if (colorCheck.reason.includes('trung tính')) tags.push('Tông trung tính')

  return {
    score,
    confidence,
    isOriginalSet,
    breakdown: {
      weatherScore: weatherCheck.score,
      colorScore: colorCheck.score,
      occasionScore: occasionCheck.score,
      layeringScore,
      varietyScore,
    },
    tags,
    explanation: buildExplanation(criteria, style, colorCheck.reason, weatherCheck.reason, occasionCheck.reason, isOriginalSet),
  }
}

/**
 * Lời giải thích một câu, dựa trên phong cách thật của bộ (từ thuộc tính AI) thay cho câu chung.
 */
function buildExplanation(
  criteria: RecommendationCriteria,
  style: GarmentStyle | null,
  colorReason: string,
  weatherReason: string,
  occasionReason: string,
  isOriginalSet: boolean,
): string {
  const temp = `${criteria.weather.temperatureC}°C`
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)
  const stylePhrase = style && style !== 'casual' ? STYLE_PHRASES[style] : occasionReason
  const lead = criteria.eventContext?.eventName
    ? `${criteria.eventContext.eventName} (${temp})`
    : criteria.weather.condition === 'rainy'
    ? `Ngày mưa ${temp}`
    : criteria.weather.temperatureC <= 18
    ? `Trời lạnh ${temp}`
    : criteria.weather.temperatureC >= 28
    ? `Ngày nắng ${temp}`
    : `Thời tiết ${temp}`
  if (isOriginalSet) return `${lead}: Mặc lại nguyên bộ, ${stylePhrase}, ${colorReason}.`
  const weatherNote = criteria.weather.temperatureC <= 18 || criteria.weather.temperatureC >= 28 || criteria.weather.condition === 'rainy'
    ? `${weatherReason}, `
    : ''
  return `${lead}: ${cap(weatherNote + stylePhrase)}, ${colorReason}.`
}

const outfitTitle = (slots: RecommendedOutfitSlots) => {
  const base = slots.onepiece
    ? slots.bottoms ? `${slots.onepiece.name} & ${slots.bottoms.name}` : slots.onepiece.name
    : `${slots.tops?.name ?? ''} phối ${slots.bottoms?.name ?? ''}`
  return slots.outerwear ? `${slots.outerwear.name} + ${base}` : base
}

const outfitId = (slots: RecommendedOutfitSlots) =>
  `rec-${(slots.onepiece ?? slots.tops)?.id ?? 'none'}-${slots.bottoms?.id ?? 'none'}-${slots.outerwear?.id ?? 'none'}`

/** Giày hợp nhất: phải hợp phong cách với bộ; cùng bộ gốc được ưu tiên. */
function pickShoe(shoes: Garment[], slots: RecommendedOutfitSlots, ctx: EngineContext): Garment | null {
  const { criteria } = ctx
  const coreProfiles = coreGarments({ ...slots, shoes: null }).map((garment) => profileOf(ctx, garment))
  const setId = coreProfiles.length && coreProfiles.every((profile) => profile.setId && profile.setId === coreProfiles[0]!.setId)
    ? coreProfiles[0]!.setId
    : null
  const isBeach = Boolean(criteria.eventContext?.preferShortsOrLight)
  let best: Garment | null = null
  let bestScore = 0
  for (const shoe of shoes) {
    const sAttr = profileOf(ctx, shoe)
    if (!coreProfiles.every((profile) => stylesCompatible(profile.styles, sAttr.styles))) continue
    let score = 5
    if (isBeach) {
      if (sAttr.subType === 'sandals') score += 20
      else if (sAttr.subType === 'dress_shoes' || sAttr.subType === 'boots') score = -100
      else score = -10
    } else {
      if (criteria.occasion === 'work' && sAttr.formality >= 3) score += 5
      if (criteria.occasion === 'sport' && (sAttr.formality === 1 || sAttr.styles.includes('sport'))) score += 5
      if (criteria.occasion === 'party' && sAttr.formality >= 3) score += 5
      if (criteria.occasion === 'casual' && sAttr.formality <= 3) score += 4
      if (criteria.weather.condition === 'rainy' && sAttr.subType === 'sandals') score -= 10
    }
    if (setId && sAttr.setId === setId) score += 15
    if (score > bestScore) {
      bestScore = score
      best = shoe
    }
  }
  return best
}

/**
 * Phụ kiện: bộ gốc thì kèm phụ kiện cùng bộ (vd. đai obi của kimono, tối đa 2 món khác vùng).
 * Ngoài ra chỉ kèm tối đa 1 món thật sự hợp thời tiết, hoàn cảnh và phong cách của bộ.
 */
function pickAccessories(accessories: Garment[], slots: RecommendedOutfitSlots, ctx: EngineContext): Garment[] {
  const setId = originalSetId(ctx, slots)
  if (setId) {
    const fromSet: Garment[] = []
    const usedZones = new Set<string>()
    for (const accessory of accessories) {
      const profile = profileOf(ctx, accessory)
      if (profile.setId !== setId || profile.coverage.some((zone) => usedZones.has(zone))) continue
      fromSet.push(accessory)
      profile.coverage.forEach((zone) => usedZones.add(zone))
      if (fromSet.length >= 2) break
    }
    if (fromSet.length) return fromSet
  }
  const base = slots.onepiece ?? slots.tops
  const lower = slots.onepiece ? slots.bottoms ?? slots.onepiece : slots.bottoms
  if (!base || !lower) return []
  const tAttr = profileOf(ctx, base)
  const bAttr = profileOf(ctx, lower)
  const oAttr = slots.outerwear ? profileOf(ctx, slots.outerwear) : null
  const coreProfiles = coreGarments(slots).map((garment) => profileOf(ctx, garment))
  const compatible = accessories.filter((accessory) => {
    const profile = profileOf(ctx, accessory)
    return coreProfiles.every((core) => stylesCompatible(core.styles, profile.styles))
  })
  return pickMatchingAccessories(compatible, ctx.profiles, ctx.band, ctx.criteria, tAttr, bAttr, oAttr)
}

const buildRecommendation = (slots: RecommendedOutfitSlots, evaluated: EvaluatedOutfit, ctx: EngineContext, id = outfitId(slots)): OutfitRecommendation => ({
  id,
  slots,
  score: evaluated.score,
  title: outfitTitle(slots),
  explanation: evaluated.explanation,
  tags: evaluated.tags,
  temperatureBand: ctx.band,
  occasion: ctx.criteria.occasion,
  breakdown: evaluated.breakdown,
  confidence: evaluated.confidence,
  isOriginalSet: evaluated.isOriginalSet,
})

/**
 * Sinh gợi ý outfit theo luật. Bộ được ghép theo vùng cơ thể: áo trong + quần/váy, hoặc một món
 * đồ một mảnh (kèm quần/váy chỉ khi cùng bộ gốc, vd. kimono + hakama), cộng áo khoác, giày, phụ kiện.
 */
export function generateOutfitRecommendations(
  allGarments: Garment[],
  criteria: RecommendationCriteria,
  limit = 5
): OutfitRecommendation[] {
  if (!allGarments || allGarments.length === 0) return []

  const validGarments = allGarments.filter(
    (g) => g && typeof g.id === 'string' && typeof g.name === 'string' && typeof g.category === 'string'
  )
  const byCategory = (category: Garment['category']) => validGarments.filter((g) => g.category === category)
  const tops = byCategory('tops')
  const bottoms = byCategory('bottoms')
  const onepieces = byCategory('onepiece')
  const outers = byCategory('outerwear')
  const shoes = byCategory('shoes')
  const accessories = byCategory('accessories')

  const ctx = createContext(validGarments, criteria)
  const { band, isColdOrRain } = ctx

  // Các "thân" của bộ: áo + quần, đồ một mảnh, hoặc đồ một mảnh + quần cùng bộ gốc.
  const bases: RecommendedOutfitSlots[] = []
  for (const top of tops) for (const bottom of bottoms) bases.push({ tops: top, bottoms: bottom })
  for (const onepiece of onepieces) {
    bases.push({ onepiece })
    const setId = profileOf(ctx, onepiece).setId
    if (!setId) continue
    for (const bottom of bottoms) if (profileOf(ctx, bottom).setId === setId) bases.push({ onepiece, bottoms: bottom })
  }
  if (bases.length === 0) return []

  const shouldAvoidOuter = criteria.eventContext?.avoidHeavyLayers || band === 'hot'
  const candidates: OutfitRecommendation[] = []

  for (const base of bases) {
    const baseSetId = originalSetId(ctx, base) ?? profileOf(ctx, (base.onepiece ?? base.tops)!).setId
    const eligibleOuters: (Garment | null)[] = [null]
    if (!shouldAvoidOuter) {
      for (const outer of outers) {
        const oAttr = profileOf(ctx, outer)
        const sameSet = Boolean(baseSetId && oAttr.setId === baseSetId)
        if (isColdOrRain || sameSet || (criteria.occasion === 'work' && oAttr.warmth <= 3)) eligibleOuters.push(outer)
      }
    }

    for (const outer of eligibleOuters) {
      const draft: RecommendedOutfitSlots = { ...base, outerwear: outer }
      if (!evaluateOutfit(draft, ctx)) continue
      const withShoes: RecommendedOutfitSlots = { ...draft, shoes: pickShoe(shoes, draft, ctx) }
      const slots: RecommendedOutfitSlots = { ...withShoes, accessories: pickAccessories(accessories, withShoes, ctx) }
      const evaluated = evaluateOutfit(slots, ctx)
      if (!evaluated) continue
      candidates.push(buildRecommendation(slots, evaluated, ctx))
    }
  }

  candidates.sort((a, b) => b.score - a.score)

  // Đa dạng: không để cùng một chiếc áo/đồ một mảnh chiếm hết các vị trí đầu.
  const distinctOutfits: OutfitRecommendation[] = []
  const usedBaseIds = new Set<string>()
  for (const cand of candidates) {
    if (distinctOutfits.length >= limit) break
    const baseId = (cand.slots.onepiece ?? cand.slots.tops)?.id ?? cand.id
    if (!usedBaseIds.has(baseId)) {
      distinctOutfits.push(cand)
      usedBaseIds.add(baseId)
    }
  }
  for (const cand of candidates) {
    if (distinctOutfits.length >= limit) break
    if (!distinctOutfits.some((d) => d.id === cand.id)) distinctOutfits.push(cand)
  }
  return distinctOutfits
}

/**
 * Đổi một món tại chỗ: giữ nguyên các món còn lại (kể cả phụ kiện), tìm món cùng loại hợp nhất.
 * Đổi sang món lệch phong cách với phần còn lại của bộ sẽ không bao giờ được chọn.
 */
export function swapGarmentInOutfit(
  currentOutfit: OutfitRecommendation,
  slotCategory: 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes',
  allGarments: Garment[],
  criteria: RecommendationCriteria
): OutfitRecommendation | null {
  const currentBase = currentOutfit?.slots?.onepiece ?? currentOutfit?.slots?.tops
  if (!allGarments || allGarments.length === 0 || !currentBase) return null

  const currentId = currentOutfit.slots[slotCategory]?.id
  const candidates = allGarments.filter((g) => g && g.category === slotCategory && g.id !== currentId)
  if (candidates.length === 0) return null

  const ctx = createContext(allGarments, criteria)
  let bestOutfit: OutfitRecommendation | null = null
  let bestScore = -1

  for (const cand of candidates) {
    const slots: RecommendedOutfitSlots = {
      ...currentOutfit.slots,
      accessories: currentOutfit.slots.accessories ?? [],
      [slotCategory]: cand,
    }
    const evaluated = evaluateOutfit(slots, ctx)
    if (!evaluated || evaluated.score <= bestScore) continue
    bestScore = evaluated.score
    bestOutfit = buildRecommendation(slots, evaluated, ctx, `${outfitId(slots)}-${Date.now()}`)
  }
  return bestOutfit
}
