import { CITIES } from '../starter/cities.js'
import { createWeatherReader } from '../starter/weather.js'
import { Router } from 'express'
import sharp from 'sharp'
import {
  MAX_PERSON_IMAGE_HISTORY,
  type PersonImageHistoryRecord,
  type PersonImageHistoryResponse,
  type PersonImageRecord,
  type PersonImageResponse,
} from './person-image.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { ONBOARDING_STATUSES, type OnboardingStatus, type UserDataRepository } from './user-data-repository.js'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import { requireUploadAccount } from '../http/upload-account.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from '../storage/storage-cleanup.js'
import { MAX_LOOK_ITEMS, MAX_SAVED_LOOKS, MIN_LOOK_ITEMS, utcDate, WORN_LOG_DAYS } from './saved-look.js'
import {
  CLIENT_FEEDBACK_KINDS,
  computeAffinity,
  feedbackKeepSince,
  MAX_FEEDBACK_EVENTS,
  type FeedbackKind,
} from './outfit-feedback.js'
import { sanitizeStyleProfile } from '../recommendations/style-profile.js'
import type { PhotoCheck } from '../photo-check/face-photo-check.js'
import { PHOTO_ISSUE_PREFIX } from '../photo-check/photo-issue.js'
import { DEFAULT_STYLE_PROFILE } from '../recommendations/types.js'

const upload = createImageUpload(1)

const toResponse = (record: PersonImageRecord, images: ImageStorage): PersonImageResponse => ({
  id: 'current',
  imageUrl: images.publicUrl(record.imageKey),
  width: record.width,
  height: record.height,
  warnings: record.warnings,
  createdAt: record.createdAt,
})

const toHistoryResponse = (record: PersonImageHistoryRecord, images: ImageStorage): PersonImageHistoryResponse => ({
  id: record.id,
  imageUrl: images.publicUrl(record.imageKey),
  width: record.width,
  height: record.height,
  createdAt: record.createdAt,
  lastUsedAt: record.lastUsedAt,
  active: record.active,
  hasResults: record.active || record.results.length > 0,
})

const parseWarnings = (value: unknown): string[] => {
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      // Mã "face:" chỉ do máy chủ tự ghi.
      .filter((warning): warning is string => typeof warning === 'string' && !warning.startsWith(PHOTO_ISSUE_PREFIX))
      .map((warning) => warning.slice(0, 200))
      .slice(0, 5)
  } catch {
    return []
  }
}

const GARMENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Danh sách id món: mảng `min`..MAX_LOOK_ITEMS chuỗi khác nhau; sai thì trả null. */
const parseGarmentIds = (value: unknown, min: number): string[] | null => {
  if (!Array.isArray(value) || value.length < min || value.length > MAX_LOOK_ITEMS) return null
  if (!value.every((id): id is string => typeof id === 'string' && GARMENT_ID_PATTERN.test(id))) return null
  return new Set(value).size === value.length ? value : null
}

/**
 * Lúc lưu thật của bộ cũ chuyển từ máy lên (chuỗi ngày giờ ISO); không gửi thì là lưu bình thường (undefined).
 * Sai định dạng hoặc trước 1970 thì trả null. Thời điểm ở tương lai lookTimestamp tự coi là vừa lưu.
 */
const parseSavedAt = (value: unknown): string | null | undefined => {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > 40) return null
  const time = Date.parse(value)
  return Number.isFinite(time) && time >= 0 ? new Date(time).toISOString() : null
}

/**
 * Ngày đã mặc (YYYY-MM-DD, theo giờ của client). Chỉ nhận ngày có thật, không cũ hơn
 * WORN_LOG_DAYS ngày và không quá 1 ngày sau ngày UTC hiện tại (giờ Việt Nam đi trước UTC).
 */
const parseWornDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null
  const parsed = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null
  return value >= utcDate(-WORN_LOG_DAYS) && value <= utcDate(1) ? value : null
}

