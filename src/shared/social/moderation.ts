/**
 * Lý do báo cáo dùng chung cho web và app. Nhãn tiếng Việt là bản gốc gửi lên máy chủ (admin đọc);
 * giao diện dịch bằng t(nhãn).
 */
export const REPORT_REASONS = [
  'Nội dung không phù hợp',
  'Spam hoặc quảng cáo',
  'Quấy rối hoặc bắt nạt',
  'Giả mạo người khác',
  'Lý do khác',
] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/** Đối tượng bị báo cáo, ghi vào lý do để admin biết báo cáo về bài nào. */
export type ReportSubject = { kind: 'post' | 'poll' | 'profile'; id?: string }

const SUBJECT_LABEL: Record<ReportSubject['kind'], string> = { post: 'Bài đăng', poll: 'Bình chọn', profile: 'Trang cá nhân' }

/** Nội dung gửi kèm báo cáo (máy chủ cần ít nhất 5 ký tự, tối đa 1000). */
export function reportReasonText(reason: ReportReason, subject: ReportSubject, detail = ''): string {
  const where = subject.id ? `${SUBJECT_LABEL[subject.kind]} ${subject.id}` : SUBJECT_LABEL[subject.kind]
  const note = detail.trim().slice(0, 800)
  return `[${where}] ${reason}${note ? `: ${note}` : ''}`
}
