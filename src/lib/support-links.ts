import { LEGAL_PATHS } from './legal-paths'

/**
 * Liên kết pháp lý và hỗ trợ. Chính sách quyền riêng tư và Điều khoản mặc định là trang có sẵn trong app (T10);
 * đặt VITE_PRIVACY_URL / VITE_TERMS_URL để trỏ sang trang khác. Email hỗ trợ để trống thì không hiện.
 */
const env = import.meta.env

export const privacyUrl = env.VITE_PRIVACY_URL?.trim() || LEGAL_PATHS.privacy
export const termsUrl = env.VITE_TERMS_URL?.trim() || LEGAL_PATHS.terms
export const supportEmail = env.VITE_SUPPORT_EMAIL?.trim() || null
