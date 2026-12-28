import { featureEnabled } from '../../lib/features'
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { authApi, isEmailConfirmationRequired, type SocialProvider, type SocialProviders } from '../../services/auth-api'
import type { AuthUser } from '../../types/auth'
import { BrandLogo } from '../../shared/components/BrandMark'
import { passwordHint, passwordProblem } from '../../shared/password-rules'
import { t } from '../../i18n'
import { appViewPaths } from '../../navigation'
import { readEmailLink, type AuthLinkNotice, type EmailLink } from './auth-link'
import { LinkedAccountStep } from './LinkedAccountStep'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type AuthMode = 'login' | 'register' | 'forgot' | 'reset'

type RecoveryCredentials = {
  accessToken: string
  refreshToken: string
}

type RecoveryState = {
  requested: boolean
  credentials: RecoveryCredentials | null
  link: EmailLink | null
  error: string | null
}

type AuthPageProps = {
  onAuthenticated: (user: AuthUser, portal?: 'user' | 'creator') => void
  initialMode?: 'login' | 'register' | 'forgot'
  linkNotice?: AuthLinkNotice | null
  onBackToLanding?: () => void
}

const readRecoveryState = (): RecoveryState => {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const requested = window.location.pathname === '/reset-password' || params.get('type') === 'recovery'
  if (!requested) return { requested: false, credentials: null, link: null, error: null }

  const accessToken = params.get('access_token') ?? ''
  const refreshToken = params.get('refresh_token') ?? ''
  const link = readEmailLink()

  return {
    requested: true,
    credentials: accessToken && refreshToken ? { accessToken, refreshToken } : null,
    link,
    error: link || (accessToken && refreshToken) ? null : t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'),
  }
}

const providerLabels: Record<SocialProvider, string> = { google: 'Google' }

const oauthErrorMessages: Record<string, string> = {
  google_cancelled: t('Bạn đã huỷ đăng nhập bằng Google.'),
  google_expired: t('Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.'),
  google_unavailable: t('Đăng nhập bằng Google hiện chưa được bật.'),
  google_failed: t('Không thể đăng nhập bằng Google. Vui lòng thử lại.'),
}

/** Lỗi máy chủ gửi kèm khi quay về từ Google (`/login?auth_error=…`). */
const readOAuthError = (): string | null => {
  const code = new URLSearchParams(window.location.search).get('auth_error')
  if (!code) return null
  return oauthErrorMessages[code] ?? oauthErrorMessages.google_failed
}

const contentByMode: Record<AuthMode, { eyebrow: string; title?: string; description?: string }> = {
  login: {
    eyebrow: t('Chào mừng trở lại'),
  },
  register: {
    eyebrow: t('Tạo tài khoản mới'),
  },
  forgot: {
    eyebrow: t('Khôi phục tài khoản'),
    title: t('Quên mật khẩu?'),
    description: t('Nhập email để nhận liên kết đặt lại.'),
  },
  reset: {
    eyebrow: t('Bảo mật tài khoản'),
    title: t('Đặt mật khẩu mới'),
  },
}

