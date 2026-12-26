import { randomUUID } from 'node:crypto'
import { Router, type Request, type RequestHandler } from 'express'
import multer from 'multer'
import { AuthError } from '../auth/auth-service.js'
import { createTokenBucketRateLimit } from '../http/rate-limit.js'
import { parseProductImport } from './product-import.js'
import { ShopInputError, parseShopProductEdit, parseShopProductInput } from './product-input.js'
import type { ShopProductRepository } from './product-repository.js'
import type { ShopProduct, ShopProductInput } from './types.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const LIST_LIMIT = 200

const canManage = (request: Request) => request.authUser.role === 'admin' || request.authUser.role === 'koc'
const requireManager: RequestHandler = (request, _response, next) => {
  next(canManage(request) ? undefined : new AuthError(403, 'Chỉ admin hoặc KOL/KOC được quản lý sản phẩm.'))
}

/** Dữ liệu cho người mua: không lộ link affiliate (luôn mua qua /go/:id) hay chủ sở hữu. */
const toPublic = (product: ShopProduct) => ({
  id: product.id,
  platform: product.platform,
  title: product.title,
  priceVnd: product.priceVnd,
  imageUrl: product.imageUrl,
  buyUrl: `/go/${product.id}`,
})

const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMPORT_BYTES, files: 1 } })

export const createShopRouter = (repository: ShopProductRepository) => {
  const router = Router()

  const loadOwned = async (request: Request): Promise<ShopProduct> => {
    const id = String(request.params.id)
    const product = UUID.test(id) ? await repository.findById(id) : null
    // Không phân biệt "không có" với "của người khác" để không dò được id.
    if (!product || (request.authUser.role !== 'admin' && product.ownerId !== request.authUser.id)) {
      throw new AuthError(404, 'Không tìm thấy sản phẩm.')
    }
    return product
  }

  // KOC đề xuất thì chờ admin/moderator duyệt (/api/admin/koc/products/:id/review); admin thêm thì bán ngay.
  const create = (request: Request, input: ShopProductInput) => repository.create({
    id: randomUUID(), ownerId: request.authUser.id, platform: 'shopee', ...input,
    status: request.authUser.role === 'admin' ? 'active' : 'pending',
  })

  router.get('/products', async (_request, response, next) => {
    try {
      response.json({ items: (await repository.listActive(LIST_LIMIT)).map(toPublic) })
    } catch (error) { next(error) }
  })

  router.get('/products/manage', requireManager, async (request, response, next) => {
    try {
      // Admin thấy mọi sản phẩm; KOC chỉ thấy sản phẩm của mình.
      const ownerId = request.authUser.role === 'admin' ? null : request.authUser.id
      response.json({ items: await repository.listManaged(ownerId, LIST_LIMIT) })
    } catch (error) { next(error) }
  })

  router.post('/products', requireManager, async (request, response, next) => {
    try {
      const input = parseShopProductInput(request.body ?? {})
      const product = await create(request, input)
      if (!product) throw new AuthError(409, 'Bạn đã thêm sản phẩm với link này rồi.')
      response.status(201).json(product)
    } catch (error) {
      if (error instanceof ShopInputError) { response.status(400).json({ message: error.message }); return }
      next(error)
    }
  })

  router.post('/products/import', requireManager, (request, response, next) => {
    importUpload.single('file')(request, response, async (uploadError: unknown) => {
      try {
        if (uploadError) {
          const tooLarge = uploadError instanceof multer.MulterError && uploadError.code === 'LIMIT_FILE_SIZE'
          response.status(400).json({ message: tooLarge ? 'File phải nhỏ hơn 2MB.' : 'Gửi đúng một file .xlsx hoặc .csv.' })
          return
        }
        if (!request.file) { response.status(400).json({ message: 'Chưa chọn file.' }); return }
        const parsed = await parseProductImport(request.file.buffer)
        let created = 0
        let duplicates = 0
        for (const item of parsed.items) {
          const { row: _row, ...input } = item
          if (await create(request, input)) created += 1
          else duplicates += 1
        }
        response.json({ created, duplicates, errors: parsed.errors })
      } catch (error) {
        if (error instanceof ShopInputError) { response.status(400).json({ message: error.message }); return }
        next(error)
      }
    })
  })

  router.patch('/products/:id', requireManager, async (request, response, next) => {
    try {
      const body: Record<string, unknown> = request.body ?? {}
      // Một route, hai việc: { status } để ẩn/hiện, hoặc { title, priceVnd, imageUrl } để sửa.
      if ('status' in body) {
        const status = body.status
        if (status !== 'active' && status !== 'hidden') { response.status(400).json({ message: 'Trạng thái không hợp lệ.' }); return }
        const product = await loadOwned(request)
        // Ẩn/hiện chỉ áp dụng cho sản phẩm đã duyệt; duyệt/từ chối đi qua hàng duyệt của admin.
        // setStatus kiểm tra lại trạng thái ngay trong câu UPDATE, phòng một lần sửa ảnh chạy song song.
        const updated = product.status === 'active' || product.status === 'hidden' ? await repository.setStatus(product.id, status) : null
        if (!updated) throw new AuthError(409, 'Sản phẩm đang chờ duyệt hoặc bị từ chối.')
        response.json(updated)
        return
      }
      const edit = parseShopProductEdit(body)
      const product = await loadOwned(request)
      // KOC đổi ảnh thì sản phẩm phải được duyệt lại; sửa tên/giá hoặc admin sửa thì giữ trạng thái.
      // Việc so ảnh cũ/mới nằm trong câu UPDATE để không lệch với lần duyệt hay ẩn/hiện chạy cùng lúc.
      const updated = await repository.update(product.id, edit, { requireReviewOnImageChange: request.authUser.role !== 'admin' })
      if (!updated) throw new AuthError(404, 'Không tìm thấy sản phẩm.')
      response.json(updated)
    } catch (error) {
      if (error instanceof ShopInputError) { response.status(400).json({ message: error.message }); return }
      next(error)
    }
  })

  router.delete('/products/:id', requireManager, async (request, response, next) => {
    try {
      const product = await loadOwned(request)
      await repository.delete(product.id)
      response.status(204).end()
    } catch (error) { next(error) }
  })

  return router
}

