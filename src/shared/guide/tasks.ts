import { t } from '../../i18n'

/** Bảng việc "Bắt đầu với Fitsy": phần dùng chung cho web và app. Các ô chỉ nút thì mỗi bên một bộ riêng. */
export type GuideTaskId = 'add' | 'try' | 'post' | 'poll'
export type GuideStep = {
  /** Tên mốc gắn trên nút được chỉ. */
  id: string
  body: string
  /** click: nút chính bấm hộ mục tiêu; ack: nút "Tiếp"; none: chờ người dùng tự làm. */
  action: 'click' | 'ack' | 'none'
  actionLabel?: string
}
export type GuideTask = { id: GuideTaskId; title: string; steps: GuideStep[] }
/** null: chưa tải xong. */
export type GuideCounts = { garments: number | null; outfits: number | null }
/** none: chưa từng bật (tài khoản cũ); off: người dùng đã tắt hoặc làm xong hết. */
export type GuideStatus = 'none' | 'open' | 'minimized' | 'off'
export type SavedGuide = { status: GuideStatus; done: GuideTaskId[]; active: GuideTaskId | null }

export const GUIDE_TITLES: Record<GuideTaskId, string> = {
  add: t('Thêm món đầu tiên'),
  try: t('Thử đồ lên ảnh của bạn'),
  post: t('Đăng bộ đồ'),
  poll: t('Tạo bình chọn'),
}

export const isGuideTaskId = (value: unknown): value is GuideTaskId => typeof value === 'string' && Object.hasOwn(GUIDE_TITLES, value)

export const filterGuideTasks = (tasks: GuideTask[], { tryOn, social }: { tryOn: boolean; social: boolean }): GuideTask[] =>
  tasks.filter(({ id }) => id === 'add' || (id === 'try' ? tryOn : social))

export function lockReason(id: GuideTaskId, counts: GuideCounts): string | null {
  if (id === 'add') return null
  const count = id === 'try' ? counts.garments : counts.outfits
  if (count === null) return t('Đang tải…')
  if (id === 'try') return count < 1 ? t('Cần 1 món') : null
  if (id === 'post') return count < 1 ? t('Cần 1 bộ đã lưu') : null
  return count < 2 ? t('Cần 2 bộ đã lưu') : null
}

/** Ô xa nhất đang bấm được. Ô "Tiếp" chưa bấm thì giữ lại, không nhảy qua. */
export function pickStep(steps: GuideStep[], isReady: (id: string) => boolean, acked: string[]): GuideStep | null {
  const pending = steps.filter((step) => isReady(step.id) && !(step.action === 'ack' && acked.includes(step.id)))
  return pending.find((step) => step.action === 'ack') ?? pending[pending.length - 1] ?? null
}

const EMPTY: SavedGuide = { status: 'none', done: [], active: null }

/** Đọc trạng thái đã lưu trên máy; thiếu hoặc hỏng thì coi như chưa từng bật. */
export function parseSavedGuide(raw: string | null): SavedGuide {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<SavedGuide> | null
    if (value?.status !== 'open' && value?.status !== 'minimized' && value?.status !== 'off') return EMPTY
    return {
      status: value.status,
      done: Array.isArray(value.done) ? [...new Set(value.done.filter(isGuideTaskId))] : [],
      active: isGuideTaskId(value.active) ? value.active : null,
    }
  } catch {
    return EMPTY
  }
}
