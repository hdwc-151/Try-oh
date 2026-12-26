import { Router } from 'express'
import type { GarmentNameLanguage, GarmentRecord, GarmentResponse } from '../garments/garment.js'
import type { GarmentRepository } from '../garments/garment-repository.js'
import { nameLanguage, toResponse } from '../garments/router.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { GarmentAttributeAnalyzer } from '../garments/attribute-analyzer.js'
import type { PlanService } from '../plans/plan-service.js'
import type { PublicUser } from '../auth/auth-store.js'
import { computeAffinity, feedbackKeepSince, MAX_FEEDBACK_EVENTS } from '../user-data/outfit-feedback.js'
import { utcDate } from '../user-data/saved-look.js'
import type { UserDataRepository } from '../user-data/user-data-repository.js'
import { backfillPalettes } from '../garments/garment-enrichment.js'
import type { LocalAttributeModel } from '../garments/local-attribute-model.js'
import { createTokenBucketRateLimit } from '../http/rate-limit.js'
import { UserQueue } from '../social/user-queue.js'
import { recommendOutfits, swapOutfitSlot, TIME_BUDGET_MS } from './engine.js'
import { SAMPLE_GARMENT_RECORDS, sampleGarmentResponse } from './sample-wardrobe.js'
import {
  DEFAULT_STYLE_PROFILE,
  isVibe,
  WEATHER_CONDITIONS,
  type EngineContext,
  type EngineGarment,
  type OutfitSlots,
  type ScoredOutfit,
  type SlotName,
  type WeatherInput,
} from './types.js'

const SLOTS: readonly SlotName[] = ['tops', 'bottoms', 'onepiece', 'outerwear', 'shoes']
const DEFAULT_LIMIT = 5
const MAX_LIMIT = 6
/**
 * Món mặc trong ngần này ngày gần nhất bị hạ hạng để gợi ý luân phiên. 3 ngày thì mô phỏng mặc bộ đầu
 * mỗi ngày quay vòng 4 bộ trong 2 tuần; 7 ngày lên 8 bộ.
 */
const RECENT_WORN_DAYS = 7
const MAX_SWAP_IDS = 12
/** Bộ người dùng đã bỏ qua trong phiên gửi lên để không gợi ý lại. */
const MAX_EXCLUDED_OUTFITS = 30
/** Lô sau khi bỏ các bộ đã xem ít hơn ngần này bộ thì nối thêm bộ từ đầu, để "Bộ khác" luôn đi tiếp được. */
const MIN_CYCLE_BATCH = 2
const MAX_OUTFIT_ID_LENGTH = 300
/** Thời gian tối đa tính bù màu chủ đạo cho đồ cũ trong một lượt gợi ý; phần còn lại để lượt sau. */
const PALETTE_BACKFILL_MS = 1_500
/** Tính chung gợi ý và đổi món của một người. */
const REQUESTS_PER_MINUTE = 20
const REQUEST_BURST = 30
const MAX_WAITING_RUNS = 3
/** Phần thời gian của lượt đầu khi có bộ cần bỏ qua; phần còn lại dành cho lượt nối thêm bộ từ đầu. */
const FIRST_RUN_SHARE = 0.6

type OutfitResponse = Omit<ScoredOutfit, 'slots'> & {
  slots: Partial<Record<SlotName, GarmentResponse>> & { accessories: GarmentResponse[] }
}

type ParsedRequest = {
  vibe: EngineContext['vibe']
  weather: WeatherInput
  sample: boolean
  avoidHeavyLayers: boolean
  preferLight: boolean
  excludeOutfitIds: string[]
}

const finiteIn = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max

function parseRequest(body: unknown): ParsedRequest | string {
  const value = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  if (!isVibe(value.vibe)) return 'Tính chất không hợp lệ.'
  const weather = value.weather && typeof value.weather === 'object' ? value.weather as Record<string, unknown> : {}
  if (!finiteIn(weather.temperatureC, -40, 60)) return 'Nhiệt độ không hợp lệ.'
  if (typeof weather.condition !== 'string' || !(WEATHER_CONDITIONS as readonly string[]).includes(weather.condition)) return 'Tình trạng thời tiết không hợp lệ.'
  return {
    vibe: value.vibe,
    weather: {
      temperatureC: weather.temperatureC as number,
      condition: weather.condition as WeatherInput['condition'],
      ...(finiteIn(weather.humidity, 0, 100) ? { humidity: weather.humidity as number } : {}),
      ...(finiteIn(weather.windKph, 0, 300) ? { windKph: weather.windKph as number } : {}),
    },
    sample: value.sample === true,
    avoidHeavyLayers: value.avoidHeavyLayers === true,
    preferLight: value.preferLight === true,
    excludeOutfitIds: Array.isArray(value.excludeOutfitIds)
      ? [...new Set(value.excludeOutfitIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= MAX_OUTFIT_ID_LENGTH))].slice(0, MAX_EXCLUDED_OUTFITS)
      : [],
  }
}

