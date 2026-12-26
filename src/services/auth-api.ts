import type { AuthUser } from '../types/auth'

/** Cách đăng nhập xã hội máy chủ có thể bật. */
export type SocialProvider = 'google'
export type SocialProviders = Record<SocialProvider, boolean>
import { apiFetch, shareInflight } from './api-client'
import { t, tServer } from '../i18n'

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return tServer(data.message) ?? t('Yêu cầu không thành công.')
  } catch {
    return t('Yêu cầu không thành công.')
  }
}

/** Lỗi kèm mã của máy chủ, để giao diện nhận ra loại lỗi mà không phải dò câu chữ đã dịch. */
export class AuthApiError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message)
  }
}

export const isEmailConfirmationRequired = (error: unknown) =>
  error instanceof Error && (error as { code?: unknown }).code === 'email_confirmation_required'

const readAuthError = async (response: Response) => {
  const body = await response.json().catch(() => null) as { message?: string; code?: string } | null
  return new AuthApiError(tServer(body?.message) ?? t('Yêu cầu không thành công.'), body?.code)
}

type EmailCode = { tokenHash: string } | { email: string; code: string }
type VerifyEmailInput = { type: 'signup'; password: string } | { type: 'email_change' }
/** `pending`: đổi email còn chờ xác nhận ở hộp thư còn lại. `email-changed` chỉ kèm `user` khi đang đăng nhập đúng tài khoản đó. */
type VerifyEmailResult =
  | { status: 'signed-in'; user: AuthUser }
  | { status: 'email-changed'; user?: AuthUser }
  | { status: 'pending' }
type VerifyEmailResponse = VerifyEmailResult | { status: 'recovery'; accessToken: string; refreshToken: string }

const verifyEmailCode = async (input: (VerifyEmailInput | { type: 'recovery' }) & EmailCode): Promise<VerifyEmailResponse> => {
  const response = await apiFetch('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) throw await readAuthError(response)
  return response.json() as Promise<VerifyEmailResponse>
}

let prefetchedMe: Promise<AuthUser | null> | null = null
const fetchMe = (): Promise<AuthUser | null> => shareInflight('/api/auth/me', async () => {
  const response = await apiFetch('/api/auth/me')
  if (response.status === 401) return null
  if (!response.ok) throw new Error(await parseError(response))
  return ((await response.json()) as { user: AuthUser }).user
})

export const authApi = {
  /** Sign-in methods the server has enabled (Google needs GOOGLE_CLIENT_ID/SECRET). */
  async providers(): Promise<SocialProviders> {
    const none: SocialProviders = { google: false }
    try {
      const response = await apiFetch('/api/auth/providers')
      if (!response.ok) return none
      return { ...none, ...(await response.json() as Partial<SocialProviders>) }
    } catch {
      return none
    }
  },

  /** Full-page redirect to the provider; the server sets the session cookies on the way back. */
  startSocialSignIn(provider: SocialProvider, nextPath = '/bang-tin') {
    window.location.assign('/api/auth/oauth/' + provider + '?next=' + encodeURIComponent(nextPath))
  },

  /**
   * Bắt đầu kiểm tra phiên ngay khi trang mở (main.tsx), song song với tải App và cờ tính năng.
   * Lần gọi me() đầu tiên dùng lại kết quả này thay vì chờ thêm một vòng mạng.
   */
  prefetchMe() {
    if (!prefetchedMe) {
      prefetchedMe = fetchMe()
      prefetchedMe.catch(() => undefined)
    }
  },

  async me(): Promise<AuthUser | null> {
    const prefetched = prefetchedMe
    prefetchedMe = null
    return prefetched ?? fetchMe()
  },

  async register(input: { displayName: string; email: string; password: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw await readAuthError(response)
    return ((await response.json()) as { user: AuthUser }).user
  },

  async login(input: { email: string; password: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw await readAuthError(response)
    return ((await response.json()) as { user: AuthUser }).user
  },

  async verifyEmail(input: VerifyEmailInput & EmailCode): Promise<VerifyEmailResult> {
    const result = await verifyEmailCode(input)
    if (result.status === 'recovery') throw new AuthApiError(t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'))
    return result
  },

  /** Đổi mã đặt lại mật khẩu lấy phiên khôi phục dùng cho `resetPassword`. */
  async verifyRecovery(input: EmailCode): Promise<{ accessToken: string; refreshToken: string }> {
    const result = await verifyEmailCode({ type: 'recovery', ...input })
    if (result.status !== 'recovery') throw new AuthApiError(t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'))
    return { accessToken: result.accessToken, refreshToken: result.refreshToken }
  },

  async resendSignupConfirmation(email: string): Promise<string> {
    const response = await apiFetch('/api/auth/resend-confirmation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return t(((await response.json()) as { message: string }).message)
  },

  async requestPasswordReset(email: string): Promise<string> {
    const response = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return t(((await response.json()) as { message: string }).message)
  },

  async resetPassword(input: {
    accessToken: string
    refreshToken: string
    password: string
  }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  async updateProfile(input: { displayName: string }): Promise<AuthUser> {
    const response = await apiFetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as { user: AuthUser }).user
  },

  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<string> {
    const response = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    return t(((await response.json()) as { message: string }).message)
  },

  async changeEmail(input: { newEmail: string; password: string }): Promise<{ user: AuthUser; pending: boolean }> {
    const response = await apiFetch('/api/auth/change-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw new Error(await parseError(response))
    const { user, pending } = await response.json() as { user: AuthUser; pending?: boolean }
    return { user, pending: pending === true }
  },

  /** everywhere: đăng xuất mọi thiết bị (L23). */
  async logout(everywhere = false): Promise<void> {
    const response = await apiFetch('/api/auth/logout', everywhere
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ everywhere: true }) }
      : { method: 'POST' })
    if (!response.ok) throw new Error(await parseError(response))
  },

  /** Xoá tài khoản; tài khoản có mật khẩu phải gửi kèm mật khẩu (T4). */
  async deleteAccount(password = ''): Promise<void> {
    const response = await apiFetch('/api/auth/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'DELETE', password }),
    })
    if (!response.ok) throw new Error(await parseError(response))
  },
}
