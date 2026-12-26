/** Lượt tạo ảnh đang chạy, lưu trên máy để tải lại trang hay mở lại app vẫn đếm tiếp và nhận được kết quả. */
export type PendingGeneration = { key: string; angle: 'front' | 'back'; startedAt: number }

/** Máy chủ đóng yêu cầu treo sau 15 phút, quét 5 phút một lần: quá mốc này thì chắc chắn đã có kết luận. */
const TTL_MS = 20 * 60_000
const POLL_MS = 3_000
/** Tải lại ngay sau khi bấm tạo thì máy chủ có thể chưa kịp ghi yêu cầu: hỏi lại vài lần mới coi là không có. */
const MAX_MISSING = 4

export function parsePendingGeneration(raw: string | null): PendingGeneration | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<PendingGeneration>
    if (typeof value.key !== 'string' || typeof value.startedAt !== 'number') return null
    if (value.angle !== 'front' && value.angle !== 'back') return null
    if (Date.now() - value.startedAt > TTL_MS) return null
    return { key: value.key, angle: value.angle, startedAt: value.startedAt }
  } catch {
    return null
  }
}

/** Hỏi biên nhận tới khi có kết quả; null khi máy chủ không có yêu cầu này hoặc đã quá hạn. */
export async function waitForGenerationReceipt<T>(startedAt: number, read: () => Promise<T | 'pending' | 'missing'>): Promise<T | null> {
  let missing = 0
  while (Date.now() - startedAt <= TTL_MS) {
    const receipt = await read()
    if (receipt === 'missing') {
      missing += 1
      if (missing >= MAX_MISSING) return null
    } else if (receipt !== 'pending') return receipt
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  return null
}
