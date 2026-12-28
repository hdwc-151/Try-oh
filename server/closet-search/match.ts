import type { GarmentCategory } from '../garments/garment.js'
import { garmentAttributeTerms } from './attribute-terms.js'

export const MAX_CLOSET_QUERY_LENGTH = 96

const categoryTerms: Record<GarmentCategory, string> = {
  tops: 'áo top tops',
  outerwear: 'áo khoác outerwear jacket coat',
  bottoms: 'quần váy bottoms pants skirt',
  onepiece: 'đồ một mảnh váy liền dress one piece',
  shoes: 'giày dép shoes footwear',
  accessories: 'phụ kiện accessory accessories',
}

function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function rankClosetMatches<T>(
  items: readonly T[],
  query: string,
  name: (item: T) => string,
  extra?: (item: T) => readonly string[],
): T[] {
  const phrase = fold(query.slice(0, MAX_CLOSET_QUERY_LENGTH))
  if (!phrase) return query.trim() ? [] : items.slice()
  const tokens = [...new Set(phrase.split(' '))]
  const ranked = []

  for (const item of items) {
    const title = fold(name(item))
    const words = (title + ' ' + (extra?.(item) ?? []).map(fold).join(' ')).trim().split(' ')
    let score = 0
    for (const token of tokens) {
      const best = words.includes(token) ? 6
        : words.some(word => word.startsWith(token)) ? 3
        : token.length >= 3 && words.some(word => word.includes(token)) ? 1 : 0
      if (!best) { score = 0; break }
      score += best
    }
    if (!score) continue
    const exactName = title === phrase ? 40 : title.startsWith(phrase) ? 20 : title.includes(phrase) ? 10 : 0
    ranked.push({ item, score: score + exactName })
  }
  return ranked.sort((a, b) => b.score - a.score).map(entry => entry.item)
}

type SearchGarment = {
  id: string
  name: string
  category: GarmentCategory
  /** Cặp tên AI đặt: tìm được bằng cả hai ngôn ngữ, dù giao diện đang hiện tên nào. */
  names?: { vi: string; en: string } | null
  attributes?: Parameters<typeof garmentAttributeTerms>[0]
}
type SearchOutfit = { title?: string; garmentIds: readonly string[]; backImageUrl: string | null }

const garmentTerms = (garment: SearchGarment) => [
  categoryTerms[garment.category],
  ...(garment.names ? [garment.names.vi, garment.names.en] : []),
  ...garmentAttributeTerms(garment.attributes),
]

export function matchGarments<T extends SearchGarment>(garments: readonly T[], query: string) {
  return rankClosetMatches(garments, query, garment => garment.name, garmentTerms)
}

export function matchOutfits<T extends SearchOutfit>(
  outfits: readonly T[],
  garments: readonly SearchGarment[],
  query: string,
  name: (outfit: T) => string = outfit => outfit.title ?? '',
) {
  const garmentTermsById = new Map(garments.map(garment => [garment.id, [garment.name, ...garmentTerms(garment)]]))
  return rankClosetMatches(outfits, query, name, outfit => [
    'bộ đồ outfit',
    outfit.backImageUrl ? 'hai góc' : 'góc trước',
    ...outfit.garmentIds.flatMap(id => garmentTermsById.get(id) ?? []),
  ])
}
