import { defaultAttributesFor, type GarmentAttributes, type GarmentStyle, type GarmentSubType } from '../garments/garment-attributes.js'
import { colorFamilyOf, colorFamilyOfHex, lightnessOf } from './colors.js'
import { VIBE_RULES, type EngineContext, type EngineGarment, type OutfitSlots, type RuleCode } from './types.js'

/** Thuộc tính dùng cho luật: món chưa có thuộc tính lấy mặc định theo loại (trường mới để trống → luật bỏ qua). */
export const attrs = (garment: EngineGarment): GarmentAttributes => garment.attributes ?? defaultAttributesFor(garment.category)

/** Các món chính của bộ (không tính phụ kiện), trên xuống dưới. */
export const coreItems = (slots: OutfitSlots): EngineGarment[] =>
  [slots.outerwear, slots.onepiece, slots.tops, slots.bottoms, slots.shoes].filter((item): item is EngineGarment => Boolean(item))

const allItems = (slots: OutfitSlots): EngineGarment[] => [...coreItems(slots), ...slots.accessories]

const isSubType = (garment: EngineGarment | undefined, ...types: GarmentSubType[]) =>
  Boolean(garment && attrs(garment).subType && types.includes(attrs(garment).subType!))

/**
 * Món chưa được phân tích (chưa có thuộc tính, hoặc chỉ có mặc định suy từ loại đồ): bộ luật không biết
 * kiểu, phom, chất liệu thật của nó, nên không để nó thắng món đã biết rõ chỉ vì "không vi phạm gì".
 */
export const isUnanalyzed = (garment: EngineGarment): boolean =>
  !garment.attributes || (garment.attributes.source === 'inferred' && garment.attributes.subType === undefined)

/** Họ màu chính: ưu tiên tên màu AI đọc; không có thì lấy màu chủ đạo đo trên ảnh (k-means). */
export const primaryFamily = (garment: EngineGarment) => {
  const color = attrs(garment).colors[0]
  const named = color ? colorFamilyOf(color) : null
  if (named) return named
  const hex = garment.attributes?.palette?.[0]?.hex
  return hex ? colorFamilyOfHex(hex) : null
}

const hasStyle = (garment: EngineGarment, style: GarmentStyle) => attrs(garment).styles.includes(style)

/** Tâm của khoảng trang trọng; luật HC-06 cho trung bình bộ lệch tâm tối đa 1 bậc như file luật. */
const vibeTarget = (ctx: EngineContext) => {
  const [min, max] = VIBE_RULES[ctx.vibe].formality
  return (min + max) / 2
}

/** Luật xét được trên từng món: dùng để lọc trước khi ghép bộ. */
export function itemViolation(garment: EngineGarment, ctx: EngineContext): RuleCode | null {
  const attributes = attrs(garment)
  if (attributes.subType === 'swimsuit') return 'HC-02'
  if (ctx.weather.temperatureC >= 30 && attributes.warmth >= 4) return 'HC-08'
  const family = primaryFamily(garment)
  if (family && ctx.profile.bannedColors.includes(family)) return 'HC-10'
  if (attributes.styles.some((style) => ctx.profile.bannedStyles.includes(style))) return 'HC-10'
  if (garment.category === 'accessories') return null
  if (ctx.vibe === 'traditional') return hasStyle(garment, 'traditional') ? null : 'VIBE'
  // Món chưa phân tích chỉ có trang trọng mặc định (2): không biết thật nên không loại theo tính chất.
  if (isUnanalyzed(garment)) return null
  const [min, max] = VIBE_RULES[ctx.vibe].formality
  if (attributes.formality < min - 1 || attributes.formality > max + 1) return 'VIBE'
  return null
}

/** Đồ một mảnh file luật miễn HC-01 (áo dài, slip dress, yếm): được mặc kèm quần/áo; còn lại chỉ quần cùng bộ gốc. */
export const LAYERABLE_ONEPIECES: GarmentSubType[] = ['ao_dai', 'slip_dress', 'overalls']

