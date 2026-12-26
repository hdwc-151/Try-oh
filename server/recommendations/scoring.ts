import type { GarmentSeason, GarmentSubType } from '../garments/garment-attributes.js'
import { pairKey } from '../user-data/outfit-feedback.js'
import { areAnalogous, areComplementary, colorFamilyOf, hexToHsl, hueHarmonyScore, isOffWhite, lightnessOf, NEUTRAL_FAMILIES, type ColorFamily } from './colors.js'
import { attrs, coreItems, isUnanalyzed, primaryFamily } from './hard-rules.js'
import { VIBE_RULES, type EngineContext, type EngineGarment, type OutfitSlots, type ScoreParts, type ScoreTier } from './types.js'

const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)))

const isSubType = (garment: EngineGarment | undefined, ...types: GarmentSubType[]) =>
  Boolean(garment && attrs(garment).subType && types.includes(attrs(garment).subType!))

const primaryColor = (garment: EngineGarment) => attrs(garment).colors[0] ?? null
const paletteHex = (garment: EngineGarment) => garment.attributes?.palette?.[0]?.hex ?? null

/** Độ sáng màu chính: theo tên màu AI đọc, không có thì theo màu đo trên ảnh. */
const lightnessOfGarment = (garment: EngineGarment): 'light' | 'medium' | 'dark' => {
  const name = primaryColor(garment)
  if (name) return lightnessOf(name)
  const hsl = paletteHex(garment) ? hexToHsl(paletteHex(garment)!) : null
  if (!hsl) return 'medium'
  return hsl.l > 0.7 ? 'light' : hsl.l < 0.3 ? 'dark' : 'medium'
}

/** Mục 3.1 file luật: nhiệt độ → độ ấm mục tiêu. */
export function targetWarmth(temperatureC: number): number {
  if (temperatureC > 32) return 1
  if (temperatureC >= 25) return 1.75
  if (temperatureC >= 18) return 2.75
  if (temperatureC >= 10) return 3.75
  return 4.75
}

/**
 * Mùa hợp nhiệt độ hiện tại. Suy từ nhiệt độ chứ không từ tháng: ở Việt Nam tháng không nói được trời
 * nóng hay lạnh (miền Nam quanh năm như hè), còn mùa AI gắn cho món là "món này mặc khi trời thế nào".
 */
export function seasonsForTemperature(temperatureC: number): GarmentSeason[] {
  if (temperatureC >= 28) return ['summer']
  if (temperatureC >= 22) return ['spring', 'summer']
  if (temperatureC >= 15) return ['spring', 'autumn']
  if (temperatureC >= 8) return ['autumn', 'winter']
  return ['winter']
}

/** Món có gắn mùa mà không mùa nào hợp nhiệt độ hiện tại (món chưa gắn mùa không bị tính). */
export function isOutOfSeason(item: EngineGarment, ctx: EngineContext): boolean {
  const seasons = attrs(item).seasons
  if (!seasons?.length) return false
  const now = seasonsForTemperature(ctx.weather.temperatureC)
  return !seasons.some((season) => now.includes(season))
}

/** Phần Thời tiết (0–100): độ ấm so mục tiêu, số lớp, chất liệu và màu theo nắng/ẩm/gió/mưa. */
export function weatherScore(slots: OutfitSlots, ctx: EngineContext): number {
  const { temperatureC, condition, humidity } = ctx.weather
  const body = slots.onepiece ?? slots.tops
  const upper = [body, slots.outerwear].filter((item): item is EngineGarment => Boolean(item))
  const effective = Math.max(...upper.map((item) => attrs(item).warmth)) + (slots.outerwear ? 0.5 : 0)
  let score = 100 - 30 * Math.abs(effective - targetWarmth(temperatureC))

  const layers = slots.outerwear ? 2 : 1
  const wantedLayers = temperatureC >= 25 ? [1] : temperatureC >= 10 ? [2] : [2, 3]
  if (!wantedLayers.includes(layers)) score -= 15

  const core = coreItems(slots)
  score -= 10 * core.filter((item) => isOutOfSeason(item, ctx)).length
  if (temperatureC >= 25) {
    const breathable = core.filter((item) => ['linen', 'cotton', 'silk'].includes(attrs(item).material ?? '')).length
    score += Math.min(10, breathable * 5)
    score -= 10 * core.filter((item) => ['wool', 'leather', 'fleece'].includes(attrs(item).material ?? '')).length
  }
  if (temperatureC > 32 && body && lightnessOfGarment(body) === 'light') score += 5
  if (condition === 'humid' || (humidity ?? 0) > 80) {
    score -= 10 * core.filter((item) => ['synthetic', 'leather'].includes(attrs(item).material ?? '')).length
    score += 5 * Math.min(2, core.filter((item) => ['cotton', 'linen'].includes(attrs(item).material ?? '')).length)
  }
  if (condition === 'windy') {
    if (isSubType(slots.outerwear, 'trench', 'windbreaker', 'leather_jacket')) score += 10
    if (slots.bottoms && isSubType(slots.bottoms, 'skirt') && attrs(slots.bottoms).length === 'crop') score -= 10
  }
  if (condition === 'rainy') {
    if (slots.shoes && attrs(slots.shoes).waterproof) score += 10
    if (slots.outerwear && attrs(slots.outerwear).waterproof) score += 10
  }
  return clamp(score)
}

