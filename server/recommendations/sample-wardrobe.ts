import { sanitizeGarmentAttributes } from '../garments/garment-attributes.js'
import type { GarmentNameLanguage, GarmentRecord, GarmentResponse } from '../garments/garment.js'

type SampleSeed = [id: string, names: { vi: string; en: string }, category: GarmentRecord['category'], attributes: Record<string, unknown>]

const SEEDS: SampleSeed[] = [
  ['sample-top-1', { vi: 'Áo sơ mi trắng dài tay', en: 'White long-sleeve shirt' }, 'tops',
    { subType: 'shirt', styles: ['office', 'casual'], formality: 3, warmth: 2, colors: ['white'], fit: 'regular', length: 'regular', material: 'cotton' }],
  ['sample-top-2', { vi: 'Áo thun cổ tròn trắng basic', en: 'Basic white crew-neck tee' }, 'tops',
    { subType: 't_shirt', styles: ['casual', 'street'], formality: 2, warmth: 1, colors: ['white'], fit: 'regular', length: 'regular', material: 'cotton' }],
  ['sample-top-3', { vi: 'Áo croptop hai dây đen', en: 'Black cropped cami' }, 'tops',
    { subType: 'tank_top', styles: ['casual', 'party'], formality: 2, warmth: 1, colors: ['black'], fit: 'tight', length: 'crop', material: 'knit' }],
  ['sample-bot-1', { vi: 'Quần tây dáng suông đen', en: 'Black straight-leg trousers' }, 'bottoms',
    { subType: 'trousers', styles: ['office', 'formal'], formality: 3, warmth: 2, colors: ['black'], fit: 'loose', length: 'regular', material: 'synthetic' }],
  ['sample-bot-2', { vi: 'Quần short phồng trắng', en: 'White puffy shorts' }, 'bottoms',
    { subType: 'shorts', styles: ['casual'], formality: 2, warmth: 1, colors: ['white'], fit: 'loose', length: 'crop', material: 'cotton' }],
  ['sample-bot-3', { vi: 'Chân váy chữ A màu đen', en: 'Black A-line skirt' }, 'bottoms',
    { subType: 'skirt', styles: ['casual', 'office', 'party'], formality: 3, warmth: 2, colors: ['black'], fit: 'regular', length: 'regular', material: 'synthetic' }],
  ['sample-outer-1', { vi: 'Áo sơ mi caro khoác ngoài', en: 'Plaid overshirt' }, 'outerwear',
    { subType: 'shirt', styles: ['casual', 'street'], formality: 2, warmth: 2, colors: ['red', 'black'], pattern: 'checked', patternScale: 'large', fit: 'loose', length: 'regular', material: 'cotton' }],
  ['sample-shoe-1', { vi: 'Giày sneaker trắng', en: 'White sneakers' }, 'shoes',
    { subType: 'sneakers', styles: ['casual', 'street', 'sport'], formality: 2, warmth: 2, colors: ['white'], material: 'leather' }],
  ['sample-shoe-2', { vi: 'Giày loafer da màu nâu', en: 'Brown leather loafers' }, 'shoes',
    { subType: 'loafers', styles: ['office', 'casual'], formality: 3, warmth: 2, colors: ['brown'], material: 'leather' }],
  ['sample-acc-1', { vi: 'Kính râm thời trang', en: 'Fashion sunglasses' }, 'accessories',
    { subType: 'sunglasses', styles: ['casual', 'street'], formality: 2, warmth: 1, colors: ['black'] }],
]

/**
 * Tủ đồ mẫu để thử gợi ý khi tủ của người dùng còn trống, kèm thuộc tính phiên bản 2 điền tay để bộ luật
 * chấm được. Ảnh là ảnh tĩnh trong public/sample-closet/recommend, không nằm trong kho ảnh (R2/Supabase
 * chỉ nhận khoá có tiền tố môi trường), nên không đi qua ImageStorage.
 */
export const SAMPLE_GARMENT_RECORDS: GarmentRecord[] = SEEDS.map(([id, names, category, attributes]) => ({
  id,
  userId: 'sample',
  name: names.vi,
  names,
  category,
  frontOriginalKey: `${id}.webp`,
  frontProcessedKey: `${id}.webp`,
  backOriginalKey: null,
  backProcessedKey: null,
  createdAt: '2026-01-01T00:00:00Z',
  attributes: sanitizeGarmentAttributes(attributes, category, 'user'),
}))

export const sampleGarmentResponse = (record: GarmentRecord, language?: GarmentNameLanguage): GarmentResponse => {
  const imageUrl = `/sample-closet/recommend/${record.id}.webp`
  return {
    id: record.id,
    name: (language && record.names?.[language]) || record.name,
    category: record.category,
    frontOriginalUrl: imageUrl,
    frontProcessedUrl: imageUrl,
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: record.createdAt,
    attributes: record.attributes ?? null,
  }
}
