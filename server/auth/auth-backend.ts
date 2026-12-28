import type { PublicUser } from './auth-store.js'
import type { MaybePromise } from '../storage/maybe-promise.js'

export type AuthResult = {
  user: PublicUser
  token: string
  refreshToken?: string
  expiresAt: Date
}

export type MailLanguage = 'vi' | 'en'

/** Mã/link trong email: `tokenHash` lấy từ link, hoặc `email` + `code` người dùng tự nhập. */
export type EmailCodeInput = (
  | { type: 'signup'; password: string }
  | { type: 'recovery' | 'email_change' }
) & (
  | { tokenHash: string }
  | { email: string; code: string }
)

/** `pending`: đổi email còn chờ xác nhận ở hộp thư còn lại. `email-changed`: đã đổi xong, không kèm phiên. */
export type EmailCodeResult =
  | { status: 'session'; session: AuthResult }
  | { status: 'email-changed'; userId: string }
  | { status: 'pending' }

export interface AuthBackend {
  register(input: {
    email: string
    displayName: string
    password: string
    legacyClaimToken?: string
    language?: MailLanguage
  }): Promise<AuthResult>
  login(email: string, password: string): Promise<AuthResult>
  resendSignupConfirmation?(email: string): Promise<void>
  /** `language`: ngôn ngữ trang đang dùng, ưu tiên hơn ngôn ngữ đã lưu trong tài khoản. */
  requestPasswordReset?(email: string, language?: MailLanguage): Promise<void>
  /**
   * `signup` ghi luôn mật khẩu của người đang xác minh: email có thể đã bị người khác đăng ký trước bằng mật khẩu của họ.
   */
  verifyEmailCode?(input: EmailCodeInput): Promise<EmailCodeResult>
  resetPassword?(input: {
    accessToken: string
    refreshToken: string
    password: string
  }): Promise<AuthResult>
  authenticate(token: string | null): MaybePromise<PublicUser | null>
  /** null: phiên đã hết. Máy chủ tài khoản đang lỗi hoặc quá tải thì ném `AuthError`, không trả null. */
  refresh?(refreshToken: string | null, clientAddress?: string): Promise<AuthResult | null>
  /** everywhere: thu hồi mọi phiên của người dùng (L23), không chỉ phiên này. */
  logout(token: string | null, options?: { everywhere?: boolean }): MaybePromise<void>
  /** Ngôn ngữ của email gửi cho tài khoản này (mẫu mail ở supabase/templates). */
  updateMailLanguage?(userId: string, language: MailLanguage, token?: string | null): Promise<void>
  updateProfile?(userId: string, input: { displayName: string }, token?: string | null): Promise<PublicUser>
  changeEmail?(userId: string, input: { newEmail: string; password: string; language?: MailLanguage }, token?: string | null): Promise<PublicUser>
  changePassword?(userId: string, input: { currentPassword: string; newPassword: string; language?: MailLanguage }, token?: string | null): Promise<void>
  deleteAccount?(userId: string, token?: string | null): Promise<void>
  /**
   * Xác thực lại trước thao tác không hoàn tác được (xoá tài khoản, T4): tài khoản có mật khẩu phải nhập đúng
   * mật khẩu; tài khoản chỉ đăng nhập Google phải vừa đăng nhập lại trong ít phút.
   */
  confirmIdentity?(userId: string, input: { password: string }, token?: string | null): Promise<void>
  /** Trades a provider's ID token (obtained by this server) for an application session. */
  signInWithIdToken?(provider: OAuthProvider, idToken: string): Promise<AuthResult>
}

export type OAuthProvider = 'google'
