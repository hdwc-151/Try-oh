import { appLanguage } from '../i18n'
import { apiFetch } from './api-client'

const SYNCED_KEY = 'fitsy.mail-language'

/**
 * Báo máy chủ ngôn ngữ đang dùng để email gửi cho tài khoản này cùng ngôn ngữ. Chỉ gửi khi tài khoản hoặc
 * ngôn ngữ trên máy này đổi, nên thiết bị nào đổi sau cùng thì email theo thiết bị đó.
 * Lỗi thì bỏ qua, lần mở app sau gửi lại.
 */
export async function syncMailLanguage(userId: string): Promise<void> {
  const current = `${userId}:${appLanguage()}`
  try {
    if (window.localStorage.getItem(SYNCED_KEY) === current) return
    const response = await apiFetch('/api/auth/mail-language', { method: 'PUT' })
    if (response.ok) window.localStorage.setItem(SYNCED_KEY, current)
  } catch { /* gửi lại ở lần mở sau */ }
}
