/**
 * Thuộc tính "thật" của một món đồ, do model vision đọc từ ảnh lúc tách đồ (hoặc suy ra từ loại
 * cho đồ cũ). Bộ máy gợi ý dùng các trường này thay cho việc đoán qua tên món.
 *
 * - styles: phong cách, để không phối áo bóng đá với hakama.
 * - coverage + layer: món che vùng cơ thể nào và nằm lớp nào, để đồ một mảnh khoá ô quần,
 *   không ghép hai áo khoác, không đeo hai thắt lưng.
 * - setId: các món tách từ cùng một ảnh outfit, để gợi ý lại nguyên bộ.
 */
export const GARMENT_STYLES = ['casual', 'street', 'sport', 'office', 'formal', 'party', 'traditional', 'cosplay', 'loungewear'] as const
export type GarmentStyle = (typeof GARMENT_STYLES)[number]

export const BODY_ZONES = ['head', 'neck', 'torso', 'arms', 'waist', 'legs', 'feet', 'hands', 'carry'] as const
export type BodyZone = (typeof BODY_ZONES)[number]

export const GARMENT_LAYERS = ['base', 'mid', 'outer'] as const
export type GarmentLayer = (typeof GARMENT_LAYERS)[number]

export const GARMENT_PATTERNS = ['solid', 'striped', 'checked', 'floral', 'graphic', 'print', 'other'] as const
export type GarmentPattern = (typeof GARMENT_PATTERNS)[number]

export const GARMENT_SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type GarmentSeason = (typeof GARMENT_SEASONS)[number]

export const ATTRIBUTE_SOURCES = ['vision', 'inferred', 'user'] as const
export type AttributeSource = (typeof ATTRIBUTE_SOURCES)[number]

/** Kiểu món cụ thể (phiên bản 2): luật cấm của bộ máy gợi ý dựa vào đây (cà vạt, giày tây, đồ bơi…). */
export const GARMENT_SUBTYPES = [
  'dress', 'jumpsuit', 'romper', 'ao_dai', 'slip_dress', 'overalls', 'kimono', 'hanbok', 'swimsuit', 'bodysuit',
  'shirt', 'polo', 't_shirt', 'tank_top', 'sweater', 'hoodie', 'turtleneck',
  'blazer', 'suit_jacket', 'puffer', 'leather_jacket', 'coat', 'trench', 'windbreaker', 'cardigan', 'denim_jacket', 'vest',
  'jeans', 'trousers', 'shorts', 'sport_shorts', 'skirt', 'joggers', 'leggings', 'hakama',
  'sneakers', 'running_shoes', 'loafers', 'oxfords', 'derby', 'heels', 'boots', 'sandals', 'flip_flops', 'slippers',
  'suede_shoes', 'canvas_shoes', 'geta',
  'belt', 'suspenders', 'tie', 'socks', 'bag', 'backpack', 'hat', 'scarf', 'gloves', 'watch', 'jewelry', 'sunglasses', 'umbrella',
  'other',
] as const
export type GarmentSubType = (typeof GARMENT_SUBTYPES)[number]

/** Kiểu món nhóm theo loại, để prompt chấm thuộc tính chỉ cho model chọn kiểu khớp với món trong ảnh. */
export const SUBTYPES_BY_CATEGORY = {
  // 'vest' = áo không tay mặc ngoài (gile len, gile vest): ở áo là gile len/gile bộ vest, ở áo khoác là gile phao/gile dù.
  tops: ['shirt', 'polo', 't_shirt', 'tank_top', 'sweater', 'hoodie', 'turtleneck', 'bodysuit', 'vest'],
  outerwear: ['blazer', 'suit_jacket', 'puffer', 'leather_jacket', 'coat', 'trench', 'windbreaker', 'cardigan', 'denim_jacket', 'hoodie', 'vest'],
  bottoms: ['jeans', 'trousers', 'shorts', 'sport_shorts', 'skirt', 'joggers', 'leggings', 'hakama'],
  onepiece: ['dress', 'jumpsuit', 'romper', 'ao_dai', 'slip_dress', 'overalls', 'kimono', 'hanbok', 'swimsuit', 'bodysuit'],
  shoes: ['sneakers', 'running_shoes', 'loafers', 'oxfords', 'derby', 'heels', 'boots', 'sandals', 'flip_flops', 'slippers', 'suede_shoes', 'canvas_shoes', 'geta'],
  accessories: ['belt', 'suspenders', 'tie', 'socks', 'bag', 'backpack', 'hat', 'scarf', 'gloves', 'watch', 'jewelry', 'sunglasses', 'umbrella'],
} as const satisfies Record<'tops' | 'outerwear' | 'bottoms' | 'onepiece' | 'shoes' | 'accessories', readonly GarmentSubType[]>

