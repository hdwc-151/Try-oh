/**
 * Từ khoá tìm kiếm sinh từ thuộc tính AI đọc được của món đồ (màu, phong cách, mùa, kiểu món…),
 * gồm cả tiếng Việt lẫn mã tiếng Anh, để gõ "áo trắng", "đi làm", "mùa đông", "white" đều ra.
 * Dùng chung cho web (lọc tại máy) và máy chủ (mobile tìm qua API).
 */

type SearchableAttributes = {
  styles?: readonly string[]
  formality?: number
  warmth?: number
  colors?: readonly string[]
  pattern?: string
  seasons?: readonly string[]
  subType?: string
  fit?: string
  length?: string
  material?: string
  waterproof?: boolean
}

// Màu lưu dạng tiếng Anh viết thường, có thể nhiều chữ ("light blue"): dịch từng chữ.
const colorWords: Record<string, string> = {
  white: 'trắng', black: 'đen', gray: 'xám ghi', grey: 'xám ghi', silver: 'bạc',
  red: 'đỏ', maroon: 'đỏ đô', burgundy: 'đỏ đô đỏ rượu', wine: 'đỏ rượu', pink: 'hồng',
  purple: 'tím', violet: 'tím', lavender: 'tím oải hương', lilac: 'tím',
  blue: 'xanh dương xanh lam', navy: 'xanh navy xanh đen', teal: 'xanh ngọc', turquoise: 'xanh ngọc',
  green: 'xanh lá', olive: 'xanh rêu ô liu', mint: 'xanh bạc hà', sage: 'xanh rêu',
  yellow: 'vàng', gold: 'vàng kim', mustard: 'vàng mù tạt', orange: 'cam', coral: 'cam san hô',
  brown: 'nâu', tan: 'nâu nhạt', camel: 'nâu lạc đà', chocolate: 'nâu sô cô la', beige: 'be',
  cream: 'kem', ivory: 'ngà kem', khaki: 'kaki', denim: 'jean bò',
  light: 'nhạt sáng', dark: 'đậm tối', pastel: 'pastel nhạt',
}

const styleTerms: Record<string, string> = {
  casual: 'thường ngày hằng ngày', street: 'đường phố streetwear', sport: 'thể thao tập',
  office: 'công sở đi làm văn phòng', formal: 'trang trọng lịch sự', party: 'dự tiệc đi tiệc',
  traditional: 'truyền thống', cosplay: 'hoá trang', loungewear: 'mặc nhà đồ ngủ',
}

const patternTerms: Record<string, string> = {
  solid: 'trơn', striped: 'kẻ sọc sọc', checked: 'kẻ ô caro', floral: 'hoa hoạ tiết hoa',
  graphic: 'in hình', print: 'hoạ tiết in',
}

const seasonTerms: Record<string, string> = {
  spring: 'mùa xuân', summer: 'mùa hè', autumn: 'mùa thu fall', winter: 'mùa đông',
}

const subTypeTerms: Record<string, string> = {
  shirt: 'sơ mi', polo: 'polo', t_shirt: 'áo thun áo phông tee', tank_top: 'ba lỗ',
  sweater: 'áo len', hoodie: 'áo nỉ có mũ', turtleneck: 'cổ lọ', bodysuit: 'bodysuit', vest: 'gile',
  blazer: 'vest', suit_jacket: 'áo vest com lê suit', puffer: 'áo phao', leather_jacket: 'áo da',
  coat: 'măng tô áo dạ', trench: 'măng tô trench coat', windbreaker: 'áo gió áo dù', cardigan: 'áo len',
  denim_jacket: 'áo khoác jean bò', jeans: 'quần jean bò', trousers: 'quần âu quần tây', shorts: 'quần short đùi',
  sport_shorts: 'quần short thể thao', skirt: 'chân váy', joggers: 'quần jogger', leggings: 'quần legging',
  hakama: 'hakama', dress: 'váy đầm', jumpsuit: 'áo liền quần', romper: 'áo liền quần ngắn',
  ao_dai: 'áo dài', slip_dress: 'váy hai dây', overalls: 'quần yếm', kimono: 'kimono', hanbok: 'hanbok',
  swimsuit: 'đồ bơi áo tắm', sneakers: 'giày thể thao sneaker', running_shoes: 'giày chạy bộ running',
  loafers: 'giày lười loafer', oxfords: 'giày tây oxford', derby: 'giày tây derby', heels: 'giày cao gót',
  boots: 'bốt boot', sandals: 'sandal xăng đan', flip_flops: 'dép tông dép xỏ ngón', slippers: 'dép lê',
  suede_shoes: 'giày da lộn suede', canvas_shoes: 'giày vải canvas', geta: 'guốc geta',
  belt: 'thắt lưng dây nịt', suspenders: 'dây đeo quần', tie: 'cà vạt', socks: 'tất vớ', bag: 'túi xách',
  backpack: 'balo ba lô', hat: 'mũ nón', scarf: 'khăn quàng', gloves: 'găng tay', watch: 'đồng hồ',
  jewelry: 'trang sức', sunglasses: 'kính râm kính mát', umbrella: 'ô dù',
}

const fitTerms: Record<string, string> = { tight: 'ôm bó', loose: 'rộng oversize' }
// "long" không thêm chữ "dài": áo dáng dài sẽ khớp nhầm khi tìm "áo dài".
const lengthTerms: Record<string, string> = { crop: 'croptop lửng' }
const materialTerms: Record<string, string> = {
  linen: 'lanh đũi', cotton: 'bông', denim: 'jean bò', wool: 'len dạ', leather: 'da', silk: 'lụa',
  synthetic: 'tổng hợp', knit: 'len dệt kim', fleece: 'nỉ lông cừu',
}

/** Mã "other"/"regular" không giúp ích khi tìm nên bỏ, tránh món nào cũng khớp chữ "other". */
const withCode = (code: string | undefined, dictionary: Record<string, string>) =>
  code && dictionary[code] ? [dictionary[code], code] : []

export function garmentAttributeTerms(attributes: SearchableAttributes | null | undefined): string[] {
  if (!attributes) return []
  const terms: string[] = []
  const colors = attributes.colors ?? []
  if (colors.length) terms.push('màu color')
  for (const color of colors) {
    terms.push(color)
    for (const word of color.split(/[\s-]+/)) if (colorWords[word]) terms.push(colorWords[word])
  }
  for (const style of attributes.styles ?? []) terms.push(...withCode(style, styleTerms))
  for (const season of attributes.seasons ?? []) terms.push(...withCode(season, seasonTerms))
  terms.push(...withCode(attributes.pattern, patternTerms))
  terms.push(...withCode(attributes.subType, subTypeTerms))
  terms.push(...withCode(attributes.fit, fitTerms))
  terms.push(...withCode(attributes.length, lengthTerms))
  terms.push(...withCode(attributes.material, materialTerms))
  if (attributes.waterproof) terms.push('chống nước waterproof')
  if (typeof attributes.warmth === 'number') {
    if (attributes.warmth >= 4) terms.push('ấm giữ ấm warm')
    else if (attributes.warmth <= 2) terms.push('mát thoáng cool')
  }
  if (typeof attributes.formality === 'number' && attributes.formality >= 4) terms.push('trang trọng lịch sự formal')
  return terms
}
