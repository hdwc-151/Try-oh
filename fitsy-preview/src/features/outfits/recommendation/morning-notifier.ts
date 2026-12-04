import { readStoredValue, writeStoredValue } from '../../../services/local-storage-keys'

const MORNING_REMINDER_KEY = 'fitsy:morning-reminder:v1'

export type MorningReminderConfig = {
  enabled: boolean
  time: string // e.g. "07:30"
  lastNotifiedDate?: string // YYYY-MM-DD theo múi giờ địa phương
}

/**
 * Lấy chuỗi ngày YYYY-MM-DD theo giờ địa phương của người dùng
 * (tránh lệch ngày do UTC khi dùng toISOString).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getMorningReminderConfig(): MorningReminderConfig {
  try {
    const raw = readStoredValue(MORNING_REMINDER_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MorningReminderConfig>
      if (parsed && typeof parsed === 'object') {
        return {
          enabled: Boolean(parsed.enabled),
          time: typeof parsed.time === 'string' && /^\d{1,2}:\d{2}$/.test(parsed.time) ? parsed.time : '07:30',
          lastNotifiedDate: typeof parsed.lastNotifiedDate === 'string' ? parsed.lastNotifiedDate : undefined,
        }
      }
    }
  } catch {
    // fallback
  }
  return { enabled: false, time: '07:30' }
}

export function saveMorningReminderConfig(config: MorningReminderConfig): void {
  try {
    writeStoredValue(MORNING_REMINDER_KEY, JSON.stringify(config))
  } catch {
    // Tránh crash nếu localStorage đầy hoặc bị cấm
  }
}

/**
 * Kiểm tra xem đã đến giờ gửi thông báo gợi ý buổi sáng chưa.
 */
export function shouldTriggerMorningReminder(
  config: MorningReminderConfig,
  currentDate: Date = new Date()
): boolean {
  if (!config.enabled) return false
  const parts = config.time.split(':').map(Number)
  const targetH = parts[0]
  const targetM = parts[1]
  if (targetH === undefined || targetM === undefined || Number.isNaN(targetH) || Number.isNaN(targetM)) {
    return false
  }

  const currentH = currentDate.getHours()
  const currentM = currentDate.getMinutes()
  const isPastTime = currentH > targetH || (currentH === targetH && currentM >= targetM)
  if (!isPastTime) return false

  const todayStr = getLocalDateString(currentDate)
  return config.lastNotifiedDate !== todayStr
}

/**
 * Đánh dấu đã gửi thông báo thành công cho ngày hôm nay.
 */
export function markMorningReminderSent(
  config: MorningReminderConfig,
  currentDate: Date = new Date()
): MorningReminderConfig {
  const updated: MorningReminderConfig = {
    ...config,
    lastNotifiedDate: getLocalDateString(currentDate),
  }
  saveMorningReminderConfig(updated)
  return updated
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission === 'granted') return true
  try {
    const res = await Notification.requestPermission()
    return res === 'granted'
  } catch {
    return false
  }
}

export function sendLocalOutfitNotification(title: string, body: string, iconUrl?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return false
  }
  try {
    new Notification(title, {
      body,
      icon: iconUrl || '/fitsy-mark.svg',
      badge: '/fitsy-mark.svg',
    })
    return true
  } catch {
    // Không gửi được notification (môi trường cấm)
    return false
  }
}