export const GARMENT_FITS = ['tight', 'regular', 'loose'] as const
export type GarmentFit = (typeof GARMENT_FITS)[number]

export const GARMENT_LENGTHS = ['crop', 'regular', 'long'] as const
export type GarmentLength = (typeof GARMENT_LENGTHS)[number]

export const GARMENT_MATERIALS = ['linen', 'cotton', 'denim', 'wool', 'leather', 'silk', 'synthetic', 'knit', 'fleece', 'other'] as const
export type GarmentMaterial = (typeof GARMENT_MATERIALS)[number]

export const PATTERN_SCALES = ['solid', 'small', 'large'] as const
export type PatternScale = (typeof PATTERN_SCALES)[number]

/** Phiên bản 2 thêm các trường cho bộ luật gợi ý; món còn phiên bản cũ được phân tích lại ở nền. */
export const CURRENT_ATTRIBUTES_VERSION = 2

export type GarmentAttributes = {
  styles: GarmentStyle[]
  /** 1 = rất thoải mái (đồ tập), 5 = rất trang trọng (vest, dạ hội). */
  formality: 1 | 2 | 3 | 4 | 5
  /** 1 = rất mát (ba lỗ, quần đùi), 5 = rất ấm (áo phao). */
  warmth: 1 | 2 | 3 | 4 | 5
  /** Tên màu tiếng Anh viết thường, màu chính đứng đầu (tối đa 3). */
  colors: string[]
  pattern: GarmentPattern
  seasons: GarmentSeason[]
  coverage: BodyZone[]
  /** Chỉ có nghĩa với đồ che thân trên; null với quần, giày, phụ kiện. */
  layer: GarmentLayer | null
  setId: string | null
  source: AttributeSource
  /** Phiên bản 2: các trường dưới đây có thể có (chỉ có mặt khi model trả giá trị hợp lệ). */
  version: 1 | 2
  subType?: GarmentSubType
  fit?: GarmentFit
  /** Độ dài thân với áo/áo khoác; với quần: long = chạm/quét đất. */
  length?: GarmentLength
  material?: GarmentMaterial
  waterproof?: boolean
  patternScale?: PatternScale
  /**
   * SHA-256 của ảnh máy chủ đã phân tích (chỉ máy chủ ghi, client không gửi được): món khác có ảnh
   * giống hệt dùng lại kết quả, khỏi gọi model.
   */
  imageHash?: string
  /**
   * Màu chủ đạo đo trên ảnh bằng k-means (chỉ máy chủ ghi, client không gửi được), tối đa 3 màu,
   * nhiều nhất đứng đầu. Có cả với món chưa được AI chấm, nên bộ luật vẫn phối màu được.
   */
  palette?: Array<{ hex: string; share: number }>
  /**
   * Model cục bộ đã xem món này (giá trị là mã model; chỉ máy chủ ghi): khỏi chạy lại cho món mà
   * model không đủ tin cậy để điền, nhất là ở lượt quét toàn bộ lúc khởi động.
   */
  localChecked?: string
}

