import type { GarmentSubType } from '../garments/garment-attributes.js'
import { attrs, coreItems, isUnanalyzed, itemViolation, LAYERABLE_ONEPIECES, outfitViolation } from './hard-rules.js'
import { colorScore, isOutOfSeason, learnedBonus, novelty, preferenceScore, proportionScore, rankingPenalty, targetWarmth, tierOf, totalScore, weatherScore } from './scoring.js'
import { VIBE_RULES, type EngineContext, type EngineGarment, type OutfitSlots, type ScoredOutfit, type ScoreParts, type SlotName } from './types.js'

export type ClosetGap = { slot: 'tops' | 'bottoms' | 'shoes'; message: string }

/** Số ứng viên giữ lại mỗi ô sau khi chấm sơ bộ: giới hạn tổ hợp cho tủ 1.000 món trên server 0.15 CPU. */
const CANDIDATE_CAPS = { tops: 20, bottoms: 20, onepiece: 15, outerwear: 8, shoes: 8, accessories: 20 } as const
/** Ghép quá thời gian này thì dừng và dùng các bộ đã có (server Render gói nhỏ). */
export const TIME_BUDGET_MS = 300
const MAX_ACCESSORIES = 2
/** Bộ 55–69 chỉ hiện khi số bộ từ 70 điểm ít hơn mức này ("tủ thiếu lựa chọn"). */
const MIN_GOOD_OUTFITS = 3
/** Một đôi giày / chiếc quần / áo khoác xuất hiện tối đa chừng này lần trong một lượt gợi ý (khi tủ đủ đồ). */
const MAX_REPEAT_IN_SET = 2
/** Điểm ngẫu nhiên tối đa cộng khi xếp hạng bộ chưa từng có phản hồi, để thỉnh thoảng thử bộ mới. */
const EXPLORE_MAX = 4
/** Số đôi giày tốt nhất giữ lại cho mỗi thân bộ khi chọn lô hiển thị. */
const SHOE_OPTIONS_PER_BODY = 3

const PART_PHRASES: Record<keyof ScoreParts, string> = {
  weather: 'hợp thời tiết',
  proportion: 'tỷ lệ cân đối',
  color: 'màu sắc hài hòa',
  preference: 'đúng gu của bạn',
}

const isSubType = (garment: EngineGarment, ...types: GarmentSubType[]) => {
  const subType = attrs(garment).subType
  return Boolean(subType && types.includes(subType))
}

/** `rank`: điểm dùng để xếp hạng (điểm hiển thị trừ món vừa mặc, món chưa phân tích). */
type Evaluated = Omit<ScoredOutfit, 'tier'> & { tier: ScoredOutfit['tier'] | null; rank: number }

function originalSet(slots: OutfitSlots): boolean {
  const core = coreItems(slots)
  const first = core[0]?.setId
  return core.length >= 2 && Boolean(first) && core.every((item) => item.setId === first)
}

function evaluate(slots: OutfitSlots, ctx: EngineContext): Evaluated | null {
  if (outfitViolation(slots, ctx)) return null
  const parts: ScoreParts = {
    weather: weatherScore(slots, ctx),
    proportion: proportionScore(slots, ctx),
    color: colorScore(slots),
    preference: preferenceScore(slots, ctx),
  }
  const isOriginalSet = originalSet(slots)
  const score = Math.min(100, Math.max(0, totalScore(parts, isOriginalSet) + learnedBonus(slots, ctx)))
  const { temperatureC } = ctx.weather
  const label = VIBE_RULES[ctx.vibe].label
  const best = (Object.keys(parts) as Array<keyof ScoreParts>).reduce((a, b) => (parts[b] > parts[a] ? b : a))
  const tags = [label, temperatureC >= 25 ? 'Mát mẻ' : temperatureC < 18 ? 'Ấm áp' : 'Dễ chịu']
  if (isOriginalSet) tags.push('Bộ gốc')
  return {
    id: coreItems(slots).map((item) => item.id).join(':'),
    slots,
    score,
    tier: tierOf(score),
    parts,
    isOriginalSet,
    tags,
    explanation: `${label}, ${PART_PHRASES[best]}, hợp ${Math.round(temperatureC)}°C.`,
    rank: score - rankingPenalty(slots, ctx),
  }
}

