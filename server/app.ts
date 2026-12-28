import { LocalAttributeModel } from './garments/local-attribute-model.js'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { publicPollOwner, publicPollReader } from './social/shared-poll-router.js'
import compression from 'compression'
import express, { type ErrorRequestHandler } from 'express'
import { randomUUID } from 'node:crypto'
import multer from 'multer'
import type { GarmentRepository } from './garments/garment-repository.js'
import type { ImageStorage } from './storage/image-storage.js'
import type { UserDataRepository } from './user-data/user-data-repository.js'
import { createGarmentRouter } from './garments/router.js'
import { GarmentAttributeAnalyzer } from './garments/attribute-analyzer.js'
import { createUserDataRouter } from './user-data/router.js'
import type { PhotoCheck } from './photo-check/face-photo-check.js'
import { historyImageKeys } from './user-data/person-image.js'
import { createGenerationRateLimit, createGenerationRouter } from './generations/router.js'
import { createMockImageRouter } from './providers/mock-images-router.js'
import type { ImageProvider } from './providers/image-provider.js'
import { ImageProviderError } from './providers/image-provider-error.js'
import type { AuthBackend } from './auth/auth-backend.js'
import { AuthError } from './auth/auth-service.js'
import { createAuthRouter, createRequireAuth, SESSION_COOKIE } from './auth/auth-http.js'
import type { OAuthStateStore } from './auth/oauth-store.js'
import { createGoogleOAuth } from './auth/google-oauth.js'
import { GarmentExtractorService } from './garments/garment-extractor.js'
import { AiQueueBusyError } from './providers/ai-concurrency.js'
import { createSpendingCeiling } from './providers/spending-ceiling.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from './storage/storage-cleanup.js'
import { createRecommendationRouter } from './recommendations/router.js'
import { isThumbnailKey, isThumbnailWidth, ThumbnailService } from './storage/thumbnails.js'
import type { SocialService } from './social/social-service.js'
import { createSocialRouter } from './social/router.js'
import { runtimeConfig } from './config/runtime-config.js'
import { redirectToAppDomain } from './http/canonical-host.js'
import { requireMutationHeader, setSecurityHeaders } from './http/security.js'
import { reportError } from './observability.js'
import type { AdminService } from './admin/admin-service.js'
import { createAdminRouter } from './admin/router.js'
import {
  createTokenBucketRateLimit,
  MemoryRateLimitStore,
  rateLimitIdentity,
  type RateLimitStore,
} from './http/rate-limit.js'
import { CreditService } from './credits/credit-service.js'
import { MemoryCreditRepository } from './credits/memory-credit-repository.js'
import { PlanService } from './plans/plan-service.js'
import { MemoryPlanRepository } from './plans/memory-plan-repository.js'
import { createPlanRouter } from './plans/router.js'
import { createFeedbackRouter } from './feedback/router.js'
import { createSmtpMailer } from './feedback/mailer.js'
import type { BillingService } from './billing/billing-service.js'
import { createBillingRouter, createBillingWebhookRouter } from './billing/router.js'
import { generationIdempotency, generationReceipt } from './http/generation-idempotency.js'
import { MemoryGenerationRequestStore, type GenerationRequestStore } from './services/generation-requests.js'
import { LivePreviewService } from './live-preview/service.js'
import { MemoryLivePreviewRepository } from './live-preview/repository.js'
import { createLivePreviewRouter } from './live-preview/router.js'
import { MemoryShopProductRepository, type ShopProductRepository } from './shop/product-repository.js'
import { createShopRedirectHandler, createShopRouter } from './shop/router.js'
import type { KocService } from './koc/koc-service.js'
import { createKocFeedRouter, createKocRouter } from './koc/koc-router.js'
import { createKocAdminRouter } from './koc/koc-admin-router.js'
import { defaultFeatureFlags, FeatureFlagService, requireFeature } from './features/feature-flag-service.js'
import { MemoryFeatureFlagStore } from './features/feature-flag-store.js'
import { createFeatureConfigRouter, createFeatureFlagAdminRouter } from './features/router.js'
import type { FeatureKey } from './features/types.js'
import { ProductImageFetcher } from './shop/product-image-fetcher.js'

