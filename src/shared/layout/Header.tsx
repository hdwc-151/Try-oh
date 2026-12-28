import { Crown, Home, LogOut, Settings, ShieldCheck } from 'lucide-react'
import type { AppView } from '../../navigation'
import type { AuthUser } from '../../types/auth'
import { NotificationBell } from '../../features/social/NotificationBell'
import { Avatar } from '../components/Avatar'
import { t as tx } from '../../i18n'

type HeaderProps = {
  activeView: AppView
  onViewChange: (view: AppView) => void
  user: AuthUser
  isLoggingOut: boolean
  onLogout: () => void
  avatarUrl?: string | null
  onHome: () => void
}

export function Header({
  activeView,
  onViewChange,
  user,
  isLoggingOut,
  onLogout,
  avatarUrl,
  onHome,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.055] bg-panel/90 px-3 py-2.5 backdrop-blur-xl sm:px-6 sm:py-3">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3">
        <div className="flex items-center justify-start gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onHome}
            className="btn-mobile-glass group relative inline-flex h-11 items-center gap-3 rounded-full border border-black/15 bg-white/40 p-1.5 pr-5 text-ink shadow-[0_6px_20px_rgba(0,0,0,0.06)] transition-all duration-300 hover:border-black/25 hover:bg-white/65 hover:shadow-[0_8px_24px_rgba(0,0,0,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C6239]"
            title={tx('Quay lại trang chủ Fitsy')}
          >
            <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full">
              <span
                aria-hidden="true"
                className="glow-ring-spin pointer-events-none absolute -inset-[2px] rounded-full opacity-80 blur-[3px]"
                style={{
                  background:
                    'conic-gradient(from 0deg, transparent 0deg, #3B82F6 55deg, #F59E0B 130deg, #FFFFFF 175deg, transparent 220deg, #3B82F6 300deg, transparent 360deg)',
                }}
              />
              <span
                aria-hidden="true"
                className="glow-ring-spin pointer-events-none absolute inset-0 rounded-full p-[1.5px]"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(0,0,0,0.08) 0deg, #60A5FA 60deg, #FBBF24 135deg, #FFFFFF 180deg, rgba(0,0,0,0.08) 230deg, #3B82F6 305deg, rgba(0,0,0,0.08) 360deg)',
                }}
              >
                <span className="block size-full rounded-full bg-white/80 backdrop-blur-sm" />
              </span>
              <Home size={14} className="relative z-10 text-ink transition-transform duration-300 group-hover:scale-110" />
            </span>

            <span className="text-xs font-semibold tracking-wide text-ink sm:text-[13px]">{tx('Trang chủ')}</span>
          </button>
        </div>

        <div className="flex items-center justify-end">
          <div className="flex items-center gap-1 rounded-full border border-black/[0.06] bg-white/80 py-1 pl-1 pr-1.5 shadow-sm backdrop-blur-md sm:gap-2.5 sm:pl-1.5 sm:pr-2">
            <NotificationBell />
            {(user.role === 'admin' || user.role === 'moderator') && (
              <button type="button" onClick={() => onViewChange('admin')} className="grid size-8 place-items-center rounded-full bg-amber-50 text-amber-800 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]" aria-label={tx('Mở trang quản trị')} title={tx('Quản trị')}>
                <ShieldCheck size={15} />
              </button>
            )}
            <button type="button" onClick={() => onViewChange('profile')} className="relative shrink-0 rounded-full transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]" aria-label={tx('Mở hồ sơ')}>
              <Avatar name={user.displayName} src={avatarUrl} className="size-8 text-[10px] shadow-xs" />
              <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-white bg-emerald-500" />
            </button>
            <div className="hidden min-w-0 pr-1 sm:block">
              <p className="max-w-28 truncate text-xs font-bold text-ink leading-tight">{user.displayName}</p>
              <p className="max-w-28 truncate text-[11px] font-medium text-ink/65">{user.email}</p>
            </div>
            <button type="button" onClick={() => onViewChange('plans')} className={`grid size-9 shrink-0 place-items-center rounded-full transition sm:size-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ${activeView === 'plans' ? 'bg-amber-100 text-amber-800' : 'text-ink/65 hover:bg-amber-50 hover:text-amber-700'}`} aria-label={tx('Xem gói đăng ký')} title={tx('Gói đăng ký')}><Crown size={13} /></button>
            <button type="button" onClick={() => onViewChange('settings')} className={`grid size-9 shrink-0 place-items-center rounded-full transition sm:size-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] ${activeView === 'settings' ? 'bg-black/10 text-ink' : 'text-ink/65 hover:bg-black/5 hover:text-ink/70'}`} aria-label={tx('Mở cài đặt')} title={tx('Cài đặt')}><Settings size={13} /></button>
            <button type="button" onClick={onLogout} disabled={isLoggingOut} className="grid size-9 shrink-0 place-items-center rounded-full text-ink/60 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 sm:size-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]" aria-label={tx('Đăng xuất')} title={tx('Đăng xuất')}><LogOut size={13} /></button>
          </div>
        </div>
      </div>
    </header>
  )
}
