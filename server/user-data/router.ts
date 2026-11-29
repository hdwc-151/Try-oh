import { CITIES } from '../starter/cities.js'
import { createWeatherReader } from '../starter/weather.js'
import { closetOptions, preview, validCloset } from '../starter/closet.js'
import { Router } from 'express'
import sharp from 'sharp'
import type { PersonImageRecord, PersonImageResponse } from './person-image.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { UserDataRepository } from './user-data-repository.js'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from '../storage/storage-cleanup.js'

const upload = createImageUpload(1)

const toResponse = (record: PersonImageRecord, images: ImageStorage): PersonImageResponse => ({
  id: 'current',
  imageUrl: images.publicUrl(record.imageKey),
  width: record.width,
  height: record.height,
  warnings: record.warnings,
  createdAt: record.createdAt,
})

const parseWarnings = (value: unknown): string[] => {
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((warning): warning is string => typeof warning === 'string')
      .map((warning) => warning.slice(0, 200))
      .slice(0, 5)
  } catch {
    return []
  }
}

export function createUserDataRouter(
  repository: UserDataRepository,
  images: ImageStorage,
  cleanup: StorageCleanup = new ImmediateStorageCleanup(images),
) {
  const router = Router()

  const readWeather = createWeatherReader()
  router.get('/weather/:city', async (req, res) => {
    const city = CITIES.find(c => c.id === req.params.city)
    if (!city) { res.status(404).json({ message: 'Thành phố chưa được hỗ trợ.' }); return }
    try { res.json(await readWeather(city)) }
    catch { res.status(503).json({ message: 'Chưa tải được dự báo. Bạn có thể nhập nhiệt độ.' }) }
  })
  router.get('/starter-closet', async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.json(closetOptions(await repository.getStarterCloset(req.authUser.id)))
  })
  router.put('/starter-closet', async (req, res) => {
    const { itemIds, revision } = req.body ?? {}
    if (!validCloset(itemIds) || !Number.isSafeInteger(revision) || revision < 0) {
      res.status(400).json({ message: 'Chọn ít nhất 4 món, gồm ít nhất một áo và một quần hoặc váy.' })
      return
    }
    if (!await repository.saveStarterCloset(req.authUser.id, itemIds, revision)) {
      res.status(409).json({ message: 'Tủ vừa được cập nhật trên thiết bị khác. Hãy tải lại lựa chọn.' })
      return
    }
    res.json(closetOptions({ itemIds, revision: revision + 1 }))
  })
  router.post('/starter-closet/preview', async (req, res) => {
    const result = preview(await repository.getStarterCloset(req.authUser.id), req.body ?? {})
    if (!result) { res.status(400).json({ message: 'Bộ đồ không khớp với các món trong tủ hiện tại.' }); return }
    res.json(result)
  })

  router.get('/person-image', async (request, response, next) => {
    try {
      const personImage = await repository.getPersonImage(request.authUser.id)
      response.json({ item: personImage ? toResponse(personImage, images) : null })
    } catch (error) {
      next(error)
    }
  })

  router.post('/person-image', upload.single('personImage'), async (request, response, next) => {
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
        .webp({ quality: 90, effort: 4 })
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
      const previousResultImageKeys = (await repository.listTryOnResults(userId))
        .flatMap((result) => result.imageKey ? [result.imageKey] : [])
      const previousKey = await repository.upsertPersonImage(userId, record)
      // From here the new image is the user's current photo and must not be removed.
      stored = true
      const candidates = [previousKey, ...previousResultImageKeys]
        .filter((key): key is string => Boolean(key) && key !== newImageKey)
      const savedChecks = await Promise.all(candidates.map((key) => repository.isImageKeySaved(userId, key)))
      const keysToDelete = candidates.filter((_key, index) => !savedChecks[index])
      await discardImages(cleanup, keysToDelete, 'person_image_replaced')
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

  router.delete('/user-data', async (request, response, next) => {
    try {
      const deleted = await repository.clearAllUserData(request.authUser.id)
      const keys = [deleted.personImageKey, ...deleted.resultImageKeys]
        .filter((key): key is string => Boolean(key))
      await discardImages(cleanup, keys, 'user_data_cleared')
      response.json({ deleted: true, deletedImageCount: keys.length })
    } catch (error) {
      next(error)
    }
  })

  return router
}
