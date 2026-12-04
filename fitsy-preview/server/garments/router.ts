import { createHash, randomUUID } from 'node:crypto'
import { Router, type RequestHandler } from 'express'
import sharp from 'sharp'
import { GARMENT_CATEGORIES, type GarmentCategory, type GarmentRecord, type GarmentResponse } from './garment.js'
import type { GarmentRepository } from './garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { GarmentExtractorService, MAX_DETECTED_TARGETS } from './garment-extractor.js'
import type { SocialService } from '../social/social-service.js'
import { runtimeConfig } from '../config/runtime-config.js'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import { createFixedWindowRateLimit, MemoryRateLimitStore, type RateLimitStore } from '../http/rate-limit.js'
import type { PlanService } from '../plans/plan-service.js'
import { matchGarments } from '../closet-search/match.js'
import { pageMetadata, parseClosetQuery, parsePagination } from '../http/pagination.js'
import type { CreditService } from '../credits/credit-service.js'
import type { CreditReservation } from '../credits/types.js'
import { AuthError } from '../auth/auth-service.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from '../storage/storage-cleanup.js'
import { GarmentColorCache } from './garment-colors.js'
import { defaultAttributesFor, sanitizeGarmentAttributes } from './garment-attributes.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { MemoryGenerationRequestStore, type GenerationRequestStore } from '../services/generation-requests.js'

const upload = createImageUpload(4)
const MAX_GARMENTS_PER_USER = 20

const uploadFields = upload.fields([
  { name: 'frontOriginal', maxCount: 1 },
  { name: 'frontProcessed', maxCount: 1 },
  { name: 'backOriginal', maxCount: 1 },
  { name: 'backProcessed', maxCount: 1 },
])

const requireUploadAccount: RequestHandler = (request, _response, next) => {
  const expected = request.get('X-Fitsy-Account')
  next(expected && expected !== request.authUser.id
    ? new AuthError(409, 'Tài khoản đã thay đổi. Mở lại Tủ đồ để tiếp tục.')
    : undefined)
}

/** Trường `attributes` (JSON) client gửi kèm khi tạo món từ kết quả AI; rác thì bỏ qua. */
const parseAttributesField = (raw: unknown, category: GarmentCategory) => {
  if (typeof raw !== 'string' || !raw || raw.length > 4_000) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return sanitizeGarmentAttributes(parsed, category, parsed.source === 'user' ? 'user' : 'vision', typeof parsed.setId === 'string' ? parsed.setId.slice(0, 64) : null)
  } catch {
    return null
  }
}

const parseTagList = (raw: unknown): unknown => {
  if (typeof raw !== 'string' || raw.length > 250) return undefined
  try { return JSON.parse(raw) } catch { return undefined }
}

