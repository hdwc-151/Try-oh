import { createHash } from 'node:crypto'
import { createClient, isAuthRetryableFetchError, type User } from '@supabase/supabase-js'
import type { AuthBackend, AuthResult, EmailCodeInput, EmailCodeResult, MailLanguage, OAuthProvider } from './auth-backend.js'
import { AuthError } from './auth-service.js'
import type { PublicUser } from './auth-store.js'
import { FailedAttempts } from './failed-attempts.js'
import { newPasswordProblem, PASSWORD_CHARACTERS_MESSAGE } from './password-rules.js'
import type { UserRole } from '../admin/types.js'

/**
 * Display name from Auth metadata: our own `display_name` first, then the name a social
 * provider sends (Google: `full_name` / `name`), then the email's local part. Matches
 * `handle_new_auth_user()` (migration 036: chỉ chạy khi tạo tài khoản; đổi tên sau đó đồng bộ qua
 * `handle_auth_user_updated()` chỉ từ `display_name`) so the API and `profiles` agree.
 */
const displayNameFromMetadata = (metadata: Record<string, unknown> | undefined, email: string): string => {
  for (const key of ['display_name', 'full_name', 'name']) {
    const value = metadata?.[key]
    if (typeof value === 'string' && value.trim().length >= 2) return value.trim().slice(0, 50)
  }
  const local = (email.split('@')[0] ?? '').trim().slice(0, 50)
  return local.length >= 2 ? local : 'Người dùng'
}

/** Thời gian tối đa từ lần đăng nhập Google gần nhất tới lúc xoá tài khoản (T4). */
const REAUTH_WINDOW_MS = 10 * 60 * 1000
export const REAUTH_REQUIRED_MESSAGE = 'Hãy đăng nhập lại bằng Google rồi xoá tài khoản trong vòng 10 phút.'
const RECOVERY_WINDOW_MS = 60 * 60 * 1000
/** Cách đăng nhập (claim `amr`) chứng minh người dùng vừa mở được hộp thư của tài khoản. */
const MAILBOX_METHODS = ['otp', 'recovery', 'magiclink']

/** `timestamp` trong `amr` tính bằng giây. */
const signedInRecently = (claims: Record<string, unknown> | undefined, methods: readonly string[], windowMs: number): boolean =>
  Array.isArray(claims?.amr) && (claims.amr as unknown[]).some(entry => {
    if (!entry || typeof entry !== 'object') return false
    const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown }
    return typeof method === 'string' && methods.includes(method)
      && typeof timestamp === 'number' && Date.now() - timestamp * 1000 <= windowMs
  })

/** Accounts created through Google have no password until they set one. */
const hasPasswordFrom = (appMetadata: Record<string, unknown> | undefined): boolean | undefined => {
  const providers = Array.isArray(appMetadata?.providers) ? appMetadata.providers : appMetadata?.provider ? [appMetadata.provider] : null
  return providers ? providers.includes('email') : undefined
}

const toPublicUser = (user: User): PublicUser => ({
  id: user.id,
  email: user.email ?? '',
  displayName: displayNameFromMetadata(user.user_metadata, user.email ?? ''),
  createdAt: user.created_at,
  role: (['user', 'koc', 'moderator', 'admin'].includes(String(user.app_metadata.role))
    ? user.app_metadata.role
    : 'user') as UserRole,
  status: 'active',
  hasPassword: hasPasswordFrom(user.app_metadata),
})

