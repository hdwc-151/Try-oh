import { ArrowLeft, ArrowRight, Camera, Check, LockKeyhole, Shirt, Users, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SocialSnapshot } from '../../../server/social/types'
import { SocialRequestError, socialApi } from '../../services/social-api'
import type { AuthUser } from '../../types/auth'
import { storageKeys, writeStoredValue } from '../../services/local-storage-keys'
import { saveOnboardingStatus } from '../../services/onboarding-api'
import { saveOnboardingStylePreferences } from '../../services/style-profile-api'
import { t } from '../../i18n'

type OnboardingFlowProps = {
  user: AuthUser
  hasGarments: boolean
  /** Tài khoản mới (không phải mở lại từ Cài đặt): xong thì vào bảng việc "Bắt đầu với Fitsy". */
  firstRun?: boolean
  onComplete: (destination: 'upload' | 'fitting' | 'guide') => void
  /** Đóng hộp thiết lập (Bỏ qua / nút X / Escape), ở lại màn hình hiện tại. */
  onDismiss: () => void
}

/** Ba bước: hồ sơ → gu → quyền riêng tư và bắt đầu (trước đây 6 bước, có màn chào và màn thông tin riêng). */
const TOTAL_STEPS = 3

const usernameFrom = (value: string, id: string) => {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return (normalized.length >= 3 ? normalized : `user_${id.replace(/-/g, '').slice(0, 12)}`).slice(0, 40)
}

/** Thêm bốn số vào tên gợi ý khi đã có người dùng tên đó. */
const withRandomSuffix = (username: string) => `${username.slice(0, 35)}_${1000 + Math.floor(Math.random() * 9000)}`
const SUGGESTION_ATTEMPTS = 4

const STYLE_OPTIONS = [
  { id: 'minimal', label: t('Tối giản (Minimalism)'), desc: t('Đơn giản, tinh tế, dễ kết hợp'), icon: '☕' },
  { id: 'smart_casual', label: t('Công sở (Smart Casual)'), desc: t('Lịch sự, chỉn chu, hiện đại'), icon: '💼' },
  { id: 'streetwear', label: t('Năng động (Streetwear)'), desc: t('Phóng khoáng, trẻ trung, cá tính'), icon: '🛹' },
  { id: 'classic', label: t('Thanh lịch (Classic)'), desc: t('Trang nhã, trường tồn theo năm tháng'), icon: '✨' },
]

const PALETTE_OPTIONS = [
  { id: 'neutral', label: t('Trung tính'), desc: t('Đen, Trắng, Xám, Be'), colorDots: ['#171717', '#ffffff', '#9ca3af', '#d4c5b9'] },
  { id: 'warm', label: t('Tông ấm'), desc: t('Nâu, Be, Cam đất, Nude'), colorDots: ['#78350f', '#d97706', '#d4c5b9', '#fef3c7'] },
  { id: 'cool', label: t('Tông lạnh'), desc: t('Xanh denim, Navy, Xanh rêu'), colorDots: ['#1e3a8a', '#2563eb', '#15803d', '#64748b'] },
  { id: 'bright', label: t('Tươi sáng'), desc: t('Pastel, Màu nổi bật'), colorDots: ['#f43f5e', '#eab308', '#ec4899', '#38bdf8'] },
]

const PRIORITY_OPTIONS = [
  { id: 'comfort', label: t('Thoải mái'), desc: t('Dễ chịu cả ngày'), icon: '☁️' },
  { id: 'neat', label: t('Chỉn chu'), desc: t('Gọn gàng, lịch thiệp'), icon: '👔' },
  { id: 'quick', label: t('Nhanh gọn'), desc: t('Tiết kiệm thời gian'), icon: '⚡' },
  { id: 'trendy', label: t('Nổi bật'), desc: t('Có điểm nhấn'), icon: '🌟' },
] as const

