import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import sharp from 'sharp'
import {
  GARMENT_CATEGORIES, namesMatching, parseGarmentNameLanguage, parseGarmentNames,
  type GarmentCategory, type GarmentNameLanguage, type GarmentRecord, type GarmentResponse,
} from './garment.js'
import type { GarmentRepository } from './garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { isReusableWebp } from '../storage/optimize-image.js'
import { GarmentExtractorService, isDefaultGarmentName, MAX_DETECTED_TARGETS, parseNameLanguage, type ExtractedGarment } from './garment-extractor.js'
import type { SocialService } from '../social/social-service.js'
import { runtimeConfig } from '../config/runtime-config.js'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import { createFixedWindowRateLimit, MemoryRateLimitStore, type RateLimitStore } from '../http/rate-limit.js'
import { requireUploadAccount } from '../http/upload-account.js'
import type { PlanService } from '../plans/plan-service.js'
import { matchGarments } from '../closet-search/match.js'
import { pageMetadata, parseClosetQuery, parsePagination } from '../http/pagination.js'
import type { CreditService } from '../credits/credit-service.js'
import type { CreditReservation } from '../credits/types.js'
import { AuthError } from '../auth/auth-service.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from '../storage/storage-cleanup.js'
import { dominantPalette, GarmentColorCache } from './garment-colors.js'
import { differenceHash, hammingDistance, ImageFingerprintCache } from './image-fingerprint.js'
import { withPalette } from './garment-enrichment.js'
import type { LocalAttributeModel } from './local-attribute-model.js'
import { attributesAfterCategoryChange, sanitizeGarmentAttributes } from './garment-attributes.js'
import { GarmentAttributeAnalyzer } from './attribute-analyzer.js'
import { ExtractJobRegistry } from './extract-jobs.js'

const upload = createImageUpload(4)
const MAX_GARMENTS_PER_USER = 20
/** Số món tách mỗi ảnh khi máy chủ chạy không có dịch vụ gói (dev/test). */
const DEFAULT_EXTRACT_ITEMS_PER_PHOTO = 5
/** Giới hạn một lần xoá nhiều món, để một yêu cầu không giữ kết nối CSDL quá lâu. */
const MAX_BULK_DELETE = 200
/** Lệch tối đa 5/64 bit vân ảnh vẫn coi là cùng một ảnh (nén lại, thu nhỏ, đổi định dạng). */
const DUPLICATE_MAX_DISTANCE = 5

const uploadFields = upload.fields([
  { name: 'frontOriginal', maxCount: 1 },
  { name: 'frontProcessed', maxCount: 1 },
  { name: 'backOriginal', maxCount: 1 },
  { name: 'backProcessed', maxCount: 1 },
])

/** Khoá ảnh trong kho của một món vừa tách; null khi ảnh không nằm trong kho. */
const extractedImageKey = (item: ExtractedGarment): string | null => item.studioImageUrl.startsWith('/uploads/')
  ? decodeURIComponent(item.studioImageUrl.slice('/uploads/'.length))
  : null

/** Trường `attributes` (JSON) client gửi kèm khi tạo món từ kết quả AI; rác thì bỏ qua. */
const parseAttributesField = (raw: unknown, category: GarmentCategory) => {
  if (typeof raw !== 'string' || !raw || raw.length > 4_000) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return sanitizeGarmentAttributes(parsed, category, 'vision', typeof parsed.setId === 'string' ? parsed.setId.slice(0, 64) : null)
  } catch {
    return null
  }
}

/**
 * `language`: ngôn ngữ giao diện của người gọi (header X-App-Language). Món có cặp tên do AI đặt thì
 * trả tên đúng ngôn ngữ đó; món người dùng tự đặt tên (hoặc thiếu header) trả tên đã lưu.
 */
