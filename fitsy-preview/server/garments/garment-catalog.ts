export type CatalogLanguage = 'vi' | 'en' | 'zh-Hant'

type LocalizedLabel = readonly [vi: string, en: string, traditionalChinese: string]
type Choice = { id: string; label: LocalizedLabel }

export const garmentTypes = {
  tops: [
    { id: 't-shirt', label: ["Áo thun","T-shirt","T 恤"] },
    { id: 'shirt', label: ["Áo sơ mi","Shirt","襯衫"] },
    { id: 'blouse', label: ["Áo kiểu","Blouse","女裝襯衫"] },
    { id: 'polo', label: ["Áo polo","Polo shirt","Polo 衫"] },
    { id: 'tank-top', label: ["Áo ba lỗ","Tank top","背心"] },
    { id: 'crop-top', label: ["Áo dáng ngắn","Crop top","短版上衣"] },
    { id: 'sweater', label: ["Áo len","Sweater","毛衣"] },
    { id: 'hoodie', label: ["Áo nỉ có mũ","Hoodie","連帽上衣"] },
    { id: 'jersey', label: ["Áo thể thao","Sports jersey","運動球衣"] },
  ],
  outerwear: [
    { id: 'jacket', label: ["Áo khoác ngắn","Jacket","短外套"] },
    { id: 'denim-jacket', label: ["Áo khoác denim","Denim jacket","牛仔外套"] },
    { id: 'blazer', label: ["Áo khoác kiểu vest","Blazer","西裝外套"] },
    { id: 'cardigan', label: ["Áo khoác len cài khuy","Cardigan","針織開襟衫"] },
    { id: 'coat', label: ["Áo khoác dài","Coat","大衣"] },
    { id: 'windbreaker', label: ["Áo khoác gió","Windbreaker","防風外套"] },
    { id: 'puffer', label: ["Áo khoác phao","Puffer jacket","鋪棉外套"] },
  ],
  bottoms: [
    { id: 'jeans', label: ["Quần jeans","Jeans","牛仔褲"] },
    { id: 'trousers', label: ["Quần tây","Tailored trousers","西裝褲"] },
    { id: 'shorts', label: ["Quần ngắn","Shorts","短褲"] },
    { id: 'skirt', label: ["Chân váy","Skirt","裙子"] },
    { id: 'pleated-skirt', label: ["Chân váy xếp ly","Pleated skirt","百褶裙"] },
    { id: 'leggings', label: ["Quần ôm co giãn","Leggings","緊身褲"] },
    { id: 'joggers', label: ["Quần bo gấu","Joggers","束口褲"] },
  ],
  onepiece: [
    { id: 'dress', label: ["Váy liền","Dress","洋裝"] },
    { id: 'slip-dress', label: ["Váy hai dây","Slip dress","細肩帶洋裝"] },
    { id: 'jumpsuit', label: ["Đồ liền thân","Jumpsuit","連身褲"] },
    { id: 'overalls', label: ["Quần yếm","Overalls","吊帶褲"] },
    { id: 'ao-dai', label: ["Áo dài","Áo dài","越南奧黛"] },
  ],
  shoes: [
    { id: 'sneakers', label: ["Giày thể thao","Sneakers","運動鞋"] },
    { id: 'sandals', label: ["Xăng đan","Sandals","涼鞋"] },
    { id: 'heels', label: ["Giày cao gót","High heels","高跟鞋"] },
    { id: 'loafers', label: ["Giày lười","Loafers","樂福鞋"] },
    { id: 'boots', label: ["Bốt","Boots","靴子"] },
    { id: 'flats', label: ["Giày đế bệt","Flats","平底鞋"] },
    { id: 'slippers', label: ["Dép lê","Slippers","拖鞋"] },
  ],
  accessories: [
    { id: 'handbag', label: ["Túi xách","Handbag","手提包"] },
    { id: 'tote', label: ["Túi tote","Tote bag","托特包"] },
    { id: 'backpack', label: ["Ba lô","Backpack","後背包"] },
    { id: 'cap', label: ["Mũ lưỡi trai","Cap","棒球帽"] },
    { id: 'bucket-hat', label: ["Mũ tai bèo","Bucket hat","漁夫帽"] },
    { id: 'beanie', label: ["Mũ len","Beanie","毛帽"] },
    { id: 'belt', label: ["Thắt lưng","Belt","皮帶"] },
    { id: 'scarf', label: ["Khăn choàng","Scarf","圍巾"] },
    { id: 'sunglasses', label: ["Kính râm","Sunglasses","太陽眼鏡"] },
    { id: 'watch', label: ["Đồng hồ đeo tay","Watch","腕錶"] },
    { id: 'necklace', label: ["Dây chuyền","Necklace","項鍊"] },
    { id: 'earrings', label: ["Hoa tai","Earrings","耳環"] },
    { id: 'bracelet', label: ["Vòng tay","Bracelet","手鍊"] },
    { id: 'tie', label: ["Cà vạt","Tie","領帶"] },
  ],
} as const satisfies Record<string, readonly Choice[]>

