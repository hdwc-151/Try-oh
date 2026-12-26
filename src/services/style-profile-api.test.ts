import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { storageKeys } from './local-storage-keys'
import { migrateLegacyStylePreferences, saveOnboardingStylePreferences } from './style-profile-api'

const DEFAULT = { favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 }

describe('migrateLegacyStylePreferences', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('đẩy sở thích onboarding cũ lên máy chủ theo bảng quy đổi rồi xoá bản trên máy', async () => {
    localStorage.setItem(storageKeys.stylePreferences('u1'), JSON.stringify({ styles: ['minimal', 'streetwear'], palette: ['neutral'], priority: 'comfort' }))
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(DEFAULT), { status: 200 }))
      .mockImplementationOnce(async (_url, init) => new Response(String((init as RequestInit).body), { status: 200 }))
    await migrateLegacyStylePreferences('u1')
    const [url, init] = fetchMock.mock.calls[1]!
    expect(url).toBe('/api/style-profile')
    expect((init as RequestInit).method).toBe('PUT')
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      favoriteStyles: ['casual', 'street'],
      favoriteColors: ['black', 'white', 'gray', 'beige'],
      bannedStyles: [],
      bannedColors: [],
      comfortPriority: 5,
    })
    expect(localStorage.getItem(storageKeys.stylePreferences('u1'))).toBeNull()
  })

  it('không ghi đè khi máy chủ đã có hồ sơ người dùng tự chỉnh', async () => {
    localStorage.setItem(storageKeys.stylePreferences('u1'), JSON.stringify({ styles: ['minimal'], palette: [], priority: 'neat' }))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...DEFAULT, bannedColors: ['red'] }), { status: 200 }))
    await migrateLegacyStylePreferences('u1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(storageKeys.stylePreferences('u1'))).toBeNull()
  })

  it('không có sở thích cũ thì không gọi máy chủ', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    await migrateLegacyStylePreferences('u1')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('saveOnboardingStylePreferences', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('làm lại onboarding thì ghi gu mới chọn, giữ phần "không bao giờ mặc"', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...DEFAULT, favoriteStyles: ['office'], bannedColors: ['red'], comfortPriority: 2 }), { status: 200 }))
      .mockImplementationOnce(async (_url, init) => new Response(String((init as RequestInit).body), { status: 200 }))
    await saveOnboardingStylePreferences({ styles: ['streetwear'], palette: [], priority: 'comfort' })
    expect(JSON.parse(String((fetchMock.mock.calls[1]![1] as RequestInit).body))).toEqual({
      favoriteStyles: ['street'], favoriteColors: [], bannedStyles: [], bannedColors: ['red'], comfortPriority: 5,
    })
  })
})
