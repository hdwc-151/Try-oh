import { Router, type RequestHandler } from 'express'
import { AuthError } from '../auth/auth-service.js'
import { isReviewer, type KocService } from './koc-service.js'

const requireReviewer: RequestHandler = (request, _response, next) => {
  next(isReviewer(request.authUser) ? undefined : new AuthError(403, 'Chỉ admin hoặc kiểm duyệt viên được duyệt bài.'))
}

/** Duyệt bài KOC và sản phẩm KOC đề xuất: /api/admin/koc (admin hoặc moderator). */
export function createKocAdminRouter(service: KocService) {
  const router = Router()
  router.use((_request, response, next) => { response.setHeader('Cache-Control', 'private, no-store'); next() })
  router.use(requireReviewer)

  router.get('/posts', async (request, response, next) => {
    try {
      const queue = request.query.queue === 'sampled' ? 'sampled' : 'pending'
      response.json({ items: await service.queue(request.authUser, queue) })
    } catch (error) { next(error) }
  })

  router.post('/posts/:id/review', async (request, response, next) => {
    try {
      response.json(await service.reviewPost(request.authUser, String(request.params.id), request.body))
    } catch (error) { next(error) }
  })

  router.get('/products', async (request, response, next) => {
    try {
      response.json({ items: await service.productQueue(request.authUser) })
    } catch (error) { next(error) }
  })

  router.post('/products/:id/review', async (request, response, next) => {
    try {
      response.json(await service.reviewProduct(request.authUser, String(request.params.id), request.body))
    } catch (error) { next(error) }
  })

  return router
}