/** Các trường model chấm, theo phiên bản ra đời: lên phiên bản mới chỉ cần hỏi phần mới. */
export const ATTRIBUTE_FIELDS_BY_VERSION = {
  1: ['styles', 'formality', 'warmth', 'colors', 'pattern', 'seasons', 'coverage', 'layer'],
  2: ['subType', 'fit', 'length', 'material', 'waterproof', 'patternScale'],
} as const satisfies Record<number, readonly (keyof GarmentAttributes)[]>
export type AttributeField = (typeof ATTRIBUTE_FIELDS_BY_VERSION)[keyof typeof ATTRIBUTE_FIELDS_BY_VERSION][number]
export const ALL_ATTRIBUTE_FIELDS: AttributeField[] = Object.values(ATTRIBUTE_FIELDS_BY_VERSION).flat()

const IMAGE_HASH_PATTERN = /^[a-f0-9]{64}$/
const HEX_PATTERN = /^#[0-9a-f]{6}$/

/** Đọc màu chủ đạo đã lưu; dữ liệu sai thì bỏ. */
export const parsePalette = (raw: unknown): GarmentAttributes['palette'] => {
  if (!Array.isArray(raw)) return undefined
  const palette = raw
    .filter((item): item is { hex: string; share: number } => Boolean(item) && typeof item === 'object'
      && typeof (item as { hex?: unknown }).hex === 'string' && HEX_PATTERN.test((item as { hex: string }).hex.toLowerCase())
      && typeof (item as { share?: unknown }).share === 'number' && (item as { share: number }).share >= 0 && (item as { share: number }).share <= 1)
    .slice(0, 3)
    .map((item) => ({ hex: item.hex.toLowerCase(), share: item.share }))
  return palette.length ? palette : undefined
}

const pickAll = <T extends string>(allowed: readonly T[], value: unknown, max: number): T[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<T>()
  for (const item of value) {
    const normalized = typeof item === 'string' ? item.trim().toLowerCase() : ''
    if ((allowed as readonly string[]).includes(normalized)) seen.add(normalized as T)
    if (seen.size >= max) break
  }
  return [...seen]
}

const pickOne = <T extends string>(allowed: readonly T[], value: unknown): T | null => {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return (allowed as readonly string[]).includes(normalized) ? normalized as T : null
}

const level = (value: unknown, fallback: 1 | 2 | 3 | 4 | 5): 1 | 2 | 3 | 4 | 5 => {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  if (!Number.isFinite(number)) return fallback
  return Math.min(5, Math.max(1, Math.round(number))) as 1 | 2 | 3 | 4 | 5
}

const COLOR_PATTERN = /^[a-z][a-z -]{1,23}$/

/** Mặc định theo loại đồ: dùng cho đồ cũ chưa có thuộc tính và để lấp trường vision bỏ trống. */
export const defaultAttributesFor = (category: string): GarmentAttributes => {
  const base = {
    styles: ['casual'] as GarmentStyle[],
    formality: 2 as const,
    warmth: 2 as const,
    colors: [] as string[],
    pattern: 'solid' as const,
    seasons: [] as GarmentSeason[],
    setId: null,
    source: 'inferred' as const,
    version: CURRENT_ATTRIBUTES_VERSION as 1 | 2,
  }
  switch (category) {
    case 'outerwear': return { ...base, warmth: 3, coverage: ['torso', 'arms'], layer: 'outer' }
    case 'bottoms': return { ...base, coverage: ['legs'], layer: null }
    case 'onepiece': return { ...base, coverage: ['torso', 'legs'], layer: 'base' }
    case 'shoes': return { ...base, coverage: ['feet'], layer: null }
    case 'accessories': return { ...base, coverage: ['carry'], layer: null }
    default: return { ...base, coverage: ['torso'], layer: 'base' }
  }
}

/**
 * Làm sạch thuộc tính đến từ model vision hoặc client: chỉ giữ giá trị hợp lệ, trường thiếu
 * lấy theo mặc định của loại đồ. Không bao giờ ném lỗi; dữ liệu rác cho ra bản mặc định.
 */
