import { Router, type RequestHandler } from 'express'
import sharp from 'sharp'
import { AuthError } from '../auth/auth-service.js'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { discardImages, type StorageCleanup } from '../storage/storage-cleanup.js'
import type { KocService } from './koc-service.js'
import { KOC_LIMITS } from './types.js'

const imageUpload = createImageUpload(KOC_LIMITS.images).array('images', KOC_LIMITS.images)

const requireKoc: RequestHandler = (request, _response, next) => {
  next(request.authUser.role === 'koc' ? undefined : new AuthError(403, 'Chỉ tài khoản KOL/KOC dùng được KOC Studio.'))
}

const parseData = (value: unknown): unknown => {
  if (typeof value !== 'string') return value ?? {}
  try {
    return JSON.parse(value) as unknown
  } catch {
    throw new AuthError(400, 'Dữ liệu bài đăng không hợp lệ.')
  }
}

/** KOC Studio: /api/koc (chỉ role 'koc'). */
export function createKocRouter(service: KocService, images: ImageStorage, cleanup: StorageCleanup) {
  const router = Router()
  router.use((_request, response, next) => { response.setHeader('Cache-Control', 'private, no-store'); next() })
  router.use(requireKoc)

  router.get('/posts', async (request, response, next) => {
    try {
      response.json({ items: await service.listOwn(request.authUser) })
    } catch (error) { next(error) }
  })

  router.get('/products', async (request, response, next) => {
    try {
      response.json({ items: await service.taggableProducts(request.authUser) })
    } catch (error) { next(error) }
  })

  // Số liệu ẩn danh: ?days=7|30 (tổng), ?days=7|30|all (từng bài).
  router.get('/stats', async (request, response, next) => {
    try {
      response.json(await service.stats(request.authUser, request.query.days))
    } catch (error) { next(error) }
  })

  router.get('/posts/:id/stats', async (request, response, next) => {
    try {
      response.json(await service.postStats(request.authUser, String(request.params.id), request.query.days))
    } catch (error) { next(error) }
  })

  router.post('/posts', imageUpload, async (request, response, next) => {
    const savedKeys: string[] = []
    try {
      const files = Array.isArray(request.files) ? request.files : []
      if (!files.length || files.length > KOC_LIMITS.images) {
        response.status(400).json({ message: `Chọn 1–${KOC_LIMITS.images} ảnh cho bài.` })
        return
      }
      const data = parseData(request.body?.data)
      const imageUrls: string[] = []
      for (const file of files) {
        await validateImageContent(file)
        const optimized = await sharp(file.buffer).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer()
        const key = await images.save(optimized, 'image/webp')
        savedKeys.push(key)
        imageUrls.push(images.publicUrl(key))
      }
      const post = await service.createDraft(request.authUser, imageUrls, data)
      savedKeys.length = 0
      response.status(201).json(post)
    } catch (error) {
      await discardImages(cleanup, savedKeys, 'koc_post_upload_failed')
      next(error)
    }
  })

  router.patch('/posts/:id', async (request, response, next) => {
    try {
      response.json(await service.updateDraft(request.authUser, String(request.params.id), request.body))
    } catch (error) { next(error) }
  })

  router.post('/posts/:id/submit', async (request, response, next) => {
    try {
      response.json(await service.submit(request.authUser, String(request.params.id)))
    } catch (error) { next(error) }
  })

  router.post('/posts/:id/withdraw', async (request, response, next) => {
    try {
      response.json(await service.withdraw(request.authUser, String(request.params.id)))
    } catch (error) { next(error) }
  })

  router.delete('/posts/:id', async (request, response, next) => {
    try {
      await service.deletePost(request.authUser, String(request.params.id))
      response.status(204).end()
    } catch (error) { next(error) }
  })

  return router
}

/**
 * Bảng tin KOC: /api/koc-feed (mọi tài khoản đã đăng nhập).
 * - GET /posts?ids=a,b,c -> { items: KocPublicPost[] } phần KOC của bài trên bảng tin (chỉ bài đã đăng).
 * - GET /inspiration?cursor=&style=&occasion=&following=1&saved=1&limit= -> KocFeedPage ("Cảm hứng").
 * - GET /posts/:id -> KocFeedPost; POST|DELETE /posts/:id/save; POST /posts/:id/items/:position/report.
 * - GET|POST /wishlist, DELETE /wishlist/:productId ("Muốn mua").
 */
export function createKocFeedRouter(service: KocService) {
  const router = Router()
  router.use((_request, response, next) => { response.setHeader('Cache-Control', 'private, no-store'); next() })
  router.get('/posts', async (request, response, next) => {
    try {
      const raw = typeof request.query.ids === 'string' ? request.query.ids : ''
      response.json({ items: await service.publicPosts(raw.split(',').map(id => id.trim()).filter(Boolean)) })
    } catch (error) { next(error) }
  })

  router.get('/inspiration', async (request, response, next) => {
    try {
      response.json(await service.inspiration(request.authUser, request.query as Record<string, unknown>))
    } catch (error) { next(error) }
  })

  router.get('/posts/:id', async (request, response, next) => {
    try {
      response.json(await service.feedPost(request.authUser, String(request.params.id)))
    } catch (error) { next(error) }
  })

  router.post('/posts/:id/save', async (request, response, next) => {
    try {
      response.json(await service.savePost(request.authUser, String(request.params.id)))
    } catch (error) { next(error) }
  })

  router.delete('/posts/:id/save', async (request, response, next) => {
    try {
      response.json(await service.unsavePost(request.authUser, String(request.params.id)))
    } catch (error) { next(error) }
  })

  router.post('/posts/:id/items/:position/report', async (request, response, next) => {
    try {
      response.json(await service.reportItem(request.authUser, String(request.params.id), String(request.params.position), request.body))
    } catch (error) { next(error) }
  })

  router.get('/wishlist', async (request, response, next) => {
    try {
      response.json({ items: await service.wishlist(request.authUser) })
    } catch (error) { next(error) }
  })

  router.post('/wishlist', async (request, response, next) => {
    try {
      response.json(await service.addToWishlist(request.authUser, request.body))
    } catch (error) { next(error) }
  })

  router.delete('/wishlist/:productId', async (request, response, next) => {
    try {
      response.json(await service.removeFromWishlist(request.authUser, String(request.params.productId)))
    } catch (error) { next(error) }
  })

  return router
}