/** Phần Tỷ lệ (0–100): tỷ lệ 1/3–2/3 và cân bằng phom (bỏ luật theo dáng người). */
export function proportionScore(slots: OutfitSlots, ctx: EngineContext): number {
  let score = 50
  const top = slots.onepiece ?? slots.tops
  if (top && attrs(top).length === 'crop') score += 20
  if (slots.outerwear && attrs(slots.outerwear).length === 'long') score += 15

  const topFit = slots.tops ? attrs(slots.tops).fit : undefined
  const bottomFit = slots.bottoms ? attrs(slots.bottoms).fit : undefined
  if (topFit && bottomFit) {
    if ((topFit === 'tight' && bottomFit === 'loose') || (topFit === 'loose' && bottomFit !== 'loose')) score += 30
    else if (topFit === 'regular' && bottomFit === 'regular') score += 24
    else if (topFit === 'loose' && bottomFit === 'loose') score += coreItems(slots).some((item) => attrs(item).styles.includes('street')) ? 9 : 0
    else if (topFit === 'tight' && bottomFit === 'tight' && ctx.vibe !== 'active') score -= 15
  } else if (slots.onepiece && attrs(slots.onepiece).fit === 'tight' && ctx.vibe === 'elegant') {
    score += 24
  } else if (slots.tops && slots.bottoms) {
    // Chưa biết phom: tính như phối an toàn (regular + regular). Món chưa phân tích đã bị hạ hạng
    // riêng (rankingPenalty) và model trên máy chủ điền phom khi bật, nên không trừ thêm ở đây.
    score += 24
  }
  return clamp(score)
}

/** Phần Màu (0–100): số màu nhấn, hòa sắc, họa tiết, đồng bộ đồ da. Điểm thô tối đa 35. */
export function colorScore(slots: OutfitSlots): number {
  const core = coreItems(slots)
  const families = core.map(primaryFamily).filter((family): family is ColorFamily => Boolean(family))
  const accents = [...new Set(families.filter((family) => !NEUTRAL_FAMILIES.has(family)))]

  let raw = accents.length <= 1 ? 10 : accents.length === 2 ? 9 : accents.length === 3 ? 5 : -10

  if (accents.length === 0) raw += 9
  else if (accents.length === 1) raw += families.every((family) => family === accents[0]) ? 10 : 9
  else if (accents.length <= 3) {
    const pairs = accents.flatMap((a, index) => accents.slice(index + 1).map((b) => [a, b] as const))
    if (pairs.some(([a, b]) => areAnalogous(a, b) || areComplementary(a, b))) raw += 8
  }
  if (families.includes('black') && families.includes('navy')) raw -= 5
  const colors = core.map(primaryColor).filter((color): color is string => Boolean(color))
  if (colors.some((color) => colorFamilyOf(color) === 'white' && !isOffWhite(color)) && colors.some(isOffWhite)) raw -= 4

  const patterned = core.filter((item) => attrs(item).pattern !== 'solid')
  if (patterned.length <= 1) raw += 10
  else if (patterned.length === 2) {
    const [a, b] = patterned as [EngineGarment, EngineGarment]
    const scales = [attrs(a).patternScale, attrs(b).patternScale].sort().join('|')
    const shareColor = attrs(a).colors.some((colorA) => attrs(b).colors.some((colorB) => colorFamilyOf(colorA) !== null && colorFamilyOf(colorA) === colorFamilyOf(colorB)))
    raw += scales === 'large|small' && shareColor ? 10 : -8
  } else raw -= 8

  const belt = slots.accessories.find((item) => isSubType(item, 'belt'))
  if (slots.shoes && belt && attrs(slots.shoes).material === 'leather' && attrs(belt).material === 'leather' && primaryFamily(slots.shoes) === primaryFamily(belt)) raw += 5

  const byFamily = clamp((raw * 100) / 35)
  // Màu đo trên ảnh (k-means) chính xác hơn tên màu: có từ hai món trở lên thì chấm thêm theo vòng màu
  // (bổ túc, tương đồng, bộ ba, trung tính, tương phản sáng tối) và lấy trung bình với điểm theo họ màu.
  const region = (item: EngineGarment): 'upper' | 'lower' | 'feet' =>
    item.category === 'shoes' ? 'feet' : item.category === 'bottoms' ? 'lower' : 'upper'
  const harmony = hueHarmonyScore(core.flatMap((item) => {
    const hex = paletteHex(item)
    return hex ? [{ hex, region: region(item) }] : []
  }))
  return harmony === null ? byFamily : clamp((byFamily + harmony) / 2)
}