export function createApp(
  repository: GarmentRepository,
  userDataRepository: UserDataRepository,
  images: ImageStorage,
  _uploadDirectory: string,
  imageProvider: ImageProvider,
  authService: AuthBackend,
  secureCookies = false,
  garmentExtractor?: GarmentExtractorService,
  social?: SocialService,
  admin?: AdminService,
  rateLimitStore?: RateLimitStore,
  creditService?: CreditService,
  planService?: PlanService,
  billingService?: BillingService,
  readinessCheck?: () => Promise<void>,
  storageCleanup?: StorageCleanup,
  livePreviewService?: LivePreviewService,
  oauthStateStore?: OAuthStateStore,
  shopProductRepository?: ShopProductRepository,
  generationRequests: GenerationRequestStore = new MemoryGenerationRequestStore(),
  kocService?: KocService,
  featureFlags: FeatureFlagService = new FeatureFlagService(new MemoryFeatureFlagStore(), defaultFeatureFlags(runtimeConfig.featureKoc)),
  photoCheck?: PhotoCheck,
  /** Dùng chung với phần tạo sẵn ảnh thu nhỏ khi lưu, để ảnh vừa lưu không bị thu nhỏ hai lần. */
  thumbnails: ThumbnailService = new ThumbnailService(images),
) {
  const feature = (key: FeatureKey) => requireFeature(featureFlags, key)
  const kocEnabled = () => featureFlags.isEnabled('koc')
  const shopProducts = shopProductRepository ?? new MemoryShopProductRepository()
  const cleanup = storageCleanup ?? new ImmediateStorageCleanup(images)
  const app = express()
  const signedImageTtlSeconds = Math.min(3_600, Math.max(60, Number(process.env.R2_SIGNED_READ_TTL_SECONDS ?? 300) || 300))
  const ownImageKeyRequests = new Map<string, Promise<Set<string>>>()
  const thumbnailWaitMs = Number(process.env.THUMBNAIL_WAIT_MS ?? 1500)
  const sharedRateLimits = rateLimitStore ?? new MemoryRateLimitStore()
  const plans = planService ?? new PlanService(new MemoryPlanRepository())
  const credits = creditService ?? new CreditService(new MemoryCreditRepository(), plans)
  // Without a configured service the routes still answer, reporting the feature as disabled.
  const livePreview = livePreviewService ?? new LivePreviewService(new MemoryLivePreviewRepository(), plans, repository, images, null)
  app.disable('x-powered-by')
  if (runtimeConfig.trustProxyHops) app.set('trust proxy', runtimeConfig.trustProxyHops)
  app.use(setSecurityHeaders)
  // JSON và JS/CSS nén gzip/brotli trước khi gửi (danh sách, snapshot mạng xã hội nhỏ đi 70–90%).
  // Ảnh đã là định dạng nén nên bỏ qua.
  app.use(compression({
    threshold: 1024,
    filter: (request, response) => !request.path.startsWith('/uploads/') && compression.filter(request, response),
  }))
  app.use((request, response, next) => {
    const startedAt = performance.now()
    const incomingId = request.get('x-request-id')
    const requestId = incomingId && /^[a-zA-Z0-9_-]{8,100}$/.test(incomingId) ? incomingId : randomUUID()
    response.locals.requestId = requestId
    response.setHeader('X-Request-ID', requestId)
    response.on('finish', () => {
      const durationMs = Math.round(performance.now() - startedAt)
      if (durationMs >= 1_000 || response.statusCode >= 400) {
        console.info(JSON.stringify({ type: 'http_request', requestId, method: request.method, path: request.path, status: response.statusCode, durationMs }))
      }
    })
    next()
  })
  app.use(redirectToAppDomain(runtimeConfig.appBaseUrl, process.env.RENDER_EXTERNAL_URL?.trim()))
  // The per-session bucket below runs before authentication, so its key is an
  // unverified credential. This IP ceiling always applies and stops a client
  // from minting fresh buckets by rotating fake tokens, while still leaving
  // headroom for many real users behind one carrier-grade NAT address.
  app.use('/api', createTokenBucketRateLimit({
    requestsPerMinute: runtimeConfig.apiIpRequestsPerMinute,
    burst: runtimeConfig.apiIpBurst,
    key: (request) => `ip-ceiling:${rateLimitIdentity.ip(request)}`,
    skip: (request) => request.path === '/health',
  }))
  app.use('/api', createTokenBucketRateLimit({
    requestsPerMinute: runtimeConfig.apiRequestsPerMinute,
    burst: runtimeConfig.apiBurst,
    // Authenticated mobile/web users get an isolated bucket even when many of
    // them share one carrier-grade NAT address. The limiter hashes this value.
    key: (request) => {
      const bearer = request.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
      if (bearer) return `session:${bearer}`
      const sessionCookie = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`))
      if (sessionCookie) return `session:${sessionCookie.slice(SESSION_COOKIE.length + 1)}`
      return `ip:${rateLimitIdentity.ip(request)}`
    },
    skip: (request) => request.path === '/health',
  }))
  // Đếm riêng với /api và gấp đôi, vì một màn lưới ảnh tải hàng chục ảnh cùng lúc.
  app.use('/uploads', createTokenBucketRateLimit({
    requestsPerMinute: runtimeConfig.apiIpRequestsPerMinute * 2,
    burst: runtimeConfig.apiIpBurst * 2,
  }))
  app.use(express.json({ limit: '32kb' }))
  app.use('/api', (request, response, next) => {
    // Express 5 leaves `body` undefined when no JSON was sent; handlers read fields
    // from it directly, so a body-less POST must be a validation error, not a crash.
    if (request.body === undefined) request.body = {}
    // API responses are per-user data and must never be stored by shared caches.
    response.setHeader('Cache-Control', 'private, no-store')
    next()
  })
  if (billingService) app.use('/api/billing/webhooks', createBillingWebhookRouter(billingService))
  app.use('/api', requireMutationHeader)

  const spendingCeiling = createSpendingCeiling(sharedRateLimits, runtimeConfig.aiDailyRequestLimit)
  const extractor =
    garmentExtractor ??
    new GarmentExtractorService(images, {
      isMock: process.env.IMAGE_PROVIDER === 'mock',
      openrouterApiKey: process.env.OPENROUTER_API_KEY,
      fluxModel: process.env.OPENROUTER_IMAGE_MODEL,
      visionModel: process.env.OPENROUTER_VISION_MODEL,
      taggingModel: process.env.OPENROUTER_TAGGING_MODEL,
      taggingReasoning: process.env.OPENROUTER_TAGGING_REASONING,
      vilaoApiKey: process.env.VILAO_API_KEY,
      vilaoTaggingModel: process.env.VILAO_TAGGING_MODEL,
      vilaoVisionModel: process.env.VILAO_VISION_MODEL,
      vilaoSingleItemImageModel: process.env.VILAO_SINGLE_ITEM_IMAGE_MODEL,
      vilaoOutfitItemImageModel: process.env.VILAO_OUTFIT_ITEM_IMAGE_MODEL,
      spendingCeiling,
    })
  const attributeAnalyzer = new GarmentAttributeAnalyzer(
    repository,
    images,
    () => extractor,
    async (userId) => await userDataRepository.getWardrobeAnalysisConsent(userId) === true,
    sharedRateLimits,
  )
  // Model mở chạy trên máy chủ điền kiểu món/độ ôm/chất liệu còn thiếu (tắt mặc định, xem LOCAL_ATTRIBUTE_MODEL).
  // Ảnh không rời máy chủ nên chạy cả khi chưa hỏi; chỉ dừng khi người dùng đã từ chối phân tích tủ đồ.
  const localAttributes = new LocalAttributeModel(
    repository,
    images,
    async (userId) => await userDataRepository.getWardrobeAnalysisConsent(userId) !== false,
  )
  // Món cũ của mọi tài khoản: quét một lần sau khi khởi động (chỉ khi model bật).
  localAttributes.scheduleStartupBackfill()

  app.get('/api/health', async (_request, response) => {
    try {
      await readinessCheck?.()
      // L2: chỉ trả 12 ký tự đầu của commit, đủ để script deploy đối chiếu.
      response.json({ status: 'ok', ready: true, revision: (process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT)?.slice(0, 12) ?? null })
    } catch {
      response.status(503).json({ status: 'degraded', ready: false })
    }
  })
  const resolveUser = admin ? (user: Parameters<AdminService['resolveAuthenticatedUser']>[0]) => admin.resolveAuthenticatedUser(user) : undefined
  // Khi luồng KOC tắt, tài khoản KOC dùng app như người dùng thường (không quản lý sản phẩm, không vào KOC Studio).
  const asRegularUser = <T extends { role: string }>(user: T): T => (user.role === 'koc' ? { ...user, role: 'user' } : user)
  const decorateUser = async (user: Parameters<AdminService['resolveAuthenticatedUser']>[0]) => {
    const resolved = resolveUser ? await resolveUser(user) : user
    return (await kocEnabled()) ? resolved : asRegularUser(resolved)
  }
  const collectAccountImages = async (userId: string) => {
    const [garments, person, results, outfits, history, socialKeys, kocKeys] = await Promise.all([
      repository.list(userId),
      userDataRepository.getPersonImage(userId),
      userDataRepository.listTryOnResults(userId),
      userDataRepository.listSavedOutfits(userId),
      userDataRepository.listPersonImageHistory(userId),
      social ? social.listUserImageKeys(userId) : Promise.resolve([] as string[]),
      kocService ? kocService.listUserImageKeys(userId) : Promise.resolve([] as string[]),
    ])
    const imageKeys = [
      ...garments.flatMap(item => [item.frontOriginalKey, item.frontProcessedKey, item.backOriginalKey, item.backProcessedKey]),
      person?.imageKey,
      ...results.map(item => item.imageKey),
      ...outfits.flatMap(item => [item.frontImageKey, item.backImageKey]),
      ...historyImageKeys(history),
      ...socialKeys,
      ...kocKeys,
    ].filter((key): key is string => Boolean(key))
    return { garments, imageKeys }
  }
  const deleteAccountData = async (user: Express.Request['authUser'], token: string | null) => {
    if (!authService.deleteAccount) throw new AuthError(501, 'Xóa tài khoản chưa được hỗ trợ.')
    // Xếp hàng dọn ảnh trước: xoá tài khoản xong thì database đã cascade mất các dòng trỏ tới ảnh.
    const before = await collectAccountImages(user.id)
    const imageKeys = new Set(before.imageKeys)
    await admin?.queueAccountImages(imageKeys)
    await admin?.rememberDeletedAccount(user)

    await authService.deleteAccount(user.id, token)

    try {
      // Ảnh lưu trong lúc đang xoá. PostgreSQL đã cascade các dòng này; ở đó trigger của migration 046 xếp hàng chúng.
      const after = await collectAccountImages(user.id)
      for (const key of after.imageKeys) imageKeys.add(key)
      // PostgreSQL cascades these from auth.users; SQLite needs explicit cleanup.
      await social?.deleteUserData(user.id)
      await kocService?.deleteUserData(user.id)
      await Promise.all(after.garments.map(item => repository.delete(user.id, item.id)))
      await userDataRepository.clearAllUserData(user.id)
      await generationRequests.deleteUser(user.id)
    } catch (error) {
      console.error('[account.delete] Database cleanup needs retry:', error instanceof Error ? error.message : 'Unknown error')
    }
    // Durable in production: failed object deletions are retried in the background.
    await discardImages(cleanup, imageKeys, 'account_deleted')
    imageProvider.clearCache?.()
  }
  // Google sends people back to this server, not to Supabase, so its consent
  // screen shows this site's domain. Absent credentials simply leave the button hidden.
  const googleOAuth = createGoogleOAuth(new URL('/api/auth/oauth/callback', runtimeConfig.appBaseUrl).toString())
  const requireAuth = createRequireAuth(authService, secureCookies, runtimeConfig.authSessionDays, decorateUser)
  // Trước router auth: đổi xong thì không còn biết email cũ.
  if (admin) app.post('/api/auth/change-email', requireAuth, async (request, _response, next) => {
    await admin.rememberReleasedEmail(request.authUser)
    next()
  })
  app.use('/api/auth', createAuthRouter(authService, secureCookies, runtimeConfig.authSessionDays, decorateUser, sharedRateLimits, deleteAccountData, googleOAuth, oauthStateStore))
  // Cờ tính năng: web/app đọc công khai để ẩn giao diện; admin bật/tắt không cần build lại.
  app.use('/api/config', createFeatureConfigRouter(featureFlags))
  app.use('/api/admin/feature-flags', requireAuth, createFeatureFlagAdminRouter(featureFlags, admin))

  const getOwnImageKeys = (userId: string) => {
    const pending = ownImageKeyRequests.get(userId)
    if (pending) return pending
    const request = Promise.all([
      repository.list(userId),
      userDataRepository.getPersonImage(userId),
      userDataRepository.listTryOnResults(userId),
      userDataRepository.listSavedOutfits(userId),
      userDataRepository.listPersonImageHistory(userId),
    ]).then(([garments, person, results, outfits, history]) => new Set([
      ...garments.flatMap((item) => [
        item.frontOriginalKey, item.frontProcessedKey, item.backOriginalKey, item.backProcessedKey,
      ]),
      person?.imageKey,
      ...history.map((item) => item.imageKey),
      ...results.map((item) => item.imageKey),
      ...outfits.flatMap((item) => [item.frontImageKey, item.backImageKey]),
    ].filter((value): value is string => Boolean(value))))
    ownImageKeyRequests.set(userId, request)
    const scheduleCleanup = () => {
      setTimeout(() => {
        if (ownImageKeyRequests.get(userId) === request) ownImageKeyRequests.delete(userId)
      }, 500)
    }
    void request.then(scheduleCleanup, scheduleCleanup)
    return request
  }

  // Check the current sharing policy before signing each URL.
  // Ảnh bài KOC chưa đăng (nháp, chờ duyệt, bị từ chối, hẹn giờ): chủ bài và admin/moderator xem được.
  // P1: kiểm quyền một ảnh của người khác tốn nhiều truy vấn, mà bảng tin tải hàng chục ảnh mỗi lần. Nhớ kết quả
  // "được xem" theo (người xem, khoá ảnh) trong thời gian ngắn hơn thời gian trình duyệt đã được phép giữ chính
  // lượt chuyển hướng đó (Cache-Control ở dưới), nên không mở thêm quyền nào; kết quả "không được xem" không nhớ.
  const imageGrantTtlMs = Math.min(60_000, Math.max(0, (signedImageTtlSeconds - 30) * 1000))
  const imageGrants = new Map<string, number>()
  const canReadImageUncached = async (user: Express.Request['authUser'], key: string): Promise<boolean> => (social
    ? await social.canReadImage(user.id, key)
    : (await getOwnImageKeys(user.id)).has(key)) || Boolean(await kocService?.canReadImage(user, key))
    // Admin/moderator duyệt báo cáo: xem được ảnh nội dung của người đang bị báo cáo, kể cả bài đã ẩn, bình chọn đã kết thúc.
    || ((user.role === 'admin' || user.role === 'moderator') && Boolean(await social?.isReportedImage?.(key)))
  const canReadImage = async (user: Express.Request['authUser'], key: string): Promise<boolean> => {
    const cacheKey = `${user.id}\n${key}`
    const now = Date.now()
    const until = imageGrants.get(cacheKey)
    if (until !== undefined) {
      if (until > now) return true
      imageGrants.delete(cacheKey)
    }
    const allowed = await canReadImageUncached(user, key)
    if (allowed && imageGrantTtlMs > 0) {
      if (imageGrants.size >= 20_000) imageGrants.delete(imageGrants.keys().next().value as string)
      imageGrants.set(cacheKey, now + imageGrantTtlMs)
    }
    return allowed
  }

  app.get('/uploads/:key', requireAuth, async (request, response, next) => {
    try {
      const rawKey = request.params.key
      if (typeof rawKey !== 'string') {
        response.status(400).end()
        return
      }
      let key: string
      try {
        key = decodeURIComponent(rawKey)
      } catch {
        response.status(400).end()
        return
      }
      // Ảnh thu nhỏ chỉ được xin qua `?w=` trên khoá gốc, nên quyền xem luôn kiểm trên ảnh gốc.
      if (isThumbnailKey(key) || !(await canReadImage(request.authUser, key))) {
        response.status(404).end()
        return
      }
      response.vary('Authorization')
      response.vary('Cookie')
      const width = request.query.w
      // true khi xin ảnh thu nhỏ nhưng phải trả tạm ảnh gốc: cache ngắn để lần sau lấy được bản nhỏ.
      let servedFallback = false
      if (isThumbnailWidth(width) && thumbnails.supported) {
        try {
          const thumbnail = await thumbnails.ensureWithin(key, Number(width) as Parameters<ThumbnailService['ensure']>[1], thumbnailWaitMs)
          if (thumbnail) key = thumbnail
          else servedFallback = true
        } catch (error) {
          servedFallback = true
          // Không tạo được (ảnh gốc hỏng, storage lỗi): vẫn trả ảnh gốc thay vì làm vỡ ảnh.
          console.warn('[thumbnail] fallback to original:', error instanceof Error ? error.message : 'Unknown error')
        }
      }
      // Normal display traffic goes straight to R2. The explicit proxy mode is reserved
      // for the rare browser-side image processing path that needs a same-origin response.
      if (images.createReadUrl && (images.isDirectReadReady?.() ?? true) && request.query.proxy !== '1') {
        try {
          const signedUrl = await images.createReadUrl(key, signedImageTtlSeconds)
          response.setHeader('Cache-Control', servedFallback ? 'private, max-age=30' : `private, max-age=${Math.max(30, signedImageTtlSeconds - 30)}`)
          response.redirect(302, signedUrl)
          return
        } catch {
          // Availability wins over the optimization: stream the image if URL signing fails.
        }
      }
      response.setHeader('Cache-Control', servedFallback ? 'private, max-age=30' : 'private, max-age=86400, immutable')
      if (images.openStream) {
        const image = await images.openStream(key)
        response.type(image.mimeType)
        if (image.contentLength !== undefined) response.setHeader('Content-Length', String(image.contentLength))
        // pipeline dừng và giải phóng luồng đọc khi client ngắt kết nối (chờ 'drain' thì treo mãi).
        await pipeline(Readable.from(image.body), response).catch((error: unknown) => {
          if (!response.destroyed && !response.headersSent) throw error
        })
      } else {
        const image = await images.read(key)
        response.type(image.mimeType).send(image.buffer)
      }
    } catch (error) {
      next(error)
    }
  })
  // Link mua công khai (chia sẻ ra ngoài được), nằm ngoài /api nên đăng ký trước SPA fallback.
  // L4: link mua khi cửa hàng đang tắt cũng là "không còn bán" (404), không phải lỗi máy chủ (503).
  app.get('/go/:id', async (_request, response, next) => {
    try {
      if (await featureFlags.isEnabled('shop')) { next(); return }
      response.status(404).type('text/plain; charset=utf-8').send('Sản phẩm không còn bán trên Fitsy.')
    } catch (error) { next(error) }
  }, ...createShopRedirectHandler(shopProducts, kocService ? (productId, postId, position) => kocService.recordClick(productId, postId, position) : undefined))
  app.use('/api/shop', requireAuth, feature('shop'), createShopRouter(shopProducts))
  app.use('/api/public-polls', publicPollReader(userDataRepository.publicPolls, images, secureCookies))
  app.use('/api/shared-polls', requireAuth, publicPollOwner(userDataRepository.publicPolls))
  if (kocService) {
    app.use('/api/koc-feed', requireAuth, feature('koc'), createKocFeedRouter(kocService))
    app.use('/api/koc', requireAuth, feature('koc'), createKocRouter(kocService, images, cleanup))
    app.use('/api/admin/koc', requireAuth, feature('koc'), createKocAdminRouter(kocService))
  }
  if (social) {
    // Tắt "Mạng xã hội" chỉ chặn tính năng mạng xã hội; hồ sơ của chính mình (snapshot, ảnh đại diện,
    // cài đặt, danh sách thông báo, đánh dấu đã đọc) vẫn dùng được để trang Cá nhân không hỏng.
    const socialOwnProfile = (request: express.Request) =>
      (request.method === 'GET' && (request.path === '/' || request.path === '/notifications'))
      || request.path === '/avatar'
      || (request.method === 'POST' && (request.path === '/settings' || request.path === '/notification-read'))
    const socialGate: express.RequestHandler = (request, response, next) => {
      if (socialOwnProfile(request)) { next(); return }
      void feature('social')(request, response, next)
    }
    // Chỉ chặn theo dõi mới; bỏ theo dõi vẫn dùng được khi cờ tắt.
    app.post('/api/social/follow', requireAuth, feature('follow'))
    app.use('/api/social', requireAuth, socialGate, createSocialRouter(social, images, cleanup, {
      kocEnabled,
      // Xoá bài KOC từ bảng tin: KocService gỡ dòng social, xoá bài KOC và ảnh.
      deleteKocPost: kocService ? (userId: string, postId: string) => kocService.deleteFromSocial(userId, postId) : undefined,
    }))
  }
  if (admin) app.use('/api/admin', requireAuth, createAdminRouter(admin, social))
  // Tắt "Thanh toán" chỉ chặn tạo đơn mới; webhook và tra cứu đơn cũ vẫn chạy.
  app.post('/api/billing/checkout', requireAuth, feature('billing'))
  if (billingService) app.use('/api/billing', requireAuth, createBillingRouter(billingService, sharedRateLimits, admin ? user => admin.recordAudit(user, 'billing.ledger_exported', user.id, {}) : undefined))
  app.use('/api/plans', requireAuth, createPlanRouter(plans))
  // Một router, hai cổng: trong app (đã đăng nhập) và ở trang chủ (khách, phải nhập email liên hệ).
  const feedbackRouter = createFeedbackRouter(createSmtpMailer(), { to: process.env.FEEDBACK_TO_EMAIL, rateLimits: sharedRateLimits })
  app.use('/api/feedback', requireAuth, feedbackRouter)
  app.use('/api/support', feedbackRouter)
  // Retry receipts bypass both AI rate limits and the daily spend ceiling.
  app.get('/api/generations/receipt', requireAuth, generationReceipt(generationRequests))
  app.post('/api/generations/angles/:angle', requireAuth, feature('try_on'), generationIdempotency(generationRequests, true, createGenerationRateLimit(sharedRateLimits)))
  app.post('/api/live-preview/sessions', requireAuth, feature('live_preview'))
  app.post('/api/garments/ai-extract', requireAuth, feature('ai_extract'))
  app.use('/api/live-preview', requireAuth, createLivePreviewRouter(livePreview, {
    rateLimits: sharedRateLimits,
    dailyLimit: runtimeConfig.livePreviewDailyLimit,
    appOrigin: new URL(runtimeConfig.appBaseUrl).origin,
  }))
  app.use('/api/outfit-recommendations', requireAuth, feature('recommendations'), createRecommendationRouter(repository, userDataRepository, images, { analyzer: attributeAnalyzer, plans, localAttributes }))
  app.use('/api/garments', requireAuth, createGarmentRouter(repository, images, extractor, social, plans, sharedRateLimits, credits, cleanup, attributeAnalyzer, localAttributes))
  app.use('/api', requireAuth, createUserDataRouter(userDataRepository, images, cleanup, photoCheck))
  // Phối lại từ bài KOC: món tạm lấy từ bài đã đăng, ảnh sản phẩm tải qua bộ tải có giới hạn và bộ nhớ đệm.
  const remix = kocService ? { koc: kocService, productImages: new ProductImageFetcher({ maxEdge: 1024 }), isEnabled: kocEnabled } : undefined
  app.use('/api/generations', requireAuth, createGenerationRouter(imageProvider, repository, userDataRepository, images, credits, spendingCeiling, plans, cleanup, remix))
  app.use('/api/mock-images', requireAuth, createMockImageRouter())

  app.use('/api', (_request, response) => {
    response.status(404).json({ message: 'Không tìm thấy API.' })
  })

  const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
    if (response.headersSent) {
      // The response already started (e.g. while streaming an image); nothing more can be sent.
      response.destroy()
      return
    }
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Mỗi ảnh phải nhỏ hơn hoặc bằng 10MB.'
        : 'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.'
      response.status(400).json({ message })
      return
    }
    if (error instanceof ImageProviderError) {
      console.warn(`Image provider failed [${error.code}]: ${error.message}`)
      response.status(error.statusCode).json({
        message: error.publicMessage,
        code: error.code,
      })
      return
    }
    if (error instanceof AiQueueBusyError) {
      response.status(503).json({ message: error.message, code: 'ai_queue_busy' })
      return
    }
    if (error instanceof AuthError) {
      response.status(error.statusCode).json({ message: error.publicMessage, code: error.code })
      return
    }
    const detail = (error ?? {}) as { type?: string; status?: number; statusCode?: number; expose?: boolean; code?: string }
    // body-parser: malformed JSON or a body over the limit is the client's mistake.
    if (detail.type === 'entity.parse.failed' || detail.type === 'entity.too.large') {
      const tooLarge = detail.type === 'entity.too.large'
      response.status(tooLarge ? 413 : 400).json({ message: tooLarge ? 'Dữ liệu gửi lên quá lớn.' : 'Dữ liệu gửi lên không hợp lệ.' })
      return
    }
    // PostgreSQL 22P02: a malformed id (not a UUID) reached a typed column.
    if (detail.code === '22P02') {
      response.status(400).json({ message: 'Mã định danh không hợp lệ.' })
      return
    }
    // Lỗi 4xx khác của chính Express cũng là lỗi phía client: http-errors (expose=true) từ body-parser
    // như request.aborted, charset/encoding không hỗ trợ, parameters.too.many, và URIError status 400
    // của router khi không giải mã được tham số route (GET /uploads/%E0, chạy trước cả requireAuth).
    // Trả đúng mã, không log, không gửi Sentry. Lỗi SDK bên ngoài có status 4xx nhưng không có expose
    // (vd. Supabase) vẫn là lỗi máy chủ nên đi tiếp xuống nhánh 500.
    const clientStatus = detail.status ?? detail.statusCode
    if (typeof clientStatus === 'number' && clientStatus >= 400 && clientStatus < 500
      && (detail.expose === true || error instanceof URIError)) {
      const message = clientStatus === 413 ? 'Dữ liệu gửi lên quá lớn.'
        : clientStatus === 415 ? 'Định dạng dữ liệu gửi lên không được hỗ trợ.'
          : 'Yêu cầu không hợp lệ.'
      response.status(clientStatus).json({ message })
      return
    }
    console.error(JSON.stringify({
      type: 'request_error',
      requestId: response.locals.requestId,
      message: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack?.split('\n').slice(0, 6).join(' | ') : undefined,
    }))
    // Chỉ lỗi không lường trước (500) mới gửi Sentry; lỗi 4xx/đã biết ở trên thì không.
    reportError(error, { requestId: response.locals.requestId, source: 'http' })
    response.status(500).json({ message: 'Máy chủ gặp lỗi. Vui lòng thử lại.', requestId: response.locals.requestId })
  }
  app.use(errorHandler)
  return app
}
