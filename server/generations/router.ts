import { Router } from 'express'
import sharp from 'sharp'
import { randomUUID } from 'node:crypto'
import type { GarmentRepository } from '../garments/garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { UserDataRepository } from '../user-data/user-data-repository.js'
import { TRY_ON_ANGLES, type ImageProvider, type TryOnAngle } from '../providers/image-provider.js'
import { runtimeConfig } from '../config/runtime-config.js'
import { createFixedWindowRateLimit, type RateLimitStore } from '../http/rate-limit.js'
import { claimGeneration } from '../http/generation-idempotency.js'
import { requireUploadAccount } from '../http/upload-account.js'
import type { CreditService } from '../credits/credit-service.js'
import type { PlanService } from '../plans/plan-service.js'
import { AuthError } from '../auth/auth-service.js'
import { matchOutfits } from '../closet-search/match.js'
import { pageMetadata, parseClosetQuery, parsePagination } from '../http/pagination.js'
import { isSavedOutfitId, type SavedOutfitRecord } from '../user-data/saved-outfit.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from '../storage/storage-cleanup.js'
import { generationCreditKey } from '../services/generation-requests.js'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import type { GarmentImageSource, GarmentPromptInfo } from '../providers/image-provider.js'
import type { SpendingCeiling } from '../providers/spending-ceiling.js'
import { namesMatching } from '../garments/garment.js'
import { describeGarmentAttributes } from '../prompts/try-on-prompt.js'
import type { KocRemixItem, KocRemixRef, OutfitInspiration, OutfitKocItem } from '../koc/types.js'
import { isSampleLookId, readSampleLook } from '../sample-closet/looks.js'

/** Cộng ảnh toàn thân là 10 ảnh, mức tối đa FLUX nhận mỗi lần tạo. */
const MAX_GARMENTS_PER_GENERATION = 9
const MAX_SAVED_OUTFITS_PER_USER = 10
/** Số món KOC tối đa một lần tạo ảnh (vẫn tính chung giới hạn món của gói). */
const MAX_KOC_ITEMS_PER_GENERATION = MAX_GARMENTS_PER_GENERATION
const MAX_KOC_POSITION = 19
const KOC_LABEL_MAX = 80
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Phần phối lại từ bài KOC: kiểm tra món (KocService.resolveRemixItems) và tải ảnh sản phẩm qua
 * ProductImageFetcher. Không truyền thì yêu cầu có `kocItems` bị từ chối.
 */
export type GenerationRemixDeps = {
  koc: {
    resolveRemixItems(refs: KocRemixRef[], viewerId?: string): Promise<KocRemixItem[]>
    /** Ghi số liệu "Phối lại" cho KOC sau khi tạo ảnh góc trước thành công; lỗi không ảnh hưởng người dùng. */
    recordRemix?(userId: string, refs: KocRemixRef[]): Promise<void>
  }
  productImages: { fetch(url: string): Promise<{ buffer: Buffer; mimeType: string }> }
  /** Cờ KOC: tắt thì không phối lại món từ bài KOC. Không truyền = luôn bật. */
  isEnabled?: () => boolean | Promise<boolean>
}

class RemixInputError extends Error {}

/** Đọc `kocItems` của body: cùng một bài, vị trí 0..19, bỏ trùng, sắp theo vị trí. */
const parseKocRefs = (value: unknown): KocRemixRef[] => {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > 20) throw new RemixInputError('Món từ bài KOC không hợp lệ.')
  const refs = value.map((entry): KocRemixRef => {
    const item = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
    const { postId, position } = item
    if (typeof postId !== 'string' || !UUID.test(postId)
      || typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position > MAX_KOC_POSITION) {
      throw new RemixInputError('Món từ bài KOC không hợp lệ.')
    }
    return { postId: postId.toLowerCase(), position }
  })
  if (new Set(refs.map((ref) => ref.postId)).size > 1) throw new RemixInputError('Chỉ phối lại món từ một bài KOC mỗi lần.')
  const unique = [...new Map(refs.map((ref) => [ref.position, ref])).values()].sort((a, b) => a.position - b.position)
  if (unique.length > MAX_KOC_ITEMS_PER_GENERATION) {
    throw new RemixInputError(`Chỉ được chọn tối đa ${MAX_KOC_ITEMS_PER_GENERATION} món từ bài KOC.`)
  }
  return unique
}