export const toResponse = (record: GarmentRecord, images: ImageStorage, language?: GarmentNameLanguage): GarmentResponse => ({
  id: record.id,
  name: (language && record.names?.[language]) || record.name,
  category: record.category,
  frontOriginalUrl: images.publicUrl(record.frontOriginalKey),
  frontProcessedUrl: images.publicUrl(record.frontProcessedKey),
  backOriginalUrl: record.backOriginalKey ? images.publicUrl(record.backOriginalKey) : null,
  backProcessedUrl: record.backProcessedKey ? images.publicUrl(record.backProcessedKey) : null,
  createdAt: record.createdAt,
  attributes: record.attributes ?? null,
  names: record.names ?? null,
})

/** Ngôn ngữ giao diện của người gọi, để trả tên món đúng ngôn ngữ. */
export const nameLanguage = (request: { get(name: string): string | undefined }) =>
  parseGarmentNameLanguage(request.get('X-App-Language'))

type GarmentFiles = Partial<Record<string, Express.Multer.File[]>>

export function createGarmentRouter(
  repository: GarmentRepository,
  images: ImageStorage,
  extractor?: GarmentExtractorService,
  social?: SocialService,
  plans?: PlanService,
  rateLimits: RateLimitStore = new MemoryRateLimitStore(),
  credits?: CreditService,
  cleanup: StorageCleanup = new ImmediateStorageCleanup(images),
  analyzer?: GarmentAttributeAnalyzer,
  localAttributes?: LocalAttributeModel,
) {
  const router = Router()
  const attributeAnalyzer = analyzer ?? new GarmentAttributeAnalyzer(repository, images, () => extractor ?? new GarmentExtractorService(images, {
    isMock: process.env.IMAGE_PROVIDER === 'mock',
    openrouterApiKey: process.env.OPENROUTER_API_KEY,
    visionModel: process.env.OPENROUTER_VISION_MODEL,
    taggingModel: process.env.OPENROUTER_TAGGING_MODEL,
      taggingReasoning: process.env.OPENROUTER_TAGGING_REASONING,
    vilaoApiKey: process.env.VILAO_API_KEY,
    vilaoTaggingModel: process.env.VILAO_TAGGING_MODEL,
    vilaoVisionModel: process.env.VILAO_VISION_MODEL,
    vilaoSingleItemImageModel: process.env.VILAO_SINGLE_ITEM_IMAGE_MODEL,
    vilaoOutfitItemImageModel: process.env.VILAO_OUTFIT_ITEM_IMAGE_MODEL,
  }), undefined, rateLimits)
  const colorCache = new GarmentColorCache(images)
  const fingerprints = new ImageFingerprintCache(images)
  const extractJobs = new ExtractJobRegistry<object>()
  const singleUpload = upload.single('file')
  const aiRateLimit = createFixedWindowRateLimit({
    max: runtimeConfig.aiRequestsPerWindow,
    windowMs: runtimeConfig.aiRequestWindowMs,
    namespace: 'ai.extract.user',
    store: rateLimits,
    key: (request) => request.authUser.id,
  })
  // Phân tích lại thuộc tính đồ cũ: miễn phí cho người dùng (chỉ đọc ảnh, không tạo ảnh), giới hạn riêng.
  const tagRateLimit = createFixedWindowRateLimit({
    max: 6,
    windowMs: 60 * 60 * 1000,
    namespace: 'ai.tag.user',
    store: rateLimits,
    key: (request) => request.authUser.id,
  })
  // Báo trùng chạy mỗi lần chọn ảnh: chỉ đọc ảnh thu nhỏ có sẵn, giới hạn rộng hơn lượt tách đồ.
  const duplicateRateLimit = createFixedWindowRateLimit({
    max: 120,
    windowMs: 60 * 60 * 1000,
    namespace: 'garments.duplicate.user',
    store: rateLimits,
    key: (request) => request.authUser.id,
  })
  const wardrobeLimit = async (user: Express.Request['authUser']) =>
    plans ? (await plans.status(user)).entitlements.wardrobeItems : MAX_GARMENTS_PER_USER

  router.get('/', async (request, response, next) => {
    try {
      const page = parsePagination(request.query)
      const query = parseClosetQuery(request.query.q)
      const userId = request.authUser.id
      if (query) {
        const category = request.query.category
        if (category !== undefined && !GARMENT_CATEGORIES.some(value => value === category)) {
          throw new AuthError(400, 'Nhóm trang phục không hợp lệ.')
        }
        const garments = await repository.list(userId)
        const matches = matchGarments(category ? garments.filter(item => item.category === category) : garments, query)
        const items = page ? matches.slice(page.offset, page.offset + page.limit) : matches
        response.setHeader('Cache-Control', 'private, no-store')
        response.json({ items: items.map(item => toResponse(item, images, nameLanguage(request))), ...pageMetadata(page?.offset ?? 0, items.length, matches.length) })
        return
      }
      const items = await repository.list(userId, page)
      const total = page ? await repository.count(userId) : items.length
      response.json({ items: items.map((item) => toResponse(item, images, nameLanguage(request))), ...pageMetadata(page?.offset ?? 0, items.length, total) })
    } catch (error) {
      next(error)
    }
  })

  // Màu chủ đạo từng món (cho thống kê tủ đồ). Tính trên ảnh đã tách nền, có cache theo khoá ảnh.
  router.get('/colors', async (request, response, next) => {
    try {
      const items = await repository.list(request.authUser.id, { limit: 300, offset: 0 })
      const colors = await colorCache.colorsOf(items.map(item => item.frontProcessedKey || item.frontOriginalKey))
      response.json({ items: items.map((item, index) => ({ id: item.id, ...(colors[index] ?? { hex: null, name: null }) })) })
    } catch (error) {
      next(error)
    }
  })

  // Ảnh sắp thêm có giống ảnh gốc của món nào đã có trong tủ không (so 300 món gần nhất).
  router.post('/duplicate-check', duplicateRateLimit, singleUpload, async (request, response, next) => {
    try {
      if (!request.file) throw new AuthError(400, 'Thiếu ảnh cần kiểm tra.')
      await validateImageContent(request.file)
      let target: bigint
      try {
        target = await differenceHash(request.file.buffer)
      } catch {
        throw new AuthError(400, 'Ảnh không hợp lệ.')
      }
      const items = await repository.list(request.authUser.id, { limit: 300, offset: 0 })
      const hashes = await fingerprints.fingerprintsOf(items.map(item => item.frontOriginalKey))
      const language = nameLanguage(request)
      const matches = items
        .map((item, index) => ({ item, distance: hashes[index] === null ? Infinity : hammingDistance(target, hashes[index]!) }))
        .filter(entry => entry.distance <= DUPLICATE_MAX_DISTANCE)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 3)
        .map(({ item }) => ({ id: item.id, name: (language && item.names?.[language]) || item.name }))
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({ matches })
    } catch (error) {
      next(error)
    }
  })

  // Trạng thái lượt tách chạy nền; 404 khi lượt lạ, của người khác hoặc đã hết hạn (máy chủ khởi động lại).
  router.get('/ai-extract/jobs/:jobId', (request, response) => {
    const job = extractJobs.get(request.authUser.id, String(request.params.jobId))
    response.setHeader('Cache-Control', 'private, no-store')
    if (!job) {
      response.status(404).json({ message: 'Lượt tách đồ đã hết hạn. Vui lòng tách lại.' })
      return
    }
    response.json(job)
  })

  router.post('/ai-extract', requireUploadAccount, aiRateLimit, singleUpload, async (request, response, next) => {
    /** Lượt đã giữ credit nhưng chưa giao cho runExtraction. */
    let unclaimed: CreditReservation | null = null
    try {
      const planStatus = plans ? await plans.status(request.authUser) : null
      const maxItems = planStatus?.entitlements.wardrobeItems ?? MAX_GARMENTS_PER_USER
      // mode=single: luồng "Thêm món đồ" theo loại, chỉ tách 1 món và chỉ giữ chỗ 1 lượt.
      const single = request.body.mode === 'single'
      // Tách cả bộ: hạn mức theo gói (Free không có), người dùng chọn 1..hạn mức.
      const planExtractLimit = Math.min(
        MAX_DETECTED_TARGETS,
        planStatus?.entitlements.extractItemsPerPhoto ?? DEFAULT_EXTRACT_ITEMS_PER_PHOTO,
      )
      if (!single && planExtractLimit <= 0) {
        response.status(403).json({ message: 'Gói hiện tại chưa hỗ trợ tách nhiều món từ một ảnh. Hãy dùng “Thêm một món” hoặc nâng lên gói Plus.' })
        return
      }
      const requestedCount = typeof request.body.maxItems === 'string' ? Number(request.body.maxItems) : NaN
      const extractCount = Number.isInteger(requestedCount) && requestedCount >= 1
        ? Math.min(requestedCount, planExtractLimit)
        : planExtractLimit
      const existingCount = await repository.count(request.authUser.id)
      const remainingSlots = Math.max(0, maxItems - existingCount)
      if (remainingSlots === 0) {
        response.status(409).json({ message: `Gói hiện tại lưu tối đa ${maxItems} món trong tủ đồ.` })
        return
      }
      // Validate and decode the upload before touching credits, so a missing or
      // malformed file can never leave reserved credits behind.
      const file = request.file
      if (!file) {
        response.status(400).json({ message: 'Vui lòng tải lên một ảnh để tách nền và tái tạo bằng FLUX.' })
        return
      }
      await validateImageContent(file)
      const optimizedInput = await isReusableWebp(file.buffer, { maxEdge: 1_536, maxBytes: 1_500_000 })
        ? file.buffer
        : await sharp(file.buffer, { limitInputPixels: 24_000_000 })
          .rotate()
          .resize({ width: 1_536, height: 1_536, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 88, effort: 3 })
          .toBuffer()

      let maxGeneratedItems = Math.min(remainingSlots, single ? 1 : extractCount)
      let reservation: CreditReservation | null = null
      if (credits) {
        const status = await credits.status(request.authUser)
        if (!status.unlimited) maxGeneratedItems = Math.min(maxGeneratedItems, status.remaining ?? 0)
        if (maxGeneratedItems <= 0) {
          throw new AuthError(402, 'Bạn đã dùng hết lượt tạo ảnh. Hãy đăng ký gói phù hợp để tiếp tục.')
        }
        // tryConsume is atomic: if the balance dropped since status(), this throws 402
        // and nothing is reserved.
        reservation = await credits.reserveExtraction(request.authUser, maxGeneratedItems)
        unclaimed = reservation
      }

      const defaultCategory = (GARMENT_CATEGORIES.includes(request.body.category)
        ? request.body.category
        : 'tops') as GarmentCategory

      const hasManualOptions =
        request.body.extractOutfit !== undefined || request.body.extractAccessories !== undefined
      const extractOptions = single
        ? { single: true }
        : hasManualOptions
        ? {
            extractOutfit: request.body.extractOutfit === 'true' || request.body.extractOutfit === true,
            extractAccessories: request.body.extractAccessories === 'true' || request.body.extractAccessories === true,
          }
        : undefined

      console.info(`[AI Extract] Started category=${defaultCategory} mode=${single ? 'single' : hasManualOptions ? 'manual' : 'auto'}`)

      const activeExtractor = extractor ?? new GarmentExtractorService(images, {
        isMock: process.env.IMAGE_PROVIDER === 'mock',
        openrouterApiKey: process.env.OPENROUTER_API_KEY,
        fluxModel: process.env.OPENROUTER_IMAGE_MODEL,
        visionModel: process.env.OPENROUTER_VISION_MODEL,
      })

      const user = request.authUser
      const language = nameLanguage(request)
      const persist = request.body.persist === 'true' || request.body.persist === true
      const background = request.body.background === 'true' || request.body.background === true
      // Chạy AI và hoàn lượt: hàm này tự đóng lượt giữ credit cả khi lỗi, nên dùng được cả khi chạy nền
      // (request đã trả về trước khi AI xong).
      const runExtraction = async () => {
        let usedCredits = 0
        /** Ảnh đã lưu vào kho mà chưa món nào trong tủ dùng. */
        const unownedKeys = new Set<string>()
        const track = (items: ExtractedGarment[]) => {
          for (const item of items) {
            const key = extractedImageKey(item)
            if (key) unownedKeys.add(key)
          }
        }
        try {
          // Món không vẽ được ảnh sản phẩm bị bỏ (không lưu ảnh cắt thô) và không tính lượt.
          const { items, failed } = await activeExtractor.extractWithReport(
            optimizedInput,
            'image/webp',
            defaultCategory,
            // Tên món theo ngôn ngữ giao diện người dùng đang dùng (bản app cũ không gửi: tiếng Việt).
            { ...extractOptions, maxItems: maxGeneratedItems, language: parseNameLanguage(request.body.language), onAbandoned: track },
          )

          track(items)

          console.info(`[AI Extract] Completed items=${items.length} failed=${failed.length}`)
          if (persist) {
            const garments: GarmentResponse[] = []
            // L21: món AI chỉ được tên mặc định theo loại ("Áo trong") thì đánh số "Áo trong 2", "Áo trong 3"… để dễ phân biệt.
            const usedNames = new Set((await repository.list(user.id)).map(garment => garment.name))
            const numbered = (name: string, names: ReturnType<typeof parseGarmentNames>, category: typeof items[number]['category']) => {
              if (!isDefaultGarmentName(category, name) || !usedNames.has(name)) { usedNames.add(name); return { name, names } }
              let index = 2
              while (usedNames.has(`${name} ${index}`)) index += 1
              usedNames.add(`${name} ${index}`)
              return { name: `${name} ${index}`, names: names ? Object.fromEntries(Object.entries(names).map(([nameLang, value]) => [nameLang, `${value} ${index}`])) as typeof names : names }
            }
            for (const item of items) {
              const key = extractedImageKey(item)
              if (!key) continue
              const label = numbered(item.name.slice(0, 80) || 'Món đồ mới', parseGarmentNames(item.names), item.category)
              const record: GarmentRecord = {
                id: randomUUID(),
                userId: user.id,
                name: label.name,
                names: label.names,
                category: item.category,
                frontOriginalKey: key,
                frontProcessedKey: key,
                backOriginalKey: null,
                backProcessedKey: null,
                createdAt: new Date().toISOString(),
                attributes: item.attributes,
              }
              const created = await repository.createIfBelowLimit(record, maxItems)
              unownedKeys.delete(key)
              if (!created) {
                await discardImages(cleanup, [key], 'wardrobe_limit_reached')
                continue
              }
              garments.push(toResponse(created, images, language))
            }
            usedCredits = items.length
            return { items, garments, failed }
          }
          // Client chưa lưu món: ảnh là ảnh tạm có hạn, job dọn kho tự xoá khi hết hạn.
          for (const key of unownedKeys) await social?.trackTemporaryImage(user.id, key)
          // Máy chủ đang tắt thì client không còn lấy được kết quả chạy nền: không tính lượt.
          usedCredits = background && credits?.draining ? 0 : items.length
          return { items, failed }
        } catch (error) {
          // Client không nhận được kết quả (vd. tài khoản vừa bị xoá) nên các ảnh này không ai dùng nữa.
          await discardImages(cleanup, unownedKeys, 'extraction_failed')
          console.warn('[AI Extract] Failed safely')
          throw error
        } finally {
          if (credits && reservation) await credits.finishExtraction(user, reservation, usedCredits)
        }
      }
      unclaimed = null

      // background: trả mã lượt ngay (202), AI chạy tiếp ở máy chủ. Client lưu mã lượt nên đóng cửa sổ hay
      // tải lại trang vẫn lấy được kết quả qua GET /ai-extract/jobs/:id.
      if (background) {
        const jobId = extractJobs.start(user.id, runExtraction)
        response.status(202).json({ jobId })
        return
      }
      response.json(await runExtraction())
    } catch (error) {
      if (credits && unclaimed) await credits.finishExtraction(request.authUser, unclaimed, 0)
      console.warn('[AI Extract] Failed safely')
      next(error)
    }
  })

  /**
   * Bổ sung thuộc tính AI cho đồ chưa có: mỗi lần một nhóm, client cũ gọi lại tới khi remaining = 0.
   * Bản mới không gọi nữa; máy chủ tự chạy khi người dùng xin gợi ý (xem GarmentAttributeAnalyzer).
   * Không tốn lượt của người dùng.
   */
  router.post('/attributes/backfill', tagRateLimit, async (request, response, next) => {
    try {
      const withinRecent = plans ? (await plans.status(request.authUser)).entitlements.wardrobeItems : undefined
      const { updated, remaining } = await attributeAnalyzer.analyzePending(request.authUser.id, withinRecent)
      response.json({ items: updated.map((garment) => toResponse(garment, images, nameLanguage(request))), remaining })
    } catch (error) {
      next(error)
    }
  })

  router.post('/', requireUploadAccount, uploadFields, async (request, response, next) => {
    const savedKeys: string[] = []
    try {
      const maxItems = await wardrobeLimit(request.authUser)
      if (await repository.count(request.authUser.id) >= maxItems) {
        response.status(409).json({ message: `Gói hiện tại lưu tối đa ${maxItems} món trong tủ đồ.` })
        return
      }
      const name = typeof request.body.name === 'string' ? request.body.name.trim() : ''
      const category = request.body.category
      const files = request.files as GarmentFiles
      const frontOriginal = files.frontOriginal?.[0]
      const frontProcessed = files.frontProcessed?.[0]
      const backOriginal = files.backOriginal?.[0]
      const backProcessed = files.backProcessed?.[0]

      if (!name || name.length > 80) {
        response.status(400).json({ message: 'Tên món đồ phải từ 1 đến 80 ký tự.' })
        return
      }
      if (!GARMENT_CATEGORIES.includes(category)) {
        response.status(400).json({ message: 'Loại đồ không hợp lệ.' })
        return
      }
      if (!frontOriginal || !frontProcessed) {
        response.status(400).json({ message: 'Cần ảnh mặt trước gốc và ảnh đã tách nền.' })
        return
      }
      if ((backOriginal && !backProcessed) || (!backOriginal && backProcessed)) {
        response.status(400).json({ message: 'Ảnh mặt sau cần đủ bản gốc và bản đã tách nền.' })
        return
      }

      await Promise.all(
        [frontOriginal, frontProcessed, backOriginal, backProcessed]
          .filter((file): file is Express.Multer.File => Boolean(file))
          .map((file) => validateImageContent(file)),
      )

      const save = async (file: Express.Multer.File | undefined) => {
        if (!file) return null
        const key = await images.save(file.buffer, file.mimetype)
        savedKeys.push(key)
        return key
      }

      // Món AI tách và đồ mẫu chỉ có một ảnh, client gửi ảnh đó ở cả hai ô: lưu một lần, hai ô dùng chung khoá.
      const savePair = (original: Express.Multer.File | undefined, processed: Express.Multer.File | undefined) => {
        const saved = save(original)
        return [saved, original && processed?.buffer.equals(original.buffer) ? saved : save(processed)]
      }

      // Encode and upload the (up to four) images together instead of one after another.
      const uploads = await Promise.allSettled([...savePair(frontOriginal, frontProcessed), ...savePair(backOriginal, backProcessed)])
      const failedUpload = uploads.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failedUpload) throw failedUpload.reason
      const [frontOriginalKey, frontProcessedKey, backOriginalKey, backProcessedKey] = uploads
        .map((result) => (result as PromiseFulfilledResult<string | null>).value)

      // Màu chủ đạo đo trên ảnh đã tách nền (k-means, không AI): bộ luật phối màu dùng được ngay cả khi
      // món chưa được AI chấm. Lỗi thì bỏ qua, gợi ý sẽ tính bù sau.
      const attributes = parseAttributesField(request.body.attributes, category)
      const palette = await dominantPalette(frontProcessed.buffer).catch(() => [])

      const record: GarmentRecord = {
        id: randomUUID(),
        userId: request.authUser.id,
        name,
        // Cặp tên AI đặt chỉ được giữ khi người dùng không đổi tên trước khi lưu.
        names: namesMatching(name, parseGarmentNames(request.body.names)),
        category,
        frontOriginalKey: frontOriginalKey!,
        frontProcessedKey: frontProcessedKey!,
        backOriginalKey: backOriginalKey ?? null,
        backProcessedKey: backProcessedKey ?? null,
        createdAt: new Date().toISOString(),
        attributes: palette.length ? withPalette(attributes, category, palette) : attributes,
      }

      const created = await repository.createIfBelowLimit(record, maxItems)
      if (!created) {
        await discardImages(cleanup, savedKeys, 'wardrobe_limit_reached')
        savedKeys.length = 0
        response.status(409).json({ message: `Gói hiện tại lưu tối đa ${maxItems} món trong tủ đồ.` })
        return
      }
      // The garment row now references these images; a later failure must not remove them.
      savedKeys.length = 0
      // Điền thuộc tính còn thiếu bằng model trên máy chủ, chạy nền sau khi trả kết quả.
      localAttributes?.enqueue(record.userId, [record])
      response.status(201).json(toResponse(record, images, nameLanguage(request)))
    } catch (error) {
      await discardImages(cleanup, savedKeys, 'garment_upload_failed')
      next(error)
    }
  })

  router.patch('/:id', async (request, response, next) => {
    try {
      const name = typeof request.body.name === 'string' ? request.body.name.trim() : undefined
      const category = request.body.category as GarmentCategory | undefined

      if (name !== undefined && (!name || name.length > 80)) {
        response.status(400).json({ message: 'Tên món đồ phải từ 1 đến 80 ký tự.' })
        return
      }
      if (category !== undefined && !GARMENT_CATEGORIES.includes(category)) {
        response.status(400).json({ message: 'Loại đồ không hợp lệ.' })
        return
      }

      // Đổi loại đồ: thuộc tính theo loại mới, tuỳ nguồn gốc (xem attributesAfterCategoryChange).
      let attributes
      const existing = category !== undefined || name !== undefined
        ? await repository.findById(request.authUser.id, request.params.id)
        : null
      // Đổi tên: tên mới trùng một trong hai tên AI đặt (vd. lưu lại tên đang hiện) thì giữ cặp tên,
      // tên tự đặt khác thì bỏ cặp tên để tên đó hiện ở mọi ngôn ngữ.
      const names = name !== undefined ? namesMatching(name, existing?.names) : undefined
      if (category !== undefined) {
        if (existing?.attributes && existing.category !== category) {
          attributes = attributesAfterCategoryChange(existing.attributes, category)
        }
      }

      const updated = await repository.update(request.authUser.id, request.params.id, {
        name,
        names,
        category,
        attributes,
      })
      if (!updated) {
        response.status(404).json({ message: 'Không tìm thấy món đồ.' })
        return
      }

      response.json(toResponse(updated, images, nameLanguage(request)))
    } catch (error) {
      next(error)
    }
  })

  router.post('/delete-many', async (request, response, next) => {
    try {
      const raw: unknown = request.body?.ids
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_BULK_DELETE || !raw.every(id => typeof id === 'string' && id.length <= 64)) {
        throw new AuthError(400, 'Danh sách món cần xoá không hợp lệ.')
      }
      const userId = request.authUser.id
      const deleted: string[] = []
      const keys = new Set<string>()
      for (const id of new Set(raw as string[])) {
        const garment = await repository.findById(userId, id)
        if (!garment) continue
        await repository.delete(userId, garment.id)
        deleted.push(garment.id)
        for (const key of [garment.frontOriginalKey, garment.frontProcessedKey, garment.backOriginalKey, garment.backProcessedKey]) {
          if (key) keys.add(key)
        }
      }
      await discardImages(cleanup, [...keys], 'garment_deleted')
      response.json({ deleted })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/:id', async (request, response, next) => {
    try {
      const garment = await repository.findById(request.authUser.id, request.params.id)
      if (!garment) {
        response.status(404).json({ message: 'Không tìm thấy món đồ.' })
        return
      }

      await repository.delete(request.authUser.id, garment.id)
      const keys = [...new Set([
        garment.frontOriginalKey,
        garment.frontProcessedKey,
        garment.backOriginalKey,
        garment.backProcessedKey,
      ].filter((key): key is string => Boolean(key)))]
      await discardImages(cleanup, keys, 'garment_deleted')
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  return router
}