/**
 * GET /go/:id — đếm một lượt bấm rồi chuyển sang link affiliate. Không cần đăng nhập để link
 * chia sẻ ra ngoài vẫn chạy, nên click được ghi ẩn danh.
 */
/**
 * Ghi thêm lượt bấm cho bài KOC khi link mua có `?p=<bài>&i=<vị trí món>` (link trong bài KOC).
 * Nhận dữ liệu thô từ query; bên nhận tự kiểm tra bài và món.
 */
export type ShopClickAttribution = (productId: string, postId: unknown, position: unknown) => Promise<void>

export const createShopRedirectHandler = (repository: ShopProductRepository, onKocClick?: ShopClickAttribution): RequestHandler[] => [
  // Chặn bơm click theo IP.
  createTokenBucketRateLimit({ requestsPerMinute: 30, burst: 15, key: request => `shop-go:${request.ip ?? 'unknown'}`, message: 'Bạn bấm quá nhanh, thử lại sau ít phút.' }),
  async (request, response, next) => {
    try {
      const id = String(request.params.id)
      const product = UUID.test(id) ? await repository.findById(id) : null
      if (!product || product.status !== 'active') {
        response.status(404).type('text/plain; charset=utf-8').send('Sản phẩm không còn bán trên Fitsy.')
        return
      }
      // Ghi click không được làm hỏng lượt mua.
      await Promise.resolve(repository.recordClick(product.id, null)).catch((error: unknown) => {
        console.warn('[shop] Không ghi được click:', error instanceof Error ? error.message : 'Unknown error')
      })
      if (onKocClick && request.query.p !== undefined) {
        await onKocClick(product.id, request.query.p, request.query.i).catch((error: unknown) => {
          console.warn('[shop] Không ghi được click bài KOC:', error instanceof Error ? error.message : 'Unknown error')
        })
      }
      response.setHeader('Cache-Control', 'no-store')
      response.setHeader('Referrer-Policy', 'no-referrer')
      response.redirect(302, product.affiliateUrl)
    } catch (error) { next(error) }
  },
]
