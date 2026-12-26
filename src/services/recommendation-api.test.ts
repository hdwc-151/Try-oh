import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchRecommendations, readCachedRecommendations, swapRecommendation, writeCachedRecommendations } from './recommendation-api'

const body = { outfits: [{ id: 'a:b', score: 88, tier: 'excellent', parts: { weather: 90, proportion: 80, color: 90, preference: 90 }, isOriginalSet: false, tags: [], explanation: '', slots: { accessories: [] } }], gaps: [], missingShoes: false }
const request = { vibe: 'smart' as const, weather: { temperatureC: 24, condition: 'cloudy' } }

describe('recommendation-api', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('gửi tính chất và thời tiết lên máy chủ', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }))
    const result = await fetchRecommendations(request)
    expect(result.outfits[0]?.tier).toBe('excellent')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/outfit-recommendations')
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject(request)
  })

  it('lỗi máy chủ ném lỗi với thông báo của máy chủ', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ message: 'Tính chất không hợp lệ.' }), { status: 400 }))
    await expect(fetchRecommendations(request)).rejects.toThrow('Tính chất không hợp lệ.')
  })

  it('bản lưu gắn với từng tài khoản và đúng tính chất đã xin', () => {
    writeCachedRecommendations('user-a', request, body as never)
    expect(readCachedRecommendations('user-a', request)?.outfits[0]?.id).toBe('a:b')
    expect(readCachedRecommendations('user-b', request)).toBeNull()
    expect(readCachedRecommendations('user-a', { ...request, vibe: 'everyday' })).toBeNull()
  })

  it('không lưu kết quả của tủ đồ mẫu', () => {
    writeCachedRecommendations('user-a', { ...request, sample: true }, body as never)
    expect(readCachedRecommendations('user-a', request)).toBeNull()
    expect(readCachedRecommendations('user-a', { ...request, sample: true })).toBeNull()
  })

  it('đổi món gửi ô và id các món, trả bộ mới hoặc null', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ outfit: null }), { status: 200 }))
    expect(await swapRecommendation({ ...request, slot: 'tops', garmentIds: ['a', 'b'] })).toBeNull()
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/outfit-recommendations/swap')
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ slot: 'tops', garmentIds: ['a', 'b'] })
  })
})
