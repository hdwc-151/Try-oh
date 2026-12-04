import type { BodyZone, Garment, GarmentLayer, GarmentStyle } from '../../../types/fitting-room'
import { inferGarmentAttributes } from './attribute-inferrer'
import type { FormalityLevel, GarmentColorGroup, InferredAttributes } from './types'

/**
 * Hồ sơ một món đồ cho bộ máy gợi ý. Ưu tiên thuộc tính AI đọc từ ảnh lúc tách đồ
 * (garment.attributes); món cũ chưa có thì suy ra từ tên như trước (độ tin cậy thấp).
 */
export type GarmentProfile = InferredAttributes & {
  styles: GarmentStyle[]
  coverage: BodyZone[]
  layer: GarmentLayer | null
  setId: string | null
  /** true khi thuộc tính do AI đọc từ ảnh hoặc người dùng chỉnh, không phải đoán từ tên. */
  fromAI: boolean
}

const COLOR_GROUPS: Array<[RegExp, GarmentColorGroup]> = [
  [/^(white|off white|snow)$/, 'white'],
  [/^(black|jet|onyx)$/, 'black'],
  [/^(gr[ae]y|silver|charcoal|ash|slate)/, 'gray'],
  [/^(beige|cream|ivory|khaki|tan|camel|nude|sand|taupe|oatmeal)/, 'beige'],
  [/^(brown|chocolate|coffee|mocha|rust|cognac)/, 'brown'],
  [/(blue|navy|denim|teal|cyan|indigo|aqua|turquoise)/, 'blue'],
  [/(green|olive|mint|sage|emerald|khaki green|forest)/, 'green'],
  [/(red|burgundy|maroon|wine|crimson|scarlet|cherry)/, 'red'],
  [/(yellow|gold|mustard|lemon)/, 'yellow'],
  [/(pink|rose|blush|fuchsia|magenta|coral|salmon)/, 'pink'],
]

const colorGroupOf = (color: string | undefined): GarmentColorGroup | null => {
  if (!color) return null
  for (const [pattern, group] of COLOR_GROUPS) if (pattern.test(color)) return group
  return 'other'
}

/** Thang trang trọng 5 bậc của thuộc tính AI về thang 4 bậc bộ máy đang dùng. */
const toEngineFormality = (level: number): FormalityLevel => (level >= 4 ? 4 : level <= 1 ? 1 : level) as FormalityLevel

const normalize = (value: string) => value.toLowerCase().normalize('NFC')

const TRADITIONAL_PATTERN = /kimono|yukata|hakama|haori|obi\b|geta|zori|hanfu|hán phục|áo dài|ao dai|sườn xám|qipao|cheongsam|hanbok|sari|áo tứ thân|áo bà ba|nón lá/
const SPORT_PATTERN = /bóng đá|đá banh|đá bóng|jersey|thể thao|tập gym|gym|yoga|chạy bộ|running|legging|jogger|tracksuit|bóng rổ|cầu lông|tennis|áo đấu/
const COSPLAY_PATTERN = /cosplay|hóa trang|hoá trang|costume/
const LOUNGE_PATTERN = /đồ ngủ|pyjama|pajama|đồ bộ mặc nhà|mặc nhà|loungewear/

/** Phong cách đoán từ tên cho món chưa có thuộc tính AI. */
const inferStyles = (name: string, inferred: InferredAttributes): GarmentStyle[] => {
  const text = normalize(name)
  if (COSPLAY_PATTERN.test(text)) return ['cosplay']
  if (TRADITIONAL_PATTERN.test(text)) return ['traditional']
  if (LOUNGE_PATTERN.test(text)) return ['loungewear']
  if (SPORT_PATTERN.test(text) || inferred.formality === 1) return ['sport', 'casual']
  if (inferred.formality >= 4) return ['formal', 'office']
  if (inferred.formality === 3) return ['office', 'casual']
  return ['casual']
}

const DEFAULT_COVERAGE: Record<string, BodyZone[]> = {
  tops: ['torso'],
  outerwear: ['torso', 'arms'],
  bottoms: ['legs'],
  onepiece: ['torso', 'legs'],
  shoes: ['feet'],
  accessories: ['carry'],
}

