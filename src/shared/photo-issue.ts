import type { PhotoIssue } from '../../server/photo-check/photo-issue'

const MESSAGES: Record<PhotoIssue, string> = {
  'face:none': 'Không thấy rõ khuôn mặt trong ảnh này, AI có thể tạo ra một người không giống bạn.',
  'face:many': 'Ảnh này có vẻ có nhiều người. Nên dùng ảnh chỉ có mình bạn.',
  'face:small': 'Bạn đứng hơi xa trong ảnh này nên khuôn mặt có thể không giống. Nên dùng ảnh chụp gần hơn.',
}

/** Câu cảnh báo (tiếng Việt, đưa qua `t`) cho ảnh toàn thân; null khi ảnh ổn. */
export const photoIssueMessage = (warnings: readonly string[] | undefined): string | null => {
  for (const warning of warnings ?? []) {
    if (Object.hasOwn(MESSAGES, warning)) return MESSAGES[warning as PhotoIssue]
  }
  return null
}
