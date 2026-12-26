/** Mã cảnh báo về ảnh toàn thân, lưu chung trong `warnings` của ảnh; app tự dịch ra câu chữ. */
export type PhotoIssue = 'face:none' | 'face:many' | 'face:small'

export const PHOTO_ISSUE_PREFIX = 'face:'

/** Khuôn mặt tìm thấy; kích thước tính theo cạnh dài của ảnh (0–1). */
export type DetectedFace = { score: number; width: number; height: number }

/** Từ mức này thì chắc chắn là mặt người, khỏi xem lại. */
const CLEAR_SCORE = 0.88
/**
 * Điểm trung bình qua các lần xem. Mặt người thật giữ điểm khi lật và thu nhỏ ảnh, mặt mèo và hình in thì tụt.
 * Đo trên ảnh thử: người thật từ 0,60 (kể cả ảnh tối, mặt bị điện thoại che), mèo 0,32–0,37.
 */
const FACE_SCORE = 0.48
/** Điểm cao nhất YuNet từng cho; dùng để biết các lần xem còn lại có đổi được kết luận không. */
const BEST_SCORE = 0.95
// Tranh, áp phích phía sau hay nhận nhầm với điểm thấp, nên chỉ tính người thứ hai khi rất chắc.
const EXTRA_FACE_SCORE = 0.85
const EXTRA_FACE_RATIO = 0.5
const SMALL_FACE = 0.045

export const topScore = (faces: DetectedFace[]) => faces.reduce((top, face) => Math.max(top, face.score), 0)

/** Có mặt người không, theo điểm các lần đã xem trên tổng số `views` lần; null là chưa đủ để kết luận, cần xem tiếp. */
export function hasFace(scores: number[], views: number): boolean | null {
  if ((scores[0] ?? 0) >= CLEAR_SCORE) return true
  const sum = scores.reduce((total, score) => total + score, 0)
  if (sum / views >= FACE_SCORE) return true
  return (sum + (views - scores.length) * BEST_SCORE) / views < FACE_SCORE ? false : null
}

/** `faces`: các mặt thấy ở lần xem đầu; `present`: kết luận của hasFace. */
export function judgeFaces(faces: DetectedFace[], present: boolean): PhotoIssue | null {
  if (!present) return 'face:none'
  // Người chính là mặt to nhất trong các mặt đủ rõ; không có mặt nào đủ rõ thì lấy mặt điểm cao nhất.
  const clear = faces.filter((face) => face.score >= 0.7).sort((a, b) => b.height - a.height)
  const main = clear[0] ?? [...faces].sort((a, b) => b.score - a.score)[0]
  // Chỉ lần xem lại mới thấy mặt: có người, nhưng không đủ chắc để nói gì thêm.
  if (!main) return null
  const others = faces.filter((face) => face !== main && face.score >= EXTRA_FACE_SCORE && face.height >= main.height * EXTRA_FACE_RATIO)
  if (others.length) return 'face:many'
  return main.height < SMALL_FACE ? 'face:small' : null
}