const DEFAULT_LAYER: Record<string, GarmentLayer | null> = {
  tops: 'base',
  outerwear: 'outer',
  onepiece: 'base',
}

export function buildGarmentProfile(garment: Garment): GarmentProfile {
  const inferred = inferGarmentAttributes(garment)
  const attributes = garment.attributes
  const fromAI = Boolean(attributes && attributes.source !== 'inferred')
  if (!attributes || !fromAI) {
    return {
      ...inferred,
      styles: inferStyles(garment.name ?? '', inferred),
      coverage: attributes?.coverage?.length ? attributes.coverage : DEFAULT_COVERAGE[garment.category] ?? ['torso'],
      layer: attributes?.layer ?? DEFAULT_LAYER[garment.category] ?? null,
      setId: attributes?.setId ?? null,
      fromAI: false,
    }
  }
  return {
    ...inferred,
    // subType (cà vạt, ô, sandal…) và chống mưa vẫn đoán từ tên: AI chưa trả các trường đó.
    color: colorGroupOf(attributes.colors[0]) ?? inferred.color,
    warmth: attributes.warmth,
    formality: toEngineFormality(attributes.formality),
    styles: attributes.styles.length ? attributes.styles : inferStyles(garment.name ?? '', inferred),
    coverage: attributes.coverage.length ? attributes.coverage : DEFAULT_COVERAGE[garment.category] ?? ['torso'],
    layer: attributes.layer,
    setId: attributes.setId,
    fromAI: true,
  }
}

/**
 * Phong cách nào mặc chung được với phong cách nào. Đồ truyền thống và đồ cosplay chỉ đi với
 * chính nó (không phối áo bóng đá với hakama); đồ thể thao không lên tiệc hay công sở.
 */
const STYLE_COMPATIBILITY: Record<GarmentStyle, readonly GarmentStyle[]> = {
  casual: ['casual', 'street', 'sport', 'office', 'party', 'loungewear'],
  street: ['street', 'casual', 'sport', 'party'],
  sport: ['sport', 'casual', 'street'],
  office: ['office', 'formal', 'casual', 'party'],
  formal: ['formal', 'office', 'party'],
  party: ['party', 'formal', 'office', 'casual', 'street'],
  traditional: ['traditional'],
  cosplay: ['cosplay'],
  loungewear: ['loungewear', 'casual'],
}

export const stylesCompatible = (a: readonly GarmentStyle[], b: readonly GarmentStyle[]) =>
  a.some((styleA) => b.some((styleB) => STYLE_COMPATIBILITY[styleA].includes(styleB)))

/** Mọi cặp món trong bộ đều phải hợp phong cách; chỉ một cặp lệch là loại cả bộ. */
export const outfitStylesCompatible = (profiles: readonly GarmentProfile[]) => {
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      if (!stylesCompatible(profiles[i]!.styles, profiles[j]!.styles)) return false
    }
  }
  return true
}

/** Phong cách chung nổi bật nhất của bộ (để viết lời giải thích). */
export const dominantStyle = (profiles: readonly GarmentProfile[]): GarmentStyle | null => {
  const counts = new Map<GarmentStyle, number>()
  for (const profile of profiles) for (const style of profile.styles) counts.set(style, (counts.get(style) ?? 0) + 1)
  let best: GarmentStyle | null = null
  let bestCount = 0
  for (const [style, count] of counts) {
    if (count > bestCount) {
      best = style
      bestCount = count
    }
  }
  return best
}

export const STYLE_PHRASES: Record<GarmentStyle, string> = {
  casual: 'thoải mái thường ngày',
  street: 'cá tính kiểu đường phố',
  sport: 'thể thao năng động',
  office: 'gọn gàng công sở',
  formal: 'trang trọng, chỉn chu',
  party: 'nổi bật cho buổi tiệc',
  traditional: 'trang phục truyền thống đồng bộ',
  cosplay: 'trọn bộ hóa trang',
  loungewear: 'thoải mái ở nhà',
}
