import {
  ArrowLeft,
  Bell,
  Download,
  Info,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Moon,
  Palette,
  RotateCcw,
  Settings,
  Shirt,
  Shield,
  Sun,
  Trash2,
  UserRound,
  UserX,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { SocialSnapshot } from '../../../server/social/types'
import type { AppView } from '../../navigation'
import { authApi } from '../../services/auth-api'
import { socialApi } from '../../services/social-api'
import type { AuthUser } from '../../types/auth'
import { Avatar } from '../../shared/components/Avatar'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { BlindsToggle } from '../../shared/components/BlindsToggle'
import { DestructionCountdownBar } from './DestructionCountdownBar'
import { usernameHandle } from '../../shared/social/username'
import { passwordHint, passwordProblem } from '../../shared/password-rules'
import { StylePreferencesSection } from './StylePreferencesSection'
import { AboutSection, buttonClass, DataSection, Feedback, NotificationsSection, SettingsCard, type Message } from './SettingsExtras'
import { appLanguage, setAppLanguage, t } from '../../i18n'
import { wardrobeLanguages, type WardrobeLanguage } from '../../shared/wardrobe/ui-language'

type SettingsPageProps = {
  user: AuthUser
  isLoggingOut: boolean
  onNavigate: (view: AppView) => void
  onLogout: (everywhere?: boolean) => void
  darkMode: boolean
  onDarkModeChange: (enabled: boolean) => void
  onReplayOnboarding: () => void
  /** Mở lại bảng việc "Bắt đầu với Fitsy"; không truyền thì ẩn dòng này. */
  onOpenGuide?: () => void
  onUserUpdate: (user: AuthUser) => void
}

type SettingsSection = 'account' | 'privacy' | 'appearance' | 'style' | 'notifications' | 'data' | 'about'
const SECTION_IDS: SettingsSection[] = ['account', 'privacy', 'appearance', 'style', 'notifications', 'data', 'about']

const fieldClass = 'mt-1.5 w-full rounded-2xl border border-black/[0.09] bg-white px-4 py-3 text-sm font-medium text-ink outline-none transition focus:border-[#111114] focus:ring-2 focus:ring-black/10 dark:bg-black/15 dark:focus:border-white dark:focus:ring-white/20'

const readSection = (): SettingsSection => {
  const value = new URLSearchParams(window.location.search).get('section')
  return SECTION_IDS.find((id) => id === value) ?? 'account'
}

export function SettingsPage({
  user,
  isLoggingOut,
  onNavigate,
  onLogout,
  darkMode,
  onDarkModeChange,
  onReplayOnboarding,
  onOpenGuide,
  onUserUpdate,
}: SettingsPageProps) {
  const [section, setSection] = useState<SettingsSection>(readSection)
  const [displayName, setDisplayName] = useState(user.displayName)
  const [savingName, setSavingName] = useState(false)
  const [nameMessage, setNameMessage] = useState<Message>(null)
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)
  const [emailMessage, setEmailMessage] = useState<Message>(null)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState<Message>(null)
  const [social, setSocial] = useState<SocialSnapshot | null>(null)
  const [socialLoading, setSocialLoading] = useState(true)
  const [socialBusy, setSocialBusy] = useState(false)
  const [socialMessage, setSocialMessage] = useState<Message>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [destructionActive, setDestructionActive] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteMessage, setDeleteMessage] = useState<Message>(null)
  const [deletePassword, setDeletePassword] = useState('')

  const loadSocialSettings = useCallback(async () => {
    setSocialLoading(true)
    try {
      setSocial(await socialApi.snapshot())
    } catch (cause) {
      setSocialMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể tải cài đặt.') })
    } finally {
      setSocialLoading(false)
    }
  }, [])

  useEffect(() => { void loadSocialSettings() }, [loadSocialSettings])

  const selectSection = (next: SettingsSection) => {
    setSection(next)
    const url = new URL(window.location.href)
    url.searchParams.set('section', next)
    window.history.replaceState(null, '', url.pathname + url.search)
  }

  const socialAct = async (action: string, body: Record<string, unknown>) => {
    if (socialBusy) return false
    setSocialBusy(true)
    setSocialMessage(null)
    try {
      setSocial(await socialApi.act(action, body))
      return true
    } catch (cause) {
      setSocialMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể lưu cài đặt.') })
      return false
    } finally {
      setSocialBusy(false)
    }
  }

  const saveName = async (event: FormEvent) => {
    event.preventDefault()
    const value = displayName.trim()
    if (value.length < 2) {
      setNameMessage({ type: 'error', text: t('Tên hiển thị cần ít nhất 2 ký tự.') })
      return
    }
    setSavingName(true)
    setNameMessage(null)
    try {
      const updated = await authApi.updateProfile({ displayName: value })
      onUserUpdate(updated)
      setDisplayName(updated.displayName)
      setNameMessage({ type: 'success', text: t('Đã cập nhật tên hiển thị.') })
    } catch (cause) {
      setNameMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể cập nhật tên.') })
    } finally {
      setSavingName(false)
    }
  }

  const saveSocialProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!social) return
    const values = new FormData(event.currentTarget)
    // T20: tự kiểm tra định dạng (không để trình duyệt chặn im lặng) và xoá thông báo cũ trước mỗi lần lưu.
    setSocialMessage(null)
    const username = String(values.get('username') ?? '').trim().toLowerCase()
    if (!/^[a-z0-9_]{3,40}$/.test(username)) {
      setSocialMessage({ type: 'error', text: t('Tên người dùng chỉ gồm chữ thường a-z, số 0-9 và dấu _, dài 3–40 ký tự.') })
      return
    }
    const saved = await socialAct('settings', {
      username,
      birthDate: social.me.birthDate ?? values.get('birthDate'),
      invitePolicy: social.me.invitePolicy,
      defaultVisibility: social.me.defaultVisibility,
      profileVisibility: social.me.profileVisibility,
    })
    if (saved) setSocialMessage({ type: 'success', text: t('Đã lưu thông tin cá nhân.') })
  }

  const saveEmail = async (event: FormEvent) => {
    event.preventDefault()
    setSavingEmail(true)
    setEmailMessage(null)
    try {
      const requested = newEmail.trim()
      const { user: updated, pending } = await authApi.changeEmail({ newEmail: requested, password: emailPassword })
      onUserUpdate(updated)
      setNewEmail('')
      setEmailPassword('')
      setEmailMessage({ type: 'success', text: pending ? t('Đã gửi email xác nhận tới {0}. Email chỉ đổi sau khi bạn bấm liên kết trong thư. Nếu hộp thư cũ cũng nhận được thư thì cần xác nhận ở cả hai.', requested) : t('Đã cập nhật địa chỉ email.') })
    } catch (cause) {
      setEmailMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể đổi email.') })
    } finally {
      setSavingEmail(false)
    }
  }

  const savePassword = async (event: FormEvent) => {
    event.preventDefault()
    const problem = passwordProblem(newPassword, t)
    if (problem) {
      setPasswordMessage({ type: 'error', text: problem })
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: t('Hai mật khẩu mới chưa trùng nhau.') })
      return
    }
    setSavingPassword(true)
    setPasswordMessage(null)
    try {
      const text = await authApi.changePassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordMessage({ type: 'success', text })
    } catch (cause) {
      setPasswordMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể đổi mật khẩu.') })
    } finally {
      setSavingPassword(false)
    }
  }

  const savePrivacy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!social) return
    const values = new FormData(event.currentTarget)
    const saved = await socialAct('settings', {
      username: social.me.username,
      birthDate: social.me.birthDate,
      invitePolicy: values.get('invitePolicy'),
      defaultVisibility: values.get('defaultVisibility'),
      ...(social.me.creator ? {} : { profileVisibility: values.get('profileVisibility') }),
    })
    if (saved) setSocialMessage({ type: 'success', text: t('Đã lưu quyền riêng tư.') })
  }

  const startDeleteCountdown = () => {
    setDeleteMessage(null)
    setDeleteDialogOpen(false)
    setDestructionActive(true)
  }

  const cancelDeleteCountdown = () => {
    setDestructionActive(false)
    setDeleteMessage({ type: 'success', text: t('Đã hủy yêu cầu xóa tài khoản.') })
  }

  const deleteAccount = async () => {
    setDestructionActive(false)
    setDeletingAccount(true)
    setDeleteMessage(null)
    try {
      await authApi.deleteAccount(deletePassword)
      window.location.assign('/')
    } catch (cause) {
      setDeleteMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể xóa tài khoản.') })
      setDeletingAccount(false)
    }
  }

  const sections: Array<{ id: SettingsSection; label: string; icon: typeof Settings }> = [
    { id: 'account', label: t('Tài khoản'), icon: UserRound },
    { id: 'privacy', label: t('Quyền riêng tư'), icon: Shield },
    { id: 'appearance', label: t('Giao diện'), icon: Palette },
    { id: 'style', label: t('Gu phối đồ'), icon: Shirt },
    { id: 'notifications', label: t('Thông báo'), icon: Bell },
    { id: 'data', label: t('Dữ liệu'), icon: Download },
    { id: 'about', label: t('Giới thiệu'), icon: Info },
  ]

  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <div className="mb-6 flex items-center gap-4">
        <button type="button" onClick={() => onNavigate('profile')} className="grid min-h-[44px] min-w-[44px] sm:min-h-10 sm:min-w-10 sm:size-10 shrink-0 place-items-center rounded-full border border-black/[0.08] bg-white text-ink/60 shadow-xs transition hover:bg-black/5 dark:hover:bg-white/5 lg:hidden" aria-label={t('Quay lại hồ sơ')}><ArrowLeft size={17} /></button>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('Cài đặt')}</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav className="scrollbar-none flex gap-2 overflow-x-auto pb-1 lg:sticky lg:top-24 lg:flex-col lg:self-start lg:pb-0" aria-label={t('Danh mục cài đặt')}>
          {sections.map(item => {
            const Icon = item.icon
            const active = section === item.id
            return (
              <button key={item.id} type="button" onClick={() => selectSection(item.id)} aria-current={active ? 'page' : undefined} className={`flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-bold transition ${active ? 'bg-[#111114] text-white' : 'border border-black/[0.06] bg-white/70 text-ink/70 hover:bg-white hover:text-ink'}`}>
                <Icon size={17} /> {item.label}
              </button>
            )
          })}
        </nav>

        <div className="min-w-0">
          {section === 'account' && (
            <section className="grid gap-5 lg:grid-cols-2">
              <SettingsCard icon={UserRound} title={t('Thông tin cá nhân')}>
                <form onSubmit={(event) => void saveName(event)}>
                  <label className="text-xs font-bold text-ink/70">{t('Tên hiển thị')}<input value={displayName} onChange={(event) => { setNameMessage(null); setDisplayName(event.target.value.slice(0, 50)) }} minLength={2} maxLength={50} required aria-describedby="display-name-count" className={fieldClass} />
                    <span id="display-name-count" className="mt-1 block text-right text-xs font-medium text-ink/65">{t('{0}/50 ký tự', displayName.length)}</span>
                  </label>
                  <Feedback message={nameMessage} />
                  <button type="submit" disabled={savingName || displayName.trim() === user.displayName} className={`${buttonClass} mt-4`}>{savingName && <Loader2 size={13} className="animate-spin" />}{' '}{t('Lưu tên')}</button>
                </form>

                <div className="my-5 border-t border-black/[0.06]" />
                {socialLoading ? <Loader2 size={18} className="animate-spin text-ink/65" /> : social && (
                  <form noValidate key={`${social.me.id}-${social.me.birthDate ?? 'none'}`} onSubmit={(event) => void saveSocialProfile(event)}>
                    <label className="text-xs font-bold text-ink/70">{t('Tên người dùng')}
                      <input name="username" defaultValue={social.me.username} maxLength={40} required onChange={() => setSocialMessage(null)} className={fieldClass} />
                    </label>
                    <label className="mt-3 block text-xs font-bold text-ink/70">{t('Ngày sinh')}<input type="date" name="birthDate" defaultValue={social.me.birthDate ?? ''} disabled={Boolean(social.me.birthDate)} max={new Date().toISOString().slice(0, 10)} className={`${fieldClass} disabled:opacity-50`} />
                    </label>
                    <Feedback message={socialMessage} />
                    <button type="submit" disabled={socialBusy} className={`${buttonClass} mt-4`}>{socialBusy && <Loader2 size={13} className="animate-spin" />}{' '}{t('Lưu thông tin')}</button>
                  </form>
                )}
              </SettingsCard>

              {user.hasPassword === false ? (
                <SettingsCard icon={KeyRound} title={t('Đăng nhập bằng Google')} className="lg:col-span-2">
                  <p className="text-xs text-ink/70">{t('Tài khoản Google quản lý đăng nhập.')}</p>
                </SettingsCard>
              ) : <>
              <SettingsCard icon={Mail} title={t('Địa chỉ email')}>
                <p className="mb-4 truncate text-sm font-semibold text-ink/70">{user.email}</p>
                <form onSubmit={(event) => void saveEmail(event)}>
                  <label className="text-xs font-bold text-ink/70">{t('Email mới')}<input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} required autoComplete="email" className={fieldClass} />
                  </label>
                  <label className="mt-3 block text-xs font-bold text-ink/70">{t('Mật khẩu hiện tại')}<input type="password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} required autoComplete="current-password" className={fieldClass} />
                  </label>
                  <Feedback message={emailMessage} />
                  <button type="submit" disabled={savingEmail || !newEmail || !emailPassword} className={`${buttonClass} mt-4`}>{savingEmail && <Loader2 size={13} className="animate-spin" />}{' '}{t('Đổi email')}</button>
                </form>
              </SettingsCard>

              <SettingsCard icon={KeyRound} title={t('Mật khẩu')} className="lg:col-span-2">
                <form onSubmit={(event) => void savePassword(event)}>
                  <div className="mb-2 flex justify-end">
                    <button type="button" onClick={() => setShowPasswords(value => !value)} className="flex items-center gap-1.5 text-xs font-semibold text-ink/65 hover:text-ink">{showPasswords ? <EyeOff size={12} /> : <Eye size={12} />}{showPasswords ? t('Ẩn mật khẩu') : t('Hiện mật khẩu')}</button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="text-xs font-bold text-ink/70">{t('Mật khẩu hiện tại')}<input type={showPasswords ? 'text' : 'password'} value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required autoComplete="current-password" className={fieldClass} /></label>
                    <label className="text-xs font-bold text-ink/70">{t('Mật khẩu mới')}<input type={showPasswords ? 'text' : 'password'} value={newPassword} onChange={event => setNewPassword(event.target.value)} required autoComplete="new-password" aria-describedby="new-password-hint" className={fieldClass} /></label>
                    <label className="text-xs font-bold text-ink/70">{t('Nhập lại mật khẩu')}<input type={showPasswords ? 'text' : 'password'} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required autoComplete="new-password" className={fieldClass} /></label>
                  </div>
                  <p id="new-password-hint" className="mt-2 text-xs leading-5 text-ink/65">{passwordHint(newPassword, t)}</p>
                  <Feedback message={passwordMessage} />
                  <button type="submit" disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword} className={`${buttonClass} mt-4`}>{savingPassword && <Loader2 size={13} className="animate-spin" />}{' '}{t('Lưu mật khẩu')}</button>
                </form>
              </SettingsCard>
              </>}

              <section className="flex flex-col gap-4 rounded-[26px] border border-red-100 bg-red-50/70 p-5 sm:flex-row sm:items-center sm:justify-between lg:col-span-2">
                <div>
                  <h2 className="text-sm font-bold text-red-900">{t('Tài khoản')}</h2>
                  {user.hasPassword === false ? (
                    <p className="mt-1 text-xs text-red-900/80">
                      {t('Để xoá tài khoản, hãy đăng nhập lại bằng Google rồi xoá trong vòng 10 phút.')}{' '}
                      <a href="/api/auth/oauth/google?next=%2Fcai-dat" className="font-bold underline">{t('Đăng nhập lại bằng Google')}</a>
                    </p>
                  ) : (
                    <label className="mt-2 block text-xs font-bold text-red-900/80">{t('Mật khẩu để xoá tài khoản')}
                      <input type="password" value={deletePassword} onChange={event => setDeletePassword(event.target.value)} autoComplete="current-password" className={`${fieldClass} max-w-xs`} />
                    </label>
                  )}
                  <Feedback message={deleteMessage} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => onLogout()} disabled={isLoggingOut || deletingAccount} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50">{isLoggingOut ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}{' '}{t('Đăng xuất')}</button>
                  {/* L23: thu hồi mọi phiên; thiết bị khác bị đăng xuất khi phiên hiện tại của chúng hết hạn (tối đa khoảng 1 giờ). */}
                  <button type="button" onClick={() => onLogout(true)} disabled={isLoggingOut || deletingAccount} title={t('Các thiết bị khác sẽ bị đăng xuất trong vòng khoảng 1 giờ.')} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"><LogOut size={13} />{' '}{t('Đăng xuất mọi thiết bị')}</button>
                  <button type="button" onClick={() => setDeleteDialogOpen(true)} disabled={deletingAccount || (user.hasPassword !== false && !deletePassword)} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-50"><Trash2 size={13} />{' '}{t('Xóa tài khoản')}</button>
                </div>
              </section>
            </section>
          )}

          {section === 'privacy' && (
            <section className="space-y-5">
              {socialLoading ? (
                <div className="grid min-h-48 place-items-center"><Loader2 size={24} className="animate-spin text-ink/65" /></div>
              ) : social ? (
                <>
                  <div className="grid gap-5 lg:grid-cols-2">
                    <SettingsCard icon={Shield} title={t('Quyền riêng tư')}>
                      <form key={`${social.me.id}-${social.me.invitePolicy}-${social.me.defaultVisibility}-${social.me.profileVisibility}`} onSubmit={(event) => void savePrivacy(event)}>
                        <label className="block text-xs font-bold text-ink/70">{t('Ai được gửi lời mời?')}<select name="invitePolicy" defaultValue={social.me.invitePolicy} className={fieldClass}>
                            <option value="known">{t('Bạn chung hoặc có mã mời')}</option>
                            <option value="code">{t('Chỉ người có mã mời')}</option>
                            <option value="everyone">{t('Mọi người')}</option>
                          </select>
                        </label>
                        {!social.me.creator && (
                          <label className="mt-4 block text-xs font-bold text-ink/70">{t('Ai được xem trang cá nhân?')}<select name="profileVisibility" defaultValue={social.me.profileVisibility ?? 'friends'} className={fieldClass}>
                              <option value="everyone">{t('Mọi người')}</option>
                              <option value="friends">{t('Bạn bè')}</option>
                              <option value="private">{t('Chỉ mình tôi')}</option>
                            </select>
                          </label>
                        )}
                        <label className="mt-4 block text-xs font-bold text-ink/70">{t('Quyền xem outfit mặc định')}<select name="defaultVisibility" aria-describedby="default-visibility-hint" defaultValue={social.me.defaultVisibility} className={fieldClass}>
                            <option value="private">{t('Chỉ mình tôi')}</option>
                            <option value="friends">{t('Bạn bè')}</option>
                          </select>
                        </label>
                        <p id="default-visibility-hint" className="mt-1.5 text-xs text-ink/65">{t('Chỉ áp dụng cho outfit lưu từ bây giờ. Outfit đã lưu giữ nguyên quyền xem.')}</p>
                        <Feedback message={socialMessage} />
                        <button type="submit" disabled={socialBusy} className={`${buttonClass} mt-4`}>{socialBusy && <Loader2 size={13} className="animate-spin" />}{' '}{t('Lưu quyền riêng tư')}</button>
                      </form>
                    </SettingsCard>

                    <SettingsCard icon={UserX} title={t('Danh sách đã chặn')}>
                      {social.blocked.length === 0 ? (
                        <p className="text-sm text-ink/65">{t('Chưa chặn ai.')}</p>
                      ) : (
                        <div className="divide-y divide-black/[0.06]">
                          {social.blocked.map(person => (
                            <div key={person.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                              <Avatar name={person.name} src={person.avatar} className="size-10 text-xs" />
                              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{person.name}</p>{usernameHandle(person.username) && <p className="truncate text-xs text-ink/65">{usernameHandle(person.username)}</p>}</div>
                              <button type="button" disabled={socialBusy} onClick={() => void socialAct('unblock', { targetId: person.id })} className="min-h-[44px] sm:min-h-0 inline-flex items-center rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-bold text-ink/70 hover:bg-black/5 dark:hover:bg-white/5">{t('Bỏ chặn')}</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </SettingsCard>
                  </div>
                </>
              ) : null}
              {!social && <Feedback message={socialMessage} />}
            </section>
          )}

          {section === 'appearance' && (
            <section className="space-y-5">
              <SettingsCard icon={darkMode ? Moon : Sun} title={t('Giao diện')}>
                <div className="divide-y divide-black/[0.06]">
                  <div className="flex items-center justify-between gap-4 py-2">
                    <p className="text-sm font-bold text-ink">{t('Chế độ tối')}</p>
                    <BlindsToggle night={darkMode} onToggle={() => onDarkModeChange(!darkMode)} />
                  </div>
                  <label className="flex items-center justify-between gap-4 py-4">
                    <span>
                      <span className="block text-sm font-bold text-ink">{t('Ngôn ngữ')}</span>
                    </span>
                    <select
                      value={appLanguage()}
                      onChange={(event) => setAppLanguage(event.target.value as WardrobeLanguage)}
                      className="min-h-[44px] rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs font-bold text-ink dark:bg-black/15"
                    >
                      {Object.entries(wardrobeLanguages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-4 py-4">
                    <p className="text-sm font-bold text-ink">{t('Hướng dẫn ban đầu')}</p>
                    <button type="button" onClick={onReplayOnboarding} className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-bold text-ink transition hover:bg-black/5 dark:hover:bg-white/5"><RotateCcw size={13} />{' '}{t('Mở lại')}</button>
                  </div>
                  {onOpenGuide && (
                    <div className="flex items-center justify-between gap-4 py-4">
                      <p className="text-sm font-bold text-ink">{t('Bảng việc bắt đầu')}</p>
                      <button type="button" onClick={onOpenGuide} className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-bold text-ink transition hover:bg-black/5 dark:hover:bg-white/5"><RotateCcw size={13} />{' '}{t('Mở lại')}</button>
                    </div>
                  )}
                </div>
              </SettingsCard>
            </section>
          )}

          {section === 'style' && (
            <section className="space-y-5">
              <StylePreferencesSection />
            </section>
          )}

          {section === 'notifications' && <NotificationsSection role={user.role} />}
          {section === 'data' && <DataSection email={user.email} />}
          {section === 'about' && <AboutSection />}
        </div>
      </div>
      <ConfirmDialog
        open={deleteDialogOpen}
        title={t('Xóa vĩnh viễn tài khoản?')}
        description={t('Toàn bộ dữ liệu cá nhân sẽ bị xoá vĩnh viễn.')}
        confirmLabel={t('Xóa tài khoản')}
        isBusy={deletingAccount}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={startDeleteCountdown}
      />
      <DestructionCountdownBar
        open={destructionActive}
        durationSeconds={10}
        onCancel={cancelDeleteCountdown}
        onComplete={() => void deleteAccount()}
      />
    </main>
  )
}
