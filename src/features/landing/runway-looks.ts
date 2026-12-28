import type { LandingLanguage } from './landing-copy'

export type RunwayLook = {
  title: Record<LandingLanguage, string>
  image: string
  items: { slug: string; src: string; name: Record<LandingLanguage, string> }[]
}

const look = (folder: string, title: RunwayLook['title'], items: [slug: string, vi: string, en: string][]): RunwayLook => ({
  title,
  image: `/showcase/runway/look-${folder}.webp`,
  items: items.map(([slug, vi, en]) => ({ slug, src: `/showcase/runway/items/${folder}-${slug}.webp`, name: { vi, en } })),
})

/** Các bộ khách chọn được ở landing. Số bộ được lưu trong trình duyệt của khách (pending-look.ts) nên không đánh lại số. */
export const RUNWAY_LOOKS: Partial<Record<number, RunwayLook>> = {
  3: look('04', { vi: 'Khoác hồng & váy tầng', en: 'Pink jacket and tiered dress' }, [
    ['cap', 'Mũ nồi be', 'Beige newsboy cap'],
    ['jacket', 'Áo khoác hồng lót caro', 'Gingham-lined pink jacket'],
    ['dress', 'Váy thun trắng xếp tầng', 'White tiered T-shirt dress'],
    ['socks', 'Tất ren kem', 'Cream lace socks'],
    ['boots', 'Bốt da lộn khóa cài', 'Suede buckle boots'],
    ['earrings', 'Khuyên tai vòng bạc', 'Silver hoop earrings'],
  ]),
  7: look('08', { vi: 'Len bạc hà & váy voan', en: 'Mint knit and tulle skirt' }, [
    ['knit', 'Áo len dệt lỗ bạc hà', 'Mint pointelle knit top'],
    ['skirt', 'Chân váy voan tầng xanh cổ vịt', 'Teal tiered tulle skirt'],
    ['slingbacks', 'Giày slingback kem', 'Cream slingbacks'],
  ]),
  9: look('10', { vi: 'Trench ngắn & sơ mi tím', en: 'Short trench and lilac shirt' }, [
    ['trench', 'Áo trench ngắn màu be', 'Short beige trench coat'],
    ['blouse', 'Áo sơ mi tím nhạt', 'Lilac blouse'],
    ['trousers', 'Quần âu lửng màu kem', 'Cream cropped trousers'],
    ['bag', 'Túi đeo vai da nâu', 'Tan leather shoulder bag'],
    ['slingbacks', 'Giày slingback mũi nhọn nâu', 'Tan pointed slingbacks'],
    ['scarf', 'Khăn lụa họa tiết hoa', 'Floral silk scarf'],
  ]),
}
