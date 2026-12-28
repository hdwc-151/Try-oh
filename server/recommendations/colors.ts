/**
 * Họ màu cho bộ luật gợi ý, suy từ tên màu tiếng Anh mà Gemini lưu trong thuộc tính món đồ
 * (`attributes.colors`). Không đọc ảnh, nên mỗi lần gợi ý không tốn I/O.
 */
export const COLOR_FAMILIES = ['black', 'white', 'gray', 'beige', 'navy', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const
export type ColorFamily = (typeof COLOR_FAMILIES)[number]

/** Trung tính theo file luật: Đen, Trắng, Xám, Be, Navy cơ bản. */
export const NEUTRAL_FAMILIES: ReadonlySet<ColorFamily> = new Set(['black', 'white', 'gray', 'beige', 'navy'])

// Thứ tự quan trọng: từ cụ thể ("navy blue", "off-white") phải khớp trước từ chung ("blue", "white").
const FAMILY_KEYWORDS: Array<[RegExp, ColorFamily]> = [
  [/navy|midnight/, 'navy'],
  [/cream|ivory|off[ -]?white|ecru|beige|sand|nude|oatmeal|taupe|khaki/, 'beige'],
  [/charcoal|gr[ae]y|silver|slate/, 'gray'],
  [/black|jet|onyx/, 'black'],
  [/white|snow/, 'white'],
  [/\btan\b|camel|brown|chocolate|coffee|mocha|rust|cognac|chestnut/, 'brown'],
  [/burgundy|maroon|wine|crimson|scarlet|red|cherry/, 'red'],
  [/orange|tangerine|coral|peach|apricot|terracotta/, 'orange'],
  [/yellow|mustard|gold|lemon/, 'yellow'],
  [/olive|green|mint|sage|emerald|lime/, 'green'],
  [/teal|turquoise|cyan|aqua|blue|denim|cobalt|indigo|sky/, 'blue'],
  [/purple|violet|lavender|lilac|plum|mauve/, 'purple'],
  [/pink|rose|fuchsia|magenta|blush/, 'pink'],
]

export function colorFamilyOf(name: string): ColorFamily | null {
  const value = name.trim().toLowerCase()
  if (!value) return null
  for (const [pattern, family] of FAMILY_KEYWORDS) if (pattern.test(value)) return family
  return null
}

export function isOffWhite(name: string): boolean {
  return /cream|ivory|off[ -]?white|ecru/.test(name.trim().toLowerCase())
}

export function lightnessOf(name: string): 'light' | 'medium' | 'dark' {
  const value = name.trim().toLowerCase()
  if (/light|pale|pastel|baby|soft|\btan\b|camel|cognac/.test(value)) return 'light'
  if (/dark|deep|navy|black|charcoal|midnight|burgundy|maroon|chocolate/.test(value)) return 'dark'
  if (/white|cream|ivory|beige|sand/.test(value)) return 'light'
  return 'medium'
}

const pairSet = (pairs: Array<[ColorFamily, ColorFamily]>) => new Set(pairs.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))

const ANALOGOUS = pairSet([
  ['red', 'orange'], ['orange', 'yellow'], ['yellow', 'green'], ['green', 'blue'],
  ['blue', 'purple'], ['purple', 'pink'], ['pink', 'red'], ['blue', 'navy'],
])

const COMPLEMENTARY = pairSet([
  ['blue', 'orange'], ['navy', 'orange'], ['blue', 'brown'], ['navy', 'brown'], ['red', 'green'], ['yellow', 'purple'],
])

export const areAnalogous = (a: ColorFamily, b: ColorFamily) => ANALOGOUS.has(`${a}|${b}`)
export const areComplementary = (a: ColorFamily, b: ColorFamily) => COMPLEMENTARY.has(`${a}|${b}`)

/** Màu hex (#rrggbb) sang HSL: h 0–360, s và l 0–1. */
export function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return null
  const value = parseInt(match[1]!, 16)
  const r = ((value >> 16) & 255) / 255
  const g = ((value >> 8) & 255) / 255
  const b = (value & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const delta = max - min
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (delta) {
    if (max === r) h = 60 * (((g - b) / delta) % 6)
    else if (max === g) h = 60 * ((b - r) / delta + 2)
    else h = 60 * ((r - g) / delta + 4)
  }
  return { h: h < 0 ? h + 360 : h, s, l }
}