/** Điểm sơ bộ một món: gu (khi đứng một mình) và độ gần độ ấm mục tiêu với đồ thân trên. */
function prescore(item: EngineGarment, ctx: EngineContext): number {
  const slot = item.category === 'accessories' ? undefined : item.category
  const solo: OutfitSlots = { accessories: slot ? [] : [item], ...(slot ? { [slot]: item } : {}) }
  const gap = Math.abs(attrs(item).warmth - targetWarmth(ctx.weather.temperatureC))
  // Giày cũng xét độ ấm (nhẹ hơn thân trên): không thì trời 5°C ô giày toàn sneaker/giày bệt, ghép với áo
  // khoác dày thì hỏng HC-07 và bộ ra thiếu giày, dù tủ có boot.
  const warmthGap = item.category === 'tops' || item.category === 'onepiece' ? gap * 10 : item.category === 'shoes' ? Math.max(0, gap - 1) * 8 : 0
  // Món lệch xa mức trang trọng của tính chất vẫn qua lọc từng món (±1 bậc) nhưng hầu như luôn hỏng
  // HC-05/HC-06 khi ghép: không trừ thì ô giày (giữ 8 đôi) có thể toàn đôi không dùng được, bộ ra thiếu giày.
  const [min, max] = VIBE_RULES[ctx.vibe].formality
  const formalityGap = item.category === 'accessories' || ctx.vibe === 'traditional' || isUnanalyzed(item) ? 0 : Math.abs(attrs(item).formality - (min + max) / 2) * 8
  // Món trái mùa (AI gắn mùa không hợp nhiệt độ hiện tại) xuống cuối nhóm ứng viên.
  const seasonGap = item.category !== 'accessories' && isOutOfSeason(item, ctx) ? 15 : 0
  return preferenceScore(solo, ctx) - warmthGap - formalityGap - seasonGap
}

function topCandidates(garments: EngineGarment[], category: EngineGarment['category'], ctx: EngineContext): EngineGarment[] {
  return garments
    .filter((item) => item.category === category && !itemViolation(item, ctx))
    .map((item) => ({ item, score: prescore(item, ctx) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, CANDIDATE_CAPS[category])
    .map(({ item }) => item)
}

/** Món điểm nhấn thêm sau phụ kiện theo thời tiết: túi, trang sức, đồng hồ (balo chỉ cho bộ thường ngày/năng động). */
const STYLE_ACCESSORIES: GarmentSubType[] = ['bag', 'jewelry', 'watch']

/**
 * Phụ kiện: trước hết món theo thời tiết/bộ đồ (khăn, găng, kính, mũ, ô, thắt lưng), rồi một món điểm nhấn
 * hợp mức trang trọng của tính chất; tối đa 2 món, chỉ khi bộ vẫn qua luật cấm. `used` đếm số lần mỗi món đã
 * xuất hiện trong lượt gợi ý: món ít dùng được thử trước, để các bộ không cùng một chiếc kính hay túi.
 */
function withAccessories(slots: OutfitSlots, accessories: EngineGarment[], ctx: EngineContext, used?: Map<string, number>): OutfitSlots {
  const { temperatureC, condition } = ctx.weather
  const forWeather = (item: EngineGarment) =>
    (temperatureC <= 15 && isSubType(item, 'scarf', 'gloves'))
    || (condition === 'sunny' && temperatureC >= 25 && isSubType(item, 'sunglasses', 'hat'))
    || (condition === 'rainy' && isSubType(item, 'umbrella'))
    || (Boolean(slots.bottoms) && isSubType(slots.bottoms!, 'jeans', 'trousers') && isSubType(item, 'belt'))
  const [min, max] = VIBE_RULES[ctx.vibe].formality
  const forStyle = (item: EngineGarment) =>
    (isSubType(item, ...STYLE_ACCESSORIES) || (isSubType(item, 'backpack') && (ctx.vibe === 'everyday' || ctx.vibe === 'active')))
    && (ctx.vibe === 'traditional' || (attrs(item).formality >= min - 1 && attrs(item).formality <= max + 1))
  const order = used ? [...accessories].sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0)) : accessories
  let result = slots
  const tryAdd = (item: EngineGarment) => {
    if (result.accessories.length >= MAX_ACCESSORIES || result.accessories.some((picked) => attrs(picked).subType === attrs(item).subType)) return false
    const next = { ...result, accessories: [...result.accessories, item] }
    if (outfitViolation(next, ctx)) return false
    result = next
    return true
  }
  // Đồ theo thời tiết chừa một chỗ cho món điểm nhấn (trời nắng không lấy cả kính lẫn mũ mà bỏ túi).
  for (const item of order) if (result.accessories.length < MAX_ACCESSORIES - 1 && forWeather(item)) tryAdd(item)
  for (const item of order) if (forStyle(item) && tryAdd(item)) break
  for (const item of order) if (forWeather(item)) tryAdd(item)
  return result
}

