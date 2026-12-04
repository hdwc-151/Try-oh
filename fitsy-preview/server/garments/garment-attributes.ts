import { cleanGarmentTags, garmentTypeFor, type GarmentTagId, type GarmentTypeId } from './garment-catalog.js'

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
  itemType?: GarmentTypeId
  tags?: GarmentTagId[]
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
  const itemType = garmentTypeFor(category, value.itemType)?.id
  const tags = cleanGarmentTags(value.tags)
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
    ...(itemType ? { itemType } : {}),
    ...(tags.length ? { tags } : {}),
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
  return sanitizeGarmentAttributes(record, category, source, typeof record.setId === 'string' ? record.setId : null)
}
