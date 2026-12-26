import { describe, expect, it } from 'vitest'
import { context, garment, outfit } from './__tests__/helpers.js'
import { itemViolation, outfitViolation } from './hard-rules.js'

const shirt = (attributes = {}) => garment('shirt', 'tops', { subType: 'shirt', formality: 2, warmth: 2, ...attributes })
const jeans = (attributes = {}) => garment('jeans', 'bottoms', { subType: 'jeans', formality: 2, warmth: 2, ...attributes })
const sneakers = (attributes = {}) => garment('sneakers', 'shoes', { subType: 'sneakers', formality: 2, warmth: 2, ...attributes })

describe('itemViolation', () => {
  it('HC-02 đồ bơi không bao giờ được tự gợi ý', () => {
    expect(itemViolation(garment('swim', 'onepiece', { subType: 'swimsuit' }), context())).toBe('HC-02')
  })

  it('HC-08 trời từ 30°C loại món độ ấm từ 4', () => {
    const ctx = context({ weather: { temperatureC: 30, condition: 'sunny' } })
    expect(itemViolation(garment('puffer', 'outerwear', { warmth: 4 }), ctx)).toBe('HC-08')
    expect(itemViolation(garment('tee', 'tops', { warmth: 1 }), ctx)).toBeNull()
  })

  it('HC-10 loại màu và phong cách người dùng đã cấm', () => {
    const ctx = context({ profile: { ...context().profile, bannedColors: ['red'], bannedStyles: ['street'] } })
    expect(itemViolation(garment('red-tee', 'tops', { colors: ['crimson'] }), ctx)).toBe('HC-10')
    expect(itemViolation(garment('street-tee', 'tops', { styles: ['street', 'casual'] }), ctx)).toBe('HC-10')
    expect(itemViolation(garment('blue-tee', 'tops', { colors: ['blue'], styles: ['casual'] }), ctx)).toBeNull()
  })

  it('VIBE loại món trang trọng lệch quá 1 bậc so với tính chất', () => {
    expect(itemViolation(garment('gym', 'tops', { formality: 1, source: 'vision' }), context({ vibe: 'elegant' }))).toBe('VIBE')
    // Món chưa phân tích chỉ có trang trọng mặc định: không loại theo tính chất.
    expect(itemViolation(garment('unknown', 'tops', {}), context({ vibe: 'elegant' }))).toBeNull()
    expect(itemViolation(garment('blazer', 'outerwear', { formality: 3 }), context({ vibe: 'elegant' }))).toBeNull()
  })

  it('VIBE tính chất Truyền thống chỉ nhận món truyền thống, trừ phụ kiện', () => {
    const ctx = context({ vibe: 'traditional' })
    expect(itemViolation(jeans({ styles: ['casual'] }), ctx)).toBe('VIBE')
    expect(itemViolation(garment('hakama', 'bottoms', { styles: ['traditional'] }), ctx)).toBeNull()
    expect(itemViolation(garment('bag', 'accessories', { styles: ['casual'] }), ctx)).toBeNull()
  })
})

