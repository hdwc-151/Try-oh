import { t } from '../../i18n'

export const VERIFY_EMAIL_PATH = '/verify-email'

export type AuthLinkNotice = { tone: 'success' | 'info' | 'error'; text: string }

const readHash = () => new URLSearchParams(window.location.hash.replace(/^#/, ''))

/**
 * Kết quả của link trong email do chính Supabase xử lý (mẫu mail mặc định), gửi về trong phần `#`.
 * Không tự đăng nhập bằng token trong link này: kẻ xấu có thể gửi link chứa phiên của tài khoản khác.
 */
export function readAuthLinkNotice(): AuthLinkNotice | null {
  const params = readHash()
  const path = window.location.pathname
  if (path === VERIFY_EMAIL_PATH || path === '/reset-password' || params.get('type') === 'recovery') return null
  if (params.has('error') || params.has('error_code')) {
    return { tone: 'error', text: t('Liên kết trong email không hợp lệ hoặc đã hết hạn. Nhập email để nhận liên kết mới.') }
  }
  if (params.has('access_token')) {
    return {
      tone: 'success',
      text: params.get('type') === 'email_change' ? t('Đã cập nhật địa chỉ email.') : t('Email đã được xác minh. Hãy đăng nhập để tiếp tục.'),
    }
  }
  if (/other email/i.test(params.get('message') ?? '')) return { tone: 'info', text: emailChangePendingText() }
  return null
}

export const emailChangePendingText = () =>
  t('Đã xác nhận một địa chỉ. Hãy mở hộp thư còn lại và bấm liên kết trong đó để hoàn tất đổi email.')

export type EmailLinkType = 'signup' | 'recovery' | 'email_change'
export type EmailLink = { type: EmailLinkType; tokenHash: string; appLink: string | null }

/** Link theo mẫu mail của Fitsy (supabase/templates): mã nằm trong `#` nên không vào log máy chủ. */
export function readEmailLink(): EmailLink | null {
  const params = readHash()
  const type = params.get('type')
  const tokenHash = params.get('token_hash')
  if (!tokenHash || (type !== 'signup' && type !== 'recovery' && type !== 'email_change')) return null
  const screen = /^fitsy:\/\/(auth-callback|reset-password)$/.exec(params.get('redirect_to') ?? '')?.[1]
  return { type, tokenHash, appLink: screen && type !== 'email_change' ? appLinkTo(`${screen}?type=${type}&token_hash=${encodeURIComponent(tokenHash)}`) : null }
}

/** Trên Android nêu rõ package, để app khác cũng đăng ký fitsy:// không nhận được mã trong email. */
const appLinkTo = (target: string) => /Android/i.test(navigator.userAgent)
  ? `intent://${target}#Intent;scheme=fitsy;package=vn.fitsy.app;end`
  : `fitsy://${target}`
