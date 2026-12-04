import type { Garment } from '../../../types/fitting-room'
import type { FormalityLevel, GarmentColorGroup, InferredAttributes } from './types'

/**
 * Trích xuất nhóm màu chủ đạo dựa trên tên sản phẩm tiếng Việt hoặc tiếng Anh.
 */
export function inferColorFromName(name: string): GarmentColorGroup {
  if (!name || typeof name !== 'string') return 'other'
  const n = name.toLowerCase().trim()

  if (n.includes('trắng') || n.includes('white') || n.includes('kem') || n.includes('ivory')) return 'white'
  if (n.includes('đen') || n.includes('black') || n.includes('tối')) return 'black'
  if (n.includes('xám') || n.includes('ghi') || n.includes('gray') || n.includes('grey')) return 'gray'
  if (n.includes('be') || n.includes('beige') || n.includes('khaki') || n.includes('kaki') || n.includes('nude')) return 'beige'
  if (n.includes('nâu') || n.includes('brown') || n.includes('caramel') || n.includes('da bò')) return 'brown'
  // Ưu tiên kiểm tra xanh lá / rêu trước xanh thông thường
  if (n.includes('xanh lá') || n.includes('green') || n.includes('rêu') || n.includes('olive') || n.includes('lục')) return 'green'
  if (
    n.includes('xanh dương') ||
    n.includes('navy') ||
    n.includes('blue') ||
    n.includes('chàm') ||
    n.includes('denim') ||
    n.includes('da trời') ||
    n.includes('lam') ||
    n.includes('xanh')
  ) {
    return 'blue'
  }
  if (n.includes('đỏ') || n.includes('red') || n.includes('mận') || n.includes('burgundy')) return 'red'
  if (n.includes('vàng') || n.includes('yellow') || n.includes('mustard')) return 'yellow'
  if (n.includes('hồng') || n.includes('pink') || n.includes('rose')) return 'pink'

  return 'other'
}

/** Chuẩn hoá tên thành chuỗi các từ cách nhau bởi dấu cách (giữ dấu tiếng Việt), có đệm hai đầu để so khớp nguyên từ. */
function toWordText(name: string): string {
  return ` ${name.normalize('NFC').toLowerCase().replace(/[^a-z0-9à-ỹ]+/g, ' ')} `
}

const hasWord = (wordText: string, words: string[]) => words.some((word) => wordText.includes(` ${word} `))

/** Bỏ các cụm từ (nguyên từ) khỏi chuỗi đã chuẩn hoá bằng toWordText. */
const removePhrases = (wordText: string, phrases: string[]) =>
  phrases.reduce((text, phrase) => text.split(` ${phrase} `).join(' '), wordText)

/** Loại từ đứng trước danh từ chính ("Cây dù", "Chiếc ô", "Cái mũ"). */
const CLASSIFIER_WORDS = ['cây', 'cay', 'chiếc', 'chiec', 'cái', 'cai']

/** Danh từ chính của tên: từ đầu tiên sau loại từ ("Ô gấp gọn" → "ô", "Túi vải dù" → "túi"). */
const headWord = (wordText: string) => wordText.trim().split(' ').find((word) => !CLASSIFIER_WORDS.includes(word)) ?? ''

/**
 * Suy luận thuộc tính độ ấm (1-5), độ trang trọng (1-4), loại đồ từ tên & category.
 * Lấy cảm hứng từ catalog parser của daily-fit và normalization của FashApp.
 */
