import { GARMENT_STYLES, type GarmentStyle } from '../garments/garment-attributes.js'
import { COLOR_FAMILIES, type ColorFamily } from './colors.js'
import { DEFAULT_STYLE_PROFILE, type StyleProfile } from './types.js'

const pickList = <T extends string>(allowed: readonly T[], value: unknown): T[] => {
  if (!Array.isArray(value)) return []
  const picked = new Set<T>()
  for (const item of value) if (typeof item === 'string' && (allowed as readonly string[]).includes(item)) picked.add(item as T)
  return [...picked]
}

/**
 * Làm sạch hồ sơ gu từ client hoặc DB: giữ phong cách/màu hợp lệ, bỏ phần trùng giữa "yêu thích" và
 * "không bao giờ mặc" (cấm thắng). `comfortPriority` thiếu thì mặc định 3; có mà sai thì báo lỗi.
 */
export function sanitizeStyleProfile(raw: unknown): { profile: StyleProfile } | { error: string } {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  let comfortPriority = DEFAULT_STYLE_PROFILE.comfortPriority
  if ('comfortPriority' in value) {
    const level = value.comfortPriority
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 5) {
      return { error: 'Mức ưu tiên thoải mái phải từ 1 đến 5.' }
    }
    comfortPriority = level as StyleProfile['comfortPriority']
  }
  const bannedStyles = pickList<GarmentStyle>(GARMENT_STYLES, value.bannedStyles)
  const bannedColors = pickList<ColorFamily>(COLOR_FAMILIES, value.bannedColors)
  return {
    profile: {
      favoriteStyles: pickList<GarmentStyle>(GARMENT_STYLES, value.favoriteStyles).filter((style) => !bannedStyles.includes(style)),
      favoriteColors: pickList<ColorFamily>(COLOR_FAMILIES, value.favoriteColors).filter((color) => !bannedColors.includes(color)),
      bannedStyles,
      bannedColors,
      comfortPriority,
    },
  }
}

/** Đọc hồ sơ đã lưu (JSON); dữ liệu hỏng coi như chưa lưu. */
export function parseStoredStyleProfile(raw: unknown): StyleProfile | null {
  let value = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!value || typeof value !== 'object') return null
  const result = sanitizeStyleProfile(value)
  return 'profile' in result ? result.profile : null
}
