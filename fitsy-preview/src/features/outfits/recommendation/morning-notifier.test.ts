import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getLocalDateString,
  getMorningReminderConfig,
  markMorningReminderSent,
  requestNotificationPermission,
  saveMorningReminderConfig,
  sendLocalOutfitNotification,
  shouldTriggerMorningReminder,
  type MorningReminderConfig,
} from './morning-notifier'

describe('Morning Notifier', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    try {
      window.localStorage.clear()
    } catch {
      // ignore
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getLocalDateString', () => {
    it('formats date as YYYY-MM-DD in local time without UTC offset drift', () => {
      const date = new Date(2026, 10, 22, 7, 30) // Nov 22, 2026
      expect(getLocalDateString(date)).toBe('2026-11-22')
    })
  })

  describe('Config storage', () => {
    it('returns default config when storage is empty', () => {
      const config = getMorningReminderConfig()
      expect(config.enabled).toBe(false)
      expect(config.time).toBe('07:30')
    })

    it('saves and reads updated config', () => {
      const newConfig: MorningReminderConfig = {
        enabled: true,
        time: '08:00',
        lastNotifiedDate: '2026-11-20',
      }
      saveMorningReminderConfig(newConfig)
      const loaded = getMorningReminderConfig()
      expect(loaded.enabled).toBe(true)
      expect(loaded.time).toBe('08:00')
      expect(loaded.lastNotifiedDate).toBe('2026-11-20')
    })
  })

  describe('shouldTriggerMorningReminder', () => {
    it('returns false if disabled', () => {
      const config: MorningReminderConfig = { enabled: false, time: '07:30' }
      const now = new Date(2026, 10, 22, 8, 0)
      expect(shouldTriggerMorningReminder(config, now)).toBe(false)
    })

    it('returns false if current time is before configured time', () => {
      const config: MorningReminderConfig = { enabled: true, time: '07:30' }
      const earlyMorning = new Date(2026, 10, 22, 6, 45)
      expect(shouldTriggerMorningReminder(config, earlyMorning)).toBe(false)
    })

    it('returns true if time has passed and has not been notified today', () => {
      const config: MorningReminderConfig = {
        enabled: true,
        time: '07:30',
        lastNotifiedDate: '2026-11-21',
      }
      const morningTime = new Date(2026, 10, 22, 7, 45)
      expect(shouldTriggerMorningReminder(config, morningTime)).toBe(true)
    })

    it('returns false if already notified today', () => {
      const todayStr = getLocalDateString(new Date(2026, 10, 22, 8, 30))
      const config: MorningReminderConfig = {
        enabled: true,
        time: '07:30',
        lastNotifiedDate: todayStr,
      }
      const morningTime = new Date(2026, 10, 22, 8, 30)
      expect(shouldTriggerMorningReminder(config, morningTime)).toBe(false)
    })
  })

  describe('markMorningReminderSent', () => {
    it('updates lastNotifiedDate to today local date', () => {
      const config: MorningReminderConfig = { enabled: true, time: '07:30' }
      const testDate = new Date(2026, 10, 22, 9, 0)
      const updated = markMorningReminderSent(config, testDate)
      expect(updated.lastNotifiedDate).toBe('2026-11-22')
    })
  })

  describe('Notification permissions & sending', () => {
    it('returns true directly if permission is already granted', async () => {
      // @ts-expect-error mock Notification
      globalThis.Notification = {
        permission: 'granted',
        requestPermission: vi.fn(),
      }

      const granted = await requestNotificationPermission()
      expect(granted).toBe(true)
    })

    it('calls requestPermission if permission is default', async () => {
      // @ts-expect-error mock Notification
      globalThis.Notification = {
        permission: 'default',
        requestPermission: vi.fn().mockResolvedValue('granted'),
      }

      const granted = await requestNotificationPermission()
      expect(granted).toBe(true)
    })

    it('sends notification when permission is granted', () => {
      const notificationSpy = vi.fn()
      // @ts-expect-error mock Notification constructor
      globalThis.Notification = Object.assign(notificationSpy, {
        permission: 'granted',
      })

      const sent = sendLocalOutfitNotification('Gợi ý hôm nay', 'Thời tiết se lạnh 19°C')
      expect(sent).toBe(true)
      expect(notificationSpy).toHaveBeenCalledWith('Gợi ý hôm nay', expect.objectContaining({
        body: 'Thời tiết se lạnh 19°C',
      }))
    })

    it('does not send notification if permission is denied', () => {
      const notificationSpy = vi.fn()
      // @ts-expect-error mock Notification constructor
      globalThis.Notification = Object.assign(notificationSpy, {
        permission: 'denied',
      })

      const sent = sendLocalOutfitNotification('Gợi ý', 'Nội dung')
      expect(sent).toBe(false)
      expect(notificationSpy).not.toHaveBeenCalled()
    })
  })
})