/** Trộn thứ tự (Fisher–Yates) bằng nguồn ngẫu nhiên truyền vào. */
function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy
}

function closetGaps(garments: EngineGarment[]): ClosetGap[] {
  const has = (category: EngineGarment['category']) => garments.some((item) => item.category === category)
  const gaps: ClosetGap[] = []
  if (!has('tops') && !has('onepiece')) gaps.push({ slot: 'tops', message: 'Thêm áo hoặc đồ một mảnh để có gợi ý trọn bộ.' })
  if (!has('bottoms') && !has('onepiece')) gaps.push({ slot: 'bottoms', message: 'Thêm quần hoặc váy để có gợi ý trọn bộ.' })
  if (!has('shoes')) gaps.push({ slot: 'shoes', message: 'Thêm giày để hoàn thiện bộ đồ.' })
  return gaps
}

const asResult = ({ rank: _rank, ...outfit }: Evaluated): ScoredOutfit => ({ ...outfit, tier: outfit.tier ?? 'acceptable' })

/**
 * Chọn các bộ hiển thị theo thứ tự xếp hạng, ưu tiên đa dạng: mỗi áo/đồ một mảnh một lần, mỗi giày,
 * quần, áo khoác tối đa MAX_REPEAT_IN_SET lần. Thiếu bộ thì nới dần (bỏ giới hạn lặp, rồi cho trùng thân).
 */
function pickDiverse(ranked: Evaluated[], limit: number): Evaluated[] {
  const picked: Evaluated[] = []
  const tryPass = (allowRepeat: boolean, allowSameBody: boolean) => {
    for (const candidate of ranked) {
      if (picked.length >= limit) return
      if (picked.includes(candidate)) continue
      const body = (candidate.slots.onepiece ?? candidate.slots.tops)!.id
      if (!allowSameBody && picked.some((item) => (item.slots.onepiece ?? item.slots.tops)!.id === body)) continue
      if (!allowRepeat) {
        const tooMany = (['shoes', 'bottoms', 'outerwear'] as const).some((slot) => {
          const id = candidate.slots[slot]?.id
          return id !== undefined && picked.filter((item) => item.slots[slot]?.id === id).length >= MAX_REPEAT_IN_SET
        })
        if (tooMany) continue
      }
      picked.push(candidate)
    }
  }
  tryPass(false, false)
  tryPass(true, false)
  tryPass(true, true)
  return picked
}

/**
 * Gợi ý các bộ theo bộ luật hai tầng. Lọc từng món theo luật cấm đơn lẻ, giữ vài chục ứng viên mỗi ô,
 * ghép thân bộ (áo + quần, đồ một mảnh, đồ một mảnh + quần cùng bộ gốc), thử áo khoác, chọn giày và
 * phụ kiện tốt nhất, rồi xếp hạng. Dừng sớm khi quá thời gian cho phép.
 */