export const sanitizeGarmentAttributes = (
  raw: unknown,
  category: string,
  source: AttributeSource,
  setId: string | null = null,
): GarmentAttributes => {
  const fallback = defaultAttributesFor(category)
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const styles = pickAll(GARMENT_STYLES, value.styles ?? value.style, 3)
  const coverage = pickAll(BODY_ZONES, value.coverage, BODY_ZONES.length)
  const colors = Array.isArray(value.colors)
    ? value.colors
      .map((color) => typeof color === 'string' ? color.trim().toLowerCase() : '')
      .filter((color) => COLOR_PATTERN.test(color))
      .slice(0, 3)
    : []
  const layer = pickOne(GARMENT_LAYERS, value.layer)
  const coversTorso = (coverage.length ? coverage : fallback.coverage).includes('torso')
  // Trường phiên bản 2: chỉ thêm key khi giá trị hợp lệ, để "không có" khác hẳn "có nhưng sai".
  const extras: Partial<GarmentAttributes> = {}
  const subType = pickOne(GARMENT_SUBTYPES, typeof value.subType === 'string' ? value.subType.replace(/[\s-]+/g, '_') : value.subType)
  if (subType) extras.subType = subType
  const fit = pickOne(GARMENT_FITS, value.fit)
  if (fit) extras.fit = fit
  const length = pickOne(GARMENT_LENGTHS, value.length)
  if (length) extras.length = length
  const material = pickOne(GARMENT_MATERIALS, value.material)
  if (material) extras.material = material
  if (typeof value.waterproof === 'boolean') extras.waterproof = value.waterproof
  const patternScale = pickOne(PATTERN_SCALES, value.patternScale)
  if (patternScale) extras.patternScale = patternScale
  return {
    styles: styles.length ? styles : fallback.styles,
    formality: level(value.formality, fallback.formality),
    warmth: level(value.warmth, fallback.warmth),
    colors,
    pattern: pickOne(GARMENT_PATTERNS, value.pattern) ?? fallback.pattern,
    seasons: pickAll(GARMENT_SEASONS, value.seasons, 4),
    coverage: coverage.length ? coverage : fallback.coverage,
    // Lớp áo chỉ có nghĩa khi món che thân trên.
    layer: coversTorso ? layer ?? fallback.layer ?? 'base' : null,
    setId: typeof setId === 'string' && setId ? setId : null,
    source,
    version: CURRENT_ATTRIBUTES_VERSION,
    ...extras,
  }
}

/**
 * Thuộc tính sau khi người dùng đổi loại đồ, theo nguồn gốc của thuộc tính đang có:
 * - inferred (chưa được AI chấm): mặc định của loại mới, vẫn chờ AI chấm.
 * - vision (AI đã chấm theo loại cũ): giữ phần đọc từ ảnh (phong cách, màu, hoa văn, chất liệu, độ ấm…),
 *   đặt lại phần phụ thuộc loại (vùng cơ thể, lớp áo, kiểu món, dáng, độ dài) và đánh dấu inferred
 *   để AI chấm lại theo loại mới khi người dùng cho phép phân tích tủ đồ.
 * - user (người dùng tự chỉnh): giữ giá trị họ đặt, chỉ đổi vùng cơ thể và lớp áo theo loại mới.
 * Món AI đã chấm giữ imageHash qua mỗi lần đổi loại: đang chờ chấm lại mà đổi loại tiếp thì vẫn biết phần đọc
 * từ ảnh là kết quả thật, không phải mặc định. Hash chỉ được dùng lại cho món khác khi nguồn là vision.
 * Luôn giữ mã bộ (setId).
 */
