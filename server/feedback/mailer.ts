import nodemailer from 'nodemailer'

export type OutgoingMail = { to: string; subject: string; text: string; replyTo?: string }

export interface FeedbackMailer {
  send(mail: OutgoingMail): Promise<void>
}

/** Hộp thư nhận phản hồi của khách; đổi bằng FEEDBACK_TO_EMAIL. */
export const DEFAULT_FEEDBACK_TO = 'fitsy.support@gmail.com'

/**
 * Gửi thư qua SMTP. Với Gmail: bật xác minh 2 bước cho hộp thư, tạo "Mật khẩu ứng dụng"
 * rồi đặt vào SMTP_PASS (không dùng mật khẩu đăng nhập). Thiếu SMTP_USER/SMTP_PASS thì
 * trả null và route phản hồi báo "chưa cấu hình" thay vì lỗi 500.
 */
export const createSmtpMailer = (env: NodeJS.ProcessEnv = process.env): FeedbackMailer | null => {
  const user = env.SMTP_USER?.trim()
  const pass = env.SMTP_PASS?.trim()
  if (!user || !pass) return null
  const port = Number(env.SMTP_PORT) || 465
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST?.trim() || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user, pass },
    // Mặc định socket chờ tới ~10 phút: SMTP treo sẽ giữ request phản hồi rất lâu.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  const from = env.SMTP_FROM?.trim() || `Fitsy <${user}>`
  return {
    async send(mail) {
      await transport.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, replyTo: mail.replyTo })
    },
  }
}