/** Màu đủ nhạt hoặc xỉn để coi là trung tính (đi với mọi màu): đen, trắng, xám, be, navy rất tối. */
export function isNeutralHsl({ h, s, l }: { h: number; s: number; l: number }): boolean {
  if (s < 0.18 || l < 0.12 || l > 0.9) return true
  // Be/kem: vàng cam nhạt, độ bão hoà thấp.
  if (h >= 20 && h < 60 && s < 0.45 && l > 0.65) return true
  // Navy: xanh dương rất tối.
  if (h >= 200 && h < 250 && l < 0.25) return true
  return false
}

/** Họ màu từ mã hex (cho món chỉ có màu đo từ ảnh). */
export function colorFamilyOfHex(hex: string): ColorFamily | null {
  const hsl = hexToHsl(hex)
  if (!hsl) return null
  const { h, s, l } = hsl
  if (s < 0.18) return l > 0.82 ? 'white' : l < 0.2 ? 'black' : 'gray'
  if (l < 0.12) return 'black'
  if (l > 0.9) return 'white'
  if (h >= 200 && h < 250 && l < 0.25) return 'navy'
  if (h >= 20 && h < 60 && s < 0.45 && l > 0.65) return 'beige'
  if (h >= 10 && h < 45 && l < 0.45) return 'brown'
  // Đỏ/cam rất nhạt là hồng phấn (váy hồng pastel, giày hồng nude), không phải đỏ.
  if ((h < 20 || h >= 330) && l >= 0.65) return 'pink'
  if (h < 12 || h >= 345) return 'red'
  if (h < 40) return 'orange'
  if (h < 68) return 'yellow'
  if (h < 165) return 'green'
  if (h < 255) return 'blue'
  if (h < 295) return 'purple'
  return 'pink'
}

const hueGap = (a: number, b: number) => {
  const gap = Math.abs(a - b) % 360
  return gap > 180 ? 360 - gap : gap
}

/**
 * Điểm hoà sắc (0–100) từ màu chủ đạo đo trên ảnh, theo vòng màu:
 * - trung tính đi với mọi màu; cùng tông (lệch ≤ 15°) hoặc tương đồng (≤ 45°) là an toàn;
 * - bổ túc (150–210°) và bộ ba (105–135°) là phối có chủ đích, được cộng;
 * - còn lại (45–105°, 135–150°) dễ "đá" nhau; hơn 2 màu nhấn bị trừ;
 * - có tương phản sáng tối giữa thân trên và thân dưới thì cộng nhẹ.
 * `items` là màu chính (đứng đầu) của từng món, theo thứ tự trên xuống dưới; món không có màu bỏ qua.
 */
export function hueHarmonyScore(items: Array<{ hex: string; region: 'upper' | 'lower' | 'feet' }>): number | null {
  const colored = items
    .map((item) => ({ ...item, hsl: hexToHsl(item.hex) }))
    .filter((item): item is typeof item & { hsl: NonNullable<typeof item.hsl> } => item.hsl !== null)
  if (colored.length < 2) return null
  const accents = colored.filter((item) => !isNeutralHsl(item.hsl))
  let score = 70
  if (accents.length === 0) score = 82
  else if (accents.length > 3) score -= 25
  else if (accents.length === 3) score -= 10
  for (let i = 0; i < accents.length; i++) {
    for (let j = i + 1; j < accents.length; j++) {
      const gap = hueGap(accents[i]!.hsl.h, accents[j]!.hsl.h)
      if (gap <= 15) score += 10
      else if (gap <= 45) score += 8
      else if (gap >= 150) score += 10
      else if (gap >= 105 && gap <= 135) score += 4
      else score -= 12
    }
  }
  const upper = colored.find((item) => item.region === 'upper')
  const lower = colored.find((item) => item.region === 'lower')
  if (upper && lower) {
    const contrast = Math.abs(upper.hsl.l - lower.hsl.l)
    if (contrast >= 0.25) score += 6
    else if (contrast < 0.08 && !isNeutralHsl(upper.hsl) && hueGap(upper.hsl.h, lower.hsl.h) > 15) score -= 6
  }
  return Math.round(Math.min(100, Math.max(0, score)))
}