export const garmentTagGroups = {
  material: [
    { id: 'cotton', label: ["Cotton","Cotton","棉"] },
    { id: 'linen', label: ["Vải lanh","Linen","亞麻"] },
    { id: 'denim', label: ["Denim","Denim","丹寧"] },
    { id: 'knit', label: ["Vải dệt kim","Knit","針織"] },
    { id: 'leather', label: ["Da","Leather","皮革"] },
    { id: 'silk', label: ["Lụa","Silk","絲綢"] },
  ],
  fit: [
    { id: 'fitted', label: ["Dáng ôm","Fitted","合身"] },
    { id: 'relaxed', label: ["Dáng rộng","Relaxed fit","寬鬆"] },
    { id: 'oversized', label: ["Dáng quá khổ","Oversized","寬大版型"] },
    { id: 'cropped', label: ["Dáng ngắn","Cropped","短版"] },
  ],
  occasion: [
    { id: 'everyday', label: ["Hằng ngày","Everyday","日常"] },
    { id: 'work', label: ["Công sở","Work","通勤"] },
    { id: 'sport', label: ["Thể thao","Sport","運動"] },
    { id: 'evening', label: ["Dự tiệc","Evening","晚宴"] },
    { id: 'travel', label: ["Du lịch","Travel","旅行"] },
  ],
} as const satisfies Record<string, readonly Choice[]>

export type CatalogCategory = keyof typeof garmentTypes
export type GarmentTypeId = (typeof garmentTypes)[CatalogCategory][number]['id']
export type GarmentTagId = (typeof garmentTagGroups)[keyof typeof garmentTagGroups][number]['id']
export const garmentTagLimit = 6

const labelIndex: Record<CatalogLanguage, 0 | 1 | 2> = { vi: 0, en: 1, 'zh-Hant': 2 }
const allTags = Object.values(garmentTagGroups).flat()
export const catalogLabel = (choice: Choice, language: CatalogLanguage) => choice.label[labelIndex[language]]

export function garmentTypeFor(category: string, id: unknown) {
  if (typeof id !== 'string' || !Object.hasOwn(garmentTypes, category)) return undefined
  const types = garmentTypes[category as CatalogCategory] as readonly (Choice & { id: GarmentTypeId })[]
  return types.find(type => type.id === id)
}

export function cleanGarmentTags(raw: unknown): GarmentTagId[] {
  if (!Array.isArray(raw)) return []
  const tags = new Set<GarmentTagId>()
  for (const id of raw.slice(0, 30)) {
    const tag = allTags.find(choice => choice.id === id)
    if (tag) tags.add(tag.id)
    if (tags.size === garmentTagLimit) break
  }
  return [...tags]
}
