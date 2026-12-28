import type { StyleProfile } from '../types/recommendation-api'
import { apiFetch } from './api-client'
import { readStoredValue, storageKeys } from './local-storage-keys'
import { t, tServer } from '../i18n'

export const DEFAULT_STYLE_PROFILE: StyleProfile = { favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 }

const parseError = async (response: Response) => {
  try {
    return tServer(((await response.json()) as { message?: string }).message) ?? t('Không lưu được gu phối đồ.')
  } catch {
    return t('Không lưu được gu phối đồ.')
  }
}

export async function fetchStyleProfile(): Promise<StyleProfile> {
  const response = await apiFetch('/api/style-profile')
  if (!response.ok) throw new Error(await parseError(response))
  return await response.json() as StyleProfile
}

export async function saveStyleProfile(profile: StyleProfile): Promise<StyleProfile> {
  const response = await apiFetch('/api/style-profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  })
  if (!response.ok) throw new Error(await parseError(response))
  return await response.json() as StyleProfile
}

const LEGACY_STYLE_MAP: Record<string, string> = { minimal: 'casual', smart_casual: 'office', streetwear: 'street' }
const LEGACY_PALETTE_MAP: Record<string, string[]> = { neutral: ['black', 'white', 'gray', 'beige'] }

const isDefault = (profile: StyleProfile) =>
  !profile.favoriteStyles.length && !profile.favoriteColors.length && !profile.bannedStyles.length && !profile.bannedColors.length && profile.comfortPriority === 3

type LegacyPreferences = { styles?: unknown; palette?: unknown; priority?: unknown }

/** Quy đổi lựa chọn ở onboarding (minimal, smart_casual, streetwear; bảng màu; ưu tiên) sang hồ sơ gu. */
const fromOnboarding = (legacy: LegacyPreferences): Pick<StyleProfile, 'favoriteStyles' | 'favoriteColors' | 'comfortPriority'> => {
  const styles = Array.isArray(legacy.styles) ? legacy.styles : []
  const palette = Array.isArray(legacy.palette) ? legacy.palette : []
  return {
    favoriteStyles: [...new Set(styles.map((style) => LEGACY_STYLE_MAP[String(style)]).filter((style): style is string => Boolean(style)))],
    favoriteColors: [...new Set(palette.flatMap((name) => LEGACY_PALETTE_MAP[String(name)] ?? []))],
    comfortPriority: legacy.priority === 'comfort' ? 5 : legacy.priority === 'neat' ? 2 : 3,
  }
}

/**
 * Lưu gu vừa chọn ở onboarding (kể cả khi làm lại onboarding): ghi đè phần yêu thích và mức thoải mái,
 * giữ nguyên phần "không bao giờ mặc" người dùng đã đặt trong Cài đặt.
 */
export async function saveOnboardingStylePreferences(preferences: LegacyPreferences): Promise<StyleProfile> {
  const current = await fetchStyleProfile()
  const chosen = fromOnboarding(preferences)
  return saveStyleProfile({
    ...current,
    ...chosen,
    favoriteStyles: chosen.favoriteStyles.filter((style) => !current.bannedStyles.includes(style)),
    favoriteColors: chosen.favoriteColors.filter((color) => !current.bannedColors.includes(color)),
  })
}

/**
 * Sở thích chọn lúc onboarding ở bản cũ chỉ nằm trong localStorage. Lần đầu mở bản mới: nếu hồ sơ trên máy
 * chủ còn mặc định thì đẩy bản quy đổi lên; xong thì xoá bản trên máy. Lỗi mạng thì giữ lại để lần sau thử tiếp.
 */
export async function migrateLegacyStylePreferences(userId: string): Promise<void> {
  const key = storageKeys.stylePreferences(userId)
  const raw = readStoredValue(key)
  if (!raw) return
  let legacy: LegacyPreferences
  try {
    legacy = JSON.parse(raw) as LegacyPreferences
  } catch {
    localStorage.removeItem(key)
    return
  }
  const current = await fetchStyleProfile()
  if (isDefault(current)) await saveStyleProfile({ ...DEFAULT_STYLE_PROFILE, ...fromOnboarding(legacy) })
  localStorage.removeItem(key)
}