export function OnboardingFlow({ user, hasGarments, firstRun = false, onComplete, onDismiss }: OnboardingFlowProps) {
  const [step, setStep] = useState(0)
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  /** Lỗi username (trùng, sai định dạng) hiện ngay dưới ô nhập ở bước Hồ sơ. */
  const [usernameError, setUsernameError] = useState('')
  const [checkingProfile, setCheckingProfile] = useState(false)
  const [username, setUsername] = useState(() => usernameFrom(user.displayName, user.id))
  // T19: không tự xoá ký tự người dùng gõ; báo rõ định dạng và khoá Tiếp tục khi sai.
  const usernameValid = /^[a-z0-9_]{3,40}$/.test(username)
  const shownUsernameError = usernameError || (username && !usernameValid ? t('Tên người dùng chỉ gồm chữ thường a-z, số 0-9 và dấu _, dài 3–40 ký tự.') : '')
  const [birthDate, setBirthDate] = useState('')
  const [defaultVisibility, setDefaultVisibility] = useState<'private' | 'friends'>('private')
  const [invitePolicy, setInvitePolicy] = useState<'known' | 'code'>('known')

  // Khảo sát sở thích thời trang
  const [selectedStyles, setSelectedStyles] = useState<string[]>(['minimal', 'smart_casual'])
  const [selectedPalettes, setSelectedPalettes] = useState<string[]>(['neutral'])
  const [priority, setPriority] = useState<'comfort' | 'neat' | 'trendy' | 'quick' | null>('comfort')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await socialApi.snapshot()
      setSnapshot(data)
      setUsername(data.me.username.startsWith('user_') ? usernameFrom(user.displayName, user.id) : data.me.username)
      setBirthDate(data.me.birthDate ?? '')
      setDefaultVisibility(data.me.defaultVisibility)
      setInvitePolicy(data.me.invitePolicy === 'code' ? 'code' : 'known')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể tải hồ sơ.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tải một lần khi mở
  }, [])

  /** Bỏ qua thiết lập: nhớ trên máy và trên máy chủ (lỗi mạng bỏ qua), rồi đóng hộp. */
  const skip = () => {
    if (saving) return
    writeStoredValue(storageKeys.onboarding(user.id), 'complete')
    void saveOnboardingStatus('skipped').catch(() => undefined)
    onDismiss()
  }
  const skipRef = useRef(skip)
  // Cập nhật sau mỗi lần render (không gán trong lúc render) để Escape luôn gọi bản skip mới nhất.
  useEffect(() => {
    skipRef.current = skip
  })

  /** Gốc của màn hình hiện tại (đang tải / lỗi / chính): mỗi màn là một phần tử khác nhau nên dùng chung một ref. */
  const rootRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<Element | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        skipRef.current()
        return
      }
      if (event.key !== 'Tab') return
      // Giữ Tab / Shift+Tab trong hộp thoại hiện tại.
      const root = rootRef.current
      if (!root) return
      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((element) => !(element as HTMLButtonElement).disabled && element.getClientRects().length > 0)
      if (focusable.length === 0) {
        event.preventDefault()
        root.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (!root.contains(active) || active === root) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Nhớ phần tử đang focus trước khi mở để trả focus lại khi đóng.
  useEffect(() => {
    returnFocusRef.current = document.activeElement
    return () => {
      const previous = returnFocusRef.current
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus()
    }
  }, [])

  // Mỗi lần đổi màn (tải → lỗi/chính) gốc là phần tử mới: đưa focus vào hộp thoại nếu focus đang nằm ngoài.
  const screen = loading ? 'loading' : snapshot ? 'main' : 'error'
  useEffect(() => {
    const root = rootRef.current
    if (root && !root.contains(document.activeElement)) root.focus()
  }, [screen])

  /**
   * Bước Hồ sơ: lưu username + ngày sinh ngay khi bấm Tiếp tục. Máy chủ từ chối username trùng thì báo tại bước này
   * và không cho đi tiếp, để người dùng không phải đợi tới bước cuối mới biết.
   */
  const continueFromProfile = async () => {
    if (!snapshot || checkingProfile) return
    setCheckingProfile(true)
    setUsernameError('')
    try {
      const save = (candidate: string) => socialApi.act('settings', {
        username: candidate,
        birthDate: snapshot.me.birthDate ? undefined : birthDate,
        invitePolicy,
        defaultVisibility,
      })
      let updated: SocialSnapshot | null = null
      let candidate = username
      // Tên do Fitsy gợi ý mà trùng thì tự đổi; tên người dùng tự gõ thì để họ chọn lại.
      const suggested = username === usernameFrom(user.displayName, user.id)
      for (let attempt = 1; !updated; attempt += 1) {
        try {
          updated = await save(candidate)
        } catch (cause) {
          const taken = cause instanceof SocialRequestError && cause.status === 409
          if (!taken || !suggested || attempt >= SUGGESTION_ATTEMPTS) throw cause
          candidate = withRandomSuffix(username)
        }
      }
      setUsername(candidate)
      setSnapshot(updated)
      setStep((current) => current + 1)
    } catch (cause) {
      setUsernameError(cause instanceof Error ? cause.message : t('Chưa thể lưu thiết lập.'))
    } finally {
      setCheckingProfile(false)
    }
  }

  const progress = useMemo(() => Math.round(((step + 1) / TOTAL_STEPS) * 100), [step])

  const saveAndFinish = async (destination: 'upload' | 'fitting' | 'guide') => {
    if (!snapshot) return
    setSaving(true)
    setError('')
    try {
      await socialApi.act('settings', {
        username,
        birthDate: snapshot.me.birthDate ? undefined : birthDate,
        invitePolicy,
        defaultVisibility,
      })

      const stylePrefs = {
        styles: selectedStyles,
        palette: selectedPalettes,
        priority: priority ?? undefined,
      }
      writeStoredValue(storageKeys.onboarding(user.id), 'complete')
      void saveOnboardingStatus('completed').catch(() => undefined)
      // Lưu gu vừa chọn lên máy chủ (bộ máy gợi ý đọc từ đó), kể cả khi làm lại onboarding.
      // Lỗi mạng thì giữ bản trên máy để lần mở gợi ý sau đẩy lên.
      void saveOnboardingStylePreferences(stylePrefs).catch(() => {
        writeStoredValue(storageKeys.stylePreferences(user.id), JSON.stringify(stylePrefs))
      })

      onComplete(destination)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Chưa thể lưu thiết lập.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Thiết lập ban đầu')} className="fixed inset-0 z-[100] grid place-items-center bg-canvas outline-none">
        <Shirt className="animate-pulse text-sage-600" />
        <span className="sr-only">{t('Đang chuẩn bị hồ sơ')}</span>
        <button
          type="button"
          onClick={skip}
          aria-label={t('Bỏ qua thiết lập')}
          className="absolute right-4 top-4 inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 py-2 text-xs font-bold text-ink/70 hover:text-ink"
        >
          {t('Bỏ qua')}<X size={16} aria-hidden="true" />
        </button>
      </div>
    )
  }

  if (!snapshot) {
    return (
      <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="onboarding-error-title" className="fixed inset-0 z-[100] grid place-items-center bg-canvas p-5 outline-none">
        <div className="max-w-sm rounded-[28px] bg-panel p-6 text-center shadow-soft">
          <p id="onboarding-error-title" className="font-bold text-ink">{t('Chưa thể chuẩn bị hồ sơ')}</p>
          <p className="mt-2 text-sm text-red-600">{error}</p>
          <button type="button" onClick={() => void load()} className="mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">{t('Thử lại')}</button>
          <button type="button" onClick={skip} className="ml-2 mt-5 rounded-full px-5 py-2.5 text-sm font-bold text-ink/70">{t('Bỏ qua')}</button>
        </div>
      </div>
    )
  }

  return (
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Thiết lập ban đầu')} className="fixed inset-0 z-[100] overflow-y-auto bg-canvas/95 outline-none p-0 backdrop-blur-xl sm:p-6">
      <div className="mx-auto flex min-h-full max-w-3xl items-center">
        <section className="min-h-[100dvh] w-full overflow-hidden border border-black/[0.07] bg-panel shadow-[0_30px_90px_rgba(23,33,29,0.18)] sm:min-h-0 sm:rounded-[32px]">
          <div className="h-1.5 bg-black/[0.05]">
            <div className="h-full bg-sage-600 transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
          <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-10">
            <div className="mb-7 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-sage-700">{t('Thiết lập')}{' '}{step + 1}/{TOTAL_STEPS}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink/65">Fitsy</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={skip}
                  aria-label={t('Bỏ qua thiết lập')}
                  className="btn-mobile-pill inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 py-2 text-xs font-bold text-ink/70 hover:text-ink disabled:opacity-40"
                >
                  {t('Bỏ qua')}<X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {step === 0 && (
              <div>
                <h1 className="font-display text-2xl font-bold text-ink">{t('Chào mừng tới Fitsy')}</h1>
                <p className="mt-1.5 text-sm text-ink/70">{t('Thiết lập thông tin tài khoản.')}</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-[160px_1fr]">
                  <div>
                    <p className="mb-2 text-xs font-bold text-ink/70">{t('Ảnh đại diện')}</p>
                    {snapshot.me.avatar ? (
                      <img src={snapshot.me.avatar} alt={t('Ảnh đại diện')} className="size-24 rounded-2xl object-cover" />
                    ) : (
                      <div className="grid size-24 place-items-center rounded-2xl bg-gradient-to-br from-stone-100 to-stone-200 font-display text-2xl font-bold text-ink">
                        {user.displayName.trim().slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="space-y-4">
                    <label className="block text-xs font-bold text-ink/70">
                      {t('Tên người dùng')}
                      <input
                        value={username}
                        onChange={(event) => {
                          setUsernameError('')
                          setUsername(event.target.value.toLowerCase().slice(0, 40))
                        }}
                        pattern="[a-z0-9_]{3,40}"
                        maxLength={40}
                        required
                        aria-invalid={shownUsernameError ? true : undefined}
                        aria-describedby={shownUsernameError ? 'onboarding-username-error' : undefined}
                        className={`mt-1.5 w-full rounded-2xl border bg-white px-4 py-3 text-sm text-ink outline-none focus:ring-2 ${shownUsernameError ? 'border-red-400 focus:ring-red-200' : 'border-black/10 focus:ring-sage-400'}`}
                      />
                      {shownUsernameError && <span id="onboarding-username-error" role="alert" className="mt-1.5 block text-xs font-semibold text-red-600">{shownUsernameError}</span>}
                    </label>
                    <label className="block text-xs font-bold text-ink/70">{t('Ngày sinh')}{!snapshot.me.birthDate && <span className="font-medium text-ink/65"> {t('(không bắt buộc)')}</span>}<input
                        type="date"
                        value={birthDate}
                        disabled={Boolean(snapshot.me.birthDate)}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(event) => setBirthDate(event.target.value)}
                        className="mt-1.5 w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-ink outline-none focus:ring-2 focus:ring-sage-400 disabled:opacity-60"
                      />
                      {snapshot.me.birthDate && <span className="mt-1.5 block text-xs font-medium text-ink/65">{t('Ngày sinh đã lưu và chỉ đặt được một lần.')}</span>}
                    </label>
                  </div>
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-ink">{t('Gu thời trang')}</h2>
                <p className="mt-1.5 text-xs text-ink/65">{t('Chọn sở thích để nhận gợi ý phù hợp.')}</p>

                <div className="mt-6">
                  <label className="block text-xs font-bold uppercase tracking-wider text-ink/70 mb-2.5">{t('Phong cách')}</label>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {STYLE_OPTIONS.map((opt) => {
                      const isSelected = selectedStyles.includes(opt.id)
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedStyles((prev) =>
                              prev.includes(opt.id) ? prev.filter((s) => s !== opt.id) : [...prev, opt.id]
                            )
                          }}
                          className={`btn-mobile-invert flex min-h-[44px] items-start rounded-2xl border p-3.5 text-left transition-all ${
                            isSelected
                              ? 'border-[#111114] bg-white ring-1 ring-[#111114]'
                              : 'border-black/[0.08] bg-white hover:border-black/20'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sm text-ink">{opt.label}</span>
                              {isSelected && <Check size={16} className="text-ink font-bold" />}
                            </div>
                            <span className="mt-0.5 block text-xs text-ink/65">{opt.desc}</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-6 pt-5 border-t border-black/[0.06]">
                  <label className="block text-xs font-bold uppercase tracking-wider text-ink/70 mb-2.5">{t('Bảng màu')}</label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {PALETTE_OPTIONS.map((pal) => {
                      const isSelected = selectedPalettes.includes(pal.id)
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setSelectedPalettes((prev) =>
                              prev.includes(pal.id) ? prev.filter((p) => p !== pal.id) : [...prev, pal.id]
                            )
                          }}
                          className={`btn-mobile-invert flex min-h-[44px] flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                            isSelected
                              ? 'border-[#111114] bg-white ring-1 ring-[#111114]'
                              : 'border-black/[0.08] bg-white hover:border-black/20'
                          }`}
                        >
                          <div className="flex items-center gap-1 mb-2">
                            {pal.colorDots.map((dot, i) => (
                              <span
                                key={i}
                                className="size-3.5 rounded-full border border-black/10"
                                style={{ backgroundColor: dot }}
                              />
                            ))}
                          </div>
                          <span className="font-bold text-xs text-ink">{pal.label}</span>
                          <span className="text-xs text-ink/65 mt-0.5">{pal.desc}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-6 pt-5 border-t border-black/[0.06]">
                  <label className="block text-xs font-bold uppercase tracking-wider text-ink/70 mb-2.5">{t('Ưu tiên hàng đầu')}</label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {PRIORITY_OPTIONS.map((p) => {
                      const isSelected = priority === p.id
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPriority((prev) => (prev === p.id ? null : p.id))}
                          className={`btn-mobile-invert flex min-h-[44px] flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                            isSelected
                              ? 'border-[#111114] bg-white ring-1 ring-[#111114]'
                              : 'border-black/[0.08] bg-white hover:border-black/20'
                          }`}
                        >
                          <span className="font-bold text-xs text-ink block">{p.label}</span>
                          <span className="text-xs text-ink/65 mt-0.5">{p.desc}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <LockKeyhole size={24} className="text-ink" />
                <h2 className="mt-3 font-display text-2xl font-bold text-ink">{t('Quyền riêng tư')}</h2>
                <p className="mt-1.5 text-xs text-ink/65">{t('Chọn chế độ xem mặc định cho outfit.')}</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['private', t('Chỉ mình tôi'), t('Chỉ bạn xem được outfit.'), LockKeyhole],
                      ['friends', t('Bạn bè'), t('Bạn bè có thể xem outfit mới.'), Users],
                    ] as const
                  ).map(([value, title, description, Icon]) => (
                    <button
                      key={value}
                      onClick={() => setDefaultVisibility(value)}
                      className={`rounded-2xl border p-4 text-left transition ${
                        defaultVisibility === value ? 'border-[#111114] bg-white ring-1 ring-[#111114]' : 'border-black/[0.08] bg-white hover:border-black/20'
                      }`}
                    >
                      <Icon size={18} className="text-ink" />
                      <span className="mt-3 block font-bold text-ink text-sm">{title}</span>
                      <span className="mt-1 block text-xs text-ink/65">{description}</span>
                    </button>
                  ))}
                </div>
                <label className="mt-4 flex min-h-[44px] items-center gap-2.5 text-xs text-ink/70">
                  <input
                    type="checkbox"
                    checked={invitePolicy === 'code'}
                    onChange={(event) => setInvitePolicy(event.target.checked ? 'code' : 'known')}
                    className="size-4 accent-[#111114]"
                  />{t('Chỉ nhận lời mời từ người có mã mời')}</label>
                <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-ink/70">
                  <Camera size={14} className="mt-0.5 shrink-0" />{t('Camera và ảnh chỉ mở khi bạn chọn chụp hoặc tải ảnh.')}</p>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-5 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}

            {step < TOTAL_STEPS - 1 && (
              <div className="mt-8 flex items-center justify-between">
                <button
                  disabled={step === 0}
                  onClick={() => setStep((current) => current - 1)}
                  className="btn-mobile-pill inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 py-2 text-sm font-bold text-ink/70 disabled:invisible"
                >
                  <ArrowLeft size={16} />{' '}{t('Quay lại')}</button>
                <button
                  disabled={
                    checkingProfile || (step === 0 && !usernameValid)
                  }
                  onClick={() => (step === 0 ? void continueFromProfile() : setStep((current) => current + 1))}
                  className="btn-mobile-squish btn-mobile-press inline-flex min-h-[44px] items-center gap-1 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
                >{checkingProfile ? t('Đang kiểm tra…') : t('Tiếp tục')}{' '}<ArrowRight size={16} />
                </button>
              </div>
            )}

            {/* Bước cuối: vẫn cho quay lại sửa (ví dụ khi lưu bị lỗi). */}
            {step === TOTAL_STEPS - 1 && (
              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  disabled={saving}
                  onClick={() => setStep((current) => current - 1)}
                  className="btn-mobile-pill inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 py-2 text-sm font-bold text-ink/70 disabled:opacity-40"
                >
                  <ArrowLeft size={16} />{' '}{t('Quay lại')}</button>
                <button
                  disabled={saving}
                  onClick={() => void saveAndFinish(firstRun ? 'guide' : hasGarments ? 'fitting' : 'upload')}
                  className="btn-mobile-squish btn-mobile-press inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
                >
                  {firstRun ? <Check size={16} /> : <Shirt size={16} />} {saving ? t('Đang lưu…') : firstRun ? t('Hoàn tất') : hasGarments ? t('Vào phòng thử') : t('Thêm món đầu tiên')}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
