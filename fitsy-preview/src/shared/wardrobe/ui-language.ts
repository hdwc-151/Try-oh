export const wardrobeLanguages = { vi: 'Tiếng Việt', en: 'English', 'zh-Hant': '繁體中文' } as const
export type WardrobeLanguage = keyof typeof wardrobeLanguages
export const webWardrobeLanguageKey = 'fitsy:landing-language'

export function isWardrobeLanguage(value: unknown): value is WardrobeLanguage {
  return typeof value === 'string' && Object.hasOwn(wardrobeLanguages, value)
}

export function readWebWardrobeLanguage(): WardrobeLanguage {
  try {
    const saved = window.localStorage.getItem(webWardrobeLanguageKey)
    return isWardrobeLanguage(saved) ? saved : 'vi'
  } catch { return 'vi' }
}