const toResponse = (record: GarmentRecord, images: ImageStorage): GarmentResponse => ({
  id: record.id,
  name: record.name,
  category: record.category,
  frontOriginalUrl: images.publicUrl(record.frontOriginalKey),
  frontProcessedUrl: images.publicUrl(record.frontProcessedKey),
  backOriginalUrl: record.backOriginalKey ? images.publicUrl(record.backOriginalKey) : null,
  backProcessedUrl: record.backProcessedKey ? images.publicUrl(record.backProcessedKey) : null,
  createdAt: record.createdAt,
  attributes: record.attributes ?? null,
})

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
  photoRequests: GenerationRequestStore = new MemoryGenerationRequestStore(),
) {
  const router = Router()
  const colorCache = new GarmentColorCache(images)
  const singleUpload = upload.single('file')
  const aiRateLimit = createFixedWindowRateLimit({
    max: runtimeConfig.aiRequestsPerWindow,
    windowMs: runtimeConfig.aiRequestWindowMs,
    namespace: 'ai.extract.user',
    store: rateLimits,
    key: (request) => `${request.authUser.id}:${request.ip ?? 'unknown'}`,
  })
  // Phân tích lại thuộc tính đồ cũ: miễn phí cho người dùng (chỉ đọc ảnh, không tạo ảnh), giới hạn riêng.
  const tagRateLimit = createFixedWindowRateLimit({
    max: 6,
    windowMs: 60 * 60 * 1000,
    namespace: 'ai.tag.user',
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
        response.json({ items: items.map(item => toResponse(item, images)), ...pageMetadata(page?.offset ?? 0, items.length, matches.length) })
        return
      }
      const items = await repository.list(userId, page)
      const total = page ? await repository.count(userId) : items.length
      response.json({ items: items.map((item) => toResponse(item, images)), ...pageMetadata(page?.offset ?? 0, items.length, total) })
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

  router.post('/ai-extract', requireUploadAccount, aiRateLimit, singleUpload, async (request, response, next) => {
    let reservation: CreditReservation | null = null
    let outstandingCredits = 0
    let pending: { key: string; fingerprint: string } | undefined
    let saveAttempted = false
    const userId = request.authUser.id
    try {
      // Validate and decode the upload before touching credits, so a missing or
      // malformed file can never leave reserved credits behind.
      const file = request.file
      if (!file) {
        response.status(400).json({ message: 'Vui lòng tải lên một ảnh để tách nền và tái tạo bằng FLUX.' })
        return
      }
      await validateImageContent(file)
      const single = request.body.mode === 'single'
      const output = request.body.output === 'crop' ? 'crop'
        : single && request.body.output === 'original' ? 'original' : 'studio'
      const persist = request.body.persist === 'true' || request.body.persist === true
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
      const language = request.body.language === 'en' || request.body.language === 'zh-Hant' ? request.body.language : 'vi'
      const autoCategory = request.body.category === 'auto'
      const itemType = single && typeof request.body.itemType === 'string' ? request.body.itemType : undefined

      if (persist && output !== 'studio') {
        const supplied = request.get('Idempotency-Key')
        if (supplied !== undefined && !/^[a-zA-Z0-9_-]{8,122}$/.test(supplied)) {
          throw new AuthError(400, 'Mã yêu cầu nhập ảnh không hợp lệ.')
        }
        const fingerprint = createHash('sha256')
          .update(JSON.stringify({ output, defaultCategory, language, autoCategory, itemType, extractOptions }))
          .update('\0')
          .update(file.buffer)
          .digest('hex')
        const key = supplied ? 'photo:' + supplied : 'photo:sha256:' + fingerprint
        const claim = await photoRequests.claim(userId, key, fingerprint)
        if (!claim.claimed) {
          if (claim.previous.fingerprint !== fingerprint) {
            response.status(409).json({ code: 'idempotency_conflict', message: 'Mã yêu cầu nhập ảnh đã dùng cho ảnh hoặc tùy chọn khác.' })
          } else if (claim.previous.status === null) {
            response.setHeader('Retry-After', '3')
            response.status(409).json({ code: 'photo_import_in_progress', message: 'Ảnh này đang được xử lý. Vui lòng chờ rồi kiểm tra Tủ đồ.' })
          } else {
            response.setHeader('Idempotency-Replayed', 'true')
            response.status(claim.previous.status).json(claim.previous.body)
          }
          return
        }
        pending = { key, fingerprint }
      }

      const maxItems = await wardrobeLimit(request.authUser)
      const existingCount = await repository.count(userId)
      const remainingSlots = Math.max(0, maxItems - existingCount)
      if (remainingSlots === 0) throw new AuthError(409, `Gói hiện tại lưu tối đa ${maxItems} món trong tủ đồ.`)
      const optimizedInput = await sharp(file.buffer, { limitInputPixels: 24_000_000 })
        .rotate()
        .resize({ width: 1_536, height: 1_536, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 88, effort: 3 })
        .toBuffer()
      let maxGeneratedItems = Math.min(remainingSlots, single ? 1 : MAX_DETECTED_TARGETS)
      if (credits && output === 'studio') {
        const status = await credits.status(request.authUser)
        if (!status.unlimited) maxGeneratedItems = Math.min(maxGeneratedItems, status.remaining ?? 0)
        if (maxGeneratedItems <= 0) {
          throw new AuthError(402, 'Bạn đã dùng hết lượt tạo ảnh. Hãy đăng ký gói phù hợp để tiếp tục.')
        }
        reservation = await credits.reserve(request.authUser, maxGeneratedItems)
        outstandingCredits = reservation.amount
      }

      console.info(`[AI Extract] Started category=${defaultCategory} mode=${single ? 'single' : hasManualOptions ? 'manual' : 'auto'}`)

      const activeExtractor = extractor ?? new GarmentExtractorService(images, {
        isMock: process.env.IMAGE_PROVIDER === 'mock',
        openrouterApiKey: process.env.OPENROUTER_API_KEY,
        fluxModel: process.env.OPENROUTER_IMAGE_MODEL,
        visionModel: process.env.OPENROUTER_VISION_MODEL,
      })

      // Món FLUX không tạo được bị bỏ (không lưu ảnh cắt thô) và không tính lượt: lượt được hoàn ngay dưới đây.
      const { items, failed } = await activeExtractor.extractWithReport(
        optimizedInput,
        'image/webp',
        defaultCategory,
        { ...extractOptions, maxItems: maxGeneratedItems, output, language, autoCategory, itemType },
      )

      if (credits && reservation) {
        const unused = Math.max(0, reservation.amount - items.length)
        if (unused > 0) await credits.refund(request.authUser, { ...reservation, amount: unused })
        outstandingCredits = Math.min(reservation.amount, items.length)
      }

      console.info(`[AI Extract] Completed items=${items.length} failed=${failed.length}`)
      if (persist) {
        const garments: GarmentResponse[] = []
        for (const item of items) {
          if (!item.studioImageUrl.startsWith('/uploads/')) continue
          const key = decodeURIComponent(item.studioImageUrl.slice('/uploads/'.length))
          const record: GarmentRecord = {
            id: randomUUID(),
            userId,
            name: item.name.slice(0, 80) || 'Món đồ mới',
            category: item.category,
            frontOriginalKey: key,
            frontProcessedKey: key,
            backOriginalKey: null,
            backProcessedKey: null,
            createdAt: new Date().toISOString(),
            attributes: item.attributes,
          }
          saveAttempted = true
          const created = await repository.createIfBelowLimit(record, maxItems)
          if (!created) {
            await discardImages(cleanup, [key], 'wardrobe_limit_reached')
            continue
          }
          garments.push(toResponse(created, images))
        }
        outstandingCredits = 0
        const result = { items, garments, failed }
        if (pending) {
          if (garments.length) await photoRequests.complete(userId, pending.key, 200, result)
          else await photoRequests.abandon(userId, pending.key, pending.fingerprint)
        }
        response.json(result)
        return
      }
      for (const item of items) if (item.studioImageUrl.startsWith('/uploads/')) {
        await social?.trackTemporaryImage(request.authUser.id, decodeURIComponent(item.studioImageUrl.slice('/uploads/'.length)))
      }

      outstandingCredits = 0
      response.json({ items, failed })
    } catch (error) {
      // After a possibly committed write, keep the claim so a retry cannot duplicate garments.
      if (pending && !saveAttempted) {
        try {
          await photoRequests.abandon(userId, pending.key, pending.fingerprint)
        } catch {
          console.warn('[AI Extract] Could not release the pending photo request.')
        }
      }
      if (credits && reservation && outstandingCredits > 0) {
        try {
          await credits.refund(request.authUser, { ...reservation, amount: outstandingCredits })
        } catch (refundError) {
          console.error('[AI Extract] Could not refund reserved credits:', refundError instanceof Error ? refundError.message : 'Unknown error')
        }
      }
      console.warn('[AI Extract] Failed safely')
      next(error)
    }
  })

  /**
   * Bổ sung thuộc tính AI cho đồ thêm trước khi có tính năng: mỗi lần tối đa 8 món, client gọi
   * lại tới khi remaining = 0. Không tốn lượt của người dùng. Không đọc được ảnh hay model vision
   * chưa cấu hình thì bỏ qua món đó (bộ máy gợi ý vẫn tự suy ra từ tên như trước).
   */
  router.post('/attributes/backfill', tagRateLimit, async (request, response, next) => {
    try {
      const BATCH = 8
      const pending = await repository.listMissingAttributes(request.authUser.id, BATCH + 1)
      const batch = pending.slice(0, BATCH)
      const activeExtractor = extractor ?? new GarmentExtractorService(images, {
        isMock: process.env.IMAGE_PROVIDER === 'mock',
        openrouterApiKey: process.env.OPENROUTER_API_KEY,
        visionModel: process.env.OPENROUTER_VISION_MODEL,
      })
      const updated: GarmentResponse[] = []
      for (const garment of batch) {
        let attributes = null
        try {
          const stored = await images.read(garment.frontProcessedKey || garment.frontOriginalKey)
          const prepared = await sharp(stored.buffer, { limitInputPixels: 24_000_000 })
            .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 85, effort: 3 })
            .toBuffer()
          attributes = await activeExtractor.analyzeGarment(prepared, 'image/webp', garment.category, garment.name)
        } catch (error) {
          // Hết hạn mức OpenRouter: dừng cả lượt, các món sau cũng sẽ lỗi.
          if (error instanceof ImageProviderError) throw error
          console.warn(`[AI Tag] Could not analyze garment ${garment.id}: ${error instanceof Error ? error.message : 'unknown'}`)
        }
        if (!attributes) continue
        const saved = await repository.update(request.authUser.id, garment.id, { attributes })
        if (saved) updated.push(toResponse(saved, images))
      }
      const remaining = updated.length < batch.length
        ? 0 // Có món không phân tích được: dừng để client không gọi lặp mãi.
        : Math.max(0, pending.length - batch.length)
      response.json({ items: updated, remaining })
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

      // Encode and upload the (up to four) images together instead of one after another.
      const uploads = await Promise.allSettled([save(frontOriginal), save(frontProcessed), save(backOriginal), save(backProcessed)])
      const failedUpload = uploads.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failedUpload) throw failedUpload.reason
      const [frontOriginalKey, frontProcessedKey, backOriginalKey, backProcessedKey] = uploads
        .map((result) => (result as PromiseFulfilledResult<string | null>).value)

      const providedAttributes = parseAttributesField(request.body.attributes, category)
      const hasCatalogChanges = request.body.itemType !== undefined || request.body.tags !== undefined
      const attributes = hasCatalogChanges ? sanitizeGarmentAttributes({
        ...providedAttributes,
        ...(request.body.itemType !== undefined ? { itemType: request.body.itemType } : {}),
        ...(request.body.tags !== undefined ? { tags: parseTagList(request.body.tags) } : {}),
      }, category, 'user', providedAttributes?.setId) : providedAttributes
      const record: GarmentRecord = {
        id: randomUUID(),
        userId: request.authUser.id,
        name,
        category,
        frontOriginalKey: frontOriginalKey!,
        frontProcessedKey: frontProcessedKey!,
        backOriginalKey: backOriginalKey ?? null,
        backProcessedKey: backProcessedKey ?? null,
        createdAt: new Date().toISOString(),
        attributes,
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
      response.status(201).json(toResponse(record, images))
    } catch (error) {
      await discardImages(cleanup, savedKeys, 'garment_upload_failed')
      next(error)
    }
  })

  router.patch('/:id', requireUploadAccount, async (request, response, next) => {
    try {
      const name = typeof request.body.name === 'string' ? request.body.name.trim() : undefined
      const category = request.body.category as GarmentCategory | undefined
      const id = request.params.id
      if (typeof id !== 'string') throw new AuthError(400, 'Mã món đồ không hợp lệ.')

      if (name !== undefined && (!name || name.length > 80)) {
        response.status(400).json({ message: 'Tên món đồ phải từ 1 đến 80 ký tự.' })
        return
      }
      if (category !== undefined && !GARMENT_CATEGORIES.includes(category)) {
        response.status(400).json({ message: 'Loại đồ không hợp lệ.' })
        return
      }

      // Đổi loại đồ thì vùng cơ thể/lớp áo theo loại mới (vd. Áo -> Đồ một mảnh khoá cả ô quần),
      // các thuộc tính còn lại (phong cách, màu…) giữ nguyên.
      let attributes
      const hasCatalogChanges = Object.hasOwn(request.body, 'itemType') || Object.hasOwn(request.body, 'tags')
      if (category !== undefined || hasCatalogChanges) {
        const existing = await repository.findById(request.authUser.id, id)
        if (existing) {
          const nextCategory = category ?? existing.category
          const prior = existing.attributes ?? defaultAttributesFor(existing.category)
          const fallback = defaultAttributesFor(nextCategory)
          const base = existing.category === nextCategory ? prior : { ...prior, coverage: fallback.coverage, layer: fallback.layer }
          if (hasCatalogChanges || (existing.attributes && existing.category !== nextCategory)) {
            attributes = sanitizeGarmentAttributes({
              ...base,
              ...(Object.hasOwn(request.body, 'itemType') ? { itemType: request.body.itemType } : {}),
              ...(Object.hasOwn(request.body, 'tags') ? { tags: request.body.tags } : {}),
            }, nextCategory, 'user', prior.setId)
          }
        }
      }

      const updated = await repository.update(request.authUser.id, id, {
        name,
        category,
        attributes,
      })
      if (!updated) {
        response.status(404).json({ message: 'Không tìm thấy món đồ.' })
        return
      }

      response.json(toResponse(updated, images))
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
