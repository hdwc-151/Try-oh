import type { ScoreTier, Vibe } from '../shared/recommendation/vibes'
import type { Garment } from './fitting-room'

/** Khớp API /api/outfit-recommendations (server/recommendations/router.ts). */
export type OutfitSuggestionSlots = {
  tops?: Garment
  bottoms?: Garment
  onepiece?: Garment
  outerwear?: Garment
  shoes?: Garment
  accessories: Garment[]
}

export type OutfitSuggestion = {
  id: string
  score: number
  tier: ScoreTier
  parts: { weather: number; proportion: number; color: number; preference: number }
  isOriginalSet: boolean
  tags: string[]
  explanation: string
  slots: OutfitSuggestionSlots
}

export type ClosetGap = { slot: 'tops' | 'bottoms' | 'shoes'; message: string }

export type RecommendationResponse = { outfits: OutfitSuggestion[]; gaps: ClosetGap[]; missingShoes: boolean; analysisConsent?: boolean | null }

export type RecommendationWeather = { temperatureC: number; condition: string; humidity?: number; windKph?: number }

export type RecommendationRequest = {
  vibe: Vibe
  weather: RecommendationWeather
  limit?: number
  sample?: boolean
  avoidHeavyLayers?: boolean
  preferLight?: boolean
}

export type SwapSlot = 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes'

/** Hồ sơ gu phối đồ (khớp /api/style-profile). */
export type StyleProfile = {
  favoriteStyles: string[]
  favoriteColors: string[]
  bannedStyles: string[]
  bannedColors: string[]
  comfortPriority: 1 | 2 | 3 | 4 | 5
}
