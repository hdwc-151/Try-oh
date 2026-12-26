import 'dotenv/config'
// Nạp ngay sau dotenv: observability.ts có top-level await nên phần thân file này (tạo HTTP server)
// chỉ chạy sau khi Sentry.init xong, nhờ đó Sentry theo dõi được mọi request qua node:http.
// Không bật tracing nên không cần `node --import` để instrument Express.
import { flushErrorReports, reportError } from './observability.js'
import express from 'express'
import { createServer as createHttpServer } from 'node:http'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { createApp } from './app.js'
import { FacePhotoCheck } from './photo-check/face-photo-check.js'
import { PostgresOAuthStore } from './auth/oauth-store.js'
import { LocalImageStorage } from './storage/local-image-storage.js'
import type { ImageStorage } from './storage/image-storage.js'
import type { GarmentRepository } from './garments/garment-repository.js'
import type { UserDataRepository } from './user-data/user-data-repository.js'
import { SqliteGarmentRepository } from './garments/sqlite-garment-repository.js'
import { SqliteUserDataRepository } from './user-data/sqlite-user-data-repository.js'
import { PostgresGarmentRepository } from './garments/postgres-garment-repository.js'
import { PostgresUserDataRepository } from './user-data/postgres-user-data-repository.js'
import { createPostgresPool, type PostgresPool } from './storage/postgres.js'
import { findMissingMigrations } from './storage/schema-check.js'
import { R2ImageStorage } from './storage/r2-image-storage.js'
import { SupabaseImageStorage } from './storage/supabase-image-storage.js'
import { createImageProvider } from './providers/provider-factory.js'
import { AuthStore } from './auth/auth-store.js'
import { AuthService } from './auth/auth-service.js'
import type { AuthBackend } from './auth/auth-backend.js'
import { SupabaseAuthService } from './auth/supabase-auth-service.js'
import { SocialStore } from './social/social-store.js'
import { PostgresSocialStore } from './social/postgres-social-store.js'
import { ImmediateStorageCleanup, PostgresStorageCleanup, type StorageCleanup } from './storage/storage-cleanup.js'
import type { SocialService } from './social/social-service.js'
import { runtimeConfig } from './config/runtime-config.js'
import { AdminService } from './admin/admin-service.js'
import type { AdminRepository } from './admin/admin-repository.js'
import { SqliteAdminRepository } from './admin/sqlite-admin-repository.js'
import { PostgresAdminRepository } from './admin/postgres-admin-repository.js'
import {
  MemoryRateLimitStore,
  PostgresRateLimitStore,
  type RateLimitStore,
} from './http/rate-limit.js'
import { CreditService } from './credits/credit-service.js'
import { PostgresCreditRepository } from './credits/postgres-credit-repository.js'
import { SqliteCreditRepository } from './credits/sqlite-credit-repository.js'
import { PlanService } from './plans/plan-service.js'
import { PostgresPlanRepository } from './plans/postgres-plan-repository.js'
import { SqlitePlanRepository } from './plans/sqlite-plan-repository.js'
import { BillingService } from './billing/billing-service.js'
import { PostgresBillingRepository } from './billing/postgres-billing-repository.js'
import { SqliteBillingRepository } from './billing/sqlite-billing-repository.js'
import { LivePreviewService } from './live-preview/service.js'
import { PostgresLivePreviewRepository } from './live-preview/postgres-repository.js'
import { SqliteLivePreviewRepository } from './live-preview/sqlite-repository.js'
import { DecartHttpTokenIssuer } from './live-preview/decart-client.js'
import { PostgresShopProductRepository } from './shop/postgres-product-repository.js'
import { SqliteShopProductRepository } from './shop/sqlite-product-repository.js'
import { KocService, parseReportHideThreshold } from './koc/koc-service.js'
import { PostgresKocRepository } from './koc/postgres-koc-repository.js'
import { SqliteKocRepository } from './koc/sqlite-koc-repository.js'
import { defaultFeatureFlags, FeatureFlagService } from './features/feature-flag-service.js'
import { PostgresFeatureFlagStore, SqliteFeatureFlagStore, type FeatureFlagStore } from './features/feature-flag-store.js'
import { generationCreditKey, PostgresGenerationRequestStore, SqliteGenerationRequestStore, type GenerationRequestStore } from './services/generation-requests.js'
import { PayosGateway } from './billing/payos-gateway.js'
import { MomoGateway } from './billing/momo-gateway.js'
import type { PaymentGateway } from './billing/types.js'
import { ExcelPaymentLedger } from './billing/excel-payment-ledger.js'
import { blockSvgDecoding, configureSharp } from './storage/sharp-config.js'
import { ThumbnailService, withThumbnailWarmup } from './storage/thumbnails.js'

