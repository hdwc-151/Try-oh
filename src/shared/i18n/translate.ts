import type { WardrobeLanguage } from '../wardrobe/ui-language'
import { en } from './en'
import { translateWith } from './format'

/**
 * Dịch theo câu gốc tiếng Việt: `translate('en', 'Lưu tên')` → "Save name".
 * Câu chưa có trong từ điển thì giữ nguyên tiếng Việt. `{0}`, `{1}`… được thay bằng tham số.
 * Bản này nạp sẵn từ điển (mobile). Web dùng `src/i18n.ts`, tải từ điển tiếng Anh khi cần.
 */
export function translate(language: WardrobeLanguage, source: string, args: readonly unknown[]): string {
  return translateWith(language === 'en' ? en : null, source, args)
}

export const localeOf = (language: WardrobeLanguage) => (language === 'en' ? 'en-US' : 'vi-VN')