export function AuthPage({ onAuthenticated, initialMode = 'login', linkNotice, onBackToLanding }: AuthPageProps) {
  const [recovery] = useState(readRecoveryState)
  const [recoveryCredentials, setRecoveryCredentials] = useState(recovery.credentials)
  const [linkedUser, setLinkedUser] = useState<AuthUser | null>(null)
  const canReset = Boolean(recoveryCredentials || recovery.link)
  const [mode, setMode] = useState<AuthMode>(() => {
    if (recovery.requested) return 'reset'
    return initialMode ?? (window.location.pathname === '/register' ? 'register' : 'login')
  })

  useEffect(() => {
    if (!recovery.requested && initialMode) {
      setMode(initialMode)
    }
  }, [initialMode, recovery.requested])

  // Xoá token và mã lỗi khỏi URL sau khi đã đọc. Không xoá ngay lúc đọc: StrictMode render hai lần, lần sau sẽ mất token.
  useEffect(() => {
    if (recovery.requested) {
      window.history.replaceState(null, '', '/reset-password')
      return
    }
    const params = new URLSearchParams(window.location.search)
    if (!params.has('auth_error')) return
    params.delete('auth_error')
    const query = params.toString()
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash)
  }, [recovery.requested])

  const [portal, setPortal] = useState<'user'|'creator'>('user')
  const [displayName, setDisplayName] = useState('')
  const [emailInvalid, setEmailInvalid] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false)
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(linkNotice?.tone === 'error')
  const [resetRequested, setResetRequested] = useState(false)
  const [code, setCode] = useState('')
  const [isVerifyingCode, setIsVerifyingCode] = useState(false)
  const [error, setError] = useState<string | null>(() => recovery.error ?? (linkNotice?.tone === 'error' ? linkNotice.text : null) ?? readOAuthError())
  const [socialProviders, setSocialProviders] = useState<SocialProviders>({ google: false })
  const [redirectingTo, setRedirectingTo] = useState<SocialProvider | null>(null)

  useEffect(() => {
    let active = true
    void authApi.providers().then((providers) => { if (active) setSocialProviders(providers) })
    // Bấm Back từ trang Google: trình duyệt khôi phục trang cũ, nút không được kẹt ở trạng thái đang chuyển.
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) setRedirectingTo(null) }
    window.addEventListener('pageshow', onPageShow)
    return () => { active = false; window.removeEventListener('pageshow', onPageShow) }
  }, [])

  const continueWith = (provider: SocialProvider) => {
    setError(null)
    setRedirectingTo(provider)
    authApi.startSocialSignIn(provider, portal === 'creator' ? appViewPaths.koc : appViewPaths.fitting)
  }
  const [success, setSuccess] = useState<string | null>(() => linkNotice && linkNotice.tone !== 'error' ? linkNotice.text : null)

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError(null)
    setSuccess(null)
    setAwaitingConfirmation(false)
    setResetRequested(false)
    setCode('')
    setPassword('')
    setConfirmPassword('')
    if (nextMode === 'login' && window.location.pathname === '/register') {
      window.history.replaceState(null, '', '/login')
    } else if (nextMode === 'register' && window.location.pathname === '/login') {
      window.history.replaceState(null, '', '/register')
    } else if (nextMode === 'forgot' && window.location.pathname !== '/forgot-password') {
      // Màn quên mật khẩu có URL riêng: tải lại vẫn ở đây, Back quay về đăng nhập (T9).
      window.history.pushState(null, '', '/forgot-password')
    } else if (nextMode === 'login' && window.location.pathname === '/forgot-password') {
      window.history.replaceState(null, '', '/login')
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    // L1: tự kiểm tra và báo bằng tiếng của app, không dùng bong bóng lỗi của trình duyệt.
    if (mode === 'register' && displayName.trim().length < 2) {
      setError(t('Tên hiển thị cần ít nhất 2 ký tự.'))
      return
    }
    if (mode !== 'reset' && !EMAIL_PATTERN.test(email.trim())) {
      setEmailInvalid(true)
      setError(t('Email không hợp lệ.'))
      return
    }
    if (mode !== 'forgot' && !password) {
      setError(t('Hãy nhập mật khẩu.'))
      return
    }
    const problem = mode === 'register' || mode === 'reset' ? passwordProblem(password, t) : null
    if (problem) {
      setError(problem)
      return
    }
    if ((mode === 'register' || mode === 'reset') && password !== confirmPassword) {
      setError(t('Mật khẩu nhập lại chưa khớp.'))
      return
    }
    if (mode === 'reset' && !canReset) {
      setError(t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'))
      return
    }

    setIsSubmitting(true)
    setError(null)
    setSuccess(null)
    if (mode === 'register') setAwaitingConfirmation(false)
    try {
      if (mode === 'forgot') {
        setSuccess(await authApi.requestPasswordReset(email))
        setResetRequested(true)
        return
      }
      if (mode === 'reset') {
        // Mã trong link chỉ đổi được một lần: giữ phiên khôi phục để còn thử lại nếu mật khẩu bị từ chối.
        const credentials = recoveryCredentials ?? await authApi.verifyRecovery({ tokenHash: recovery.link!.tokenHash })
        setRecoveryCredentials(credentials)
        const user = await authApi.resetPassword({ ...credentials, password })
        if (recovery.requested) setLinkedUser(user)
        else onAuthenticated(user, 'user')
        return
      }
      const user = mode === 'login'
        ? await authApi.login({ email, password })
        : await authApi.register({ displayName, email, password })
      if (mode === 'login' && portal === 'creator' && user.role !== 'koc' && user.role !== 'admin') {
        await authApi.logout()
        throw new Error(t('Tài khoản này chưa được cấp quyền KOL/KOC. Bạn có thể đăng nhập ở chế độ Người dùng.'))
      }
      onAuthenticated(user, mode === 'login' ? portal : 'user')
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : t('Không thể xác thực tài khoản.')
      if (isEmailConfirmationRequired(submitError)) {
        setAwaitingConfirmation(true)
        setSuccess(message)
      } else {
        setError(message)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const verifyCode = async () => {
    const cleanCode = code.replace(/\s/g, '')
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailInvalid(true)
      setError(t('Email không hợp lệ.'))
      return
    }
    if (!/^\d{6,10}$/.test(cleanCode)) {
      setError(t('Nhập đủ các chữ số của mã trong email.'))
      return
    }
    if (mode !== 'forgot') {
      const problem = password ? passwordProblem(password, t) : t('Hãy nhập mật khẩu.')
      if (problem) {
        setError(problem)
        return
      }
      if (mode === 'register' && password !== confirmPassword) {
        setError(t('Mật khẩu nhập lại chưa khớp.'))
        return
      }
    }
    setIsVerifyingCode(true)
    setError(null)
    try {
      if (mode === 'forgot') {
        const credentials = await authApi.verifyRecovery({ email, code: cleanCode })
        changeMode('reset')
        setRecoveryCredentials(credentials)
        window.history.replaceState(null, '', '/reset-password')
        return
      }
      const result = await authApi.verifyEmail({ type: 'signup', email, code: cleanCode, password })
      if (result.status === 'signed-in') onAuthenticated(result.user, 'user')
    } catch (codeError) {
      setError(codeError instanceof Error ? codeError.message : t('Không thể xác thực tài khoản.'))
    } finally {
      setIsVerifyingCode(false)
    }
  }

  const resendConfirmation = async () => {
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailInvalid(true)
      setError(t('Email không hợp lệ.'))
      return
    }
    setIsResendingConfirmation(true)
    setError(null)
    setSuccess(null)
    try {
      setSuccess(await authApi.resendSignupConfirmation(email))
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : t('Chưa thể gửi lại email xác minh.'))
    } finally {
      setIsResendingConfirmation(false)
    }
  }

  const content = contentByMode[mode]
  const submitLabel = mode === 'login'
    ? t('Đăng nhập')
    : mode === 'register'
      ? t('Tạo tài khoản')
      : mode === 'forgot'
        ? t('Gửi liên kết đặt lại')
        : t('Lưu mật khẩu mới')

  return (
    <main className="relative grid min-h-[100dvh] place-items-center overflow-x-hidden bg-canvas p-3 sm:p-6 selection:bg-[#6E4BF2] selection:text-white">
      <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-[#6E4BF2]/[0.04] blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 -right-20 size-[32rem] rounded-full bg-[#6E4BF2]/[0.03] blur-3xl" />

      <section className="relative w-full max-w-lg overflow-hidden rounded-[26px] border border-white/75 bg-panel shadow-[0_30px_90px_rgba(23,33,29,0.14)] sm:rounded-[34px]">
        <div className="p-5 sm:p-9">
          {onBackToLanding && <div className="mb-5 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink/65 transition hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] rounded py-1"
            >{t('← Quay lại trang giới thiệu')}</button>
          </div>}

          <div className="mb-8 flex items-center gap-3">
            <BrandLogo markClassName="size-11 !bg-[#111114] [&_polygon]:!fill-white" wordmarkClassName="text-lg [&_.align-super]:!text-ink" />
            <h1 className="sr-only">{t('Không gian thử đồ của bạn')}</h1>
          </div>

          {mode === 'login' && featureEnabled('koc') && <div className="mb-3 grid grid-cols-2 rounded-2xl border border-black/[0.07] bg-white p-1" aria-label={t('Loại tài khoản')}>
            <button type="button" onClick={()=>setPortal('user')} className={`rounded-xl px-3 py-2.5 text-xs font-bold transition ${portal==='user'?'bg-ink text-white shadow-sm':'text-ink/65 hover:text-[#6E4BF2]'}`}>{t('Người dùng')}</button>
            <button type="button" onClick={()=>setPortal('creator')} className={`rounded-xl px-3 py-2.5 text-xs font-bold transition ${portal==='creator'?'bg-ink text-white shadow-sm':'text-ink/65 hover:text-[#6E4BF2]'}`}>KOL/KOC</button>
          </div>}

          {linkedUser ? <LinkedAccountStep user={linkedUser} onContinue={() => onAuthenticated(linkedUser, 'user')} /> : <>
          {(mode === 'login' || mode === 'register') ? (
            <div className="rounded-2xl bg-black/[0.04] p-1" role="tablist" aria-label={t('Đăng nhập hoặc đăng ký')}>
              <div className="grid grid-cols-2">
                <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => changeMode('login')} className={'rounded-xl px-4 py-2.5 text-sm transition ' + (mode === 'login' ? 'bg-white font-bold text-ink shadow-sm' : 'font-medium text-ink/65 hover:text-[#6E4BF2]')}>{t('Đăng nhập')}</button>
                <button type="button" role="tab" aria-selected={mode === 'register'} onClick={() => changeMode('register')} className={'rounded-xl px-4 py-2.5 text-sm transition ' + (mode === 'register' ? 'bg-white font-bold text-ink shadow-sm' : 'font-medium text-ink/65 hover:text-[#6E4BF2]')}>{t('Đăng ký')}</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => changeMode('login')} className="flex items-center gap-2 rounded-xl px-2 py-2 text-xs font-bold text-ink/65 transition hover:bg-[#F5F2FF] hover:text-[#6E4BF2]">
              <ArrowLeft size={15} />{' '}{t('Quay lại đăng nhập')}</button>
          )}

          <div className="mt-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#5334C7]">{content.eyebrow}</p>
            {content.title && <h2 className="mt-2 font-display text-2xl font-bold leading-tight text-ink">{content.title}</h2>}
            {content.description && <p className="mt-2 text-sm leading-6 text-ink/65">{content.description}</p>}
          </div>

          <form noValidate onSubmit={(event) => void submit(event)} className="mt-7 space-y-4">
            {mode === 'register' && (
              <label className="block"><span className="mb-2 block text-xs font-bold text-ink/65">{t('Tên hiển thị')}</span><span className="relative block"><UserRound size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50" /><input value={displayName} onChange={(event) => setDisplayName(event.target.value.slice(0, 50))} autoComplete="name" required minLength={2} maxLength={50} placeholder={t('Tên của bạn')} className="w-full rounded-2xl border border-black/10 bg-white py-3.5 pl-11 pr-4 text-sm outline-none transition placeholder:text-ink/65 focus:border-[#6E4BF2] focus:ring-2 focus:ring-[#6E4BF2]/15" /></span><span className="mt-1 block text-right text-xs font-medium text-ink/65">{t('{0}/50 ký tự', displayName.length)}</span></label>
            )}

            {mode !== 'reset' && (
              <label className="block"><span className="mb-2 block text-xs font-bold text-ink/65">Email</span><span className="relative block"><Mail size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50" /><input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setEmailInvalid(false) }} onBlur={() => setEmailInvalid(email.trim() !== '' && !EMAIL_PATTERN.test(email.trim()))} autoComplete="email" required maxLength={254} placeholder={t('ban@example.com')} aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? 'auth-email-error' : undefined} className={'w-full rounded-2xl border bg-white py-3.5 pl-11 pr-4 text-sm outline-none transition placeholder:text-ink/65 focus:border-[#6E4BF2] focus:ring-2 focus:ring-[#6E4BF2]/15 ' + (emailInvalid ? 'border-red-400' : 'border-black/10')} /></span>{emailInvalid && <span id="auth-email-error" className="mt-1.5 block text-xs font-semibold text-red-600">{t('Email không hợp lệ.')}</span>}</label>
            )}

            {mode !== 'forgot' && (
              <div className="block">
                <span className="mb-2 flex items-center justify-between text-xs font-bold text-ink/65">
                  <label htmlFor="auth-password">{mode === 'reset' ? t('Mật khẩu mới') : t('Mật khẩu')}</label>
                  {mode === 'login' && <button type="button" onClick={() => changeMode('forgot')} className="font-semibold text-[#6E4BF2] transition hover:text-[#5334C7] hover:underline">{t('Quên mật khẩu?')}</button>}
                </span>
                <span className="relative block"><LockKeyhole size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50" /><input id="auth-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? undefined : 8} maxLength={128} aria-describedby={mode === 'login' ? undefined : 'auth-password-hint'} className="w-full rounded-2xl border border-black/10 bg-white py-3.5 pl-11 pr-12 text-sm outline-none transition placeholder:text-ink/65 focus:border-[#6E4BF2] focus:ring-2 focus:ring-[#6E4BF2]/15" /><button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-xl text-ink/60 hover:bg-[#F5F2FF] hover:text-[#6E4BF2]" aria-label={showPassword ? t('Ẩn mật khẩu') : t('Hiện mật khẩu')}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
                {mode !== 'login' && <span id="auth-password-hint" className="mt-1.5 block text-xs font-medium leading-5 text-ink/65">{passwordHint(password, t)}</span>}
              </div>
            )}

            {(mode === 'register' || mode === 'reset') && (
              <label className="block"><span className="mb-2 block text-xs font-bold text-ink/65">{t('Nhập lại mật khẩu')}</span><span className="relative block"><LockKeyhole size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50" /><input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required minLength={8} maxLength={128} placeholder={t('Nhập lại mật khẩu')} className="w-full rounded-2xl border border-black/10 bg-white py-3.5 pl-11 pr-12 text-sm outline-none transition placeholder:text-ink/65 focus:border-[#6E4BF2] focus:ring-2 focus:ring-[#6E4BF2]/15" /><button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-xl text-ink/60 hover:bg-[#F5F2FF] hover:text-[#6E4BF2]" aria-label={showPassword ? t('Ẩn mật khẩu') : t('Hiện mật khẩu')}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></label>
            )}

            {success && <div className="flex gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-800" role="status"><ShieldCheck size={17} className="mt-0.5 shrink-0" />{success}</div>}
            {error && <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700" role="alert">{error}</div>}

            <button type="submit" disabled={isSubmitting || (mode === 'reset' && !canReset)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_rgba(23,33,29,0.18)] transition hover:-translate-y-0.5 hover:bg-black hover:shadow-[0_12px_28px_rgba(110,75,242,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0">
              {isSubmitting && <LoaderCircle size={17} className="animate-spin" />}
              {isSubmitting ? t('Đang xử lý…') : submitLabel}
            </button>

            {mode === 'reset' && recovery.link?.appLink && !recoveryCredentials && (
              <a href={recovery.link.appLink} className="block text-center text-xs font-bold text-[#6E4BF2] hover:underline">{t('Mở ứng dụng Fitsy')}</a>
            )}

            {((awaitingConfirmation && (mode === 'login' || mode === 'register')) || (resetRequested && mode === 'forgot')) && (
              <div className="space-y-3 rounded-2xl border border-black/10 bg-white p-4">
                <label htmlFor="auth-email-code" className="block text-xs font-bold text-ink/65">{t('Mã trong email')}</label>
                <input
                  id="auth-email-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/[^\d ]/g, '').slice(0, 14))}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void verifyCode() } }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-describedby="auth-email-code-hint"
                  className="w-full rounded-xl border border-black/10 bg-white px-4 py-3 text-center text-lg font-bold tracking-[0.3em] tabular-nums outline-none focus:border-[#6E4BF2] focus:ring-2 focus:ring-[#6E4BF2]/15"
                />
                <p id="auth-email-code-hint" className="text-xs leading-5 text-ink/70">{t('Bấm liên kết trong email, hoặc nhập mã ở đây. Chưa thấy thư thì xem mục Thư rác, rồi gửi lại sau một phút.')}</p>
                {/* Supabase không gửi thư khi email đã đăng ký; nói chung chung để không lộ email nào có tài khoản. */}
                {mode === 'register' && <p className="text-xs leading-5 text-ink/70">{t('Nếu email này đã có tài khoản, bạn sẽ không nhận được thư mới. Hãy đăng nhập hoặc chọn Quên mật khẩu.')}</p>}
                <button type="button" onClick={() => void verifyCode()} disabled={isVerifyingCode || !code.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-xs font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50">
                  {isVerifyingCode && <LoaderCircle size={15} className="animate-spin" />}
                  {t('Xác nhận mã')}
                </button>
              </div>
            )}

            {awaitingConfirmation && (mode === 'login' || mode === 'register') && (
              <button type="button" onClick={() => void resendConfirmation()} disabled={isResendingConfirmation} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-black/15 bg-black/[0.04] px-5 py-3 text-xs font-bold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] hover:bg-[#F5F2FF] disabled:cursor-wait disabled:opacity-55">
                {isResendingConfirmation && <LoaderCircle size={15} className="animate-spin" />}
                {isResendingConfirmation ? t('Đang gửi lại…') : t('Gửi lại email xác minh')}
              </button>
            )}

            {socialProviders.google && (mode === 'login' || mode === 'register') && <>
              <div className="flex items-center gap-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink/65" aria-hidden="true">
                <span className="h-px flex-1 bg-black/[0.08]" />{t('hoặc')}<span className="h-px flex-1 bg-black/[0.08]" />
              </div>
              {(['google'] as const).filter(provider => socialProviders[provider]).map(provider => (
                <button key={provider} type="button" onClick={() => continueWith(provider)} disabled={redirectingTo !== null || isSubmitting} className={`flex w-full items-center justify-center gap-2 rounded-2xl border px-5 py-3.5 text-sm font-bold transition disabled:cursor-wait disabled:opacity-60 border-black/10 bg-white text-ink hover:border-[#6E4BF2] hover:text-[#6E4BF2] hover:bg-[#F5F2FF]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2]`}>
                  {redirectingTo === provider && <LoaderCircle size={17} className="animate-spin" />}
                  {redirectingTo === provider ? t('Đang chuyển tới {0}…', providerLabels[provider]) : t('Tiếp tục với {0}', providerLabels[provider])}
                </button>
              ))}
            </>}

            {mode === 'reset' && (!canReset || error) && (
              <button type="button" onClick={() => changeMode('forgot')} className="w-full text-center text-xs font-bold text-[#6E4BF2] hover:underline">{t('Yêu cầu liên kết mới')}</button>
            )}
          </form>
          </>}
        </div>
      </section>
    </main>
  )
}