configureSharp()
blockSvgDecoding()

const port = Number(process.env.PORT ?? 8787)
const isDevelopment = process.argv.includes('--dev')
const dataDirectory = path.resolve(process.env.DATA_DIR ?? './data')
const uploadDirectory = path.join(dataDirectory, 'uploads')

const persistenceBackend = process.env.PERSISTENCE_BACKEND ?? 'sqlite'
const imageStorageBackend = process.env.IMAGE_STORAGE ?? 'local'
const authBackend = process.env.AUTH_BACKEND ?? 'local'
const supabaseServerKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
const appBaseUrl = runtimeConfig.appBaseUrl

// Local-only backends lose data on every deploy and cannot be shared between
// instances. Refuse to start a production process on them by mistake.
if (process.env.NODE_ENV === 'production' && !isDevelopment && process.env.ALLOW_LOCAL_BACKENDS !== 'true') {
  const localBackends = [
    persistenceBackend === 'sqlite' ? 'PERSISTENCE_BACKEND=sqlite' : null,
    authBackend === 'local' ? 'AUTH_BACKEND=local' : null,
    imageStorageBackend === 'local' ? 'IMAGE_STORAGE=local' : null,
  ].filter(Boolean)
  if (localBackends.length) {
    throw new Error(`NODE_ENV=production nhưng đang cấu hình ${localBackends.join(', ')}. Dùng PostgreSQL, Supabase Auth và Supabase Storage hoặc R2, hoặc đặt ALLOW_LOCAL_BACKENDS=true nếu cố ý.`)
  }
  if (authBackend === 'supabase' && !supabaseServerKey) {
    console.warn('[config] Thiếu SUPABASE_SECRET_KEY (hoặc legacy SUPABASE_SERVICE_ROLE_KEY): người dùng sẽ không xoá được tài khoản.')
  }
}

// Fail before initializing pools or serving traffic when deployment setup is incomplete.
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_BACKENDS !== 'true') {
  const missing = [
    persistenceBackend === 'postgres' && !process.env.DATABASE_URL?.trim() ? 'DATABASE_URL' : null,
    imageStorageBackend === 'supabase' && !supabaseServerKey ? 'SUPABASE_SECRET_KEY' : null,
  ].filter(Boolean)
  if (missing.length) throw new Error('Missing production environment variables: ' + missing.join(', ') + '. Configure these privately in Render Environment.')
}

// The Google button simply disappears when it cannot work, which is hard to debug:
// say why at startup instead of leaving the operator guessing.
const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim())
if (!googleConfigured) {
  console.info('[config] Chưa có GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET: nút "Tiếp tục với Google" sẽ không hiện.')
} else if (authBackend !== 'supabase') {
  console.warn(`[config] Đăng nhập bằng Google cần AUTH_BACKEND=supabase (đang là "${authBackend}"): nút sẽ không hiện.`)
} else {
  console.info(`[config] Đăng nhập bằng Google: Authorized redirect URI phải đúng là ${new URL('/api/auth/oauth/callback', appBaseUrl).toString()}`)
}

let postgresPool: PostgresPool | undefined
let schemaVerified = false
let repository: GarmentRepository
let userDataRepository: UserDataRepository
let authStore: AuthStore | undefined
let authService: AuthBackend
let imageStorage: ImageStorage
let sqliteDatabasePath: string | undefined

