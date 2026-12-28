import { translateWith } from './shared/i18n/format'
import { readWebWardrobeLanguage, webWardrobeLanguageKey, type WardrobeLanguage } from './shared/wardrobe/ui-language'

/**
 * Ngôn ngữ của toàn app web, đọc một lần khi chạy (lần đầu gọi `t`). Đổi ngôn ngữ thì lưu rồi tải lại trang,
 * để cả những câu khai báo sẵn ở cấp module cũng đổi theo.
 */
let current: WardrobeLanguage | null = null

// P7: từ điển tiếng Anh (~200 KB mã nguồn) nằm ở chunk riêng, chỉ tải khi dùng tiếng Anh.
// main.tsx chờ tải xong trước khi nạp App, nên các câu khai báo ở cấp module vẫn được dịch.
let english: Record<string, string> | null = null
let englishRequest: Promise<void> | null = null

export function loadEnglish(): Promise<void> {
  if (english) return Promise.resolve()
  englishRequest ??= import('./shared/i18n/en').then((module) => { english = module.en })
  return englishRequest
}

/** Tải từ điển nếu ngôn ngữ đã lưu là tiếng Anh (gọi trước khi vẽ app). */
export function prepareAppLanguage(): Promise<void> {
  return appLanguage() === 'en' ? loadEnglish() : Promise.resolve()
}

export function appLanguage(): WardrobeLanguage {
  if (current === null) current = readWebWardrobeLanguage()
  return current
}

/** Dịch thông báo do máy chủ trả về (tiếng Việt) nếu có trong từ điển; không có thì giữ nguyên. */
export function tServer(message: string | null | undefined): string | undefined {
  return message ? t(message) : undefined
}

export function t(source: string, ...args: unknown[]): string {
  return translateWith(appLanguage() === 'en' ? english : null, source, args)
}

/** Locale cho Intl / toLocaleString theo ngôn ngữ đang dùng. */
export function appLocale() {
  return appLanguage() === 'en' ? 'en-US' : 'vi-VN'
}

/** Lưu ngôn ngữ mà không tải lại trang; câu đã khai báo ở cấp module vẫn giữ ngôn ngữ cũ. */
export function setAppLanguageLive(next: WardrobeLanguage) {
  current = next
  try { window.localStorage.setItem(webWardrobeLanguageKey, next) } catch { /* bỏ qua */ }
}

/** Đổi ngôn ngữ cho cả app: lưu rồi tải lại trang. */
export function setAppLanguage(next: WardrobeLanguage) {
  if (next === appLanguage()) return
  setAppLanguageLive(next)
  window.location.reload()
}
