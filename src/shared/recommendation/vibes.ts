import type { WardrobeLanguage } from '../wardrobe/ui-language'

/** Tính chất của bộ đồ (thay cho hoàn cảnh). Cùng thứ tự với `VIBES` ở máy chủ (server/recommendations/types.ts). */
export const VIBE_IDS = ['everyday', 'active', 'edgy', 'preppy', 'smart', 'elegant', 'traditional'] as const
export type Vibe = (typeof VIBE_IDS)[number]

export const VIBE_OPTIONS: { id: Vibe; icon: string; label: Record<WardrobeLanguage, string> }[] = [
  { id: 'everyday', icon: '☕', label: { vi: 'Bình thường', en: 'Everyday' } },
  { id: 'active', icon: '🏃', label: { vi: 'Năng động', en: 'Active' } },
  { id: 'edgy', icon: '⚡', label: { vi: 'Cá tính', en: 'Edgy' } },
  { id: 'preppy', icon: '📚', label: { vi: 'Thư sinh', en: 'Preppy' } },
  { id: 'smart', icon: '💼', label: { vi: 'Lịch sự', en: 'Smart' } },
  { id: 'elegant', icon: '✨', label: { vi: 'Sang trọng', en: 'Elegant' } },
  { id: 'traditional', icon: '🏮', label: { vi: 'Truyền thống', en: 'Traditional' } },
]

/** Mặc định theo ngày: thứ 2 đến thứ 6 là Lịch sự, cuối tuần là Bình thường. */
export function defaultVibe(date: Date): Vibe {
  const day = date.getDay()
  return day >= 1 && day <= 5 ? 'smart' : 'everyday'
}

export type ScoreTier = 'excellent' | 'good' | 'acceptable'

export const SCORE_TIER_LABELS: Record<WardrobeLanguage, Record<ScoreTier, string>> = {
  vi: { excellent: 'Xuất sắc', good: 'Tốt', acceptable: 'Chấp nhận được' },
  en: { excellent: 'Excellent', good: 'Good', acceptable: 'Acceptable' },
}

/** Các cụm lý do cố định của bộ máy chấm (server/recommendations/engine.ts) và bản dịch tương ứng. */
const EXPLANATION_PHRASES_EN: Record<string, string> = {
  'hợp thời tiết': 'fits the weather',
  'tỷ lệ cân đối': 'well proportioned',
  'màu sắc hài hòa': 'harmonious colors',
  'đúng gu của bạn': 'matches your style',
}

/**
 * Máy chủ trả lý do theo mẫu tiếng Việt cố định "<tính chất>, <điểm nổi bật>, hợp <n>°C." và phần sau giữ nguyên.
 * Ở ngôn ngữ khác thì dịch đúng phần mẫu đó; không khớp thì trả về nguyên văn.
 */
export function localizeOutfitExplanation(text: string, language: WardrobeLanguage): string {
  if (language === 'vi') return text
  const match = /^(.+?), (.+?), hợp (-?\d+)°C\./.exec(text)
  if (!match) return text
  const [whole, vibeVi, phraseVi, temperature] = match
  const vibe = VIBE_OPTIONS.find((option) => option.label.vi === vibeVi)
  const phrase = EXPLANATION_PHRASES_EN[phraseVi]
  if (!vibe || !phrase) return text
  return `${vibe.label.en}, ${phrase}, suits ${temperature}°C.${text.slice(whole.length)}`
}

/** Tên ghép của một bộ: "Áo + Áo khoác phối Quần". */
export function outfitTitle(slots: { onepiece?: { name: string } | null; tops?: { name: string } | null; outerwear?: { name: string } | null; bottoms?: { name: string } | null }): string {
  const upper = [slots.onepiece ?? slots.tops, slots.outerwear].filter((item): item is { name: string } => Boolean(item)).map((item) => item.name)
  const lower = slots.bottoms?.name
  return lower && upper.length ? `${upper.join(' + ')} phối ${lower}` : [...upper, ...(lower ? [lower] : [])].join(' + ')
}