if (persistenceBackend === 'postgres') {
  postgresPool = createPostgresPool(process.env.DATABASE_URL ?? '')
  await postgresPool.query('SELECT 1')
  const schema = await postgresPool.query(`
    SELECT to_regclass('public.generation_requests') IS NOT NULL
      AND to_regclass('public.live_preview_sessions') IS NOT NULL
      AND to_regclass('public.oauth_states') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'social_profiles' AND column_name = 'profile_visibility'
      ) AS ready
  `)
  if (!schema.rows[0]?.ready) throw new Error('Database schema is behind this release. Run npm run db:migrate before starting.')
  repository = new PostgresGarmentRepository(postgresPool)
  userDataRepository = new PostgresUserDataRepository(postgresPool)
} else if (persistenceBackend === 'sqlite') {
  await mkdir(dataDirectory, { recursive: true })
  sqliteDatabasePath = path.join(dataDirectory, 'fitting-room.sqlite')
  repository = new SqliteGarmentRepository(sqliteDatabasePath)
  userDataRepository = new SqliteUserDataRepository(sqliteDatabasePath)
} else {
  throw new Error(`PERSISTENCE_BACKEND="${persistenceBackend}" không được hỗ trợ.`)
}

if (imageStorageBackend === 'r2') {
  const r2Storage = new R2ImageStorage({
    accountId: process.env.R2_ACCOUNT_ID ?? '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    bucket: process.env.R2_BUCKET ?? '',
    prefix: process.env.R2_PREFIX,
  })
  console.log('[r2] Signed browser redirects are enabled; image bytes bypass the web service.')
  imageStorage = r2Storage
} else if (imageStorageBackend === 'supabase') {
  const supabaseStorage = new SupabaseImageStorage({
    url: process.env.SUPABASE_URL ?? '',
    secretKey: supabaseServerKey ?? '',
    bucket: process.env.SUPABASE_STORAGE_BUCKET,
    prefix: process.env.SUPABASE_STORAGE_PREFIX,
  })
  await supabaseStorage.ensureReady()
  imageStorage = supabaseStorage
  console.info('[storage] Private Supabase bucket ready; authenticated signed reads enabled.')
} else if (imageStorageBackend === 'local') {
  await mkdir(dataDirectory, { recursive: true })
  const localStorage = new LocalImageStorage(uploadDirectory)
  await localStorage.ensureReady()
  imageStorage = localStorage
} else {
  throw new Error(`IMAGE_STORAGE="${imageStorageBackend}" không được hỗ trợ.`)
}
const thumbnails = new ThumbnailService(imageStorage)
imageStorage = withThumbnailWarmup(imageStorage, thumbnails)

if (authBackend === 'supabase') {
  // Supabase accounts live in PostgreSQL `profiles`; the SQLite stores only know local
  // accounts, so every signed-in request would fail with "Máy chủ gặp lỗi".
  if (persistenceBackend !== 'postgres') {
    throw new Error('AUTH_BACKEND=supabase cần PERSISTENCE_BACKEND=postgres và DATABASE_URL. Khi chạy local không có database Supabase, đặt AUTH_BACKEND=local (tài khoản lưu trong data/fitting-room.sqlite).')
  }
  authService = new SupabaseAuthService(
    process.env.SUPABASE_URL ?? '',
    process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? '',
    appBaseUrl,
    supabaseServerKey,
  )
} else if (authBackend === 'local') {
  if (persistenceBackend !== 'sqlite') {
    throw new Error('AUTH_BACKEND=local chỉ dùng cùng PERSISTENCE_BACKEND=sqlite.')
  }
  authStore = new AuthStore(path.join(dataDirectory, 'fitting-room.sqlite'))
  authService = new AuthService(authStore, runtimeConfig.authSessionDays, runtimeConfig.legacyDataClaimToken)
} else {
  throw new Error(`AUTH_BACKEND="${authBackend}" không được hỗ trợ.`)
}

const imageProvider = createImageProvider(imageStorage, { port })
const generationRequests: GenerationRequestStore = postgresPool
  ? new PostgresGenerationRequestStore(postgresPool)
  : new SqliteGenerationRequestStore(sqliteDatabasePath!)
const social: SocialService = persistenceBackend === 'sqlite'
  ? new SocialStore(path.join(dataDirectory, 'fitting-room.sqlite'), userDataRepository as SqliteUserDataRepository)
  : new PostgresSocialStore(postgresPool!)
// Background jobs: poll results, notification pruning and R2 object cleanup.
// Safe to run on several instances; work is claimed with row locks.
const storageCleanup: StorageCleanup = postgresPool
  ? new PostgresStorageCleanup(postgresPool, imageStorage)
  : new ImmediateStorageCleanup(imageStorage)
