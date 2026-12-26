import type { GarmentAttributes, GarmentStyle } from '../garments/garment-attributes.js'
import type { GarmentCategory } from '../garments/garment.js'
import type { AffinityProfile } from '../user-data/outfit-feedback.js'
import type { ColorFamily } from './colors.js'

/** Tính chất người dùng muốn thể hiện (thay cho hoàn cảnh/nơi chốn). */
export const VIBES = ['everyday', 'active', 'edgy', 'preppy', 'smart', 'elegant', 'traditional'] as const
export type Vibe = (typeof VIBES)[number]

export const isVibe = (value: unknown): value is Vibe => typeof value === 'string' && (VIBES as readonly string[]).includes(value)

/** Khoảng trang trọng (luật HC-06) và phong cách được cộng điểm của từng tính chất. */
export const VIBE_RULES: Record<Vibe, { label: string; formality: readonly [number, number]; preferredStyles: readonly GarmentStyle[] }> = {
  everyday: { label: 'Bình thường', formality: [1, 2], preferredStyles: ['casual', 'street'] },
  active: { label: 'Năng động', formality: [1, 2], preferredStyles: ['sport', 'casual'] },
  edgy: { label: 'Cá tính', formality: [2, 3], preferredStyles: ['street', 'party'] },
  preppy: { label: 'Thư sinh', formality: [2, 3], preferredStyles: ['casual', 'office'] },
  smart: { label: 'Lịch sự', formality: [3, 4], preferredStyles: ['office', 'formal'] },
  elegant: { label: 'Sang trọng', formality: [4, 5], preferredStyles: ['formal', 'party'] },
  traditional: { label: 'Truyền thống', formality: [1, 5], preferredStyles: ['traditional'] },
}

export const WEATHER_CONDITIONS = ['sunny', 'cloudy', 'rainy', 'windy', 'cold', 'humid', 'snowy'] as const
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number]

/** Thời tiết client gửi lên: chỉ nhiệt độ và tình trạng, không có vị trí. */
export type WeatherInput = { temperatureC: number; condition: WeatherCondition; humidity?: number; windKph?: number }

export type EngineGarment = {
  id: string
  name: string
  category: GarmentCategory
  attributes: GarmentAttributes | null
  setId: string | null
}

export type SlotName = 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes'

export type OutfitSlots = {
  tops?: EngineGarment
  bottoms?: EngineGarment
  onepiece?: EngineGarment
  outerwear?: EngineGarment
  shoes?: EngineGarment
  accessories: EngineGarment[]
}

export type StyleProfile = {
  favoriteStyles: GarmentStyle[]
  favoriteColors: ColorFamily[]
  bannedStyles: GarmentStyle[]
  bannedColors: ColorFamily[]
  /** 1 = ưu tiên chỉn chu tối đa, 5 = ưu tiên thoải mái tối đa. */
  comfortPriority: 1 | 2 | 3 | 4 | 5
}

export const DEFAULT_STYLE_PROFILE: StyleProfile = {
  favoriteStyles: [],
  favoriteColors: [],
  bannedStyles: [],
  bannedColors: [],
  comfortPriority: 3,
}

export type EngineContext = {
  vibe: Vibe
  weather: WeatherInput
  profile: StyleProfile
  affinity: AffinityProfile | null
  recentWornIds: string[]
  wardrobeHasShoes: boolean
  avoidHeavyLayers?: boolean
  preferLight?: boolean
}

export type RuleCode = 'HC-01' | 'HC-02' | 'HC-03' | 'HC-04' | 'HC-05' | 'HC-06' | 'HC-07' | 'HC-08' | 'HC-09' | 'HC-10' | 'HC-11' | 'HC-12' | 'VIBE'

export type ScoreParts = { weather: number; proportion: number; color: number; preference: number }
export type ScoreTier = 'excellent' | 'good' | 'acceptable'

export type ScoredOutfit = {
  id: string
  slots: OutfitSlots
  score: number
  tier: ScoreTier
  parts: ScoreParts
  isOriginalSet: boolean
  tags: string[]
  explanation: string
}
