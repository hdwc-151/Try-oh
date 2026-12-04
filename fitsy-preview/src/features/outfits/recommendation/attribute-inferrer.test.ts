import { describe, expect, it } from 'vitest'
import type { Garment } from '../../../types/fitting-room'
import { inferColorFromName, inferGarmentAttributes } from './attribute-inferrer'

describe('Attribute Inferrer', () => {
  describe('inferColorFromName', () => {
    it('infers neutral and basic colors correctly', () => {
      expect(inferColorFromName('Áo thun trắng basic')).toBe('white')
      expect(inferColorFromName('White cotton t-shirt')).toBe('white')
      expect(inferColorFromName('Đầm lụa màu kem ivory')).toBe('white')

      expect(inferColorFromName('Quần tây đen công sở')).toBe('black')
      expect(inferColorFromName('Black slim fit jeans')).toBe('black')
      expect(inferColorFromName('Áo nỉ màu tối')).toBe('black')

      expect(inferColorFromName('Áo len màu xám ghi')).toBe('gray')
      expect(inferColorFromName('Grey oversize sweater')).toBe('gray')

      expect(inferColorFromName('Quần kaki be nhạt')).toBe('beige')
      expect(inferColorFromName('Beige chino trousers')).toBe('beige')
      expect(inferColorFromName('Váy màu nude')).toBe('beige')

      expect(inferColorFromName('Giày da bò nâu')).toBe('brown')
      expect(inferColorFromName('Caramel leather jacket')).toBe('brown')
    })

    it('prioritizes green over generic blue keywords', () => {
      expect(inferColorFromName('Áo thun xanh lá cây')).toBe('green')
      expect(inferColorFromName('Áo khoác rêu quân đội')).toBe('green')
      expect(inferColorFromName('Olive parka coat')).toBe('green')
    })

    it('infers blue for blue, denim, navy, and generic xanh', () => {
      expect(inferColorFromName('Áo sơ mi xanh dương')).toBe('blue')
      expect(inferColorFromName('Navy blazer')).toBe('blue')
      expect(inferColorFromName('Quần jean denim xanh')).toBe('blue')
      expect(inferColorFromName('Áo thun xanh da trời')).toBe('blue')
      expect(inferColorFromName('Áo sơ mi xanh')).toBe('blue')
    })

    it('infers accent colors correctly', () => {
      expect(inferColorFromName('Áo polo đỏ đô')).toBe('red')
      expect(inferColorFromName('Burgundy red hoodie')).toBe('red')
      expect(inferColorFromName('Váy mận chín')).toBe('red')

      expect(inferColorFromName('Áo len vàng mustard')).toBe('yellow')
      expect(inferColorFromName('Yellow tank top')).toBe('yellow')

      expect(inferColorFromName('Áo croptop hồng pastel')).toBe('pink')
      expect(inferColorFromName('Rose pink cardigan')).toBe('pink')
    })

    it('returns "other" for unknown colors, empty, or non-string inputs', () => {
      expect(inferColorFromName('Áo tím hoa cà')).toBe('other')
      expect(inferColorFromName('')).toBe('other')
      expect(inferColorFromName('   ')).toBe('other')
      // @ts-expect-error test non-string defense
      expect(inferColorFromName(null)).toBe('other')
      // @ts-expect-error test non-string defense
      expect(inferColorFromName(undefined)).toBe('other')
    })
  })

  describe('inferGarmentAttributes', () => {
    it('infers tops categories and attributes properly', () => {
      const shirt: Garment = {
        id: 't-1',
        name: 'Áo sơ mi Oxford cộc tay',
        category: 'tops',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      }
      const attr1 = inferGarmentAttributes(shirt)
      expect(attr1.subType).toBe('shirt')
      expect(attr1.formality).toBe(3)
      expect(attr1.isLayerable).toBe(true)

      const sweater: Garment = {
        ...shirt,
        name: 'Áo len dệt kim cổ tim',
      }
      const attr2 = inferGarmentAttributes(sweater)
      expect(attr2.subType).toBe('sweater')
      expect(attr2.warmth).toBe(4)

      const tank: Garment = {
        ...shirt,
        name: 'Áo ba lỗ thể thao tập gym',
      }
      const attr3 = inferGarmentAttributes(tank)
      expect(attr3.subType).toBe('tanktop')
      expect(attr3.warmth).toBe(1)
      expect(attr3.formality).toBe(1)

      const hoodie: Garment = {
        ...shirt,
        name: 'Áo hoodie nỉ bông xám',
      }
      const attr4 = inferGarmentAttributes(hoodie)
      expect(attr4.subType).toBe('hoodie')
      expect(attr4.warmth).toBe(4)

      // Chữ "shirt" trong T-shirt/sweatshirt không biến chúng thành sơ mi
      expect(inferGarmentAttributes({ ...shirt, name: 'Áo T-shirt trắng' })).toMatchObject({ subType: 'tshirt', formality: 2 })
      expect(inferGarmentAttributes({ ...shirt, name: 'Áo tshirt trắng' })).toMatchObject({ subType: 'tshirt', formality: 2 })
      expect(inferGarmentAttributes({ ...shirt, name: 'Áo sweatshirt xám' })).toMatchObject({ subType: 'hoodie', warmth: 4 })
      expect(inferGarmentAttributes({ ...shirt, name: 'White oxford shirt' }).subType).toBe('shirt')
    })

    it('infers outerwear attributes properly', () => {
      const blazer: Garment = {
        id: 'o-1',
        name: 'Áo khoác blazer đen hai hàng khuy',
        category: 'outerwear',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      }
      const attr1 = inferGarmentAttributes(blazer)
      expect(attr1.subType).toBe('blazer')
      expect(attr1.formality).toBe(4)
      expect(attr1.isLayerable).toBe(true)

      const puffer: Garment = {
        ...blazer,
        name: 'Áo phao măng tô lông vũ',
      }
      const attr2 = inferGarmentAttributes(puffer)
      expect(attr2.subType).toBe('heavy_coat')
      expect(attr2.warmth).toBe(5)
      expect(attr2.isRainSafe).toBe(true)

      const windbreaker: Garment = {
        ...blazer,
        name: 'Áo gió chống nước đi mưa',
      }
      const attr3 = inferGarmentAttributes(windbreaker)
      expect(attr3.subType).toBe('windbreaker')
      expect(attr3.isRainSafe).toBe(true)
    })

    it('infers bottoms attributes properly', () => {
      const trousers: Garment = {
        id: 'b-1',
        name: 'Quần tây âu ống đứng',
        category: 'bottoms',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      }
      const attr1 = inferGarmentAttributes(trousers)
      expect(attr1.subType).toBe('trousers')
      expect(attr1.formality).toBe(3)

      const shorts: Garment = {
        ...trousers,
        name: 'Quần short đùi đi biển',
      }
      const attr2 = inferGarmentAttributes(shorts)
      expect(attr2.subType).toBe('shorts')
      expect(attr2.warmth).toBe(1)

      const skirt: Garment = {
        ...trousers,
        name: 'Chân váy chữ A ngắn màu be',
      }
      const attr3 = inferGarmentAttributes(skirt)
      expect(attr3.subType).toBe('skirt')
    })

    it('infers shoes attributes properly', () => {
      const sandals: Garment = {
        id: 's-1',
        name: 'Dép sandal quai chéo',
        category: 'shoes',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      }
      const attr1 = inferGarmentAttributes(sandals)
      expect(attr1.subType).toBe('sandals')
      expect(attr1.formality).toBe(1)
      expect(attr1.warmth).toBe(1)

      const dressShoes: Garment = {
        ...sandals,
        name: 'Giày tây loafer da nâu',
      }
      const attr2 = inferGarmentAttributes(dressShoes)
      expect(attr2.subType).toBe('dress_shoes')
      expect(attr2.formality).toBe(4)

      const boots: Garment = {
        ...sandals,
        name: 'Giày bốt da cao cổ',
      }
      const attr3 = inferGarmentAttributes(boots)
      expect(attr3.subType).toBe('boots')
      expect(attr3.warmth).toBe(4)
    })

    it('infers accessory sub-types used for weather/occasion matching', () => {
      const base: Garment = {
        id: 'a-1',
        name: '',
        category: 'accessories',
        frontOriginalUrl: '',
        frontProcessedUrl: '',
        backOriginalUrl: null,
        backProcessedUrl: null,
        createdAt: '',
      }
      const infer = (name: string) => inferGarmentAttributes({ ...base, name })

      expect(infer('Kính râm thời trang').subType).toBe('sun_accessory')
      expect(infer('Mũ bucket vải').subType).toBe('sun_accessory')
      expect(infer('Khăn len quàng cổ')).toMatchObject({ subType: 'cold_accessory', warmth: 4 })
      expect(infer('Mũ len beanie').subType).toBe('cold_accessory')
      expect(infer('Ô gấp gọn')).toMatchObject({ subType: 'umbrella', isRainSafe: true })
      expect(infer('Cà vạt lụa xanh')).toMatchObject({ subType: 'tie', formality: 4 })
      expect(infer('Đồng hồ dây da')).toMatchObject({ subType: 'watch', formality: 4 })
      expect(infer('Nón lưỡi trai thể thao')).toMatchObject({ subType: 'cap', formality: 1 })

      // So khớp nguyên từ: "len" trong "Balenciaga", "ô" trong "bông" không được tính
      expect(infer('Túi xách Balenciaga').subType).toBe('regular')
      expect(infer('Túi vải bông').subType).toBe('regular')
      expect(infer('Khăn lụa họa tiết').subType).toBe('regular')
      expect(infer('Mặt nạ hoá trang').subType).toBe('regular')

      // Ô/dù phải là danh từ chính: "vải dù" (nylon), "kẻ ô"/"ô vuông" (hoạ tiết) không biến món đồ thành ô
      expect(infer('Cây dù che mưa')).toMatchObject({ subType: 'umbrella', isRainSafe: true })
      expect(infer('Black umbrella').subType).toBe('umbrella')
      expect(infer('Túi vải dù').subType).toBe('regular')
      expect(infer('Balo vải dù')).toMatchObject({ subType: 'regular', isRainSafe: false })
      expect(infer('Túi xách kẻ ô').subType).toBe('regular')
      expect(infer('Mũ bucket vải dù')).toMatchObject({ subType: 'sun_accessory', isRainSafe: false })
      expect(infer('Nón kẻ ô vuông').subType).toBe('sun_accessory')

      // Các từ khoá dễ nhầm khác
      expect(infer('Túi tote tie-dye').subType).toBe('regular')
      expect(infer('Khăn bandana tie dye').subType).toBe('regular')
      expect(infer('Găng tay chống nắng').subType).toBe('sun_accessory')
      expect(infer('Khăn chống nắng').subType).toBe('sun_accessory')
      expect(infer('Kính cận gọng tròn').subType).toBe('regular')
      expect(infer('Kính mát gọng vuông').subType).toBe('sun_accessory')
      expect(infer('Túi xách xanh non').subType).toBe('regular')
      expect(infer('Túi bucket da').subType).toBe('regular')
      expect(infer('Non la').subType).toBe('sun_accessory')
    })

    it('handles garments with empty or missing fields gracefully without throwing', () => {
      // @ts-expect-error testing missing fields
      const brokenGarment: Garment = {}
      const attr = inferGarmentAttributes(brokenGarment)
      expect(attr).toBeDefined()
      expect(attr.color).toBe('other')
      expect(attr.warmth).toBe(2)
      expect(attr.formality).toBe(2)
    })
  })
})