storageCleanup.start?.()
social.startMaintenance?.()
const adminRepository: AdminRepository = persistenceBackend === 'sqlite'
  ? new SqliteAdminRepository(sqliteDatabasePath!)
  : new PostgresAdminRepository(postgresPool!)
const admin = new AdminService(adminRepository, runtimeConfig.adminEmails)
const rateLimitStore: RateLimitStore = persistenceBackend === 'postgres'
  ? new PostgresRateLimitStore(postgresPool!)
  : new MemoryRateLimitStore()
const planService = new PlanService(
  persistenceBackend === 'postgres'
    ? new PostgresPlanRepository(postgresPool!)
    : new SqlitePlanRepository(sqliteDatabasePath!),
)
const creditService = new CreditService(
  persistenceBackend === 'postgres'
    ? new PostgresCreditRepository(postgresPool!)
    : new SqliteCreditRepository(sqliteDatabasePath!),
  planService,
)
// Lượt tạo ảnh bị deploy/crash cắt ngang để lại yêu cầu "đang chờ" mãi và giữ credit.
// Quá 15 phút (gấp nhiều lần timeout 120 s của provider) thì đánh dấu thất bại và hoàn credit.
const STALE_GENERATION_MS = 15 * 60_000
const sweepStaleGenerations = async () => {
  const failed = await generationRequests.failStale(STALE_GENERATION_MS, 503, {
    code: 'generation_interrupted',
    message: 'Lượt tạo ảnh bị gián đoạn và đã được hoàn lượt. Bạn thử lại nhé.',
  })
  for (const { userId, key } of failed) {
    await creditService.refundByKey(userId, 1, generationCreditKey(userId, key))
      .catch((error: unknown) => console.error('[generation.sweep] Không hoàn được credit:', error instanceof Error ? error.message : error))
  }
  if (failed.length) console.warn(`[generation.sweep] Đã đóng ${failed.length} yêu cầu tạo ảnh bị gián đoạn.`)
}
const sweepStaleExtractions = async () => {
  const refunded = await creditService.sweepExtractions(STALE_GENERATION_MS)
  if (refunded) console.warn(`[extraction.sweep] Đã hoàn credit cho ${refunded} lượt tách đồ bị gián đoạn.`)
}
const generationSweepTimer = setInterval(() => {
  void sweepStaleGenerations().catch((error: unknown) => console.error('[generation.sweep]', error instanceof Error ? error.message : error))
  void sweepStaleExtractions().catch((error: unknown) => console.error('[extraction.sweep]', error instanceof Error ? error.message : error))
}, 5 * 60_000)
generationSweepTimer.unref()
const paymentGateways: PaymentGateway[] = []
if (process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY) {
  paymentGateways.push(new PayosGateway({
    clientId: process.env.PAYOS_CLIENT_ID,
    apiKey: process.env.PAYOS_API_KEY,
    checksumKey: process.env.PAYOS_CHECKSUM_KEY,
  }))
}
if (process.env.MOMO_PARTNER_CODE && process.env.MOMO_ACCESS_KEY && process.env.MOMO_SECRET_KEY) {
  const momoEndpoint = process.env.MOMO_ENDPOINT
    ?? (process.env.MOMO_ENVIRONMENT === 'production'
      ? 'https://payment.momo.vn/v2/gateway/api/create'
      : 'https://test-payment.momo.vn/v2/gateway/api/create')
  paymentGateways.push(new MomoGateway({
    partnerCode: process.env.MOMO_PARTNER_CODE,
    accessKey: process.env.MOMO_ACCESS_KEY,
    secretKey: process.env.MOMO_SECRET_KEY,
    endpoint: momoEndpoint,
    requestType: process.env.MOMO_REQUEST_TYPE ?? 'captureWallet',
  }))
}
const billingRepository = persistenceBackend === 'postgres'
  ? new PostgresBillingRepository(postgresPool!)
  : new SqliteBillingRepository(sqliteDatabasePath!)
