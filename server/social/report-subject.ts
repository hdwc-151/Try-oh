/**
 * Báo cáo nội dung không lưu id bài thành cột riêng: web và app ghi đối tượng vào đầu lý do
 * (xem `reportReasonText` ở src/shared/social/moderation.ts), ví dụ "[Bình chọn <id>] Spam".
 * Hàm này đọc lại phần đó để trang quản trị hiện được nội dung bị báo cáo.
 */
export type ReportSubjectKind = 'post' | 'poll' | 'profile'
export type ParsedReportSubject = { kind: ReportSubjectKind; id?: string }

const LABELS: Record<string, ReportSubjectKind> = { 'Bài đăng': 'post', 'Bình chọn': 'poll', 'Trang cá nhân': 'profile' }
const PREFIX = /^\[(Bài đăng|Bình chọn|Trang cá nhân)(?: ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?\]/i

export function parseReportSubject(reason: string): ParsedReportSubject | null {
  const match = PREFIX.exec(reason.trim())
  if (!match) return null
  const kind = match[1] ? LABELS[match[1]] : undefined
  if (!kind) return null
  return match[2] ? { kind, id: match[2].toLowerCase() } : { kind }
}