const toPublicUserFromClaims = (claims: Record<string, unknown>): PublicUser | null => {
  const id = typeof claims.sub === 'string' ? claims.sub : ''
  const email = typeof claims.email === 'string' ? claims.email : ''
  if (!id || !email) return null
  const userMetadata = claims.user_metadata && typeof claims.user_metadata === 'object'
    ? claims.user_metadata as Record<string, unknown>
    : {}
  const appMetadata = claims.app_metadata && typeof claims.app_metadata === 'object'
    ? claims.app_metadata as Record<string, unknown>
    : {}
  const displayName = displayNameFromMetadata(userMetadata, email)
  const roleValue = String(appMetadata.role ?? 'user')
  return {
    id,
    email,
    displayName,
    createdAt: new Date((typeof claims.iat === 'number' ? claims.iat : Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    role: (['user', 'koc', 'moderator', 'admin'].includes(roleValue) ? roleValue : 'user') as UserRole,
    status: 'active',
    hasPassword: hasPasswordFrom(appMetadata),
  }
}

const validate = (email: string, displayName: string, password: string): void => {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new AuthError(400, 'Email không hợp lệ.')
  }
  if (displayName.length < 2 || displayName.length > 50) {
    throw new AuthError(400, 'Tên hiển thị phải từ 2 đến 50 ký tự.')
  }
  if (password.length < 8 || password.length > 128) {
    throw new AuthError(400, 'Mật khẩu phải từ 8 đến 128 ký tự.')
  }
}

const isSamePassword = (code: string | undefined, message: string) => code === 'same_password' || /different from the old/i.test(message)

const UNSUPPORTED_MFA = 'insufficient_aal'
const UNSUPPORTED_MFA_MESSAGE = 'Tài khoản này đang bật xác thực hai lớp mà Fitsy không hỗ trợ, nên chưa đổi được thông tin đăng nhập. Hãy liên hệ fitsy.support@gmail.com để được giúp.'

/** Lý do Supabase từ chối mật khẩu mới, hoặc null nếu lỗi không phải do mật khẩu. */
const rejectedPasswordMessage = (code: string | undefined, message: string): string | null => {
  if (code === UNSUPPORTED_MFA) return UNSUPPORTED_MFA_MESSAGE
  if (isSamePassword(code, message)) return 'Mật khẩu mới phải khác mật khẩu hiện tại.'
  if (/at least one character of each/i.test(message)) return PASSWORD_CHARACTERS_MESSAGE
  if (code === 'weak_password' || /weak|pwned|leaked/i.test(message)) return 'Mật khẩu quá yếu hoặc đã bị lộ. Hãy chọn mật khẩu khác.'
  return null
}

const EMAIL_CONFIRMATION_REQUIRED = 'email_confirmation_required'
const AUTH_REQUEST_TIMEOUT_MS = 10_000
const TOKEN_CACHE_TTL_MS = 60_000
const TOKEN_CACHE_MAX_ENTRIES = 5_000

/** Rộng tay: Supabase đang dùng cả mã ngắn 12–22 ký tự lẫn mã dài kiểu mới. */
const REFRESH_TOKEN_FORMAT = /^[\w.~+/=-]{8,512}$/
const REJECTED_REFRESH_TTL_MS = 5 * 60_000
const REJECTED_REFRESH_MAX_ENTRIES = 5_000
const FAILED_REFRESH_PER_ADDRESS = 30
const FAILED_REFRESH_WINDOW_MS = 5 * 60_000

/** Supabase quá tải, lỗi hoặc không tới được: chưa biết thông tin đăng nhập đúng hay sai. */
const isTemporaryAuthError = (error: { status?: number }) => !error.status || error.status === 429 || error.status >= 500
const authBusy = () => new AuthError(503, 'Dịch vụ tài khoản đang bận. Vui lòng thử lại sau ít phút.', 'auth_unavailable')

export class SupabaseAuthService implements AuthBackend {
  // Stateless calls only (token verification, sending emails). Anything that
  // creates or refreshes a session must use `createAuthClient()`: supabase-js
  // keeps the current session and a single in-flight refresh on the client
  // object, so a shared instance hands one user's refreshed session to another
  // user whose refresh overlaps it.
  private readonly client
  private readonly adminClient
  private readonly fetch: typeof fetch
  // Verified access tokens, so a page that loads dozens of images does not verify
  // (or, on projects with a legacy HS256 secret, call Supabase for) the same token
  // on every request. Entries never outlive the token's own expiry.
  private readonly verifiedTokens = new Map<string, { user: PublicUser; expiresAt: number }>()
  /** Mã làm mới (đã băm) Supabase vừa từ chối, kèm thời điểm được hỏi lại. */
  private readonly rejectedRefreshes = new Map<string, number>()
  private readonly pendingRefreshes = new Map<string, Promise<AuthResult | null>>()
  // Supabase giới hạn lượt gọi theo địa chỉ của máy chủ này, nên một người gửi cookie giả có thể dùng hết phần của mọi người.
  private readonly failedRefreshes = new FailedAttempts(FAILED_REFRESH_PER_ADDRESS, FAILED_REFRESH_WINDOW_MS)

  constructor(
    private readonly url: string,
    private readonly publishableKey: string,
    private readonly appBaseUrl: string,
    serviceRoleKey?: string,
    fetchImpl: typeof fetch = fetch,
  ) {
    if (!url || !publishableKey) throw new Error('Thiếu SUPABASE_URL hoặc SUPABASE_PUBLISHABLE_KEY.')
    if (!appBaseUrl) throw new Error('Thiếu APP_BASE_URL cho luồng khôi phục mật khẩu.')
    // Supabase calls sit on the login and request-authentication paths: bound them
    // so an Auth outage fails fast instead of piling up open requests.
    this.fetch = (input, init) => fetchImpl(input, {
      ...init,
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS),
    })
    this.client = this.createAuthClient()
    this.adminClient = serviceRoleKey
      ? createClient(this.url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: this.fetch } })
      : null
  }

  /** A client with its own (empty) session state, for one sign-in, sign-up or refresh. */
  private createAuthClient() {
    return createClient(this.url, this.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { fetch: this.fetch },
    })
  }

  /**
   * Updates the signed-in user through the Auth REST API. `auth.updateUser()` cannot
   * be used here: it needs a session stored in the client, which a server never has.
   */
  private async updateAuthUser(token: string, attributes: Record<string, unknown>): Promise<{ user: User | null; status: number; code: string; message: string }> {
    let response: Response
    try {
      response = await this.fetch(`${this.url.replace(/\/+$/, '')}/auth/v1/user`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', apikey: this.publishableKey, Authorization: `Bearer ${token}` },
        body: JSON.stringify(attributes),
      })
    } catch {
      throw new AuthError(502, 'Dịch vụ tài khoản đang gặp sự cố. Vui lòng thử lại sau.')
    }
    const body = await response.json().catch(() => null) as Record<string, unknown> | null
    if (!response.ok || !body || typeof body.id !== 'string') {
      return {
        user: null,
        status: response.status,
        code: String(body?.error_code ?? body?.code ?? response.status),
        message: String(body?.msg ?? body?.message ?? body?.error_description ?? ''),
      }
    }
    return { user: body as unknown as User, status: response.status, code: '', message: '' }
  }

  async register(input: { email: string; displayName: string; password: string; legacyClaimToken?: string; language?: MailLanguage }): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase()
    const displayName = input.displayName.trim()
    validate(email, displayName, input.password)
    const { data, error } = await this.createAuthClient().auth.signUp({
      email,
      password: input.password,
      options: {
        // `lang` để mẫu mail (supabase/templates) chọn tiếng Việt hay tiếng Anh.
        data: { display_name: displayName, ...(input.language ? { lang: input.language } : {}) },
        emailRedirectTo: new URL('/', this.appBaseUrl).toString(),
      },
    })
    if (error) {
      const passwordMessage = rejectedPasswordMessage(error.code, error.message)
      if (passwordMessage) throw new AuthError(400, passwordMessage)
      const mailFailure = /confirmation email|sending email|smtp/i.test(error.message)
      console.error('[auth.signup] Supabase rejected signup', {
        code: error.code,
        status: error.status,
        message: error.message,
      })
      throw new AuthError(
        mailFailure ? 502 : 400,
        mailFailure
          ? 'Tài khoản chưa thể gửi email xác minh. Vui lòng thử lại sau.'
          : 'Chưa thể tạo tài khoản. Hãy kiểm tra thông tin hoặc đăng nhập nếu bạn đã có tài khoản.',
      )
    }
    if (!data.user || !data.session) {
      throw new AuthError(403, 'Tài khoản đã được tạo. Hãy xác minh email rồi đăng nhập.', EMAIL_CONFIRMATION_REQUIRED)
    }
    return this.fromSession(data.user, data.session.access_token, data.session.refresh_token, data.session.expires_at)
  }

  async login(emailInput: string, password: string): Promise<AuthResult> {
    const { data, error } = await this.createAuthClient().auth.signInWithPassword({
      email: emailInput.trim().toLowerCase(),
      password,
    })
    if (error) {
      if (isTemporaryAuthError(error)) throw authBusy()
      const unconfirmed = error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message)
      throw new AuthError(
        unconfirmed ? 403 : 401,
        unconfirmed ? 'Email chưa được xác minh. Hãy kiểm tra hộp thư hoặc gửi lại email xác minh.' : 'Email hoặc mật khẩu không đúng.',
        unconfirmed ? EMAIL_CONFIRMATION_REQUIRED : undefined,
      )
    }
    if (!data.user || !data.session) throw new AuthError(401, 'Email hoặc mật khẩu không đúng.')
    return this.fromSession(data.user, data.session.access_token, data.session.refresh_token, data.session.expires_at)
  }

  async resendSignupConfirmation(emailInput: string): Promise<void> {
    const email = emailInput.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new AuthError(400, 'Email không hợp lệ.')
    }
    const { error } = await this.client.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: new URL('/', this.appBaseUrl).toString() },
    })
    if (!error) return

    console.error('[auth.resend-confirmation] Supabase could not send confirmation email', {
      code: error.code,
      status: error.status,
      message: error.message,
    })
    this.throwIfUnreachable(error)
  }

  /**
   * Supabase chỉ báo lỗi gửi (quá nhanh, SMTP hỏng trả 500) khi email có tài khoản: trả lỗi riêng là để lộ
   * email đã đăng ký. Chỉ báo khi không tới được dịch vụ.
   */
  private throwIfUnreachable(error: { status?: number }): void {
    if (isAuthRetryableFetchError(error) && error.status !== 500) {
      throw new AuthError(502, 'Dịch vụ tài khoản đang gặp sự cố. Vui lòng thử lại sau.')
    }
  }

  async requestPasswordReset(emailInput: string, language?: MailLanguage): Promise<void> {
    const email = emailInput.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new AuthError(400, 'Email không hợp lệ.')
    }
    // Mẫu recovery đọc `lang` trong địa chỉ này: người chưa đăng nhập không cập nhật được ngôn ngữ của tài khoản.
    const redirectTo = new URL('/reset-password' + (language ? '?lang=' + language : ''), this.appBaseUrl).toString()
    const { error } = await this.client.auth.resetPasswordForEmail(email, { redirectTo })
    if (!error) return
    console.error('[auth.reset] Supabase could not send the reset email', { code: error.code, status: error.status, message: error.message })
    this.throwIfUnreachable(error)
  }

  async verifyEmailCode(input: EmailCodeInput): Promise<EmailCodeResult> {
    if (input.type === 'signup') {
      if (!input.password) {
        throw new AuthError(400, 'Hãy tải lại trang rồi nhập mật khẩu bạn muốn dùng để hoàn tất xác minh email.', 'password_required')
      }
      const problem = newPasswordProblem(input.password)
      if (problem) throw new AuthError(400, problem, 'password_invalid')
    }
    const type = input.type === 'signup' ? 'email' : input.type
    const { data, error } = await this.createAuthClient().auth.verifyOtp('tokenHash' in input
      ? { token_hash: input.tokenHash, type }
      : { email: input.email.trim().toLowerCase(), token: input.code, type })
    if (error) {
      if (isAuthRetryableFetchError(error)) throw new AuthError(502, 'Dịch vụ tài khoản đang gặp sự cố. Vui lòng thử lại sau.')
      if (error.status === 429) throw new AuthError(429, 'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.')
      throw new AuthError(400, 'Mã hoặc liên kết không đúng hoặc đã hết hạn. Hãy yêu cầu email mới.', 'email_code_invalid')
    }
    if (!data.session) {
      if (input.type === 'email_change') return { status: 'pending' }
      throw new AuthError(400, 'Mã hoặc liên kết không đúng hoặc đã hết hạn. Hãy yêu cầu email mới.', 'email_code_invalid')
    }
    const { session } = data
    const user = data.user ?? session.user
    if (input.type === 'email_change') {
      await this.logout(session.access_token)
      return { status: 'email-changed', userId: user.id }
    }
    if (input.type === 'signup' && !await this.saveSignupPassword(session.access_token, input.password)) {
      await this.logout(session.access_token)
      throw new AuthError(502, 'Email đã được xác minh nhưng chưa lưu được mật khẩu. Hãy chọn Quên mật khẩu để đặt mật khẩu rồi đăng nhập.', 'password_not_saved')
    }
    return { status: 'session', session: this.fromSession(user, session.access_token, session.refresh_token, session.expires_at) }
  }

  private async saveSignupPassword(token: string, password: string): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await this.updateAuthUser(token, { password }).catch(() => null)
      if (result && (result.user || isSamePassword(result.code, result.message))) return true
      console.error('[auth.signup] Could not store the password after verification', { code: result?.code, message: result?.message })
    }
    return false
  }

  async resetPassword(input: { accessToken: string; refreshToken: string; password: string }): Promise<AuthResult> {
    if (input.password.length < 8 || input.password.length > 128) {
      throw new AuthError(400, 'Mật khẩu phải từ 8 đến 128 ký tự.')
    }
    if (!input.accessToken || !input.refreshToken) {
      throw new AuthError(400, 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.')
    }

    // Dùng client riêng cho mỗi request để recovery session không bị chia sẻ giữa người dùng.
    const recoveryClient = this.createAuthClient()
    const { data: sessionData, error: sessionError } = await recoveryClient.auth.setSession({
      access_token: input.accessToken,
      refresh_token: input.refreshToken,
    })
    if (sessionError && isTemporaryAuthError(sessionError)) throw authBusy()
    if (sessionError || !sessionData.user || !sessionData.session) {
      throw new AuthError(400, 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.')
    }
    const { data: verified, error: claimsError } = await this.client.auth.getClaims(sessionData.session.access_token)
    if (claimsError && isTemporaryAuthError(claimsError)) throw authBusy()
    if (!signedInRecently(verified?.claims, MAILBOX_METHODS, RECOVERY_WINDOW_MS)) {
      throw new AuthError(400, 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.')
    }

    const { data, error } = await recoveryClient.auth.updateUser({ password: input.password })
    if (error || !data.user) {
      if (error && isTemporaryAuthError(error)) throw authBusy()
      if (error?.code === UNSUPPORTED_MFA) this.reportUnsupportedMfa(sessionData.user.id)
      throw new AuthError(400, (error && rejectedPasswordMessage(error.code, error.message)) ?? 'Không thể cập nhật mật khẩu. Hãy yêu cầu một liên kết mới.')
    }
    return this.fromSession(
      data.user,
      sessionData.session.access_token,
      sessionData.session.refresh_token,
      sessionData.session.expires_at,
    )
  }

  async authenticate(token: string | null): Promise<PublicUser | null> {
    if (!token) return null
    const now = Date.now()
    const cached = this.verifiedTokens.get(token)
    if (cached) {
      if (cached.expiresAt > now) return cached.user
      this.verifiedTokens.delete(token)
    }
    // getClaims verifies signature/issuer/expiry and caches Supabase JWKS locally for
    // asymmetric projects, avoiding a remote Auth request for every API/image request.
    const { data, error } = await this.client.auth.getClaims(token)
    if (error && (isAuthRetryableFetchError(error) || error.status === 429)) throw authBusy()
    if (error || !data?.claims) return null
    const user = toPublicUserFromClaims(data.claims)
    if (!user) return null
    const tokenExpiresAt = typeof data.claims.exp === 'number' ? data.claims.exp * 1000 : now
    const expiresAt = Math.min(now + TOKEN_CACHE_TTL_MS, tokenExpiresAt)
    if (expiresAt > now) {
      if (this.verifiedTokens.size >= TOKEN_CACHE_MAX_ENTRIES) {
        this.verifiedTokens.delete(this.verifiedTokens.keys().next().value as string)
      }
      this.verifiedTokens.set(token, { user, expiresAt })
    }
    return user
  }

  async refresh(refreshToken: string | null, clientAddress = 'unknown'): Promise<AuthResult | null> {
    if (!refreshToken || !REFRESH_TOKEN_FORMAT.test(refreshToken)) return null
    const key = createHash('sha256').update(refreshToken).digest('base64url')
    const rejectedUntil = this.rejectedRefreshes.get(key)
    if (rejectedUntil !== undefined) {
      if (rejectedUntil > Date.now()) return null
      this.rejectedRefreshes.delete(key)
    }
    // Trang tải nhiều ảnh cùng lúc gửi cùng một mã: chỉ đổi một lần.
    const pending = this.pendingRefreshes.get(key)
    if (pending) return pending
    if (!this.failedRefreshes.reserve(clientAddress)) {
      throw new AuthError(429, 'Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.', 'rate_limit_exceeded')
    }
    const request = this.requestRefresh(refreshToken, key, clientAddress).finally(() => this.pendingRefreshes.delete(key))
    this.pendingRefreshes.set(key, request)
    return request
  }

  private async requestRefresh(refreshToken: string, key: string, clientAddress: string): Promise<AuthResult | null> {
    let rejected = false
    try {
      // Never the shared client: see the note on `client`.
      const { data, error } = await this.createAuthClient().auth.refreshSession({ refresh_token: refreshToken })
      if (error && isTemporaryAuthError(error)) throw authBusy()
      if (error || !data.user || !data.session) {
        rejected = true
        if (this.rejectedRefreshes.size >= REJECTED_REFRESH_MAX_ENTRIES) {
          this.rejectedRefreshes.delete(this.rejectedRefreshes.keys().next().value as string)
        }
        this.rejectedRefreshes.set(key, Date.now() + REJECTED_REFRESH_TTL_MS)
        return null
      }
      return this.fromSession(data.user, data.session.access_token, data.session.refresh_token, data.session.expires_at)
    } finally {
      if (!rejected) this.failedRefreshes.release(clientAddress)
    }
  }

  async logout(token: string | null, options: { everywhere?: boolean } = {}): Promise<void> {
    if (!token) return
    const owner = this.verifiedTokens.get(token)?.user.id
    this.verifiedTokens.delete(token)
    if (owner && options.everywhere) for (const [cachedToken, entry] of this.verifiedTokens) if (entry.user.id === owner) this.verifiedTokens.delete(cachedToken)
    // Revoke this session's refresh token at Supabase so a copied cookie cannot be
    // used after sign-out. Best effort for one device: the caller clears the cookies either way.
    let revoked = false
    try {
      const response = await this.fetch(`${this.url.replace(/\/+$/, '')}/auth/v1/logout?scope=${options.everywhere ? 'global' : 'local'}`, {
        method: 'POST',
        headers: { apikey: this.publishableKey, Authorization: `Bearer ${token}` },
      })
      revoked = response.ok
    } catch {
      // Supabase unreachable: the access token still expires on its own schedule.
    }
    if (options.everywhere && !revoked) {
      throw new AuthError(502, 'Chưa đăng xuất được khỏi mọi thiết bị. Vui lòng thử lại.')
    }
  }

  async updateMailLanguage(userId: string, language: MailLanguage, token?: string | null): Promise<void> {
    if (!token) throw new AuthError(401, 'Vui lòng đăng nhập để tiếp tục.')
    const result = await this.updateAuthUser(token, { data: { lang: language } })
    if (!result.user || result.user.id !== userId) throw new AuthError(400, 'Chưa thể lưu ngôn ngữ email.')
  }

  async updateProfile(userId: string, input: { displayName: string }, token?: string | null): Promise<PublicUser> {
    const displayName = input.displayName.trim()
    if (displayName.length < 2 || displayName.length > 50) {
      throw new AuthError(400, 'Tên hiển thị phải từ 2 đến 50 ký tự.')
    }
    if (!token) throw new AuthError(401, 'Vui lòng đăng nhập để tiếp tục.')
    const result = await this.updateAuthUser(token, { data: { display_name: displayName } })
    if (!result.user || result.user.id !== userId) {
      throw new AuthError(400, 'Không thể cập nhật tên hiển thị. Vui lòng đăng nhập lại rồi thử lại.')
    }
    // T21: the access token still carries the old name until it is refreshed, so keep the
    // fresh profile for this token's lifetime; otherwise /api/auth/me keeps returning the old name.
    const fresh = toPublicUser(result.user)
    const claims = (await this.client.auth.getClaims(token)).data?.claims as Record<string, unknown> | undefined
    const expiresAt = typeof claims?.exp === 'number' ? claims.exp * 1000 : Date.now() + TOKEN_CACHE_TTL_MS
    this.verifiedTokens.delete(token)
    if (expiresAt > Date.now()) this.verifiedTokens.set(token, { user: fresh, expiresAt })
    return fresh
  }

  async changeEmail(userId: string, input: { newEmail: string; password: string; language?: MailLanguage }, token?: string | null): Promise<PublicUser> {
    const newEmail = input.newEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || newEmail.length > 254) {
      throw new AuthError(400, 'Email không hợp lệ.')
    }
    const current = await this.verifyCurrentPassword(userId, input.password, token, 'Mật khẩu xác nhận không đúng.')
    const result = await this.updateAuthUser(token!, { email: newEmail, ...(input.language ? { data: { lang: input.language } } : {}) })
    if (!result.user || result.user.id !== userId) {
      // Trả lời như khi đã gửi thư, để không lộ email nào đang có tài khoản.
      if (result.code === 'email_exists' || /already|registered|exists/i.test(result.message)) return toPublicUser(current)
      if (result.code === UNSUPPORTED_MFA) {
        this.reportUnsupportedMfa(userId)
        throw new AuthError(400, UNSUPPORTED_MFA_MESSAGE)
      }
      // Lỗi gửi thư (quá nhanh, SMTP hỏng trả 500) chỉ có khi email mới còn trống.
      if (result.code === 'over_email_send_rate_limit' || result.status === 500) {
        console.error('[auth.change-email] Supabase could not send the confirmation email', { code: result.code, status: result.status, message: result.message })
        return toPublicUser(current)
      }
      if (isTemporaryAuthError(result)) throw authBusy()
      throw new AuthError(400, 'Không thể đổi email. Vui lòng thử lại sau.')
    }
    this.verifiedTokens.delete(token!)
    return toPublicUser(result.user)
  }

  async changePassword(userId: string, input: { currentPassword: string; newPassword: string; language?: MailLanguage }, token?: string | null): Promise<void> {
    if (input.newPassword.length < 8 || input.newPassword.length > 128) {
      throw new AuthError(400, 'Mật khẩu mới phải từ 8 đến 128 ký tự.')
    }
    await this.verifyCurrentPassword(userId, input.currentPassword, token, 'Mật khẩu hiện tại không đúng.')
    const result = await this.updateAuthUser(token!, {
      password: input.newPassword,
      current_password: input.currentPassword,
      ...(input.language ? { data: { lang: input.language } } : {}),
    })
    if (!result.user || result.user.id !== userId) {
      if (result.code === UNSUPPORTED_MFA) this.reportUnsupportedMfa(userId)
      if (result.code === 'reauthentication_needed') throw new AuthError(400, 'Hãy đăng xuất, đăng nhập lại rồi đổi mật khẩu.')
      throw new AuthError(400, rejectedPasswordMessage(result.code, result.message) ?? 'Không thể đổi mật khẩu. Vui lòng thử lại sau.')
    }
  }

  async confirmIdentity(userId: string, input: { password: string }, token?: string | null): Promise<void> {
    if (!token) throw new AuthError(401, 'Vui lòng đăng nhập để tiếp tục.')
    const { data, error } = await this.client.auth.getUser(token)
    if (error && isTemporaryAuthError(error)) throw authBusy()
    if (error || !data.user || data.user.id !== userId) throw new AuthError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.')
    if (hasPasswordFrom(data.user.app_metadata) !== false) {
      if (!input.password) throw new AuthError(400, 'Hãy nhập mật khẩu để xác nhận.')
      await this.verifyCurrentPassword(userId, input.password, token, 'Mật khẩu không đúng.')
      return
    }
    // Tài khoản chỉ có Google: không có mật khẩu để hỏi, nên yêu cầu vừa đăng nhập bằng chính Google.
    const { data: verified, error: claimsError } = await this.client.auth.getClaims(token)
    if (claimsError && isTemporaryAuthError(claimsError)) throw authBusy()
    if (!signedInRecently(verified?.claims, ['oauth'], REAUTH_WINDOW_MS)) throw new AuthError(403, REAUTH_REQUIRED_MESSAGE)
  }

  async deleteAccount(userId: string, token?: string | null): Promise<void> {
    if (!token) throw new AuthError(401, 'Vui lòng đăng nhập để tiếp tục.')
    const verified = await this.authenticate(token)
    if (!verified || verified.id !== userId) throw new AuthError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.')
    if (!this.adminClient) throw new AuthError(503, 'Chức năng xóa tài khoản chưa được cấu hình trên máy chủ.')
    const { error } = await this.adminClient.auth.admin.deleteUser(userId)
    if (error) throw new AuthError(502, 'Chưa thể xóa tài khoản. Vui lòng thử lại sau.')
    for (const [cachedToken, entry] of this.verifiedTokens) if (entry.user.id === userId) this.verifiedTokens.delete(cachedToken)
  }

  /**
   * Exchanges a Google ID token for a Supabase session. The sign-in itself happened
   * against Google on our own domain (see `GoogleOAuth`), so the user never sees the
   * Supabase project host. Supabase validates the token's signature and audience
   * against the Google client configured on the project.
   */
  async signInWithIdToken(provider: OAuthProvider, idToken: string): Promise<AuthResult> {
    if (!idToken) throw new AuthError(400, 'Không thể đăng nhập bằng Google. Vui lòng thử lại.')
    let response: Response
    try {
      response = await this.fetch(`${this.url.replace(/\/+$/, '')}/auth/v1/token?grant_type=id_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.publishableKey },
        body: JSON.stringify({ provider, id_token: idToken }),
      })
    } catch {
      throw new AuthError(502, 'Dịch vụ tài khoản đang gặp sự cố. Vui lòng thử lại sau.')
    }
    const body = await response.json().catch(() => null) as {
      access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number; user?: User
      error_code?: string; msg?: string; error_description?: string
    } | null
    if (!response.ok || !body?.access_token || !body.refresh_token || !body.user?.id) {
      console.error('[auth.id-token] Supabase rejected the Google identity', {
        status: response.status,
        code: body?.error_code,
        message: body?.msg ?? body?.error_description,
      })
      throw new AuthError(400, 'Không thể đăng nhập bằng Google. Vui lòng thử lại.')
    }
    const expiresAt = body.expires_at ?? (body.expires_in ? Math.floor(Date.now() / 1000) + body.expires_in : undefined)
    return this.fromSession(body.user, body.access_token, body.refresh_token, expiresAt)
  }

  /** Fitsy không có xác thực hai lớp, nên tài khoản gặp lỗi này có thể đã bị người khác gắn thêm thiết bị. */
  private reportUnsupportedMfa(userId: string): void {
    console.error('[auth.mfa] Account has an authenticator Fitsy does not support', { userId })
  }

  private fromSession(
    user: User,
    accessToken: string,
    refreshToken: string,
    expiresAt?: number,
  ): AuthResult {
    return {
      user: toPublicUser(user),
      token: accessToken,
      refreshToken,
      expiresAt: new Date((expiresAt ?? Math.floor(Date.now() / 1000) + 3600) * 1000),
    }
  }

  private async verifyCurrentPassword(
    userId: string,
    password: string,
    token: string | null | undefined,
    errorMessage: string,
  ): Promise<User> {
    if (!token) throw new AuthError(401, 'Vui lòng đăng nhập để tiếp tục.')
    const { data, error } = await this.client.auth.getUser(token)
    if (error && isTemporaryAuthError(error)) throw authBusy()
    const email = data.user?.email
    if (error || !email || data.user?.id !== userId) {
      throw new AuthError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.')
    }
    const verificationClient = this.createAuthClient()
    const verified = await verificationClient.auth.signInWithPassword({ email, password })
    if (verified.error && isTemporaryAuthError(verified.error)) throw authBusy()
    if (verified.error || !verified.data.user || verified.data.user.id !== userId) {
      throw new AuthError(400, errorMessage)
    }
    return data.user
  }
}