const paymentLedger = new ExcelPaymentLedger(
  billingRepository,
)
const billingService = new BillingService(
  billingRepository,
  paymentGateways,
  appBaseUrl,
  paymentLedger,
)
const livePreviewService = new LivePreviewService(
  persistenceBackend === 'postgres'
    ? new PostgresLivePreviewRepository(postgresPool!)
    : new SqliteLivePreviewRepository(sqliteDatabasePath!),
  planService,
  repository,
  imageStorage,
  runtimeConfig.decartApiKey ? new DecartHttpTokenIssuer(runtimeConfig.decartApiKey) : null,
  { model: runtimeConfig.decartModel, windowDays: runtimeConfig.livePreviewWindowDays, fastCost: runtimeConfig.livePreviewFastCost },
)
const shopProductRepository = persistenceBackend === 'postgres'
  ? new PostgresShopProductRepository(postgresPool!)
  : new SqliteShopProductRepository(sqliteDatabasePath!)
const kocRepository = persistenceBackend === 'postgres'
  ? new PostgresKocRepository(postgresPool!)
  : new SqliteKocRepository(sqliteDatabasePath!)
// Tỉ lệ (0–1) bài tự đăng của KOC tin cậy được đưa vào hàng "Duyệt mẫu".
const kocSampleRate = Number(process.env.KOC_SAMPLE_RATE?.trim() || 0.25)
const kocService = new KocService(kocRepository, shopProductRepository, social, admin, storageCleanup, {
  sampleRate: Number.isFinite(kocSampleRate) ? kocSampleRate : 0.25,
  // Số người khác nhau báo sai sản phẩm thì bài tự tạm ẩn chờ duyệt lại.
  reportHideThreshold: parseReportHideThreshold(process.env.KOC_REPORT_HIDE_THRESHOLD),
})
// Cờ tính năng (trang admin → Tính năng). Chưa ai đổi thì KOC theo FEATURE_KOC, còn lại bật.
const featureFlagStore: FeatureFlagStore = persistenceBackend === 'postgres'
  ? new PostgresFeatureFlagStore(postgresPool!)
  : new SqliteFeatureFlagStore(sqliteDatabasePath!)
const featureFlags = new FeatureFlagService(featureFlagStore, defaultFeatureFlags(runtimeConfig.featureKoc))
// Đăng bài KOC hẹn giờ: chạy ngay khi khởi động rồi mỗi phút (an toàn khi nhiều instance cùng chạy).
// Cờ KOC tắt thì bỏ qua lượt đó.
kocService.start(60_000, () => featureFlags.isEnabled('koc'))
// 0 = tắt kiểm tra khuôn mặt trong ảnh toàn thân.
const photoCheckMaxMemoryMb = Number(process.env.PHOTO_CHECK_MAX_MEMORY_MB || 340)
const photoCheck = photoCheckMaxMemoryMb > 0 ? new FacePhotoCheck(photoCheckMaxMemoryMb) : undefined
const app = createApp(
  repository,
  userDataRepository,
  imageStorage,
  uploadDirectory,
  imageProvider,
  authService,
  runtimeConfig.secureCookies,
  undefined,
  social,
  admin,
  rateLimitStore,
  creditService,
  planService,
  billingService,
  async () => {
    if (!postgresPool) return
    await postgresPool.query('SELECT 1')
    // Thiếu migration thì /api/health trả 503: Render không chuyển sang bản deploy mới
    // và giữ bản cũ đang chạy, thay vì để người dùng gặp lỗi 500 hàng loạt.
    if (!schemaVerified) {
      const missing = await findMissingMigrations(postgresPool)
      if (missing.length) {
        console.error(`[schema] Thiếu migration: ${missing.join(', ')}. Chạy chúng trên Supabase rồi deploy lại.`)
        throw new Error('Database schema is outdated')
      }
      schemaVerified = true
    }
  },
  storageCleanup,
  livePreviewService,
  // Sign-in state shared through PostgreSQL, so Google can return to any instance.
  postgresPool ? new PostgresOAuthStore(postgresPool) : undefined,
  shopProductRepository,
  generationRequests,
  kocService,
  featureFlags,
  photoCheck,
  thumbnails,
)
const server = createHttpServer(app)
let closeVite: (() => Promise<void>) | undefined

