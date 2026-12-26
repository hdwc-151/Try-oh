import { useEffect, useState } from 'react'
import type { SocialNotification } from '../../server/social/types'
import { readStoredValue, storageKeys, writeStoredValue } from '../services/local-storage-keys'

/** Nhóm thông báo trong app mà người dùng bật/tắt được (cùng cách chia với app mobile). */
export type NotificationGroup = 'requests' | 'polls' | 'results' | 'reviews'
export type NotificationPrefs = Record<NotificationGroup, boolean>

export const NOTIFICATION_GROUPS: { key: NotificationGroup; title: string; detail: string }[] = [
  { key: 'requests', title: 'Lời mời kết bạn', detail: 'Khi có người gửi lời mời kết bạn.' },
  { key: 'polls', title: 'Xin ý kiến', detail: 'Khi bạn bè nhờ bạn bình chọn outfit.' },
  { key: 'results', title: 'Kết quả bình chọn', detail: 'Khi bình chọn của bạn có kết quả.' },
  { key: 'reviews', title: 'Duyệt bài và sản phẩm', detail: 'Kết quả duyệt bài KOC, sản phẩm và báo cáo.' },
]

/** Nhóm "Duyệt bài và sản phẩm" chỉ có với KOC/quản trị viên; người dùng thường không nhận được loại này. */
export function notificationGroupsFor(role: string | undefined) {
  return NOTIFICATION_GROUPS.filter((group) => group.key !== 'reviews' || (role !== undefined && role !== 'user'))
}

const DEFAULT_PREFS: NotificationPrefs = { requests: true, polls: true, results: true, reviews: true }
/** Báo cho chuông thông báo đang mở ở header cập nhật ngay khi đổi trong Cài đặt. */
const CHANGE_EVENT = 'fitsy:notification-prefs'

export function readNotificationPrefs(): NotificationPrefs {
  const raw = readStoredValue(storageKeys.notificationPrefs)
  if (!raw) return DEFAULT_PREFS
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) }
  } catch {
    return DEFAULT_PREFS
  }
}

export function writeNotificationPrefs(next: NotificationPrefs) {
  writeStoredValue(storageKeys.notificationPrefs, JSON.stringify(next))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function useNotificationPrefs() {
  const [prefs, setPrefs] = useState(readNotificationPrefs)
  useEffect(() => {
    const sync = () => setPrefs(readNotificationPrefs())
    window.addEventListener(CHANGE_EVENT, sync)
    // Đổi ở tab khác của cùng trình duyệt.
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const setPref = (group: NotificationGroup, enabled: boolean) => {
    const next = { ...prefs, [group]: enabled }
    setPrefs(next)
    writeNotificationPrefs(next)
  }
  return { prefs, setPref }
}

function groupOf(notification: SocialNotification): NotificationGroup {
  switch (notification.kind) {
    case 'request': return 'requests'
    case 'poll': return 'polls'
    case 'result': return 'results'
    default: return 'reviews'
  }
}

/** Bỏ các thông báo thuộc nhóm người dùng đã tắt. */
export function filterNotifications(notifications: SocialNotification[], prefs: NotificationPrefs) {
  return notifications.filter((notification) => prefs[groupOf(notification)])
}
