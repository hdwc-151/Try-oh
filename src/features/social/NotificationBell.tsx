import { Bell, Check, LoaderCircle, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { SocialNotification } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { filterNotifications, useNotificationPrefs } from '../../shared/notification-prefs'
import { appLocale, t } from '../../i18n'

const notificationHref = (notification: SocialNotification) => {
  switch (notification.kind) {
    case 'request':
      return '/ban-be?tab=requests'
    case 'koc-post-approved':
    case 'koc-post-rejected':
    case 'koc-post-report-hidden':
      return `/koc?post=${encodeURIComponent(notification.targetId)}`
    case 'product-approved':
    case 'product-rejected':
      return '/cua-hang'
    default:
      return `/bang-tin?poll=${encodeURIComponent(notification.targetId)}`
  }
}

const notificationLabel: Record<SocialNotification['kind'], string> = {
  request: t('Bạn bè'),
  poll: t('Xin ý kiến'),
  result: t('Kết quả'),
  'koc-post-approved': t('Bài KOC'),
  'koc-post-rejected': t('Bài KOC'),
  'koc-post-report-hidden': t('Bài KOC'),
  'product-approved': t('Sản phẩm'),
  'product-rejected': t('Sản phẩm'),
}

const formatTime = (value: number) => new Intl.DateTimeFormat(appLocale(), {
  dateStyle: 'short',
  timeStyle: 'short',
}).format(new Date(value))

export function NotificationBell() {
  const [allNotifications, setNotifications] = useState<SocialNotification[]>([])
  const { prefs } = useNotificationPrefs()
  // Nhóm đã tắt trong Cài đặt → Thông báo thì không hiện và không tính vào số chưa đọc.
  const notifications = filterNotifications(allNotifications, prefs)
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const unreadCount = notifications.filter((notification) => !notification.read).length

  const load = async (showLoading = false) => {
    if (showLoading) setIsLoading(true)
    try {
      setNotifications(await socialApi.notifications())
      setError('')
    } catch {
      setError(t('Không thể tải thông báo.'))
    } finally {
      if (showLoading) setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const notifications = await socialApi.notifications()
        if (active) {
          setNotifications(notifications)
          setError('')
        }
      } catch {
        if (active) setError(t('Không thể tải thông báo.'))
      } finally {
        if (active) setIsLoading(false)
      }
    }
    void refresh()
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 60_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    const closeWithKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', closeWithKeyboard)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', closeWithKeyboard)
    }
  }, [isOpen])

  const openNotification = async (notification: SocialNotification) => {
    const href = notificationHref(notification)
    if (!notification.read) {
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, read: true } : item))
      try {
        await socialApi.updateNotifications('notification-read', notification.id)
      } catch {
        // Navigation still succeeds; a later refresh restores server state if needed.
      }
    }
    const target = new URL(href, window.location.origin)
    if (target.pathname === window.location.pathname) {
      // Trang đích đang mở sẵn: tải lại để trang đọc tham số mới.
      window.location.assign(href)
      return
    }
    // Chuyển trang trong app (không tải lại cả trang): giữ lựa chọn ở Phòng thử, khay KOC, cấu hình đã tải.
    setIsOpen(false)
    window.history.pushState(null, '', href)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  const markAllAsRead = async () => {
    if (unreadCount === 0) return
    const previous = allNotifications
    setNotifications((current) => current.map((item) => ({ ...item, read: true })))
    try {
      await socialApi.updateNotifications('notification-read')
    } catch {
      setNotifications(previous)
      setError(t('Không thể đánh dấu đã đọc.'))
    }
  }

  const removeNotifications = async (id?: string) => {
    if (!id && !window.confirm(t('Xoá tất cả thông báo?'))) return
    const previous = allNotifications
    setNotifications((current) => id ? current.filter((item) => item.id !== id) : [])
    try {
      await socialApi.updateNotifications('notification-delete', id)
      setError('')
    } catch {
      setNotifications(previous)
      setError(t('Không thể xoá thông báo. Vui lòng thử lại.'))
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button type="button" title={t('Thông báo')} aria-label={t('Thông báo, {0} chưa đọc', unreadCount)} aria-expanded={isOpen} aria-haspopup="dialog" onClick={() => { setIsOpen((open) => !open); if (!isOpen) void load(true) }} className="relative grid size-8 place-items-center rounded-full text-ink/60 transition hover:bg-sage-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500">
        <Bell size={17} aria-hidden="true" />
        {unreadCount > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-sage-700 px-1 text-[10px] font-bold leading-4 text-white ring-2 ring-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {isOpen && (
        <section role="dialog" aria-label={t('Danh sách thông báo')} className="fixed left-3 right-3 top-[74px] z-50 overflow-hidden rounded-[22px] border border-black/[0.08] bg-white/95 shadow-[0_24px_70px_rgba(25,35,29,0.22)] backdrop-blur-xl sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+14px)] sm:w-[380px]">
          <header className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3.5">
            <div><h2 className="text-sm font-bold text-ink">{t('Thông báo')}</h2><p className="mt-0.5 text-xs text-ink/65">{unreadCount}{' '}{t('thông báo chưa đọc')}</p></div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && <button type="button" onClick={() => void markAllAsRead()} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-bold text-sage-800 transition hover:bg-sage-100"><Check size={13} aria-hidden="true" />{' '}{t('Đã đọc hết')}</button>}
              {notifications.length > 0 && <button type="button" onClick={() => void removeNotifications()} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-bold text-ink/70 transition hover:bg-black/[0.05] hover:text-ink"><Trash2 size={13} aria-hidden="true" />{' '}{t('Xoá tất cả')}</button>}
              <button type="button" onClick={() => setIsOpen(false)} className="grid size-7 place-items-center rounded-full text-ink/60 transition hover:bg-black/[0.05] hover:text-ink" aria-label={t('Đóng thông báo')}><X size={15} aria-hidden="true" /></button>
            </div>
          </header>

          <div className="max-h-[min(430px,calc(100dvh-150px))] overflow-y-auto overscroll-contain">
            {isLoading ? (
              <div className="grid min-h-40 place-items-center text-ink/50" role="status"><LoaderCircle size={22} className="animate-spin" aria-label={t('Đang tải thông báo')} /></div>
            ) : error && notifications.length === 0 ? (
              <div className="px-5 py-8 text-center"><p className="text-xs text-red-600">{error}</p><button type="button" onClick={() => void load(true)} className="mt-3 text-xs font-bold text-sage-800 underline underline-offset-4">{t('Thử lại')}</button></div>
            ) : notifications.length === 0 ? (
              <div className="px-6 py-10 text-center"><span className="mx-auto grid size-11 place-items-center rounded-full bg-sage-50 text-sage-700"><Bell size={19} /></span><p className="mt-3 text-sm font-semibold text-ink">{t('Chưa có thông báo')}</p><p className="mt-1 text-xs leading-5 text-ink/65">{t('Lời mời kết bạn, bình chọn và kết quả duyệt mới sẽ xuất hiện ở đây.')}</p></div>
            ) : (
              <>
              {error && <p role="alert" className="px-4 pt-3 text-xs text-red-600">{error}</p>}
              <ul className="divide-y divide-black/[0.055]">
                {notifications.map((notification) => (
                  <li key={notification.id} className="group relative">
                    <button type="button" onClick={() => void openNotification(notification)} className={`relative flex w-full gap-3 px-4 py-3.5 text-left transition hover:bg-sage-50/80 ${notification.read ? 'bg-white' : 'bg-sage-50/55'}`}>
                      <span className={`mt-1 size-2 shrink-0 rounded-full ${notification.read ? 'bg-transparent' : 'bg-sage-600'}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-3"><span className={`text-xs leading-5 text-ink ${notification.read ? 'font-medium' : 'font-bold'}`}>{notification.text}</span><span className="shrink-0 rounded-full bg-black/[0.04] px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-ink/65">{notificationLabel[notification.kind]}</span></span><span className="mt-1 block text-xs text-ink/65">{formatTime(notification.createdAt)}</span></span>
                    </button>
                    <button type="button" onClick={() => void removeNotifications(notification.id)} aria-label={t('Xoá thông báo')} title={t('Xoá thông báo')} className="absolute bottom-2.5 right-3 grid size-6 place-items-center rounded-full text-ink/60 opacity-100 transition hover:bg-black/[0.06] hover:text-red-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 sm:opacity-0 sm:group-hover:opacity-100"><Trash2 size={13} aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
              </>
            )}
          </div>
          <a href="/bang-tin" className="block border-t border-black/[0.06] px-4 py-3 text-center text-xs font-bold text-sage-800 transition hover:bg-sage-50">{t('Xem tất cả ở Bảng tin')}</a>
        </section>
      )}
    </div>
  )
}
