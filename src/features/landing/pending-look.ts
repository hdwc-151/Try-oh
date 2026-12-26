/**
 * Bộ phối khách vừa bấm "Thử bộ này" ở landing: giữ trong localStorage (không phải sessionStorage) để sau khi
 * đăng ký/đăng nhập, kể cả khi liên kết xác nhận email mở sang tab mới, app vẫn đề nghị thêm các món của bộ đó
 * vào tủ đồ. Mục hết hạn sau 24 giờ.
 */
const PENDING_LOOK_KEY = 'fitsy:pending-look'
const PENDING_LOOK_MAX_AGE_MS = 24 * 60 * 60 * 1000

export function savePendingLook(look: number) {
  try {
    window.localStorage.setItem(PENDING_LOOK_KEY, JSON.stringify({ look, savedAt: new Date().toISOString() }))
  } catch {
    // Trình duyệt chặn bộ nhớ: bỏ qua, chỉ mất việc nhớ bộ đã chọn.
  }
}

export function clearPendingLook() {
  try {
    window.localStorage.removeItem(PENDING_LOOK_KEY)
  } catch {
    // Bỏ qua.
  }
}

/** Số thứ tự bộ đang chờ; mục cũ hơn 24 giờ hoặc hỏng thì bị xoá và coi như không có. */
export function readPendingLook(): number | null {
  return readPendingLookEntry()?.look ?? null
}

/** Thời điểm (ms) khách chọn bộ đang chờ; null nếu không có bộ nào. */
export function readPendingLookSavedAt(): number | null {
  return readPendingLookEntry()?.savedAt ?? null
}

function readPendingLookEntry(): { look: number; savedAt: number } | null {
  try {
    const raw = window.localStorage.getItem(PENDING_LOOK_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { look?: unknown; savedAt?: unknown }
    const savedAt = typeof parsed.savedAt === 'string' ? Date.parse(parsed.savedAt) : NaN
    if (
      typeof parsed.look === 'number' && Number.isInteger(parsed.look) && parsed.look >= 0
      && Number.isFinite(savedAt) && Date.now() - savedAt <= PENDING_LOOK_MAX_AGE_MS
    ) {
      return { look: parsed.look, savedAt }
    }
    window.localStorage.removeItem(PENDING_LOOK_KEY)
    return null
  } catch {
    return null
  }
}
