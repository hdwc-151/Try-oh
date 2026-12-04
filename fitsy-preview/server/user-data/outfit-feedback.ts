/**
 * Học gu từ hành vi: mỗi sự kiện cộng/trừ điểm cho từng món và từng cặp món mặc chung.
 * Bộ máy gợi ý cộng các điểm này vào bộ đồ (có giới hạn), nên bộ người dùng hay mặc/lưu lên trên,
 * cặp món họ hay đổi đi thì xuống dưới. Điểm phai dần theo thời gian (nửa đời 30 ngày).
 */
export const FEEDBACK_KINDS = ['applied', 'worn', 'saved', 'swapped', 'skipped'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

/** Loại client được gửi trực tiếp; 'worn' và 'saved' do máy chủ tự ghi khi lưu bộ / ghi đã mặc. */
export const CLIENT_FEEDBACK_KINDS = ['applied', 'swapped', 'skipped'] as const

export type FeedbackEventRecord = {
  kind: FeedbackKind
  garmentIds: string[]
  removedId: string | null
  createdAt: string
}

export type AffinityProfile = {
  /** Điểm từng món: dương là hay chọn, âm là hay bị bỏ. */
  items: Record<string, number>
  /** Điểm cặp món, khoá "idA|idB" (sắp xếp tăng dần). */
  pairs: Record<string, number>
  eventCount: number
}

export const FEEDBACK_KEEP_DAYS = 120
export const MAX_FEEDBACK_EVENTS = 1000
export const MAX_FEEDBACK_ITEMS = 8
const HALF_LIFE_DAYS = 30
const DAY_MS = 86_400_000
const MAX_ITEMS_OUT = 300
const MAX_PAIRS_OUT = 600

/** Trọng số mỗi loại sự kiện cho cặp món và cho từng món. */
const WEIGHTS: Record<FeedbackKind, { pair: number; item: number }> = {
  worn: { pair: 3, item: 1 },
  saved: { pair: 2, item: 0.7 },
  applied: { pair: 1, item: 0.4 },
  skipped: { pair: -0.5, item: 0 },
  swapped: { pair: 0, item: 0 },
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

const addScore = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value)

const topByMagnitude = (map: Map<string, number>, limit: number): Record<string, number> => {
  const entries = [...map.entries()]
    .map(([key, value]) => [key, Math.round(value * 100) / 100] as const)
    .filter(([, value]) => Math.abs(value) >= 0.05)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, limit)
  return Object.fromEntries(entries)
}

export function computeAffinity(events: FeedbackEventRecord[], now = Date.now()): AffinityProfile {
  const items = new Map<string, number>()
  const pairs = new Map<string, number>()
  for (const event of events) {
    const ageDays = Math.max(0, (now - Date.parse(event.createdAt)) / DAY_MS)
    if (!Number.isFinite(ageDays)) continue
    const decay = Math.pow(0.5, ageDays / HALF_LIFE_DAYS)
    const ids = [...new Set(event.garmentIds)]
    if (event.kind === 'swapped') {
      // Món bị đổi đi không hợp với các món còn lại của bộ; bản thân món đó chỉ trừ nhẹ.
      const removed = event.removedId
      if (!removed) continue
      for (const id of ids) if (id !== removed) addScore(pairs, pairKey(removed, id), -2 * decay)
      addScore(items, removed, -0.3 * decay)
      continue
    }
    const weight = WEIGHTS[event.kind]
    for (const id of ids) if (weight.item) addScore(items, id, weight.item * decay)
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) addScore(pairs, pairKey(ids[i]!, ids[j]!), weight.pair * decay)
    }
  }
  return { items: topByMagnitude(items, MAX_ITEMS_OUT), pairs: topByMagnitude(pairs, MAX_PAIRS_OUT), eventCount: events.length }
}

/** Mốc ISO cũ nhất còn giữ sự kiện. */
export const feedbackKeepSince = (now = Date.now()) => new Date(now - FEEDBACK_KEEP_DAYS * DAY_MS).toISOString()
