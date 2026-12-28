import { createHmac } from 'node:crypto'

const positiveInteger = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

const optionalPositiveInteger = (value: string | undefined): number | undefined => {
  if (value === undefined || value.trim() === '') return undefined
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

/**
 * Public origin of this deployment; Google and Supabase redirect back here.
 * Dùng `||` thay vì `??`: APP_BASE_URL lưu rỗng (vd. bỏ trống ô trên Render) vẫn rơi về
 * RENDER_EXTERNAL_URL thay vì làm `new URL('')` ném lỗi lúc khởi động.
 */
const appBaseUrl = (
  process.env.APP_BASE_URL?.trim()
  || process.env.RENDER_EXTERNAL_URL?.trim()
  || `http://127.0.0.1:${positiveInteger(process.env.PORT, 8787)}`
).replace(/\/+$/, '')

const supabaseServerKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

export const runtimeConfig = {
  appBaseUrl,
  authSessionDays: positiveInteger(process.env.AUTH_SESSION_DAYS, 30),
  secureCookies: process.env.COOKIE_SECURE === undefined
    ? process.env.NODE_ENV === 'production'
    : process.env.COOKIE_SECURE === 'true',
  trustProxyHops: optionalPositiveInteger(process.env.TRUST_PROXY_HOPS),
  aiRequestsPerWindow: positiveInteger(process.env.AI_REQUESTS_PER_15_MIN, 10),
  aiRequestWindowMs: 15 * 60 * 1000,
  // Total AI requests (extract + generation) allowed per rolling day across all users; unset disables.
  aiDailyRequestLimit: optionalPositiveInteger(process.env.AI_DAILY_REQUEST_LIMIT),
  // Live camera try-on (Decart). Unset DECART_API_KEY hides the feature everywhere.
  decartApiKey: process.env.DECART_API_KEY?.trim() || undefined,
  decartModel: process.env.DECART_MODEL?.trim() || 'lucy-vton-latest',
  livePreviewWindowDays: positiveInteger(process.env.LIVE_PREVIEW_WINDOW_DAYS, 30),
  // Quota sessions one fast-tier session uses; Decart charges fast at twice the price.
  livePreviewFastCost: Math.min(10, positiveInteger(process.env.LIVE_PREVIEW_FAST_COST, 1)),
  // Sessions all users together may start per day (cost circuit breaker); unset disables.
  livePreviewDailyLimit: optionalPositiveInteger(process.env.LIVE_PREVIEW_DAILY_LIMIT),
  apiRequestsPerMinute: positiveInteger(process.env.API_REQUESTS_PER_MINUTE, 600),
  apiBurst: positiveInteger(process.env.API_RATE_LIMIT_BURST, 120),
  // Shared ceiling per IP across all sessions; defaults to 4x the per-session limit.
  apiIpRequestsPerMinute: positiveInteger(
    process.env.API_IP_REQUESTS_PER_MINUTE,
    positiveInteger(process.env.API_REQUESTS_PER_MINUTE, 600) * 4,
  ),
  apiIpBurst: positiveInteger(
    process.env.API_IP_RATE_LIMIT_BURST,
    positiveInteger(process.env.API_RATE_LIMIT_BURST, 120) * 4,
  ),
  authLoginAccountPerWindow: positiveInteger(process.env.AUTH_LOGIN_ACCOUNT_PER_15_MIN, 10),
  authLoginIpPerWindow: positiveInteger(process.env.AUTH_LOGIN_IP_PER_15_MIN, 60),
  authRegisterIpPerHour: positiveInteger(process.env.AUTH_REGISTER_IP_PER_HOUR, 20),
  passwordResetAccountPerWindow: positiveInteger(process.env.AUTH_RESET_ACCOUNT_PER_15_MIN, 5),
  passwordResetIpPerWindow: positiveInteger(process.env.AUTH_RESET_IP_PER_15_MIN, 30),
  legacyDataClaimToken: process.env.LEGACY_DATA_CLAIM_TOKEN?.trim() || undefined,
  // Deep links the mobile app may be sent back to after a Google sign-in. Anything
  // not listed here is refused, so a crafted link cannot carry a session elsewhere.
  mobileAuthRedirects: (process.env.MOBILE_AUTH_REDIRECT_URLS ?? 'fitsy://auth-callback')
    .split(',').map(value => value.trim())
    // A `*` entry is a development convenience (Expo Go), never something to run in production.
    .filter(value => Boolean(value) && !(value.includes('*') && process.env.NODE_ENV === 'production')),
  adminEmails: (process.env.ADMIN_EMAILS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean),
  // Khoá băm email của tài khoản đã xoá (deleted_account_credits). Không có khoá nào thì tắt phần này.
  accountHashSecret: process.env.ACCOUNT_HASH_SECRET?.trim()
    || (supabaseServerKey ? createHmac('sha256', supabaseServerKey).update('fitsy:deleted-account-email').digest('hex') : undefined),
  // Luồng KOL/KOC (KOC Studio, bảng tin KOC, phối lại, duyệt bài KOC). Tắt mặc định cho tới khi ra mắt.
  featureKoc: process.env.FEATURE_KOC?.trim() === 'true',
}