describe('outfitViolation', () => {
  it('bộ áo + quần + giày bình thường hợp lệ', () => {
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: sneakers() }), context())).toBeNull()
  })

  it('món attributes null không bị loại vì thiếu trường mới', () => {
    const slots = outfit({ tops: garment('a', 'tops', null), bottoms: garment('b', 'bottoms', null), shoes: garment('c', 'shoes', null) })
    expect(outfitViolation(slots, context())).toBeNull()
  })

  it('HC-01 đồ một mảnh không đi với quần khác bộ', () => {
    const dress = garment('dress', 'onepiece', { subType: 'dress', formality: 2 })
    expect(outfitViolation(outfit({ onepiece: dress, bottoms: jeans(), shoes: sneakers() }), context())).toBe('HC-01')
    expect(outfitViolation(outfit({ onepiece: dress, tops: shirt(), shoes: sneakers() }), context())).toBe('HC-01')
  })

  it('HC-01 cho áo dài đi với quần và kimono đi với hakama cùng bộ', () => {
    const aoDai = garment('aodai', 'onepiece', { subType: 'ao_dai', formality: 3, styles: ['traditional'] })
    const trousers = garment('trousers', 'bottoms', { subType: 'trousers', formality: 3, styles: ['traditional'] })
    const heels = garment('heels', 'shoes', { subType: 'heels', formality: 3, styles: ['traditional'] })
    expect(outfitViolation(outfit({ onepiece: aoDai, bottoms: trousers, shoes: heels }), context({ vibe: 'traditional' }))).toBeNull()
    const kimono = garment('kimono', 'onepiece', { subType: 'kimono', formality: 3, styles: ['traditional'] }, 'set-1')
    const hakama = garment('hakama', 'bottoms', { subType: 'hakama', formality: 3, styles: ['traditional'] }, 'set-1')
    const geta = garment('geta', 'shoes', { subType: 'geta', formality: 3, styles: ['traditional'] }, 'set-1')
    expect(outfitViolation(outfit({ onepiece: kimono, bottoms: hakama, shoes: geta }), context({ vibe: 'traditional' }))).toBeNull()
  })

  it('HC-02 bodysuit phải có quần', () => {
    const bodysuit = garment('body', 'tops', { subType: 'bodysuit' })
    expect(outfitViolation(outfit({ tops: bodysuit, shoes: sneakers() }), context())).toBe('HC-02')
  })

  it('HC-03 không mặc hai áo cổ cứng chồng nhau và không đeo cả thắt lưng lẫn dây đeo quần', () => {
    const overshirt = garment('overshirt', 'outerwear', { subType: 'shirt', formality: 2 })
    expect(outfitViolation(outfit({ tops: shirt({ subType: 'polo' }), outerwear: overshirt, bottoms: jeans(), shoes: sneakers() }), context())).toBe('HC-03')
    const accessories = [garment('belt', 'accessories', { subType: 'belt' }), garment('braces', 'accessories', { subType: 'suspenders' })]
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: sneakers(), accessories }), context())).toBe('HC-03')
  })

  it('HC-04 bắt buộc giày khi tủ có giày, và phải đủ thân bộ', () => {
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans() }), context())).toBe('HC-04')
    expect(outfitViolation(outfit({ tops: shirt(), shoes: sneakers() }), context())).toBe('HC-04')
  })

  it('HC-04 không bắt giày khi tủ chưa có giày', () => {
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans() }), context({ wardrobeHasShoes: false }))).toBeNull()
  })

  it('HC-05 biên độ trang trọng không quá 2', () => {
    expect(outfitViolation(outfit({ tops: shirt({ formality: 1 }), bottoms: jeans({ subType: 'trousers', formality: 4 }), shoes: sneakers({ formality: 3 }) }), context({ vibe: 'preppy' }))).toBe('HC-05')
    expect(outfitViolation(outfit({ tops: shirt({ formality: 2 }), bottoms: jeans({ subType: 'trousers', formality: 4 }), shoes: sneakers({ formality: 3 }) }), context({ vibe: 'smart' }))).toBeNull()
  })

  it('HC-05/HC-06 bỏ qua món chưa phân tích', () => {
    const unknownTop = garment('unknown-top', 'tops', {})
    const slots = outfit({ tops: unknownTop, bottoms: jeans({ subType: 'trousers', formality: 5 }), shoes: sneakers({ subType: 'loafers', formality: 4 }) })
    expect(outfitViolation(slots, context({ vibe: 'elegant' }))).toBeNull()
  })

  it('HC-05 cho sneaker tối giản đi với smart casual', () => {
    const slots = outfit({ tops: shirt({ formality: 3 }), bottoms: jeans({ subType: 'trousers', formality: 4 }), shoes: sneakers({ formality: 2 }) })
    expect(outfitViolation(slots, context({ vibe: 'smart' }))).toBeNull()
  })

  it('HC-06 trang trọng trung bình phải hợp tính chất', () => {
    const slots = outfit({ tops: shirt({ formality: 3 }), bottoms: jeans({ formality: 3 }), shoes: sneakers({ formality: 3 }) })
    expect(outfitViolation(slots, context({ vibe: 'active' }))).toBe('HC-06')
  })

  it('HC-06 cấm đồ trang trọng với quần đùi thể thao và giày tây với quần short', () => {
    const smartTop = shirt({ formality: 4 })
    expect(outfitViolation(outfit({ tops: smartTop, bottoms: jeans({ subType: 'sport_shorts', formality: 3 }), shoes: sneakers({ subType: 'loafers', formality: 3 }) }), context({ vibe: 'smart' }))).toBe('HC-06')
    expect(outfitViolation(outfit({ tops: shirt({ formality: 3 }), bottoms: jeans({ subType: 'shorts', formality: 3 }), shoes: sneakers({ subType: 'oxfords', formality: 3 }) }), context({ vibe: 'smart' }))).toBe('HC-06')
  })

  it('HC-07 biên độ độ ấm không quá 2', () => {
    const cold = context({ weather: { temperatureC: 5, condition: 'cold' } })
    const puffer = garment('puffer', 'outerwear', { subType: 'puffer', warmth: 5, formality: 2 })
    expect(outfitViolation(outfit({ tops: shirt({ subType: 'sweater', warmth: 5 }), bottoms: jeans({ subType: 'shorts', warmth: 1 }), shoes: sneakers() }), cold)).toBe('HC-07')
    // Chỉ xét thân bộ: áo phao dày ngoài áo sơ mi và váy mỏng vẫn được.
    expect(outfitViolation(outfit({ tops: shirt({ warmth: 2 }), outerwear: puffer, bottoms: jeans({ subType: 'skirt', warmth: 1 }), shoes: sneakers() }), cold)).toBeNull()
  })

  it('HC-08 trời 15°C áo ba lỗ hoặc áo mỏng không áo khoác bị loại', () => {
    const ctx = context({ weather: { temperatureC: 15, condition: 'cloudy' } })
    expect(outfitViolation(outfit({ tops: shirt({ subType: 'tank_top', warmth: 3 }), bottoms: jeans({ warmth: 3 }), shoes: sneakers({ warmth: 3 }) }), ctx)).toBe('HC-08')
    expect(outfitViolation(outfit({ tops: shirt({ warmth: 2 }), bottoms: jeans(), shoes: sneakers() }), ctx)).toBe('HC-08')
    expect(outfitViolation(outfit({ tops: shirt({ subType: 'sweater', warmth: 4 }), bottoms: jeans({ warmth: 3 }), shoes: sneakers({ warmth: 3 }) }), ctx)).toBeNull()
  })

  it('HC-09 trời mưa cấm giày da lộn, giày vải trắng và quần quét đất', () => {
    const ctx = context({ weather: { temperatureC: 24, condition: 'rainy' } })
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: sneakers({ subType: 'suede_shoes' }) }), ctx)).toBe('HC-09')
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: sneakers({ subType: 'canvas_shoes', colors: ['white'] }) }), ctx)).toBe('HC-09')
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans({ length: 'long', fit: 'loose' }), shoes: sneakers() }), ctx)).toBe('HC-09')
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: sneakers({ subType: 'suede_shoes' }) }), context())).toBeNull()
  })

  it('HC-10 phụ kiện màu bị cấm cũng loại cả bộ', () => {
    const ctx = context({ profile: { ...context().profile, bannedColors: ['pink'] } })
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: sneakers(), accessories: [garment('bag', 'accessories', { colors: ['pink'] })] }), ctx)).toBe('HC-10')
  })

  it('HC-11 cà vạt với polo, tất trắng với giày tây, đồ da lệch tông', () => {
    const tie = garment('tie', 'accessories', { subType: 'tie' })
    expect(outfitViolation(outfit({ tops: shirt({ subType: 'polo' }), bottoms: jeans(), shoes: sneakers(), accessories: [tie] }), context())).toBe('HC-11')
    const socks = garment('socks', 'accessories', { subType: 'socks', colors: ['white'] })
    const oxfords = sneakers({ subType: 'oxfords', formality: 3 })
    expect(outfitViolation(outfit({ tops: shirt({ formality: 3 }), bottoms: jeans({ subType: 'trousers', formality: 3 }), shoes: oxfords, accessories: [socks] }), context({ vibe: 'smart' }))).toBe('HC-11')
    const blackShoes = sneakers({ subType: 'loafers', material: 'leather', colors: ['black'] })
    const tanBelt = garment('belt', 'accessories', { subType: 'belt', material: 'leather', colors: ['light brown'] })
    expect(outfitViolation(outfit({ tops: shirt(), bottoms: jeans(), shoes: blackShoes, accessories: [tanBelt] }), context())).toBe('HC-11')
  })

  it('HC-12 loại áo bóng đá + kimono + hakama + geta dù cùng có style casual', () => {
    const jersey = garment('jersey', 'tops', { styles: ['sport', 'casual'], formality: 2 })
    const kimono = garment('kimono', 'outerwear', { styles: ['traditional', 'casual'], formality: 2 }, 'set-1')
    const hakama = garment('hakama', 'bottoms', { styles: ['traditional'], formality: 2 }, 'set-1')
    const geta = garment('geta', 'shoes', { styles: ['traditional'], formality: 2 }, 'set-1')
    expect(outfitViolation(outfit({ tops: jersey, outerwear: kimono, bottoms: hakama, shoes: geta }), context())).toBe('HC-12')
  })

  it('HC-12 đồ một mảnh truyền thống chỉ khoác áo cùng bộ gốc', () => {
    const kimono = garment('kimono', 'onepiece', { subType: 'kimono', styles: ['traditional', 'formal'], formality: 4 }, 'set-1')
    const gown = garment('gown', 'outerwear', { styles: ['traditional', 'formal'], formality: 4 }, 'set-2')
    const haori = garment('haori', 'outerwear', { styles: ['traditional', 'formal'], formality: 4 }, 'set-1')
    const traditional = context({ vibe: 'traditional' })
    // Tủ có giày nên bộ phải có giày (thiếu thì HC-04 chặn trước). Giày cùng phong cách truyền thống để không dính luật HC-12 thứ nhất.
    const geta = sneakers({ subType: 'geta', styles: ['traditional', 'formal'], formality: 4 })
    expect(outfitViolation(outfit({ onepiece: kimono, outerwear: gown, shoes: geta }), traditional)).toBe('HC-12')
    expect(outfitViolation(outfit({ onepiece: kimono, outerwear: haori, shoes: geta }), traditional)).not.toBe('HC-12')
  })

  it('HC-12 loại đồ hóa trang lẫn đồ thường', () => {
    const costume = garment('costume', 'tops', { styles: ['cosplay'] })
    expect(outfitViolation(outfit({ tops: costume, bottoms: jeans({ styles: ['casual'] }), shoes: sneakers() }), context())).toBe('HC-12')
  })

  it('HC-01 cho mặc áo bên trong yếm và slip dress', () => {
    const overalls = garment('overalls', 'onepiece', { subType: 'overalls', formality: 2 })
    expect(outfitViolation(outfit({ onepiece: overalls, tops: shirt(), shoes: sneakers() }), context())).toBeNull()
  })

  it('HC-06 jeans thường đi giày tây được phép (spec chỉ cấm jeans rách)', () => {
    const slots = outfit({ tops: shirt({ formality: 3 }), bottoms: jeans({ formality: 2 }), shoes: sneakers({ subType: 'oxfords', formality: 3 }) })
    expect(outfitViolation(slots, context({ vibe: 'smart' }))).toBeNull()
  })
})
