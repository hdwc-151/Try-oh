import type { MixMode } from '../../../server/starter/creative-score'
import type { WardrobeLanguage } from './ui-language'

export const defaultMixMode = 'balanced' satisfies MixMode

const vi = {
  locale: 'Ngôn ngữ Tủ đồ',
  title: 'Phối đồ', preview: 'Thử phối đồ mẫu', board: 'Bộ đang phối',
  touchHint: 'Chạm chọn món hoặc giữ rồi kéo vào khung phối.',
  clickHint: 'Chọn một nhóm rồi chọn món.',
  keep: 'Giữ', unlock: 'Bỏ giữ', remove: 'Bỏ món',
  suggest: 'Gợi ý bộ khác', noAlternative: 'Chưa có cách phối khác. Hãy bỏ giữ món hoặc chọn thêm món.',
  modeLabel: 'Cách gợi ý',
  modes: { safe: 'Cổ điển', balanced: 'Cân bằng', creative: 'Phá cách' } satisfies Record<MixMode, string>,
  slots: { top: 'Áo', bottom: 'Quần hoặc váy', outerwear: 'Áo khoác', shoes: 'Giày', accessory: 'Phụ kiện' },
  harmony: 'Độ hài hòa', novelty: 'Độ mới so với bộ trước', repetition: 'Điểm trừ do lặp', score: 'Điểm phối',
  comparison: 'So sánh hai bộ phối', before: 'Bộ A', after: 'Bộ B',
  restore: 'Dùng lại bộ A', restored: 'Đã chọn lại bộ A.',
  retry: 'Tải lại điểm phối', unavailable: 'Chưa tính được điểm phối.',
}

export const wardrobeMixCopy = {
  vi,
  en: {
    locale: 'Wardrobe language',
    title: 'Mix outfits', preview: 'Style the sample wardrobe', board: 'Current outfit',
    touchHint: 'Tap a piece to select it, or press and hold to drag it to the outfit board.',
    clickHint: 'Choose a category, then select a piece.',
    keep: 'Keep', unlock: 'Unlock', remove: 'Remove piece',
    suggest: 'Suggest another outfit', noAlternative: 'No other outfit is available. Unlock a piece or choose more pieces.',
    modeLabel: 'Suggestion style',
    modes: { safe: 'Classic', balanced: 'Balanced', creative: 'Creative' },
    slots: { top: 'Top', bottom: 'Trousers or skirt', outerwear: 'Outerwear', shoes: 'Shoes', accessory: 'Accessories' },
    harmony: 'Harmony', novelty: 'Change from the previous outfit', repetition: 'Repeat penalty', score: 'Outfit score',
    comparison: 'Compare two outfits', before: 'Outfit A', after: 'Outfit B',
    restore: 'Use outfit A again', restored: 'Outfit A selected.',
    retry: 'Reload outfit score', unavailable: 'The outfit score is unavailable.',
  },
  'zh-Hant': {
    locale: '衣櫃語言',
    title: '搭配衣物', preview: '試搭範例衣櫃', board: '目前搭配',
    touchHint: '點選單品，或長按單品後將它拖到搭配區。',
    clickHint: '先選擇類別，再選擇單品。',
    keep: '鎖定', unlock: '解鎖', remove: '移除單品',
    suggest: '推薦另一套', noAlternative: '目前沒有其他搭配。請解鎖一件單品，或增加可用的單品。',
    modeLabel: '推薦風格',
    modes: { safe: '經典', balanced: '均衡', creative: '創意' },
    slots: { top: '上衣', bottom: '褲裝或裙裝', outerwear: '外套', shoes: '鞋履', accessory: '配件' },
    harmony: '協調度', novelty: '與上一套的差異', repetition: '重複扣分', score: '搭配分數',
    comparison: '比較兩套穿搭', before: '搭配 A', after: '搭配 B',
    restore: '重新選用搭配 A', restored: '已選用搭配 A。',
    retry: '重新載入搭配分數', unavailable: '暫時無法計算搭配分數。',
  },
} satisfies Record<WardrobeLanguage, typeof vi>

const itemNames: Record<string, { en: string; 'zh-Hant': string }> = {
  'starter-white-tee': { en: 'White T-shirt', 'zh-Hant': '白色 T 恤' },
  'starter-black-tee': { en: 'Oversized black T-shirt', 'zh-Hant': '黑色寬版 T 恤' },
  'starter-white-shirt': { en: 'White button-up shirt', 'zh-Hant': '白色襯衫' },
  'starter-beige-polo': { en: 'Beige polo shirt', 'zh-Hant': '米色 Polo 衫' },
  'starter-grey-hoodie': { en: 'Heather grey hoodie', 'zh-Hant': '麻灰色連帽上衣' },
  'starter-blue-jeans': { en: 'Blue straight-leg jeans', 'zh-Hant': '藍色直筒牛仔褲' },
  'starter-black-trousers': { en: 'Black straight-leg trousers', 'zh-Hant': '黑色直筒長褲' },
  'starter-khaki-shorts': { en: 'Cream chino shorts', 'zh-Hant': '奶油色卡其短褲' },
  'starter-pleated-skirt': { en: 'Grey pleated skirt', 'zh-Hant': '灰色百褶裙' },
  'starter-denim-jacket': { en: 'Dark blue denim jacket', 'zh-Hant': '深藍色牛仔外套' },
  'starter-black-blazer': { en: 'Black blazer', 'zh-Hant': '黑色西裝外套' },
  'starter-cream-cardigan': { en: 'Cream knit cardigan', 'zh-Hant': '奶油色針織開襟衫' },
  'starter-white-sneakers': { en: 'White sneakers', 'zh-Hant': '白色運動鞋' },
  'starter-black-loafers': { en: 'Black leather loafers', 'zh-Hant': '黑色皮革樂福鞋' },
  'starter-canvas-tote': { en: 'Cream canvas tote', 'zh-Hant': '奶油色帆布托特包' },
}

export function starterPieceName(item: { id: string; name: string }, language: WardrobeLanguage): string {
  if (language === 'vi') return item.name
  return itemNames[item.id]?.[language] ?? item.name
}

export function wardrobeScoreFormat(language: WardrobeLanguage) {
  const formatter = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (score: number | string) => formatter.format(typeof score === 'number' ? score : Number(score.replace(',', '.')))
}
