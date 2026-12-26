import { apiFetch } from './api-client'
import { appLocale, t, tServer } from '../i18n'

export type FeedbackCategory = 'bug' | 'idea' | 'question' | 'other'

export const feedbackApi = {
  /** `guest` gửi từ trang chủ khi chưa đăng nhập (cổng /api/support, bắt buộc có email). */
  async send(input: { category: FeedbackCategory; message: string; contactEmail?: string; appVersion: string; guest?: boolean; website?: string }): Promise<void> {
    const { guest, ...payload } = input
    const response = await apiFetch(guest ? '/api/support' : '/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, platform: 'web', locale: appLocale() }),
    })
    if (response.ok) return
    const body = await response.json().catch(() => null) as { message?: string } | null
    throw new Error(tServer(body?.message) ?? t('Chưa gửi được phản hồi. Vui lòng thử lại sau.'))
  },
}
