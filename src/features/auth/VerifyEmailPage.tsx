import { Eye, EyeOff, LoaderCircle, LockKeyhole, MailCheck } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../i18n'
import { authApi } from '../../services/auth-api'
import { BrandLogo } from '../../shared/components/BrandMark'
import { passwordHint, passwordProblem } from '../../shared/password-rules'
import type { AuthUser } from '../../types/auth'
import { emailChangePendingText, readEmailLink } from './auth-link'
import { LinkedAccountStep } from './LinkedAccountStep'

type VerifyEmailPageProps = {
  /** Tài khoản trình duyệt này đang đăng nhập, nếu có. */
  currentEmail?: string
  onVerified: (user: AuthUser, notice: string) => void
  onBack: () => void
}

/**
 * Phải bấm nút mới xác minh: một số hộp thư tự mở link để quét virus, nếu xác minh ngay khi mở
 * thì mã dùng một lần bị tiêu trước khi người dùng thấy thư.
 */
export function VerifyEmailPage({ currentEmail, onVerified, onBack }: VerifyEmailPageProps) {
  const [link] = useState(readEmailLink)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [verifiedUser, setVerifiedUser] = useState<AuthUser | null>(null)
  const [doneText, setDoneText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(link && link.type !== 'recovery' ? null : t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'))
  const isEmailChange = link?.type === 'email_change'

  const confirm = async () => {
    if (!link || link.type === 'recovery') return
    const problem = isEmailChange ? null : password ? passwordProblem(password, t) : t('Hãy nhập mật khẩu.')
    if (problem) {
      setError(problem)
      return
    }
    setIsSubmitting(true)
    setError(null)
    try {
      const { tokenHash } = link
      const result = await authApi.verifyEmail(link.type === 'signup' ? { type: 'signup', tokenHash, password } : { type: 'email_change', tokenHash })
      window.history.replaceState(null, '', window.location.pathname)
      if (result.status === 'signed-in') setVerifiedUser(result.user)
      else if (result.status === 'pending') setDoneText(emailChangePendingText())
      else if (result.user) onVerified(result.user, t('Đã cập nhật địa chỉ email.'))
      else setDoneText(t('Đã cập nhật địa chỉ email. Hãy đăng nhập bằng địa chỉ mới.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Liên kết xác thực không hợp lệ hoặc đã hết hạn.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const canConfirm = link && link.type !== 'recovery' && !doneText && !verifiedUser
  const primaryClass = 'flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 py-3.5 text-sm font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50'
  const secondaryClass = 'flex w-full items-center justify-center gap-2 rounded-2xl border border-black/15 bg-white px-5 py-3.5 text-sm font-bold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50'

  return (
    <main className="grid min-h-[100dvh] place-items-center bg-canvas p-4">
      <section className="w-full max-w-md rounded-[26px] border border-white/75 bg-panel p-6 text-center shadow-[0_30px_90px_rgba(23,33,29,0.14)] sm:p-9">
        <div className="flex justify-center"><BrandLogo markClassName="size-11 !bg-[#111114] [&_polygon]:!fill-white" wordmarkClassName="text-lg [&_.align-super]:!text-ink" /></div>
        <MailCheck size={34} className="mx-auto mt-8 text-[#6E4BF2]" aria-hidden="true" />
        <h1 className="mt-4 font-display text-2xl font-bold text-ink">{isEmailChange ? t('Xác nhận đổi email') : t('Xác minh email')}</h1>
        {canConfirm && <p className="mt-2 text-sm leading-6 text-ink/70">{isEmailChange
          ? t('Địa chỉ này sẽ được gắn vào một tài khoản Fitsy đã có. Chỉ xác nhận nếu chính bạn vừa yêu cầu đổi email.')
          : t('Chỉ tiếp tục nếu bạn vừa đăng ký Fitsy. Liên kết do người khác gửi có thể đưa bạn vào tài khoản của họ.')}</p>}
        {canConfirm && !isEmailChange && currentEmail && <p className="mt-2 text-sm font-semibold leading-6 text-ink">{t('Trình duyệt này đang đăng nhập {0}. Tiếp tục sẽ chuyển sang tài khoản khác.', currentEmail)}</p>}
        {verifiedUser && <LinkedAccountStep user={verifiedUser} onContinue={() => onVerified(verifiedUser, t('Email đã được xác minh.'))} />}

        {doneText && <p className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800" role="status">{doneText}</p>}
        {error && <p className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</p>}

        <form noValidate onSubmit={(event) => { event.preventDefault(); void confirm() }} className="mt-6 space-y-3">
          {canConfirm && !error && link.appLink && <a href={link.appLink} className={primaryClass}>{t('Mở ứng dụng Fitsy')}</a>}
          {canConfirm && !isEmailChange && (
            <div className="text-left">
              <label htmlFor="verify-password" className="mb-2 block text-xs font-bold text-ink/65">{t('Mật khẩu bạn muốn dùng')}</label>
              <span className="relative block">
                <LockKeyhole size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50" />
                <input id="verify-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required maxLength={128} aria-describedby="verify-password-hint" className="w-full rounded-2xl border border-black/10 bg-white py-3.5 pl-11 pr-12 text-sm outline-none transition focus:border-[#6E4BF2] focus:ring-2 focus:ring-[#6E4BF2]/15" />
                <button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-xl text-ink/60 hover:bg-[#F5F2FF] hover:text-[#6E4BF2]" aria-label={showPassword ? t('Ẩn mật khẩu') : t('Hiện mật khẩu')}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </span>
              <span id="verify-password-hint" className="mt-1.5 block text-xs font-medium leading-5 text-ink/65">{passwordHint(password, t)}</span>
            </div>
          )}
          {canConfirm && (
            <button type="submit" disabled={isSubmitting} className={link.appLink && !error ? secondaryClass : primaryClass}>
              {isSubmitting && <LoaderCircle size={17} className="animate-spin" />}
              {link.appLink ? t('Xác minh trên trình duyệt này') : isEmailChange ? t('Xác nhận đổi email') : t('Xác minh email')}
            </button>
          )}
          {(error || doneText) && <button type="button" onClick={onBack} className={secondaryClass}>{t('Về Fitsy')}</button>}
        </form>
      </section>
    </main>
  )
}