if (isDevelopment) {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({
    appType: 'spa',
    server: {
      middlewareMode: true,
      hmr: { server },
    },
  })
  closeVite = () => vite.close()
  app.use(vite.middlewares)
} else {
  const frontendDirectory = path.resolve('dist')
  app.use(express.static(frontendDirectory, {
    index: false,
    setHeaders: (response, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      } else {
        response.setHeader('Cache-Control', 'no-cache')
      }
    },
  }))
  app.use((request, response, next) => {
    // L4: HEAD / phải trả như GET / (sendFile tự bỏ phần thân cho HEAD).
    if ((request.method !== 'GET' && request.method !== 'HEAD') || request.path.startsWith('/api/') || request.path.startsWith('/uploads/')) {
      next()
      return
    }
    // A hashed asset that no longer exists (a tab still open from before a deploy)
    // must be a 404. Answering with index.html makes the browser parse HTML as
    // JavaScript and the page fails with a confusing syntax error.
    if (request.path.startsWith('/assets/')) {
      response.status(404).type('text/plain').send('Not found')
      return
    }
    response.setHeader('Cache-Control', 'no-cache')
    response.sendFile(path.join(frontendDirectory, 'index.html'))
  })
}

// Keep idle sockets open longer than the platform load balancer does. If the
// server closes a keep-alive socket first, the proxy can reuse it for the next
// request and the user sees an intermittent 502.
server.keepAliveTimeout = 75_000
server.headersTimeout = 76_000

const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
server.listen(port, host, () => {
  console.log(`Fitting Room listening on ${host}:${port}`)
})

// Render sends SIGTERM and kills the process about 30 seconds later. Stop taking
// new connections, let in-flight requests finish, and exit before that deadline.
const SHUTDOWN_GRACE_MS = 25_000
const EXTRACTION_DRAIN_MS = 18_000
let isShuttingDown = false
const shutdown = async (signal: string) => {
  if (isShuttingDown) return
  isShuttingDown = true
  console.log(`[shutdown] ${signal} received; draining connections.`)
  creditService.startDraining()
  const releaseResources = async () => {
    // Lượt tách đồ chạy nền không giữ kết nối nào nên server.close không chờ; SHUTDOWN_GRACE_MS vẫn là hạn chót.
    await creditService.waitForExtractions(EXTRACTION_DRAIN_MS)
    storageCleanup.stop?.()
    clearInterval(generationSweepTimer)
    kocService.stop()
    photoCheck?.stop()
    await Promise.allSettled([
      Promise.resolve(repository.close()),
      Promise.resolve(userDataRepository.close()),
      Promise.resolve(authStore?.close()),
      Promise.resolve(social.close()),
      Promise.resolve(admin.close()),
      Promise.resolve(rateLimitStore.close?.()),
      Promise.resolve(creditService.close()),
      Promise.resolve(planService.close()),
      Promise.resolve(billingService.close()),
      Promise.resolve(generationRequests.close?.()),
      Promise.resolve(livePreviewService.close()),
      Promise.resolve(shopProductRepository.close()),
      Promise.resolve(kocRepository.close()),
      Promise.resolve(featureFlagStore.close?.()),
    ])
    await postgresPool?.end().catch(() => undefined)
  }
  const forceExit = setTimeout(() => {
    console.error('[shutdown] Grace period elapsed; exiting with requests still open.')
    process.exit(1)
  }, SHUTDOWN_GRACE_MS)
  forceExit.unref()
  try { await closeVite?.() } catch { /* dev server already closed */ }
  server.close(() => {
    void releaseResources()
      .then(() => flushErrorReports())
      .finally(() => process.exit(signal === 'uncaughtException' ? 1 : 0))
  })
  // Keep-alive sockets with no request in flight would otherwise hold close() open.
  server.closeIdleConnections()
}

process.on('SIGINT', () => { void shutdown('SIGINT') })
process.on('SIGTERM', () => { void shutdown('SIGTERM') })
// A rejected promise nobody awaited must not take down every in-flight request.
process.on('unhandledRejection', (reason) => {
  console.error('[process] Unhandled rejection:', reason instanceof Error ? reason.stack ?? reason.message : reason)
  reportError(reason, { source: 'unhandledRejection' })
})
// After an uncaught exception the process state is unknown: log it and restart cleanly.
process.on('uncaughtException', (error) => {
  console.error('[process] Uncaught exception:', error.stack ?? error.message)
  reportError(error, { source: 'uncaughtException' })
  // Gửi ngay: nếu còn request treo, hết thời gian chờ thì process bị buộc thoát trước bước flush cuối.
  void flushErrorReports()
  void shutdown('uncaughtException')
})