/** Giới hạn điểm gu học từ hành vi trên tổng điểm: đủ để đảo thứ tự các bộ ngang nhau, không lấn luật. */
const LEARNED_MIN = -12
const LEARNED_MAX = 8
/** Món mặc trong mấy ngày gần nhất: trừ mỗi món chừng này điểm khi xếp hạng (không đổi điểm hiển thị). */
export const RECENT_WORN_PENALTY = 7
/** Món chưa phân tích: trừ mỗi món chừng này điểm khi xếp hạng (không đổi điểm hiển thị, không loại bộ). */
export const UNANALYZED_PENALTY = 4

/**
 * Điểm gu học từ hành vi, cộng vào tổng điểm: mỗi cặp món mang giá trị −1…1 (đã co về 0 khi ít dữ liệu),
 * nhân 5; mỗi món nhân 1.5; kẹp −12…+8.
 */
export function learnedBonus(slots: OutfitSlots, ctx: EngineContext): number {
  if (!ctx.affinity) return 0
  const ids = [...new Set([...coreItems(slots), ...slots.accessories].map((item) => item.id))]
  let pairSum = 0
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairSum += ctx.affinity.pairs[pairKey(ids[i]!, ids[j]!)] ?? 0
  const itemSum = ids.reduce((sum, id) => sum + (ctx.affinity!.items[id] ?? 0), 0)
  return Math.round(Math.min(LEARNED_MAX, Math.max(LEARNED_MIN, pairSum * 5 + itemSum * 1.5)))
}

/** Bộ có cặp món nào người dùng đã từng phản hồi chưa: chưa thì đáng thử (khám phá). */
export function novelty(slots: OutfitSlots, ctx: EngineContext): number {
  if (!ctx.affinity) return 1
  const ids = coreItems(slots).map((item) => item.id)
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (ctx.affinity.pairs[pairKey(ids[i]!, ids[j]!)] !== undefined) return 0.3
  return 1
}

/** Điểm trừ khi xếp hạng: món vừa mặc (để luân phiên) và món chưa phân tích (để món đã biết rõ lên trước). */
export function rankingPenalty(slots: OutfitSlots, ctx: EngineContext): number {
  const core = coreItems(slots)
  return RECENT_WORN_PENALTY * core.filter((item) => ctx.recentWornIds.includes(item.id)).length
    + UNANALYZED_PENALTY * core.filter(isUnanalyzed).length
}

/** Phần Gu (0–100): màu/phong cách yêu thích, phong cách của tính chất, mức thoải mái, gu học được, độ mới. */
export function preferenceScore(slots: OutfitSlots, ctx: EngineContext): number {
  const core = coreItems(slots)
  const { profile } = ctx
  let score = 50
  score += Math.min(20, 10 * core.filter((item) => {
    const family = primaryFamily(item)
    return family !== null && profile.favoriteColors.includes(family)
  }).length)

  const share = (styles: readonly string[]) => core.filter((item) => attrs(item).styles.some((style) => styles.includes(style))).length / core.length
  if (profile.favoriteStyles.length) {
    const favorite = share(profile.favoriteStyles)
    score += favorite >= 0.75 ? 20 : favorite >= 0.5 ? 10 : 0
  }
  if (share(VIBE_RULES[ctx.vibe].preferredStyles) >= 0.5) score += 10

  if (profile.comfortPriority >= 4) {
    const relaxed = core.filter((item) => item.category !== 'shoes').every((item) => attrs(item).fit !== 'tight')
      && isSubType(slots.shoes, 'sneakers', 'loafers', 'sandals', 'flip_flops', 'slippers')
    if (relaxed) score += 10
    if (isSubType(slots.shoes, 'heels') || core.some((item) => attrs(item).fit === 'tight')) score -= 10
  } else if (profile.comfortPriority <= 2) {
    if (isSubType(slots.outerwear, 'blazer', 'suit_jacket') || isSubType(slots.shoes, 'heels', 'oxfords', 'derby', 'loafers')) score += 10
  }

  // Sự kiện cần đồ mát (đi biển): ưu tiên quần short/váy và áo mỏng.
  if (ctx.preferLight) {
    if (slots.bottoms && isSubType(slots.bottoms, 'shorts', 'skirt')) score += 15
    const body = slots.onepiece ?? slots.tops
    if (body && attrs(body).warmth <= 1) score += 5
  }
  return clamp(score)
}

/** Tổng điểm: 25% mỗi phần, bộ gốc (các món tách từ cùng một ảnh) +5, kẹp 0–100. */
export function totalScore(parts: ScoreParts, isOriginalSet: boolean): number {
  return clamp(Math.round(0.25 * (parts.weather + parts.proportion + parts.color + parts.preference)) + (isOriginalSet ? 5 : 0))
}

export function tierOf(score: number): ScoreTier | null {
  if (score >= 85) return 'excellent'
  if (score >= 70) return 'good'
  if (score >= 55) return 'acceptable'
  return null
}