const toEngineGarment = (record: GarmentRecord): EngineGarment => ({
  id: record.id,
  name: record.name,
  category: record.category,
  attributes: record.attributes ?? null,
  setId: record.attributes?.setId ?? null,
})

/**
 * Gợi ý phối đồ theo bộ luật trên máy chủ. Client chỉ gửi tính chất và thời tiết (không gửi vị trí);
 * máy chủ tự đọc tủ đồ, hồ sơ gu, điểm gu học từ hành vi và các món vừa mặc.
 */
/** Chờ lượt chấm thuộc tính đầu tiên tối đa chừng này; quá thì gợi ý luôn, phần còn lại chạy nền. */
const ANALYSIS_WAIT_MS = 8_000

export type RecommendationRouterOptions = {
  /** Chấm thuộc tính AI cho đồ còn thiếu, chỉ khi người dùng xin gợi ý (không chạy khi mở tủ đồ). */
  analyzer?: GarmentAttributeAnalyzer
  /** Giới hạn số món được chấm theo gói (N món mới nhất = số món tủ đồ của gói). */
  plans?: PlanService
  /** Model trên máy chủ điền thuộc tính còn thiếu, chạy nền (không chặn gợi ý). */
  localAttributes?: LocalAttributeModel
}

export function createRecommendationRouter(
  garments: GarmentRepository,
  userData: UserDataRepository,
  images: ImageStorage,
  options: RecommendationRouterOptions = {},
): Router {
  const router = Router()
  router.use(createTokenBucketRateLimit({
    requestsPerMinute: REQUESTS_PER_MINUTE,
    burst: REQUEST_BURST,
    key: (request) => `recommendations:${request.authUser.id}`,
    message: 'Bạn đang gửi quá nhiều yêu cầu. Vui lòng thử lại sau.',
  }))
  // Bộ máy chạy đồng bộ trên luồng chính: mỗi người một lượt một lúc để không chiếm hết máy chủ.
  const runs = new UserQueue(MAX_WAITING_RUNS)

  const analyzeIfNeeded = async (user: PublicUser) => {
    if (!options.analyzer) return
    try {
      const withinRecent = options.plans ? (await options.plans.status(user)).entitlements.wardrobeItems : undefined
      let timer: NodeJS.Timeout | undefined
      const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, ANALYSIS_WAIT_MS) })
      await Promise.race([options.analyzer.schedule(user.id, withinRecent), timeout])
      clearTimeout(timer)
    } catch {
      // Không chấm được: gợi ý vẫn chạy bằng thuộc tính mặc định theo loại.
    }
  }

  const loadContext = async (userId: string, request: ParsedRequest, analysisAllowed: boolean) => {
    const records = request.sample ? SAMPLE_GARMENT_RECORDS : await garments.list(userId)
    // Màu chủ đạo (k-means trên ảnh, không AI) cho đồ cũ chưa có; chạy cả khi chưa cho phép phân tích.
    if (!request.sample) {
      await backfillPalettes(records, images, garments, { budgetMs: PALETTE_BACKFILL_MS }).catch(() => 0)
      options.localAttributes?.enqueue(userId, records)
    }
    const [profile, events, worn] = request.sample
      ? [null, [], []]
      : await Promise.all([
          userData.getStyleProfile(userId),
          // Chưa cho phép phân tích tủ đồ thì không dùng gu học từ hành vi.
          analysisAllowed ? userData.listFeedbackSince(userId, feedbackKeepSince(), MAX_FEEDBACK_EVENTS) : [],
          userData.listWornLog(userId, utcDate(-RECENT_WORN_DAYS)),
        ])
    const ctx: EngineContext = {
      vibe: request.vibe,
      weather: request.weather,
      profile: profile ?? DEFAULT_STYLE_PROFILE,
      affinity: events.length ? computeAffinity(events) : null,
      recentWornIds: [...new Set(worn.flatMap((day) => day.garmentIds))],
      wardrobeHasShoes: records.some((record) => record.category === 'shoes'),
      avoidHeavyLayers: request.avoidHeavyLayers,
      preferLight: request.preferLight,
    }
    const byId = new Map(records.map((record) => [record.id, record]))
    return { ctx, garments: records.map(toEngineGarment), byId }
  }

  const respond = (outfit: ScoredOutfit, byId: Map<string, GarmentRecord>, language: GarmentNameLanguage | undefined, sample: boolean): OutfitResponse => {
    const show = (item: EngineGarment) => sample
      ? sampleGarmentResponse(byId.get(item.id)!, language)
      : toResponse(byId.get(item.id)!, images, language)
    const slots: OutfitResponse['slots'] = { accessories: outfit.slots.accessories.map(show) }
    for (const slot of SLOTS) {
      const item = outfit.slots[slot]
      if (item) slots[slot] = show(item)
    }
    return { ...outfit, slots }
  }

  router.post('/', async (request, response, next) => {
    try {
      const parsed = parseRequest(request.body)
      if (typeof parsed === 'string') {
        response.status(400).json({ message: parsed })
        return
      }
      const rawLimit = (request.body as { limit?: unknown }).limit
      if (rawLimit !== undefined && (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_LIMIT)) {
        response.status(400).json({ message: `Số bộ gợi ý phải từ 1 đến ${MAX_LIMIT}.` })
        return
      }
      // null = chưa hỏi: gợi ý vẫn chạy (không AI, không học gu), client hỏi người dùng.
      const analysisConsent = parsed.sample ? null : await userData.getWardrobeAnalysisConsent(request.authUser.id)
      if (analysisConsent === true) await analyzeIfNeeded(request.authUser)
      const limit = (rawLimit as number | undefined) ?? DEFAULT_LIMIT
      // Bộ mẫu luôn ra cùng kết quả; tủ thật thỉnh thoảng thử bộ chưa có phản hồi.
      const random = parsed.sample ? undefined : Math.random
      const { result, byId } = await runs.run(request.authUser.id, async () => {
        const { ctx, garments: wardrobe, byId } = await loadContext(request.authUser.id, parsed, analysisConsent === true)
        const startedAt = Date.now()
        const deadline = startedAt + TIME_BUDGET_MS
        const firstDeadline = parsed.excludeOutfitIds.length ? startedAt + TIME_BUDGET_MS * FIRST_RUN_SHARE : deadline
        const result = recommendOutfits(wardrobe, ctx, limit, { excludeOutfitIds: parsed.excludeOutfitIds, random, deadline: firstDeadline })
        if (!parsed.excludeOutfitIds.length || result.outfits.length >= Math.min(MIN_CYCLE_BATCH, limit)) return { result, byId }
        // Tủ nhỏ đã lướt (gần) hết mọi bộ: lô còn lại quá ít để "Bộ khác" đi tiếp thì nối thêm các bộ từ đầu,
        // bộ chưa xem đứng trước, thay vì trả một bộ duy nhất (nút "Bộ khác" bị khoá) hoặc báo không có gợi ý.
        const restart = recommendOutfits(wardrobe, ctx, limit, { random, deadline })
        const unseen = new Set(result.outfits.map((outfit) => outfit.id))
        return {
          byId,
          result: {
            outfits: [...result.outfits, ...restart.outfits.filter((outfit) => !unseen.has(outfit.id))].slice(0, limit),
            gaps: restart.gaps,
            // Thiếu giày khi tủ không có giày dùng được, hoặc mọi bộ trả về đều không có giày.
            missingShoes: result.outfits.length ? result.missingShoes && restart.missingShoes : restart.missingShoes,
          },
        }
      })
      if (!parsed.sample) {
        // Đo tỉ lệ chọn bộ gợi ý; chỉ lưu id bộ khi đã cho phép phân tích tủ đồ. Lỗi ghi không ảnh hưởng gợi ý.
        void (async () => userData.addRecommendationImpression(request.authUser.id, {
          vibe: parsed.vibe,
          shown: result.outfits.length,
          outfitIds: analysisConsent === true ? result.outfits.map((outfit) => outfit.id) : null,
          excluded: parsed.excludeOutfitIds.length,
        }, feedbackKeepSince()))().catch((error: unknown) => {
          console.warn(`[recommendations] Could not log impression: ${error instanceof Error ? error.message : 'unknown'}`)
        })
      }
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({
        outfits: result.outfits.map((outfit) => respond(outfit, byId, nameLanguage(request), parsed.sample)),
        gaps: result.gaps,
        missingShoes: result.missingShoes,
        ...(parsed.sample ? {} : { analysisConsent }),
      })
    } catch (error) {
      next(error)
    }
  })

  router.post('/swap', async (request, response, next) => {
    try {
      const parsed = parseRequest(request.body)
      if (typeof parsed === 'string') {
        response.status(400).json({ message: parsed })
        return
      }
      const body = request.body as { slot?: unknown; garmentIds?: unknown }
      if (typeof body.slot !== 'string' || !(SLOTS as readonly string[]).includes(body.slot)) {
        response.status(400).json({ message: 'Ô cần đổi không hợp lệ.' })
        return
      }
      const ids = Array.isArray(body.garmentIds) ? body.garmentIds.filter((id): id is string => typeof id === 'string').slice(0, MAX_SWAP_IDS) : []
      const analysisAllowed = !parsed.sample && await userData.getWardrobeAnalysisConsent(request.authUser.id) === true
      const { swapped, byId } = await runs.run(request.authUser.id, async () => {
        const { ctx, garments: wardrobe, byId } = await loadContext(request.authUser.id, parsed, analysisAllowed)
        // Chỉ dựng bộ hiện tại từ món của chính người dùng; id lạ bị bỏ qua.
        const current: OutfitSlots = { accessories: [] }
        for (const id of ids) {
          const record = byId.get(id)
          if (!record) continue
          const item = toEngineGarment(record)
          if (item.category === 'accessories') current.accessories.push(item)
          else current[item.category] = item
        }
        return { swapped: swapOutfitSlot(wardrobe, current, body.slot as SlotName, ctx), byId }
      })
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({ outfit: swapped ? respond(swapped, byId, nameLanguage(request), parsed.sample) : null })
    } catch (error) {
      next(error)
    }
  })

  return router
}
