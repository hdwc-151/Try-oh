import { defaultAttributesFor, type GarmentAttributes } from '../../garments/garment-attributes.js'
import type { GarmentCategory } from '../../garments/garment.js'
import { DEFAULT_STYLE_PROFILE, type EngineContext, type EngineGarment, type OutfitSlots } from '../types.js'

/** Món đồ cho test: thuộc tính mặc định của loại đồ, ghi đè bằng `attributes`. `null` = món chưa có thuộc tính. */
export function garment(id: string, category: GarmentCategory, attributes: Partial<GarmentAttributes> | null = {}, setId: string | null = null): EngineGarment {
  return {
    id,
    name: id,
    category,
    attributes: attributes === null ? null : { ...defaultAttributesFor(category), ...attributes, setId, version: 2 },
    setId,
  }
}

export function context(overrides: Partial<EngineContext> = {}): EngineContext {
  return {
    vibe: 'everyday',
    weather: { temperatureC: 24, condition: 'cloudy' },
    profile: DEFAULT_STYLE_PROFILE,
    affinity: null,
    recentWornIds: [],
    wardrobeHasShoes: true,
    ...overrides,
  }
}

export const outfit = (slots: Partial<OutfitSlots>): OutfitSlots => ({ accessories: [], ...slots })
