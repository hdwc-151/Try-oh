import type { OutfitSuggestion, RecommendationRequest, RecommendationResponse, RecommendationWeather, SwapSlot } from '../types/recommendation-api'
import type { Vibe } from '../shared/recommendation/vibes'
import { apiFetch } from './api-client'
import { readStoredValue, storageKeys, writeStoredValue } from './local-storage-keys'
import { t, tServer } from '../i18n'

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return tServer(data.message) ?? t('Không tải được gợi ý phối đồ.')
  } catch {
    return t('Không tải được gợi ý phối đồ.')
  }
}

const post = (path: string, body: unknown) => apiFetch(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** Gợi ý phối đồ từ máy chủ (bộ luật chạy trên server). */
export async function fetchRecommendations(input: RecommendationRequest): Promise<RecommendationResponse> {
  const response = await post('/api/outfit-recommendations', input)
  if (!response.ok) throw new Error(await parseError(response))
  return await response.json() as RecommendationResponse
}

type CachedRecommendations = { vibe: Vibe; result: RecommendationResponse }

/**
 * Kết quả thành công gần nhất của một tài khoản, để hiện lại khi mất mạng. Chỉ dùng lại khi đúng tính
 * chất đã xin; không lưu kết quả của tủ đồ mẫu.
 */
export function writeCachedRecommendations(userId: string, input: RecommendationRequest, result: RecommendationResponse) {
  if (input.sample) return
  try {
    writeStoredValue(storageKeys.lastRecommendations(userId), JSON.stringify({ vibe: input.vibe, result } satisfies CachedRecommendations))
  } catch {
    // Hết dung lượng localStorage: chỉ không có bản lưu.
  }
}

export function readCachedRecommendations(userId: string, input: RecommendationRequest): RecommendationResponse | null {
  if (input.sample) return null
  try {
    const raw = readStoredValue(storageKeys.lastRecommendations(userId))
    const value = raw ? JSON.parse(raw) as CachedRecommendations : null
    return value && value.vibe === input.vibe && Array.isArray(value.result?.outfits) ? value.result : null
  } catch {
    return null
  }
}

export async function swapRecommendation(input: { vibe: Vibe; weather: RecommendationWeather; slot: SwapSlot; garmentIds: string[]; sample?: boolean }): Promise<OutfitSuggestion | null> {
  const response = await post('/api/outfit-recommendations/swap', input)
  if (!response.ok) throw new Error(await parseError(response))
  return (await response.json() as { outfit: OutfitSuggestion | null }).outfit
}
