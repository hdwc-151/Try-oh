export const wardrobeLanguages = { vi: 'Tiếng Việt', en: 'English', 'zh-Hant': '繁體中文' } as const
export type WardrobeLanguage = keyof typeof wardrobeLanguages
export const webWardrobeLanguageKey = 'fitsy:landing-language'

export const languageUi = {
  vi: { language: 'Ngôn ngữ', settings: 'Cài đặt', wardrobe: 'Tủ đồ', outfits: 'Bộ đồ đã lưu', profile: 'Hồ sơ', quick: 'Tủ đồ nhanh', plans: 'Gói đăng ký' },
  en: { language: 'Language', settings: 'Settings', wardrobe: 'Wardrobe', outfits: 'Saved outfits', profile: 'Profile', quick: 'Quick wardrobe', plans: 'Plans' },
  'zh-Hant': { language: '語言', settings: '設定', wardrobe: '衣櫃', outfits: '已儲存的穿搭', profile: '個人資料', quick: '快速衣櫃', plans: '訂閱方案' },
} satisfies Record<WardrobeLanguage, Record<string, string>>

export function isWardrobeLanguage(value: unknown): value is WardrobeLanguage {
  return typeof value === 'string' && Object.hasOwn(wardrobeLanguages, value)
}

export function readWebWardrobeLanguage(): WardrobeLanguage {
  try {
    const saved = window.localStorage.getItem(webWardrobeLanguageKey)
    return isWardrobeLanguage(saved) ? saved : 'vi'
  } catch { return 'vi' }
}