export function inferGarmentAttributes(garment: Garment): InferredAttributes {
  const name = (garment?.name || '').toLowerCase().trim()
  const cat = garment?.category

  const color = inferColorFromName(name)

  // Mặc định ban đầu theo category
  let warmth: 1 | 2 | 3 | 4 | 5 = 2
  let formality: FormalityLevel = 2
  let isRainSafe = false
  let isLayerable = false
  let subType = 'regular'

  if (cat === 'tops') {
    // Áo. "T-shirt"/"tee" là áo thun, "sweatshirt" là áo nỉ: chữ "shirt" bên trong không biến chúng thành sơ mi
    // (sơ mi được coi là áo trang trọng, đi được với cà vạt).
    const topWords = toWordText(name)
    const isTeeOrSweatshirt = hasWord(topWords, ['t shirt', 'tshirt', 'tee', 'sweat shirt']) || name.includes('sweatshirt')
    if (
      name.includes('sơ mi') ||
      (name.includes('shirt') && !isTeeOrSweatshirt) ||
      name.includes('oxford') ||
      name.includes('button')
    ) {
      formality = 3
      warmth = 2
      subType = 'shirt'
      isLayerable = true
    } else if (name.includes('polo')) {
      formality = 3
      warmth = 2
      subType = 'polo'
    } else if (name.includes('len') || name.includes('sweater') || name.includes('knit') || name.includes('cardigan')) {
      formality = 2
      warmth = 4
      subType = 'sweater'
      isLayerable = true
    } else if (name.includes('hoodie') || name.includes('nỉ') || name.includes('sweatshirt')) {
      formality = 2
      warmth = 4
      subType = 'hoodie'
    } else if (name.includes('ba lỗ') || name.includes('tank') || name.includes('crop') || name.includes('dây')) {
      formality = 1
      warmth = 1
      subType = 'tanktop'
    } else if (name.includes('thể thao') || name.includes('gym') || name.includes('running') || name.includes('sport')) {
      formality = 1
      warmth = 1
      subType = 'sport_top'
    } else {
      // Áo thun, T-shirt thông thường
      formality = 2
      warmth = 2
      subType = 'tshirt'
      isLayerable = true
    }
  } else if (cat === 'outerwear') {
    // Áo khoác / Lớp ngoài
    isLayerable = true
    if (name.includes('blazer') || name.includes('vest') || name.includes('suit')) {
      formality = 4
      warmth = 3
      subType = 'blazer'
    } else if (name.includes('phao') || name.includes('puffer') || name.includes('măng tô') || name.includes('trench') || name.includes('parka')) {
      formality = 3
      warmth = 5
      isRainSafe = true
      subType = 'heavy_coat'
    } else if (name.includes('da') || name.includes('leather')) {
      formality = 3
      warmth = 4
      isRainSafe = true
      subType = 'leather_jacket'
    } else if (name.includes('gió') || name.includes('windbreaker') || name.includes('mưa')) {
      formality = 2
      warmth = 2
      isRainSafe = true
      subType = 'windbreaker'
    } else if (name.includes('jeans') || name.includes('denim') || name.includes('bò')) {
      formality = 2
      warmth = 3
      subType = 'denim_jacket'
    } else {
      // Áo khoác nhẹ / Cardigan mỏng
      formality = 2
      warmth = 3
      subType = 'light_jacket'
    }
  } else if (cat === 'bottoms') {
    // Quần / Váy (kiểm tra váy trước để tránh váy ngắn bị nhận thành shorts)
    if (name.includes('váy') || name.includes('skirt')) {
      formality = name.includes('ngắn') ? 2 : 3
      warmth = 2
      subType = 'skirt'
    } else if (name.includes('tây') || name.includes('âu') || name.includes('chinos') || name.includes('trouser') || name.includes('slacks')) {
      formality = 3
      warmth = 3
      subType = 'trousers'
    } else if (name.includes('short') || name.includes('đùi') || name.includes('lửng') || name.includes('ngắn')) {
      formality = 2
      warmth = 1
      subType = 'shorts'
    } else if (name.includes('thể thao') || name.includes('jogger') || name.includes('nỉ') || name.includes('sweatpants')) {
      formality = 1
      warmth = 3
      subType = 'joggers'
    } else {
      // Jeans, kaki thông thường
      formality = 2
      warmth = 3
      subType = 'jeans'
    }
  } else if (cat === 'shoes') {
    // Giày dép
    if (
      name.includes('dép') ||
      name.includes('sandal') ||
      name.includes('flip') ||
      name.includes('crocs') ||
      name.includes('xỏ ngón')
    ) {
      formality = 1
      warmth = 1
      subType = 'sandals'
    } else if (
      name.includes('tây') ||
      name.includes('giày da') ||
      name.includes('bằng da') ||
      name.includes('leather') ||
      name.includes('oxford') ||
      name.includes('derby') ||
      name.includes('loafer') ||
      name.includes('cao gót') ||
      name.includes('heels')
    ) {
      formality = 4
      warmth = 3
      isRainSafe = true
      subType = 'dress_shoes'
    } else if (name.includes('boot') || name.includes('bốt')) {
      formality = 3
      warmth = 4
      isRainSafe = true
      subType = 'boots'
    } else if (name.includes('chạy') || name.includes('running') || name.includes('training') || name.includes('gym')) {
      formality = 1
      warmth = 2
      subType = 'sport_shoes'
    } else {
      // Sneaker casual thông thường
      formality = 2
      warmth = 2
      subType = 'sneakers'
    }
  } else if (cat === 'accessories') {
    // Phụ kiện (túi, nón, đồng hồ, kính, cà vạt, khăn, ô). So khớp nguyên từ (có dấu lẫn không dấu)
    // để "ô" không khớp nhầm "bông", "len" không khớp nhầm "Balenciaga".
    // subType quyết định phụ kiện có được kèm vào bộ gợi ý hay không (xem scoreAccessory trong rule-engine).
    // Bỏ trước các cụm có chữ "tie" nhưng không phải cà vạt ("tie-dye" là hoạ tiết loang, "hair tie" là dây buộc tóc).
    const words = removePhrases(toWordText(name), ['tie dye', 'hair tie'])
    const head = headWord(words)
    const isBag = hasWord(words, ['túi', 'tui', 'balo', 'ba lô', 'ba lo', 'bag', 'backpack', 'tote', 'clutch'])
    // "mu"/"non" không dấu chỉ tính khi là danh từ chính ("Non la"), để "xanh non" (màu) không thành nón.
    // "bucket" còn là kiểu túi ("Túi bucket") nên chỉ tính là mũ khi món đồ không phải túi.
    const isHat =
      (hasWord(words, ['mũ', 'nón', 'hat']) || head === 'mu' || head === 'non' || (!isBag && hasWord(words, ['bucket']))) &&
      !hasWord(words, ['bảo hiểm', 'bao hiem', 'helmet'])
    const isSporty = hasWord(words, ['thể thao', 'the thao', 'sport', 'gym', 'running'])
    // Đồ chống nắng (găng tay, khăn, khẩu trang chống nắng/UV) dùng khi nắng nóng, không phải đồ giữ ấm.
    const isSunProtection = hasWord(words, ['chống nắng', 'chong nang', 'che nắng', 'che nang', 'chống uv', 'chong uv'])
    const isColdWear =
      !isSunProtection &&
      (hasWord(words, ['khăn', 'khan', 'scarf', 'găng tay', 'gang tay', 'gloves', 'beanie']) ||
        (isHat && hasWord(words, ['len', 'wool', 'nỉ']))) &&
      !hasWord(words, ['lụa', 'lua', 'silk', 'bandana'])
    // Ô/dù phải là danh từ chính ("Ô gấp gọn", "Cây dù che mưa"): "vải dù" (chất liệu nylon) và
    // "kẻ ô"/"ô vuông" (hoạ tiết) trong "Túi vải dù", "Mũ bucket vải dù", "Nón kẻ ô" không biến món đồ thành ô.
    const isUmbrella = ['ô', 'dù', 'o', 'du', 'umbrella'].includes(head) || hasWord(words, ['umbrella'])

    if (hasWord(words, ['cà vạt', 'ca vat', 'tie', 'necktie'])) {
      formality = 4
      warmth = 1
      subType = 'tie'
    } else if (hasWord(words, ['đồng hồ', 'dong ho', 'watch'])) {
      formality = 4
      warmth = 1
      subType = 'watch'
    } else if (isColdWear) {
      // Khăn quàng, găng tay, mũ len: giữ ấm khi trời lạnh
      formality = 2
      warmth = 4
      subType = 'cold_accessory'
    } else if (isUmbrella) {
      formality = 2
      warmth = 1
      isRainSafe = true
      subType = 'umbrella'
    } else if (hasWord(words, ['lưỡi trai', 'luoi trai', 'cap', 'snapback']) || (isHat && isSporty)) {
      // Nón lưỡi trai: vừa che nắng vừa mang phong cách thể thao
      formality = 1
      warmth = 1
      subType = 'cap'
    } else if (isSporty) {
      formality = 1
      warmth = 1
      subType = 'sport_accessory'
    } else if (isHat || isSunProtection || hasWord(words, ['kính râm', 'kinh ram', 'kính mát', 'kinh mat', 'sunglasses'])) {
      // Mũ, nón, kính râm, đồ chống nắng: che nắng. Chỉ "kính" thôi (kính cận, kính thời trang) thì không tính.
      formality = 2
      warmth = 1
      subType = 'sun_accessory'
    }
  }

  return {
    color,
    warmth,
    formality,
    isRainSafe,
    isLayerable,
    subType,
  }
}
