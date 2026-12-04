import type { Garment } from '../../../types/fitting-room'

export type WeatherCondition = 'sunny' | 'cloudy' | 'rainy' | 'windy' | 'cold'

export type TemperatureBand =
  | 'freezing' // < 14°C
  | 'cold'     // 14°C - 19°C
  | 'cool'     // 20°C - 24°C
  | 'mild'     // 25°C - 29°C
  | 'hot'      // >= 30°C

export type Occasion = 'casual' | 'work' | 'party' | 'sport'

export type GarmentColorGroup =
  | 'white'
  | 'black'
  | 'gray'
  | 'beige'
  | 'brown'
  | 'blue'
  | 'green'
  | 'red'
  | 'yellow'
  | 'pink'
  | 'other'

export type FormalityLevel = 1 | 2 | 3 | 4 // 1: Sporty, 2: Casual, 3: Smart-Casual, 4: Formal

export type InferredAttributes = {
  color: GarmentColorGroup
  warmth: 1 | 2 | 3 | 4 | 5 // 1: Rất mỏng/mát, 5: Rất dày/ấm
  formality: FormalityLevel
  isRainSafe: boolean
  isLayerable: boolean
  subType?: string
}

export type RecommendationWeatherInput = {
  temperatureC: number
  condition: WeatherCondition
  city?: string
}

export type UserStylePreference = {
  styles: string[]
  palette: string[]
  priority?: 'comfort' | 'neat' | 'trendy' | 'quick'
}

export type EventCriteriaContext = {
  eventName: string
  hint?: string
  preferShortsOrLight?: boolean
  avoidHeavyLayers?: boolean
}

/**
 * Gu học từ hành vi (máy chủ tính từ các lần áp dụng, lưu bộ, mặc, đổi món, bỏ qua).
 * items: điểm từng món; pairs: điểm cặp món, khoá "idA|idB" (sắp xếp tăng dần).
 */
export type OutfitAffinity = {
  items: Record<string, number>
  pairs: Record<string, number>
}

export type RecommendationCriteria = {
  weather: RecommendationWeatherInput
  occasion: Occasion
  recentWornIds?: string[]
  preferences?: UserStylePreference | null
  eventContext?: EventCriteriaContext | null
  affinity?: OutfitAffinity | null
}

/**
 * Bộ đồ theo vùng cơ thể: áo trong + quần/váy, hoặc một món đồ một mảnh (che cả hai vùng).
 * Đồ một mảnh chỉ đi kèm quần/váy khi cùng bộ gốc (vd. kimono + hakama).
 */
export type RecommendedOutfitSlots = {
  tops?: Garment | null
  bottoms?: Garment | null
  onepiece?: Garment | null
  outerwear?: Garment | null
  shoes?: Garment | null
  accessories?: Garment[]
}

export type OutfitRecommendation = {
  id: string
  slots: RecommendedOutfitSlots
  score: number // 0 - 100
  title: string
  explanation: string
  tags: string[]
  temperatureBand: TemperatureBand
  occasion: Occasion
  breakdown: {
    weatherScore: number
    colorScore: number
    occasionScore: number
    layeringScore: number
    varietyScore: number
  }
  /** high: mọi món chính có thuộc tính AI đọc từ ảnh; low: có món đoán từ tên (hiện "Gợi ý thử"). */
  confidence?: 'high' | 'low'
  /** Mọi món chính tách từ cùng một ảnh outfit. */
  isOriginalSet?: boolean
}