export const attributesAfterCategoryChange = (previous: GarmentAttributes, category: string): GarmentAttributes => {
  const fallback = defaultAttributesFor(category)
  const { imageHash, localChecked: _localChecked, ...rest } = previous
  if (previous.source === 'user') return { ...rest, coverage: fallback.coverage, layer: fallback.layer }
  if (previous.source === 'inferred' && !imageHash) return { ...fallback, setId: previous.setId, ...(previous.palette ? { palette: previous.palette } : {}) }
  const { subType: _subType, fit: _fit, length: _length, ...fromImage } = rest
  return {
    ...fromImage,
    ...(imageHash ? { imageHash } : {}),
    coverage: fallback.coverage,
    layer: fallback.layer,
    source: 'inferred',
    version: CURRENT_ATTRIBUTES_VERSION,
  }
}

/** Đọc lại từ cột JSON trong DB; dữ liệu hỏng thì coi như chưa có. */
export const parseStoredAttributes = (raw: unknown, category: string): GarmentAttributes | null => {
  if (raw === null || raw === undefined || raw === '') return null
  let value: unknown = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const source = pickOne(ATTRIBUTE_SOURCES, record.source) ?? 'inferred'
  const parsed = sanitizeGarmentAttributes(record, category, source, typeof record.setId === 'string' ? record.setId : null)
  // sanitize bỏ imageHash (để client không gửi được); bản lưu trong DB do máy chủ ghi thì giữ lại.
  if (typeof record.imageHash === 'string' && IMAGE_HASH_PATTERN.test(record.imageHash)) parsed.imageHash = record.imageHash
  const palette = parsePalette(record.palette)
  if (palette) parsed.palette = palette
  if (typeof record.localChecked === 'string' && record.localChecked.length <= 100) parsed.localChecked = record.localChecked
  // Bản lưu cũ hơn phiên bản hiện tại: giữ đúng số phiên bản (thiếu thì 1) để backfill chỉ hỏi trường mới.
  const version = typeof record.version === 'number' && Number.isInteger(record.version) && record.version >= 1 && record.version <= CURRENT_ATTRIBUTES_VERSION
    ? record.version as GarmentAttributes['version']
    : 1
  return { ...parsed, version }
}

/**
 * Trường cần model chấm cho một món: chưa có thuộc tính hoặc chỉ là mặc định suy ra → tất cả;
 * đã có từ model hoặc người dùng chỉnh → chỉ các trường ra đời sau phiên bản đang lưu.
 */
export function fieldsToAnalyze(previous: GarmentAttributes | null): AttributeField[] {
  if (!previous || previous.source === 'inferred') return ALL_ATTRIBUTE_FIELDS
  const fields = Object.entries(ATTRIBUTE_FIELDS_BY_VERSION)
    .filter(([version]) => Number(version) > previous.version)
    .flatMap(([, list]) => list as readonly AttributeField[])
  // Người dùng tự chỉnh: không ghi đè trường họ đã có giá trị.
  return previous.source === 'user' ? fields.filter((field) => previous[field] === undefined) : fields
}

/**
 * Gộp kết quả model vào thuộc tính đang có, chỉ lấy các trường đã hỏi. Luôn giữ liên kết bộ gốc (setId);
 * `imageHash` gắn khi kết quả đến từ model để món khác có ảnh giống hệt dùng lại.
 */
export function mergeAnalyzedAttributes(
  previous: GarmentAttributes | null,
  fresh: GarmentAttributes,
  fields: AttributeField[],
  imageHash?: string,
): GarmentAttributes {
  const full = !previous || fields.length === ALL_ATTRIBUTE_FIELDS.length
  const merged: GarmentAttributes = full
    ? { ...fresh, setId: previous?.setId ?? fresh.setId, ...(previous?.palette ? { palette: previous.palette } : {}) }
    : { ...previous }
  if (!full) {
    for (const field of fields) {
      if (fresh[field] !== undefined) (merged as unknown as Record<string, unknown>)[field] = fresh[field]
    }
  }
  merged.version = CURRENT_ATTRIBUTES_VERSION
  // Chỉ kết quả trọn vẹn từ model mới được dùng lại cho món khác.
  if (imageHash && merged.source === 'vision') merged.imageHash = imageHash
  else delete merged.imageHash
  return merged
}