export function recommendOutfits(
  garments: EngineGarment[],
  context: EngineContext,
  limit: number,
  options: {
    timeBudgetMs?: number
    /** Mốc dừng (epoch ms) dùng chung khi một yêu cầu chạy bộ máy nhiều lần; có thì bỏ qua timeBudgetMs. */
    deadline?: number
    /** Id các bộ (id món chính nối bằng ':') người dùng đã bỏ qua trong phiên: không gợi ý lại. */
    excludeOutfitIds?: readonly string[]
    /** Nguồn ngẫu nhiên cho phần khám phá; không truyền thì xếp hạng xác định (dùng cho test). */
    random?: () => number
  } = {},
): { outfits: ScoredOutfit[]; gaps: ClosetGap[]; missingShoes: boolean } {
  const excluded = new Set(options.excludeOutfitIds ?? [])
  const deadline = options.deadline ?? Date.now() + (options.timeBudgetMs ?? TIME_BUDGET_MS)
  const outOfTime = () => Date.now() > deadline
  const filterCtx: EngineContext = { ...context, wardrobeHasShoes: true }

  const tops = topCandidates(garments, 'tops', filterCtx)
  const bottoms = topCandidates(garments, 'bottoms', filterCtx)
  const onepieces = topCandidates(garments, 'onepiece', filterCtx)
  const outers = context.avoidHeavyLayers ? [] : topCandidates(garments, 'outerwear', filterCtx)
  const shoes = topCandidates(garments, 'shoes', filterCtx)
  // Giày ngoài nhóm đầu: chỉ thử khi không đôi nào trong nhóm đầu hợp thân bộ, trước khi đành gợi ý thiếu giày.
  const spareShoes = garments.filter((item) => item.category === 'shoes' && !shoes.includes(item) && !itemViolation(item, filterCtx))
  // Có nguồn ngẫu nhiên thì trộn phụ kiện trước khi lấy nhóm đầu: phụ kiện thường ngang điểm nhau, không trộn
  // thì nhóm đầu luôn là vài món đầu tủ và mọi lượt cùng một chiếc kính.
  const accessoryPool = garments.filter((item) => item.category === 'accessories')
  const accessories = topCandidates(options.random ? shuffled(accessoryPool, options.random) : accessoryPool, 'accessories', filterCtx)
  // HC-04 chỉ bắt giày khi còn đôi dùng được; không còn thì gợi ý phần quần áo và nhắc thêm giày.
  const ctx: EngineContext = { ...context, wardrobeHasShoes: shoes.length > 0 }
  const shoelessCtx: EngineContext = { ...context, wardrobeHasShoes: false }

  // Thân bộ xếp theo điểm sơ bộ (tốt trước), để khi hết thời gian thì những bộ triển vọng nhất —
  // kể cả đồ một mảnh — đã được xét, thay vì chỉ vài chiếc áo đứng đầu danh sách.
  const score = new Map<string, number>()
  for (const item of [...tops, ...bottoms, ...onepieces]) score.set(item.id, prescore(item, ctx))
  const ranked: Array<{ base: OutfitSlots; rank: number }> = []
  const add = (base: OutfitSlots, items: EngineGarment[]) =>
    ranked.push({ base, rank: items.reduce((sum, item) => sum + (score.get(item.id) ?? 0), 0) / items.length })
  for (const top of tops) for (const bottom of bottoms) add({ tops: top, bottoms: bottom, accessories: [] }, [top, bottom])
  for (const onepiece of onepieces) {
    add({ onepiece, accessories: [] }, [onepiece])
    const layerable = isSubType(onepiece, ...LAYERABLE_ONEPIECES)
    for (const bottom of bottoms) {
      if ((onepiece.setId && bottom.setId === onepiece.setId) || (layerable && isSubType(onepiece, 'ao_dai'))) add({ onepiece, bottoms: bottom, accessories: [] }, [onepiece, bottom])
    }
    if (layerable && !isSubType(onepiece, 'ao_dai')) for (const top of tops) add({ onepiece, tops: top, accessories: [] }, [onepiece, top])
  }
  ranked.sort((a, b) => b.rank - a.rank)

  const candidates: Evaluated[] = []
  for (const { base } of ranked) {
    const body = (base.onepiece ?? base.tops)!
    const outerOptions: Array<EngineGarment | undefined> = [undefined]
    for (const outer of outers) {
      if (ctx.weather.temperatureC < 25 || (body.setId && outer.setId === body.setId) || ctx.vibe === 'smart' || ctx.vibe === 'elegant') outerOptions.push(outer)
    }
    for (const outerwear of outerOptions) {
      if (outerwear && outOfTime()) break
      const draft: OutfitSlots = outerwear ? { ...base, outerwear } : base
      // Giữ vài đôi giày tốt nhất cho mỗi thân bộ (không chỉ đôi đứng đầu), để khi chọn lô hiển thị
      // còn phương án đổi giày thay vì một đôi lặp lại ở mọi bộ.
      const withShoes: Evaluated[] = []
      for (const shoe of shoes) {
        const evaluated = evaluate({ ...draft, shoes: shoe }, ctx)
        if (evaluated && !excluded.has(evaluated.id)) withShoes.push(evaluated)
      }
      if (!withShoes.length) {
        for (const shoe of spareShoes) {
          if (outOfTime()) break
          const evaluated = evaluate({ ...draft, shoes: shoe }, ctx)
          if (evaluated && !excluded.has(evaluated.id)) withShoes.push(evaluated)
        }
      }
      withShoes.sort((a, b) => b.rank - a.rank)
      for (const option of withShoes.slice(0, SHOE_OPTIONS_PER_BODY)) {
        candidates.push(evaluate(withAccessories(option.slots, accessories, ctx), ctx) ?? option)
      }
      // Không đôi nào hợp bộ này (vd. trời mưa mà chỉ có giày da lộn): vẫn gợi ý phần quần áo.
      if (!withShoes.length) {
        const shoeless = evaluate(draft, shoelessCtx)
        if (shoeless && !excluded.has(shoeless.id)) candidates.push(evaluate(withAccessories(shoeless.slots, accessories, shoelessCtx), shoelessCtx) ?? shoeless)
      }
    }
    if (outOfTime()) break
  }

  // Khám phá có kiểm soát: bộ chưa từng có phản hồi được cộng một chút ngẫu nhiên khi xếp hạng.
  const explore = new Map<Evaluated, number>()
  for (const candidate of candidates) explore.set(candidate, options.random ? options.random() * EXPLORE_MAX * novelty(candidate.slots, ctx) : 0)
  const byRank = [...candidates].sort((a, b) => (b.rank + explore.get(b)!) - (a.rank + explore.get(a)!))
  const good = byRank.filter((item) => item.score >= 70)
  const acceptable = good.length < MIN_GOOD_OUTFITS ? byRank.filter((item) => item.score >= 55 && item.score < 70) : []
  // Chọn lại phụ kiện theo thứ tự hiển thị, đếm món đã dùng để các bộ trong lượt không lặp cùng phụ kiện.
  const used = new Map<string, number>()
  const outfits = pickDiverse([...good, ...acceptable], limit).map((picked) => {
    const outfitCtx = picked.slots.shoes ? ctx : shoelessCtx
    const redone = evaluate(withAccessories({ ...picked.slots, accessories: [] }, accessories, outfitCtx, used), outfitCtx) ?? picked
    for (const item of redone.slots.accessories) used.set(item.id, (used.get(item.id) ?? 0) + 1)
    return asResult(redone)
  })
  return {
    outfits,
    gaps: closetGaps(garments),
    missingShoes: shoes.length === 0 || (outfits.length > 0 && outfits.every((item) => !item.slots.shoes)),
  }
}