export function createUserDataRouter(
  repository: UserDataRepository,
  images: ImageStorage,
  cleanup: StorageCleanup = new ImmediateStorageCleanup(images),
  photoCheck?: PhotoCheck,
) {
  const router = Router()

  /** Ảnh vừa tải lên đang được kiểm tra, theo khoá ảnh. */
  const photoChecks = new Map<string, Promise<void>>()
  const startPhotoCheck = (userId: string, imageKey: string, image: Buffer) => {
    if (!photoCheck) return
    const task = photoCheck.check(image)
      .then(async (issue) => { if (issue) await repository.addPersonImageWarning(userId, imageKey, issue) })
      .catch((error: unknown) => console.warn('[photo-check] Không lưu được cảnh báo ảnh:', error instanceof Error ? error.message : 'unknown'))
      .finally(() => photoChecks.delete(imageKey))
    photoChecks.set(imageKey, task)
  }

  const readWeather = createWeatherReader()
  router.get('/weather/:city', async (req, res) => {
    const city = CITIES.find(c => c.id === req.params.city)
    if (!city) { res.status(404).json({ message: 'Thành phố chưa được hỗ trợ.' }); return }
    try { res.json(await readWeather(city)) }
    catch { res.status(503).json({ message: 'Chưa tải được dự báo. Bạn có thể nhập nhiệt độ.' }) }
  })

  // Ghi tín hiệu hành vi kèm theo một thao tác khác (lưu bộ, ghi đã mặc): lỗi ở đây không được làm
  // hỏng thao tác chính, chỉ ghi log (vd. chưa chạy migration 018).
  /** Discards images nothing of this user still shows: current results, outfits or history. */
  const discardUnused = async (userId: string, keys: string[], reason: string) => {
    if (!keys.length) return
    const current = new Set((await repository.listTryOnResults(userId)).flatMap((result) => result.imageKey ? [result.imageKey] : []))
    const candidates = keys.filter((key) => !current.has(key))
    const savedChecks = await Promise.all(candidates.map((key) => repository.isImageKeySaved(userId, key)))
    await discardImages(cleanup, candidates.filter((_key, index) => !savedChecks[index]), reason)
  }

  const recordFeedback = async (userId: string, kind: FeedbackKind, garmentIds: string[], removedId: string | null = null) => {
    try {
      // Chưa cho phép phân tích tủ đồ thì không ghi tín hiệu hành vi.
      if (await repository.getWardrobeAnalysisConsent(userId) !== true) return
      await repository.addFeedbackEvent(userId, { kind, garmentIds, removedId }, feedbackKeepSince(), MAX_FEEDBACK_EVENTS)
    } catch (error) {
      console.warn(`[feedback] Could not record ${kind}: ${error instanceof Error ? error.message : 'unknown'}`)
    }
  }

  router.get('/person-image', async (request, response, next) => {
    try {
      const personImage = await repository.getPersonImage(request.authUser.id)
      response.json({ item: personImage ? toResponse(personImage, images) : null })
    } catch (error) {
      next(error)
    }
  })

  /** Chờ kiểm tra xong ảnh đang dùng rồi trả lại ảnh kèm cảnh báo, để lúc tải ảnh lên không phải đợi. */
  router.get('/person-image/check', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      let personImage = await repository.getPersonImage(userId)
      const running = personImage && photoChecks.get(personImage.imageKey)
      if (running) {
        await running
        personImage = await repository.getPersonImage(userId)
      }
      response.json({ item: personImage ? toResponse(personImage, images) : null })
    } catch (error) {
      next(error)
    }
  })

  router.post('/person-image', requireUploadAccount, upload.single('personImage'), async (request, response, next) => {
    let newImageKey: string | null = null
    let stored = false
    try {
      const userId = request.authUser.id
      if (!request.file) {
        response.status(400).json({ message: 'Vui lòng chọn ảnh toàn thân.' })
        return
      }
      await validateImageContent(request.file)
      const normalized = await sharp(request.file.buffer, { limitInputPixels: 24_000_000 })
        .rotate()
        .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        // effort 2: nhanh gấp đôi mức 4 mà dung lượng gần như bằng nhau; người dùng đang chờ bước này.
        .webp({ quality: 90, effort: 2 })
        .toBuffer({ resolveWithObject: true })

      newImageKey = await images.save(normalized.data, 'image/webp')
      const record: PersonImageRecord = {
        id: 'current',
        imageKey: newImageKey,
        width: normalized.info.width,
        height: normalized.info.height,
        warnings: parseWarnings(request.body.warnings),
        createdAt: new Date().toISOString(),
      }
      // The previous photo and its results move into the history; only photos pushed
      // past the history limit come back here.
      const dropped = await repository.upsertPersonImage(userId, record)
      // From here the new image is the user's current photo and must not be removed.
      stored = true
      startPhotoCheck(userId, newImageKey, normalized.data)
      await discardUnused(userId, dropped.filter((key) => key !== newImageKey), 'person_image_history_trimmed')
      response.status(201).json(toResponse(record, images))
    } catch (error) {
      if (newImageKey && !stored) await discardImages(cleanup, [newImageKey], 'person_image_upload_failed')
      next(error)
    }
  })

  router.delete('/person-image', async (request, response, next) => {
    try {
      const imageKey = await repository.deletePersonImage(request.authUser.id)
      await discardImages(cleanup, [imageKey], 'person_image_deleted')
      response.json({ deleted: Boolean(imageKey) })
    } catch (error) {
      next(error)
    }
  })

  router.get('/person-images', async (request, response, next) => {
    try {
      const items = await repository.listPersonImageHistory(request.authUser.id)
      response.json({ items: items.map((item) => toHistoryResponse(item, images)), max: MAX_PERSON_IMAGE_HISTORY })
    } catch (error) {
      next(error)
    }
  })

  /** Dùng lại một ảnh toàn thân cũ; kết quả thử đồ của ảnh đó quay về ô hiện tại. */
  router.post('/person-images/:id/activate', async (request, response, next) => {
    try {
      const id = request.params.id
      const record = UUID_PATTERN.test(id) ? await repository.activatePersonImage(request.authUser.id, id) : null
      if (!record) {
        response.status(404).json({ message: 'Không tìm thấy ảnh toàn thân này.' })
        return
      }
      response.json(toResponse(record, images))
    } catch (error) {
      next(error)
    }
  })

  router.delete('/person-images/:id', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      const id = request.params.id
      const keys = UUID_PATTERN.test(id) ? await repository.deletePersonImageHistory(userId, id) : null
      if (!keys) {
        response.status(404).json({ message: 'Không tìm thấy ảnh toàn thân này.' })
        return
      }
      await discardUnused(userId, keys, 'person_image_history_deleted')
      const items = await repository.listPersonImageHistory(userId)
      response.json({ items: items.map((item) => toHistoryResponse(item, images)), max: MAX_PERSON_IMAGE_HISTORY })
    } catch (error) {
      next(error)
    }
  })

  router.get('/saved-looks', async (request, response, next) => {
    try {
      response.json({ items: await repository.listSavedLooks(request.authUser.id) })
    } catch (error) {
      next(error)
    }
  })

  router.post('/saved-looks', async (request, response, next) => {
    try {
      const body = (request.body ?? {}) as { garmentIds?: unknown; savedAt?: unknown }
      const garmentIds = parseGarmentIds(body.garmentIds, MIN_LOOK_ITEMS)
      if (!garmentIds) {
        response.status(400).json({ message: `Bộ đã lưu cần từ ${MIN_LOOK_ITEMS} đến ${MAX_LOOK_ITEMS} món khác nhau.` })
        return
      }
      const savedAt = parseSavedAt(body.savedAt)
      if (savedAt === null) {
        response.status(400).json({ message: 'Thời điểm lưu không hợp lệ.' })
        return
      }
      const items = await repository.addSavedLook(request.authUser.id, garmentIds, MAX_SAVED_LOOKS, savedAt)
      // Bộ cũ chuyển từ máy lên (có savedAt) không phải hành động mới, không tính là tín hiệu.
      if (savedAt === undefined) await recordFeedback(request.authUser.id, 'saved', garmentIds)
      response.status(201).json({ items })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/saved-looks/:id', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      const id = request.params.id
      if (!UUID_PATTERN.test(id) || !(await repository.deleteSavedLook(userId, id))) {
        response.status(404).json({ message: 'Không tìm thấy bộ đã lưu.' })
        return
      }
      response.json({ items: await repository.listSavedLooks(userId) })
    } catch (error) {
      next(error)
    }
  })

  router.get('/worn-log', async (request, response, next) => {
    try {
      response.json({ items: await repository.listWornLog(request.authUser.id, utcDate(-WORN_LOG_DAYS)) })
    } catch (error) {
      next(error)
    }
  })

  router.put('/worn-log/:date', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      const date = parseWornDate(request.params.date)
      if (!date) {
        response.status(400).json({ message: 'Ngày ghi nhận không hợp lệ.' })
        return
      }
      const garmentIds = parseGarmentIds((request.body as { garmentIds?: unknown }).garmentIds, 1)
      if (!garmentIds) {
        response.status(400).json({ message: `Bộ đã mặc cần từ 1 đến ${MAX_LOOK_ITEMS} món khác nhau.` })
        return
      }
      const keepSince = utcDate(-WORN_LOG_DAYS)
      await repository.setWornDay(userId, date, garmentIds, keepSince)
      await recordFeedback(userId, 'worn', garmentIds)
      response.json({ items: await repository.listWornLog(userId, keepSince) })
    } catch (error) {
      next(error)
    }
  })

  /**
   * Tín hiệu từ thẻ gợi ý: applied (bấm Thử ngay/áp dụng), skipped (bấm Bộ khác),
   * swapped (đổi một món; removedId là món bị đổi đi, garmentIds là bộ trước khi đổi).
   */
  router.post('/outfit-feedback', async (request, response, next) => {
    try {
      const body = (request.body ?? {}) as { kind?: unknown; garmentIds?: unknown; removedId?: unknown }
      const kind = typeof body.kind === 'string' && (CLIENT_FEEDBACK_KINDS as readonly string[]).includes(body.kind)
        ? body.kind as FeedbackKind
        : null
      const garmentIds = parseGarmentIds(body.garmentIds, 1)
      if (!kind || !garmentIds) {
        response.status(400).json({ message: 'Tín hiệu gợi ý không hợp lệ.' })
        return
      }
      let removedId: string | null = null
      if (kind === 'swapped') {
        if (typeof body.removedId !== 'string' || !garmentIds.includes(body.removedId)) {
          response.status(400).json({ message: 'Thiếu món bị đổi.' })
          return
        }
        removedId = body.removedId
      }
      // Chưa cho phép phân tích tủ đồ thì không học gu từ hành vi.
      if (await repository.getWardrobeAnalysisConsent(request.authUser.id) !== true) {
        response.status(204).end()
        return
      }
      await repository.addFeedbackEvent(request.authUser.id, { kind, garmentIds, removedId }, feedbackKeepSince(), MAX_FEEDBACK_EVENTS)
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  /** Điểm gu của người dùng (từng món và từng cặp món), bộ máy gợi ý cộng vào khi xếp hạng. */
  router.get('/outfit-feedback/affinity', async (request, response, next) => {
    try {
      const allowed = await repository.getWardrobeAnalysisConsent(request.authUser.id) === true
      const events = allowed ? await repository.listFeedbackSince(request.authUser.id, feedbackKeepSince(), MAX_FEEDBACK_EVENTS) : []
      response.json(computeAffinity(events))
    } catch (error) {
      next(error)
    }
  })

  /** Hồ sơ gu phối đồ (bộ máy gợi ý trên máy chủ đọc từ đây). */
  router.get('/style-profile', async (request, response, next) => {
    try {
      response.json(await repository.getStyleProfile(request.authUser.id) ?? DEFAULT_STYLE_PROFILE)
    } catch (error) {
      next(error)
    }
  })

  router.put('/style-profile', async (request, response, next) => {
    try {
      const result = sanitizeStyleProfile(request.body)
      if ('error' in result) {
        response.status(400).json({ message: result.error })
        return
      }
      response.json(await repository.saveStyleProfile(request.authUser.id, result.profile))
    } catch (error) {
      next(error)
    }
  })

  /**
   * Cho phép phân tích tủ đồ: gửi ảnh món đồ cho AI chấm thuộc tính và học gu từ hành vi.
   * `consent` null nghĩa là chưa hỏi (client hiện lời hỏi trước lần gợi ý đầu tiên).
   */
  router.get('/wardrobe-analysis-consent', async (request, response, next) => {
    try {
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({ consent: await repository.getWardrobeAnalysisConsent(request.authUser.id) })
    } catch (error) {
      next(error)
    }
  })

  router.put('/wardrobe-analysis-consent', async (request, response, next) => {
    try {
      const allowed = (request.body as { consent?: unknown } | undefined)?.consent
      if (typeof allowed !== 'boolean') {
        response.status(400).json({ message: 'Lựa chọn phân tích tủ đồ không hợp lệ.' })
        return
      }
      response.json({ consent: await repository.setWardrobeAnalysisConsent(request.authUser.id, allowed) })
    } catch (error) {
      next(error)
    }
  })

  /** Trạng thái thiết lập ban đầu theo tài khoản; `status` null nghĩa là chưa hoàn tất/bỏ qua. */
  router.get('/onboarding', async (request, response, next) => {
    try {
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({ status: await repository.getOnboardingStatus(request.authUser.id) })
    } catch (error) {
      next(error)
    }
  })

  router.put('/onboarding', async (request, response, next) => {
    try {
      const status = (request.body as { status?: unknown } | undefined)?.status
      if (typeof status !== 'string' || !(ONBOARDING_STATUSES as readonly string[]).includes(status)) {
        response.status(400).json({ message: 'Trạng thái thiết lập không hợp lệ.' })
        return
      }
      response.json({ status: await repository.setOnboardingStatus(request.authUser.id, status as OnboardingStatus) })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/worn-log/:date', async (request, response, next) => {
    try {
      const userId = request.authUser.id
      const date = parseWornDate(request.params.date)
      if (!date) {
        response.status(400).json({ message: 'Ngày ghi nhận không hợp lệ.' })
        return
      }
      await repository.clearWornDay(userId, date)
      response.json({ items: await repository.listWornLog(userId, utcDate(-WORN_LOG_DAYS)) })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/user-data', async (request, response, next) => {
    try {
      const deleted = await repository.clearAllUserData(request.authUser.id)
      const keys = [...new Set([deleted.personImageKey, ...deleted.resultImageKeys, ...deleted.historyImageKeys])]
        .filter((key): key is string => Boolean(key))
      await discardImages(cleanup, keys, 'user_data_cleared')
      response.json({ deleted: true, deletedImageCount: keys.length })
    } catch (error) {
      next(error)
    }
  })

  return router
}