/** Luật trên cả bộ (Tầng 1). Trả mã luật đầu tiên bị vi phạm, hoặc null nếu bộ hợp lệ. */
export function outfitViolation(slots: OutfitSlots, ctx: EngineContext): RuleCode | null {
  const { tops, bottoms, onepiece, outerwear, shoes, accessories } = slots

  // HC-01 đồ một mảnh: không áo trùm, không quần khác bộ.
  if (onepiece) {
    const layerable = isSubType(onepiece, ...LAYERABLE_ONEPIECES)
    if (tops && !layerable) return 'HC-01'
    if (bottoms && !layerable && !(onepiece.setId && onepiece.setId === bottoms.setId)) return 'HC-01'
  }
  // HC-02 bodysuit phải có quần.
  if (isSubType(tops, 'bodysuit') && !bottoms) return 'HC-02'
  // HC-04 đủ bộ tối thiểu.
  if (!onepiece && !(tops && bottoms)) return 'HC-04'
  if (ctx.wardrobeHasShoes && !shoes) return 'HC-04'
  // HC-03 trùng chức năng.
  if (isSubType(outerwear, 'shirt', 'polo') && isSubType(tops, 'shirt', 'polo')) return 'HC-03'
  if (accessories.some((item) => isSubType(item, 'belt')) && accessories.some((item) => isSubType(item, 'suspenders'))) return 'HC-03'

  const core = coreItems(slots)
  // HC-12 đồ truyền thống / hóa trang chỉ đi với đồ cùng loại (xét từng món, không "chỉ cần một cặp hợp").
  for (const style of ['traditional', 'cosplay'] as const) {
    if (core.some((item) => hasStyle(item, style)) && !core.every((item) => hasStyle(item, style))) return 'HC-12'
  }
  // HC-12 đồ một mảnh truyền thống (kimono, áo dài…) chỉ khoác áo cùng bộ gốc: tránh ghép lẫn văn hoá
  // hay áo choàng nghi lễ bị gắn nhầm "traditional" (kimono + áo choàng tốt nghiệp).
  if (onepiece && outerwear && hasStyle(onepiece, 'traditional') && !(onepiece.setId && onepiece.setId === outerwear.setId)) return 'HC-12'

  // HC-05 biên độ trang trọng ≤ 2 (chấm với 100 bộ stylist: ≤ 1 chặn cả blouse + short + cao gót);
  // sneaker tối giản được đi với smart casual/suit trẻ. Món chưa phân tích không tính (trang trọng là mặc định).
  const analyzed = core.filter((item) => !isUnanalyzed(item))
  const sneakerException = shoes && isSubType(shoes, 'sneakers') && attrs(shoes).formality === 2
    && core.filter((item) => item !== shoes).every((item) => attrs(item).formality >= 3 && attrs(item).formality <= 4)
  const formalityItems = sneakerException ? analyzed.filter((item) => item !== shoes) : analyzed
  const formalities = formalityItems.map((item) => attrs(item).formality)
  if (formalities.length && Math.max(...formalities) - Math.min(...formalities) > 2) return 'HC-05'

  // HC-06 trang trọng trung bình lệch tâm tính chất tối đa 1, và các cặp cấm.
  if (ctx.vibe !== 'traditional' && analyzed.length) {
    const average = analyzed.reduce((sum, item) => sum + attrs(item).formality, 0) / analyzed.length
    if (Math.abs(average - vibeTarget(ctx)) > 1) return 'HC-06'
  }
  const formal = core.some((item) => attrs(item).formality >= 4)
  if (formal && core.some((item) => isSubType(item, 'sport_shorts', 'flip_flops'))) return 'HC-06'
  if (onepiece && attrs(onepiece).formality === 5
    && [...core, ...accessories].some((item) => isSubType(item, 'windbreaker', 'backpack', 'running_shoes'))) return 'HC-06'
  const dressShoes = shoes && (isSubType(shoes, 'oxfords', 'derby') || attrs(shoes).formality >= 4)
  // File luật cấm jeans RÁCH với giày tây; chưa nhận biết được jeans rách nên chỉ cấm quần short/jogger.
  if (dressShoes && bottoms && isSubType(bottoms, 'shorts', 'sport_shorts', 'joggers')) return 'HC-06'

  // HC-07 biên độ độ ấm ≤ 2, chỉ trên thân bộ (áo, quần/váy, đồ một mảnh): áo khoác dày ngoài váy mỏng
  // là phối thường gặp; áo khoác và giày đã được xét theo thời tiết ở HC-08 và phần điểm thời tiết.
  const warmths = [onepiece, tops, bottoms].filter((item): item is EngineGarment => Boolean(item)).map((item) => attrs(item).warmth)
  if (Math.max(...warmths) - Math.min(...warmths) > 2) return 'HC-07'

  // HC-08 trời lạnh phải có lớp giữ nhiệt.
  if (ctx.weather.temperatureC <= 15) {
    const body = onepiece ?? tops
    if (!outerwear && (!body || attrs(body).warmth < 4)) return 'HC-08'
    if (!outerwear && core.some((item) => isSubType(item, 'shorts', 'sport_shorts', 'tank_top'))) return 'HC-08'
  }

  // HC-09 trời mưa.
  if (ctx.weather.condition === 'rainy') {
    if (isSubType(shoes, 'suede_shoes')) return 'HC-09'
    if (shoes && isSubType(shoes, 'canvas_shoes') && primaryFamily(shoes) === 'white') return 'HC-09'
    if (bottoms && attrs(bottoms).length === 'long' && attrs(bottoms).fit === 'loose') return 'HC-09'
  }

  // HC-10 màu/phong cách đã cấm (gồm cả phụ kiện).
  for (const item of allItems(slots)) {
    const code = itemViolation(item, ctx)
    if (code === 'HC-10') return code
  }

  // HC-11 phụ kiện.
  if (accessories.some((item) => isSubType(item, 'tie')) && isSubType(tops, 'polo', 't_shirt', 'tank_top')) return 'HC-11'
  if (isSubType(shoes, 'oxfords', 'derby') && accessories.some((item) => isSubType(item, 'socks') && primaryFamily(item) === 'white')) return 'HC-11'
  const belt = accessories.find((item) => isSubType(item, 'belt'))
  if (shoes && belt && attrs(shoes).material === 'leather' && attrs(belt).material === 'leather') {
    const isBlack = (item: EngineGarment) => primaryFamily(item) === 'black'
    const isLightBrown = (item: EngineGarment) => primaryFamily(item) === 'brown' && lightnessOf(attrs(item).colors[0] ?? '') === 'light'
    if ((isBlack(shoes) && isLightBrown(belt)) || (isLightBrown(shoes) && isBlack(belt))) return 'HC-11'
  }
  return null
}