/** Đổi riêng một ô, giữ nguyên các món còn lại (kể cả phụ kiện); trả bộ hợp lệ điểm cao nhất hoặc null. */
export function swapOutfitSlot(garments: EngineGarment[], current: OutfitSlots, slot: SlotName, context: EngineContext): ScoredOutfit | null {
  const ctx: EngineContext = { ...context, wardrobeHasShoes: garments.some((item) => item.category === 'shoes') }
  const currentId = current[slot]?.id
  const deadline = Date.now() + TIME_BUDGET_MS
  let best: Evaluated | null = null
  for (const item of garments) {
    if (best && Date.now() > deadline) break
    if (item.category !== slot || item.id === currentId || itemViolation(item, ctx)) continue
    const options: OutfitSlots[] = [{ ...current, [slot]: item }]
    // Đồ một mảnh mới không cùng bộ gốc với quần đang mặc kèm: thử bỏ quần (và áo trong).
    if (slot === 'onepiece' && (current.bottoms || current.tops)) options.push({ ...current, onepiece: item, bottoms: undefined, tops: undefined })
    for (const option of options) {
      const evaluated = evaluate(option, ctx)
      if (evaluated && (!best || evaluated.rank > best.rank)) best = evaluated
    }
  }
  return best ? asResult(best) : null
}