/** Tên món đưa vào prompt: bỏ ngoặc kép, xuống dòng, ký tự điều khiển; tối đa 80 ký tự. */
export const sanitizeKocLabel = (value: string): string => Array.from(
  value.replace(/[\u0000-\u001f\u007f"'`\u201c\u201d\u2018\u2019\\]+/g, ' ').replace(/\s+/g, ' ').trim(),
).slice(0, KOC_LABEL_MAX).join('').trim()

const kocSnapshot = (item: KocRemixItem): OutfitKocItem => ({
  postId: item.postId,
  position: item.position,
  productId: item.productId,
  label: item.label,
  title: item.title,
  imageUrl: item.imageUrl,
  category: item.category,
})

/** Gắn vào generationIdempotency chứ không vào router: gửi lại một yêu cầu đã biết thì không tính lượt. */
export const createGenerationRateLimit = (rateLimits: RateLimitStore) => createFixedWindowRateLimit({
  max: runtimeConfig.aiRequestsPerWindow,
  windowMs: runtimeConfig.aiRequestWindowMs,
  namespace: 'ai.generate.user',
  store: rateLimits,
  key: (request) => 'user:' + request.authUser.id,
  skip: (request) => request.authUser.role === 'admin',
  message: 'Bạn đã dùng hết lượt tạo ảnh trong khoảng thời gian này. Vui lòng thử lại sau.',
})

export function createGenerationRouter(
  provider: ImageProvider,
  garments: GarmentRepository,
  userData: UserDataRepository,
  images: ImageStorage,
  credits: CreditService,
  spendingCeiling?: SpendingCeiling,
  plans?: PlanService,
  cleanup: StorageCleanup = new ImmediateStorageCleanup(images),
  remix?: GenerationRemixDeps,
) {
  const router = Router()

  const toResponse = (item: { angle: TryOnAngle; imageUrl: string; createdAt: string }) => ({
    angle: item.angle,
    imageUrl: item.imageUrl,
    createdAt: item.createdAt,
  })
  const outfitLimit = async (user: Express.Request['authUser']) =>
    plans ? (await plans.status(user)).entitlements.savedOutfits : MAX_SAVED_OUTFITS_PER_USER

  router.get('/credits', async (request, response, next) => {
    try {
      response.json(await credits.status(request.authUser))
    } catch (error) {
      next(error)
    }
  })

  router.get('/results', async (request, response, next) => {
    try {
      response.json({
        items: (await userData.listTryOnResults(request.authUser.id))
        .filter((item) => TRY_ON_ANGLES.includes(item.angle))
        .map(toResponse),
      })
    } catch (error) {
      next(error)
    }
  })

  router.get('/outfits', async (request, response, next) => {
    try {
      const page = parsePagination(request.query)
      const query = parseClosetQuery(request.query.q)
      const userId = request.authUser.id
      const angle = request.query.angle
      if (query && angle !== undefined && angle !== 'complete' && angle !== 'front-only') {
        throw new AuthError(400, 'Bộ lọc góc ảnh không hợp lệ.')
      }
      let outfits = await userData.listSavedOutfits(userId, query ? undefined : page)
      let total = outfits.length
      if (query) {
        const available = angle === 'complete' ? outfits.filter(outfit => outfit.backImageUrl)
          : angle === 'front-only' ? outfits.filter(outfit => !outfit.backImageUrl) : outfits
        const matches = available.length ? matchOutfits(available, await garments.list(userId), query) : []
        total = matches.length
        outfits = page ? matches.slice(page.offset, page.offset + page.limit) : matches
        response.setHeader('Cache-Control', 'private, no-store')
      } else if (page) {
        total = await userData.countSavedOutfits(userId)
      }
      // Nguồn cảm hứng đọc lúc trả về: tên KOC mới nhất và bài còn đăng hay không.
      const inspirationIds = [...new Set(outfits.flatMap((outfit) => outfit.inspirationPostId ? [outfit.inspirationPostId] : []))]
      const sources = inspirationIds.length ? await userData.inspirationSources(inspirationIds) : {}
      const inspirationOf = (outfit: SavedOutfitRecord): OutfitInspiration | null => {
        if (!outfit.inspirationPostId) return null
        const source = sources[outfit.inspirationPostId]
        return {
          postId: outfit.inspirationPostId,
          kocName: source?.kocName ?? null,
          credit: outfit.inspirationCredit === true,
          published: source?.published === true,
        }
      }
      response.json({
        items: outfits.map((outfit) => ({
          id: outfit.id,
          frontImageUrl: outfit.frontImageUrl,
          backImageUrl: outfit.backImageUrl,
          garmentIds: outfit.garmentIds,
          createdAt: outfit.createdAt,
          title: outfit.title,
          kocItems: outfit.kocItems ?? [],
          inspiration: inspirationOf(outfit),
        })),
        ...pageMetadata(page?.offset ?? 0, outfits.length, total),
      })
    } catch (error) {
      next(error)
    }
  })

  router.put('/outfits/:id/title', async (request, response, next) => {
    try {
      const { id } = request.params
      const { title, onlyIfUnset } = request.body ?? {}
      if (!isSavedOutfitId(id)) {
        response.status(404).json({ message: 'Không tìm thấy bộ đồ đã lưu.' })
        return
      }
      if (typeof title !== 'string' || title.trim().length > 60) {
        response.status(400).json({ message: 'Tên bộ đồ phải có tối đa 60 ký tự.' })
        return
      }
      const importing = onlyIfUnset === true
      const updated = await userData.renameOutfit(request.authUser.id, id, title.trim(), importing)
      if (!updated && !importing) {
        response.status(404).json({ message: 'Không tìm thấy bộ đồ đã lưu.' })
        return
      }
      response.json({ updated })
    } catch (error) {
      next(error)
    }
  })

  // Bật/tắt "Ghi nguồn cảm hứng" của bộ đồ phối lại từ bài KOC. Bài nguồn không bao giờ lấy từ client.
  router.put('/outfits/:id/inspiration', async (request, response, next) => {
    try {
      const { id } = request.params
      const credit = request.body?.credit
      if (!isSavedOutfitId(id)) {
        response.status(404).json({ message: 'Không tìm thấy bộ đồ đã lưu.' })
        return
      }
      if (typeof credit !== 'boolean') {
        response.status(400).json({ message: 'Lựa chọn ghi nguồn cảm hứng không hợp lệ.' })
        return
      }
      const updated = await userData.setInspirationCredit(request.authUser.id, id, credit)
      if (!updated) {
        response.status(404).json({ message: 'Bộ đồ này không có nguồn cảm hứng từ bài KOC.' })
        return
      }
      response.json({ credit })
    } catch (error) {
      next(error)
    }
  })

  // Ảnh tải trực tiếp thành một bộ đồ độc lập (không gắn món trong tủ đồ), dùng giới hạn lưu như bộ đồ thường.
  const photoUpload = createImageUpload(1)
  router.post('/outfit-photo', requireUploadAccount, photoUpload.single('photo'), async (request, response, next) => {
    let newKey: string | null = null
    try {
      const userId = request.authUser.id
      if (!request.file) {
        response.status(400).json({ message: 'Vui lòng chọn ảnh bộ đồ.' })
        return
      }
      const maxOutfits = await outfitLimit(request.authUser)
      if (await userData.countSavedOutfits(userId) >= maxOutfits) {
        response.status(409).json({ message: `Gói hiện tại lưu tối đa ${maxOutfits} outfit.` })
        return
      }
      await validateImageContent(request.file)
      const normalized = await sharp(request.file.buffer, { limitInputPixels: 24_000_000 })
        .rotate()
        .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90, effort: 4 })
        .toBuffer()
      newKey = await images.save(normalized, 'image/webp')
      const record: SavedOutfitRecord = {
        id: randomUUID(),
        frontImageUrl: images.publicUrl(newKey),
        frontImageKey: newKey,
        backImageUrl: null,
        backImageKey: null,
        garmentIds: [],
        createdAt: new Date().toISOString(),
      }
      const saved = await userData.saveOutfitIfBelowLimit(userId, record, maxOutfits)
      if (!saved) {
        await discardImages(cleanup, [newKey], 'outfit_photo_limit')
        response.status(409).json({ message: `Gói hiện tại lưu tối đa ${maxOutfits} outfit.` })
        return
      }
      response.status(201).json(record)
    } catch (error) {
      if (newKey) await discardImages(cleanup, [newKey], 'outfit_photo_upload_failed')
      next(error)
    }
  })

  router.delete('/outfits/:id', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      const deleted = await userData.deleteSavedOutfit(userId, request.params.id)
      if (!deleted) {
        response.status(404).json({ message: 'Không tìm thấy bộ đồ đã lưu.' })
        return
      }
      const currentKeys = new Set((await userData.listTryOnResults(userId))
        .flatMap((result) => result.imageKey ? [result.imageKey] : []))
      const candidateKeys = [deleted.frontImageKey, deleted.backImageKey]
        .filter((key): key is string => Boolean(key))
        .filter((key) => !currentKeys.has(key))
      const savedChecks = await Promise.all(candidateKeys.map((key) => userData.isImageKeySaved(userId, key)))
      const unusedKeys = candidateKeys.filter((_key, index) => !savedChecks[index])
      await discardImages(cleanup, unusedKeys, 'outfit_deleted')
      response.json({ deleted: true })
    } catch (error) {
      next(error)
    }
  })

  router.post('/angles/:angle', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      const angle = request.params.angle as TryOnAngle
      if (!TRY_ON_ANGLES.includes(angle)) {
        response.status(400).json({ message: 'Góc ảnh không hợp lệ.' })
        return
      }
      const planStatus = plans ? await plans.status(request.authUser) : null
      const maxOutfits = planStatus?.entitlements.savedOutfits ?? MAX_SAVED_OUTFITS_PER_USER
      if (angle === 'front' && await userData.countSavedOutfits(userId) >= maxOutfits) {
        response.status(409).json({ message: `Gói hiện tại lưu tối đa ${maxOutfits} outfit.` })
        return
      }
      if (request.body.privacyConfirmed !== true) {
        response.status(400).json({ message: 'Cần xác nhận quyền riêng tư trước khi tạo ảnh.' })
        return
      }
      const requestedGarmentIds: string[] = Array.isArray(request.body.garmentIds)
        ? request.body.garmentIds
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
        : []
      const garmentIds = [...new Set(requestedGarmentIds)]
      let kocRefs: KocRemixRef[]
      try {
        kocRefs = parseKocRefs(request.body.kocItems)
      } catch (error) {
        if (!(error instanceof RemixInputError)) throw error
        response.status(400).json({ message: error.message })
        return
      }
      if (kocRefs.length && (!remix || (remix.isEnabled && !(await remix.isEnabled())))) {
        response.status(400).json({ message: 'Chưa thể phối lại món từ bài KOC lúc này.' })
        return
      }
      if (request.body.creditInspiration !== undefined && typeof request.body.creditInspiration !== 'boolean') {
        response.status(400).json({ message: 'Lựa chọn ghi nguồn cảm hứng không hợp lệ.' })
        return
      }
      // "Bộ phối sẵn" của Tủ đồ mẫu: một ảnh cả bộ, tính là một món.
      const sampleLookId = request.body.sampleLookId
      if (sampleLookId !== undefined && sampleLookId !== null && !isSampleLookId(sampleLookId)) {
        response.status(400).json({ message: 'Bộ phối sẵn không hợp lệ.' })
        return
      }
      const lookCount = sampleLookId ? 1 : 0
      if (garmentIds.length + kocRefs.length + lookCount === 0) {
        response.status(400).json({ message: 'Cần chọn ít nhất một món đồ.' })
        return
      }
      // Món KOC tạm thời không vào tủ đồ nhưng vẫn tính chung giới hạn món mỗi lần tạo ảnh của gói.
      const maxGarments = planStatus?.entitlements.selectedGarments ?? MAX_GARMENTS_PER_GENERATION
      if (garmentIds.length + kocRefs.length + lookCount > maxGarments) {
        // Kèm giới hạn hiện tại của gói để client cập nhật lại khi đang giữ thông tin gói cũ.
        response.status(400).json({ message: `Chỉ được chọn tối đa ${maxGarments} món đồ.`, code: 'selection_limit', limit: maxGarments })
        return
      }
      const person = await userData.getPersonImage(userId)
      if (!person) {
        response.status(400).json({ message: 'Cần tải ảnh người dùng trước.' })
        return
      }
      const selectedGarments = await Promise.all(garmentIds.map((id) => garments.findById(userId, id)))
      if (selectedGarments.some((garment) => !garment)) {
        response.status(400).json({ message: 'Có món đồ không còn tồn tại.' })
        return
      }

      const wardrobeImageUrls = selectedGarments.map((garment) => {
        const key = angle === 'back' && garment?.backProcessedKey
          ? garment.backProcessedKey
          : garment!.frontProcessedKey
        return images.publicUrl(key)
      })
      const previousResults = await userData.listTryOnResults(userId)
      const frontReference = angle === 'front'
        ? undefined
        : previousResults.find((item) => item.angle === 'front')?.imageUrl
      if (angle !== 'front' && !frontReference) {
        response.status(409).json({ message: 'Cần tạo ảnh TRƯỚC thành công trước.' })
        return
      }

      // Tên tiếng Anh (nếu là tên AI đặt) và mô tả từ thuộc tính: model tạo ảnh hiểu tiếng Anh tốt hơn.
      const wardrobeInfo: GarmentPromptInfo[] = selectedGarments.map((g) => {
        const details = describeGarmentAttributes(g!.attributes)
        return {
          name: sanitizeKocLabel(namesMatching(g!.name, g!.names)?.en ?? g!.name) || 'item',
          category: g!.category,
          ...(details ? { details } : {}),
        }
      })

      // Món từ bài KOC: kiểm tra bài/sản phẩm rồi tải ảnh TRƯỚC khi giữ credit, để lỗi không mất lượt.
      // Sản phẩm không có ảnh mặt sau nên góc sau dùng lại ảnh sản phẩm.
      let kocItems: KocRemixItem[] = []
      let kocImages: GarmentImageSource[] = []
      if (kocRefs.length && remix) {
        kocItems = await remix.koc.resolveRemixItems(kocRefs, userId)
        try {
          kocImages = await Promise.all(kocItems.map(async (item) => {
            const image = await remix.productImages.fetch(item.imageUrl)
            return { buffer: image.buffer, mimeType: image.mimeType }
          }))
        } catch (fetchError) {
          console.warn('[generation.remix] Không tải được ảnh sản phẩm KOC:', fetchError instanceof Error ? fetchError.message : 'unknown')
          response.status(400).json({ message: 'Chưa tải được ảnh sản phẩm từ bài KOC. Bạn thử lại sau ít phút nhé.' })
          return
        }
      }
      const lookImage = sampleLookId ? await readSampleLook(sampleLookId) : null
      if (sampleLookId && !lookImage) {
        response.status(400).json({ message: 'Bộ phối sẵn không hợp lệ.' })
        return
      }
      const garmentImageUrls: GarmentImageSource[] = [
        ...wardrobeImageUrls,
        ...kocImages,
        ...(lookImage ? [{ buffer: lookImage, mimeType: 'image/webp' }] : []),
      ]
      const garmentInfo: GarmentPromptInfo[] = [
        ...wardrobeInfo,
        ...kocItems.map((item) => ({
          name: sanitizeKocLabel(item.label) || sanitizeKocLabel(item.title) || 'item',
          category: item.category ?? 'unknown',
          shopPhoto: true,
        })),
        ...(lookImage ? [{ name: 'complete outfit set laid flat (every piece shown is worn together)', category: 'outfit_set' }] : []),
      ]
      const kocSnapshotItems = kocItems.map(kocSnapshot)
      const inspirationPostId = kocItems[0]?.postId ?? null
      const inspirationCredit = inspirationPostId ? request.body.creditInspiration !== false : false

      const preservePose = request.body.preservePose !== false

      // Góc sau lấy ảnh góc trước đã hoàn thiện làm ảnh người, không dùng selfie gốc: AI hay nhặt lại
      // phụ kiện cũ trong selfie (khăn bandana, túi xách, điện thoại...).
      const personImageUrl = angle === 'back' && frontReference
        ? frontReference
        : images.publicUrl(person.imageKey)

      await credits.assertAvailable(request.authUser)
      if (!(await claimGeneration(response))) return

      // Mỗi provider response hiện tạo đúng một ảnh. Nếu provider hỗ trợ batch,
      // reserve số lượng output trước khi gọi để mỗi ảnh đều được tính credit.
      // Khoá lượt trừ gắn với Idempotency-Key: nếu tiến trình bị cắt giữa chừng, job dọn
      // yêu cầu treo hoàn đúng lượt này (generationCreditKey).
      const requestKey = response.getHeader('Idempotency-Key')
      const reservation = await credits.reserve(
        request.authUser,
        1,
        typeof requestKey === 'string' ? generationCreditKey(userId, requestKey) : undefined,
      )
      let generated
      try {
        await spendingCeiling?.()
        generated = await provider.generate({
          personImageUrl,
          garmentImageUrls,
          garments: garmentInfo,
          angle,
          referenceImageUrl: frontReference,
          preservePose,
          preferVilao: planStatus?.planId === 'free' || request.authUser.role === 'admin',
        })
      } catch (providerError) {
        try {
          await credits.refund(request.authUser, reservation)
        } catch (refundError) {
          console.error('Không thể hoàn credit sau khi tạo ảnh thất bại:', refundError)
        }
        throw providerError
      }
      const result = {
        angle,
        imageUrl: generated.imageUrl,
        imageKey: generated.storageKey ?? null,
        createdAt: new Date().toISOString(),
      }
      const previousImageKey = previousResults.find((item) => item.angle === angle)?.imageKey
      try {
        await userData.upsertTryOnResult(userId, result)
      } catch (storeError) {
        // The image was generated but could not be recorded, so the user never
        // receives it: give the credit back and drop the orphaned file.
        await discardImages(cleanup, [result.imageKey], 'generation_not_recorded')
        try {
          await credits.refund(request.authUser, reservation)
        } catch (refundError) {
          console.error('Không thể hoàn credit sau khi lưu kết quả thất bại:', refundError)
        }
        throw storeError
      }
      if (previousImageKey && previousImageKey !== result.imageKey && !(await userData.isImageKeySaved(userId, previousImageKey))) {
        await discardImages(cleanup, [previousImageKey], 'try_on_replaced')
      }

      let outfitSaved = true
      if (angle === 'front') {
        const staleBackImageKey = await userData.deleteTryOnResult(userId, 'back')
        if (staleBackImageKey && !(await userData.isImageKeySaved(userId, staleBackImageKey))) {
          await discardImages(cleanup, [staleBackImageKey], 'try_on_replaced')
        }
        const saved = await userData.saveOutfitIfBelowLimit(userId, {
          id: randomUUID(),
          frontImageUrl: result.imageUrl,
          frontImageKey: result.imageKey,
          backImageUrl: null,
          backImageKey: null,
          garmentIds,
          createdAt: result.createdAt,
          kocItems: kocSnapshotItems,
          inspirationPostId,
          inspirationCredit,
        }, maxOutfits)
        // The image is already the current result and the credit is spent, so it is
        // still returned; only the copy in "Bộ đồ của tôi" is skipped when the plan is full.
        if (!saved) outfitSaved = false
        if (kocItems.length && remix?.koc.recordRemix) {
          await remix.koc.recordRemix(userId, kocRefs).catch((recordError: unknown) => {
            console.warn('[generation.remix] Không ghi được số liệu phối lại:', recordError instanceof Error ? recordError.message : 'unknown')
          })
        }
      } else {
        const front = (await userData.listTryOnResults(userId)).find((item) => item.angle === 'front')
        if (front) {
          const pending = await userData.findPendingOutfit(userId, front.imageUrl)
          const saved = await userData.saveOutfitIfBelowLimit(userId, {
            id: pending?.id ?? randomUUID(),
            frontImageUrl: front.imageUrl,
            frontImageKey: front.imageKey,
            backImageUrl: result.imageUrl,
            backImageKey: result.imageKey,
            garmentIds,
            createdAt: result.createdAt,
            // Góc sau không có món KOC thì để trống (undefined): kho giữ ảnh chụp món và nguồn của góc trước.
            ...(kocSnapshotItems.length ? { kocItems: kocSnapshotItems, inspirationPostId, inspirationCredit } : {}),
          }, maxOutfits)
          if (!saved) outfitSaved = false
        }
      }
      response.json({
        ...toResponse(result),
        outfitSaved,
        credits: await credits.status(request.authUser),
      })
    } catch (error) {
      next(error)
    }
  })

  return router
}
