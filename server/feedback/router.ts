import { Router } from 'express'
import type { PublicUser } from '../auth/auth-store.js'
import { buildRateLimitKey, createFixedWindowRateLimit, MemoryRateLimitStore, rateLimitIdentity, type RateLimitStore } from '../http/rate-limit.js'
import { reportError } from '../observability.js'
import { DEFAULT_FEEDBACK_TO, type FeedbackMailer } from './mailer.js'

const CATEGORIES = { bug: 'Báo lỗi', idea: 'Góp ý', question: 'Câu hỏi', other: 'Khác' } as const
type Category = keyof typeof CATEGORIES

/** Thư của khách chưa đăng nhập, cộng cả hệ thống: chặn việc đổi nhiều IP để làm ngập hộp thư hỗ trợ. */
const GUEST_MAILS_PER_DAY = 100
const DAY_MS = 24 * 60 * 60_000

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '')
// Chặn chèn xuống dòng vào tiêu đề/địa chỉ thư.
const oneLine = (value: unknown, max: number) => clean(value, max).replace(/[\r\n]+/g, ' ')

export const createFeedbackRouter = (
  mailer: FeedbackMailer | null,
  options: { to?: string; rateLimits?: RateLimitStore } = {},
) => {
  const router = Router()
  const rateLimits = options.rateLimits ?? new MemoryRateLimitStore()
  const to = options.to?.trim() || DEFAULT_FEEDBACK_TO
  router.post('/', createFixedWindowRateLimit({
    max: 5,
    windowMs: 60 * 60_000,
    namespace: 'feedback',
    store: rateLimits,
    key: request => request.authUser?.id ?? rateLimitIdentity.ip(request),
    message: 'Bạn đã gửi nhiều phản hồi trong thời gian ngắn. Vui lòng thử lại sau ít phút.',
  }), async (request, response) => {
    try {
      const body = (request.body ?? {}) as Record<string, unknown>
      const category: Category = typeof body.category === 'string' && body.category in CATEGORIES ? body.category as Category : 'other'
      const message = clean(body.message, 4000)
      if (message.length < 10) {
        response.status(400).json({ message: 'Hãy mô tả chi tiết hơn một chút (ít nhất 10 ký tự).', code: 'feedback_too_short' })
        return
      }
      const contact = oneLine(body.contactEmail, 200)
      if (contact && !EMAIL.test(contact)) {
        response.status(400).json({ message: 'Email liên hệ chưa hợp lệ.', code: 'feedback_bad_email' })
        return
      }
      if (!mailer) {
        response.status(503).json({ message: 'Tính năng gửi phản hồi chưa được bật. Bạn có thể gửi thư trực tiếp cho đội hỗ trợ.', code: 'feedback_unavailable' })
        return
      }
      // Bot điền ô ẩn: giả vờ thành công, không gửi thư.
      if (clean(body.website, 50)) { response.status(202).json({ ok: true }); return }
      const user = request.authUser as PublicUser | undefined
      if (!user && !contact) {
        response.status(400).json({ message: 'Hãy nhập email để đội hỗ trợ trả lời bạn.', code: 'feedback_contact_required' })
        return
      }
      if (!user && (await rateLimits.consume(buildRateLimitKey('feedback.guest.daily', 'all'), DAY_MS)).count > GUEST_MAILS_PER_DAY) {
        response.status(429).json({ message: 'Hôm nay biểu mẫu đã nhận quá nhiều thư. Bạn có thể gửi thư trực tiếp cho đội hỗ trợ.', code: 'rate_limit_exceeded' })
        return
      }
      const platform = body.platform === 'mobile' ? 'mobile' : 'web'
      const version = oneLine(body.appVersion, 40) || '—'
      const replyTo = contact || user?.email || undefined
      await mailer.send({
        to,
        replyTo,
        subject: `[Fitsy · ${CATEGORIES[category]}] ${oneLine(message, 70)}`,
        text: [
          message,
          '',
          '—',
          `Loại: ${CATEGORIES[category]}`,
          user ? `Tài khoản: ${oneLine(user.displayName, 80)} <${user.email}> (${user.id})` : 'Tài khoản: (khách, gửi từ trang chủ)',
          `Email liên hệ: ${contact || '(dùng email tài khoản)'}`,
          `Nền tảng: ${platform} · phiên bản ${version}`,
          `Ngôn ngữ: ${oneLine(body.locale, 10) || '—'}`,
          `Thời điểm: ${new Date().toISOString()}`,
        ].join('\n'),
      })
      response.status(202).json({ ok: true })
    } catch (error) {
      const detail = error as { code?: string; responseCode?: number; message?: string }
      console.error(JSON.stringify({ type: 'feedback_send_failed', code: detail.code, responseCode: detail.responseCode, message: detail.message }))
      reportError(error)
      response.status(502).json({ message: 'Chưa gửi được phản hồi. Vui lòng thử lại sau.', code: 'feedback_send_failed' })
    }
  })
  return router
}
